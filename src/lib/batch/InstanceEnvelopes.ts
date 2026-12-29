/**
 * The owner of one MCP server instance's read envelopes (spec §3): each
 * envelope a collection of recorded read calls, named by an explicit handle
 * of 128 random bits and valid only in the long session that created it
 * (its `SessionKey`; never a request's headers).
 *
 * Created by the host and handed to the instance (`BaseMcpServer`'s
 * `envelopes` option), like the batch owner: nothing here is a module
 * global or a singleton. It is a part of the instance's held state
 * (`StatePart`): while an envelope is open, the instance holds state — kept
 * in the HTTP pool between requests, and under the held state's idle bound
 * over Streamable HTTP. Nothing of its own runs on a clock.
 *
 * The owner sends nothing. An envelope ends by its claim (execution), a
 * discard, or the owner's disposal; a claim takes it out of the owner in
 * one synchronous step, so a handle is executed once. The consumer's bound
 * (`openEnvelopes`) counts the open envelopes of one long session (its key):
 * at the bound a create is refused and nothing is evicted. Each long session
 * gets an owner of its own from its host; the count per key keeps the bound
 * per long session for an owner given to more than one.
 */
import { randomBytes } from 'node:crypto';
import type { AdtBatchConnection } from '@mcp-abap-adt/adt-clients';
import { envelopeLimitWords, ServerRefusal } from '../auth/serverRefusal';
import { openEnvelopesOf } from '../config/authParameters';
import type { StatePart } from '../state/InstanceState';
import type { SessionKey } from '../state/sessionKeys';
import type { BatchAnswer } from './InstanceBatch';
import type { Pending } from './phases';

/**
 * Whether `call` is the long session `owner` names (spec §6): the session
 * key alone. A call outside any long session (`undefined`) names none.
 * Nothing of the request — its credential headers, its connection context —
 * takes part: the same long session's calls are accepted whatever headers
 * they carry.
 */
function sameSession(owner: SessionKey, call: SessionKey | undefined): boolean {
  return call !== undefined && owner === call;
}

/** 32 upper-case hex characters, 128 random bits. */
function newHandle(taken: (handle: string) => boolean): string {
  for (;;) {
    const handle = randomBytes(16).toString('hex').toUpperCase();
    if (!taken(handle)) return handle;
  }
}

/** One recorded call of an envelope, as execution answers it. */
export interface EnvelopeCall {
  readonly number: number;
  /** Resumes the call's handler with its parts: the number's answer. Never rejects. */
  resume(): Promise<BatchAnswer>;
  /** Lets the call go: its own signal aborted, its handler ends its wait. */
  letGo(): void;
  /** The refusal that is the call's answer whatever its run came to (a node structure refused), if any. */
  refusal(): ServerRefusal | undefined;
}

/** What an envelope keeps of its recorded calls: their pending parts and their calls, by number. */
export interface EnvelopeRecord {
  readonly parts: Pending[];
  readonly calls: EnvelopeCall[];
  /** Whether a node-structure request was recorded. */
  nodeStructure: boolean;
  /** Checks a request's shape as an ADT batch envelope takes it; made at the first recording. */
  validator: AdtBatchConnection | undefined;
  /**
   * The batch connection of the run being sent, while its `execute()` runs:
   * a call's follow-up request goes into it, in its next envelope.
   */
  live: AdtBatchConnection | undefined;
}

/**
 * One open envelope: its handle and session key, its numbering, and the
 * signals its recorded calls race. Each call gets a signal of its own
 * (`callSignal`), aborted with the envelope's or alone — so a failed run's
 * calls are let go without touching an answered run's.
 */
export class Envelope {
  /** The calls' own controllers, each aborted with the envelope's. */
  private readonly calls: AbortController[] = [];
  private readonly controller = new AbortController();
  private counter = 0;
  private open = true;
  /** Taken by an execution that arrived and is waiting for its connection (spec §6.1). */
  reserved = false;
  /**
   * What the envelope recorded — its calls and their pending parts — held
   * here, in the instance's held state with the envelope, and let go with it.
   */
  readonly record: EnvelopeRecord = {
    parts: [],
    calls: [],
    nodeStructure: false,
    validator: undefined,
    live: undefined,
  };

  constructor(
    readonly handle: string,
    readonly key: SessionKey,
  ) {}

  /** Whether the envelope is still open: not claimed, discarded or disposed. */
  isOpen(): boolean {
    return this.open;
  }

  /** The envelope's signal: aborted when it is discarded or disposed. */
  signal(): AbortSignal {
    return this.controller.signal;
  }

  /** The next number: 1, 2, … in the order taken. */
  nextNumber(): number {
    this.counter += 1;
    return this.counter;
  }

  /** How many numbers were taken. */
  recorded(): number {
    return this.counter;
  }

  /** A recorded call's own controller: aborted with the envelope, or alone. */
  callSignal(): AbortController {
    const call = new AbortController();
    if (this.controller.signal.aborted) call.abort();
    this.calls.push(call);
    return call;
  }

  /** The envelope is claimed by its execution: open no more, nothing aborted. */
  close(): void {
    this.open = false;
  }

  /** Lets the envelope and every call go: nothing is sent. */
  letGo(): void {
    this.open = false;
    this.controller.abort();
    for (const call of this.calls) call.abort();
  }
}

export class InstanceEnvelopes implements StatePart {
  /** Whether each recorded call keeps its raw parts (YAML `batch.keepRawParts`). */
  readonly keepRawParts: boolean;
  /** The consumer's bound on the open envelopes; absent, none. */
  readonly openEnvelopes: number | undefined;

  private readonly open = new Map<string, Envelope>();
  private readonly listeners: Array<() => void> = [];

  constructor(options: {
    keepRawParts: boolean;
    openEnvelopes?: number | undefined;
  }) {
    this.keepRawParts = options.keepRawParts === true;
    this.openEnvelopes =
      options.openEnvelopes === undefined
        ? undefined
        : openEnvelopesOf(options.openEnvelopes, 'openEnvelopes');
  }

  /**
   * A new envelope of the long session `key`: refused `envelope_limit` when
   * the consumer's bound is set and that session holds that many open
   * envelopes; nothing is evicted. Outside a long session (no key) refused
   * `long_session_required`.
   */
  create(key: SessionKey | undefined): Envelope {
    if (key === undefined) {
      throw new ServerRefusal('long_session_required');
    }
    const bound = this.openEnvelopes;
    if (bound !== undefined && this.list(key).length >= bound) {
      throw new ServerRefusal('envelope_limit', envelopeLimitWords(bound));
    }
    const envelope = new Envelope(
      newHandle((handle) => this.open.has(handle)),
      key,
    );
    this.open.set(envelope.handle, envelope);
    this.changed();
    return envelope;
  }

  /**
   * The open envelope `handle` names in the long session `key`; an unknown
   * handle, another session's and any outside a long session are refused
   * alike, `envelope_unavailable`.
   */
  find(handle: string, key: SessionKey | undefined): Envelope {
    const envelope = this.lookUp(handle, key);
    if (envelope.reserved) throw new ServerRefusal('envelope_unavailable');
    return envelope;
  }

  /**
   * An execution arrived for `handle` (spec §6.1): the envelope is taken for
   * it at once, in arrival order — from here on every other call naming the
   * handle answers `envelope_unavailable`, as after the claim — while the
   * execution waits for its connection. `release` gives it back when the
   * execution ends before its claim.
   */
  reserve(handle: string, key: SessionKey | undefined): Envelope {
    const envelope = this.find(handle, key);
    envelope.reserved = true;
    this.changed();
    return envelope;
  }

  /** An execution that ended before its claim gives its envelope back, unchanged. */
  release(envelope: Envelope): void {
    if (!envelope.isOpen() || !envelope.reserved) return;
    envelope.reserved = false;
    this.changed();
  }

  /** The open envelope `handle` names in the session `key`, reserved or not. */
  private lookUp(handle: string, key: SessionKey | undefined): Envelope {
    const envelope = this.open.get(handle);
    if (envelope === undefined || !sameSession(envelope.key, key)) {
      throw new ServerRefusal('envelope_unavailable');
    }
    return envelope;
  }

  /**
   * As `find`, and the envelope leaves the owner in the same synchronous
   * step: from here on its handle is not available. Its calls are not
   * aborted: its execution answers them.
   */
  claim(handle: string, key: SessionKey | undefined): Envelope {
    // The execution that reserved it claims it.
    const envelope = this.lookUp(handle, key);
    this.open.delete(handle);
    envelope.close();
    this.changed();
    return envelope;
  }

  /** As `claim`, then the envelope and every call are let go: nothing is sent. */
  discard(handle: string, key: SessionKey | undefined): Envelope {
    this.find(handle, key);
    const envelope = this.claim(handle, key);
    envelope.letGo();
    return envelope;
  }

  /** The open envelopes of the session `key`, in creation order. */
  list(key: SessionKey | undefined): Envelope[] {
    return [...this.open.values()].filter((envelope) =>
      sameSession(envelope.key, key),
    );
  }

  /** How many envelopes are open, whatever their keys. */
  size(): number {
    return this.open.size;
  }

  holdsState(): boolean {
    return this.open.size > 0;
  }

  pending(): boolean {
    return false;
  }

  failures(): string[] {
    return [];
  }

  /** The state's undo (the pool's, the idle bound's, the close's): every envelope let go, nothing sent. */
  async dispose(): Promise<void> {
    if (this.open.size === 0) return;
    const envelopes = [...this.open.values()];
    this.open.clear();
    for (const envelope of envelopes) envelope.letGo();
    this.changed();
  }

  observe(onChange: () => void): void {
    this.listeners.push(onChange);
  }

  private changed(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

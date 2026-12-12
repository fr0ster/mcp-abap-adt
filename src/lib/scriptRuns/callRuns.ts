/**
 * The runs of one call (RunScripts): outside the session's runs. Its scripts
 * take no place of the session's limit, leave no record in the host's store
 * and have no handle a tool sees — `GetScriptRun` / `StopScript` reach none
 * of them (the owner filters them, `callLocal`).
 *
 * - `callScriptRuns(session)`: the session's store as a call-local run
 *   reaches it — the session's key and liveness kept, so the session's end
 *   (`cutSession`, `cutBy`) still reaches the run, and nothing asked of the
 *   host's store.
 * - `CallScope`: the call's bound, from its opening until its close; the
 *   owner finds it by its key and instance, so the session's end and the
 *   host's shutdown stop it — and every run held under it — before any run
 *   is held as well as after. A script's own call (its `RunScript` or
 *   `RunScripts`) opens one too, registered with the script's run: that
 *   run's stop stops it, and its close is what the run's cleanup joins.
 *
 * No timer: every wait ends by an event.
 */

import { randomBytes } from 'node:crypto';
import { ServerRefusal } from '../auth/serverRefusal';
import type { SessionKey } from '../state/sessionKeys';
import type { ScriptRunStoppedBy } from './run';
import type { SessionScriptRuns } from './sessionRuns';

/**
 * `session` for a call-local run: its key and liveness the session's; a
 * reservation a fresh opaque handle (128 random bits, base64url) granted
 * without the store; `begin` and `finish` record nothing (`finish` answers
 * `kept`, so the owner lets the ended run go); nothing is ever read back.
 * Outside a long session the reservation is refused as the session's is
 * (`long_session_required`).
 */
export function callScriptRuns(session: SessionScriptRuns): SessionScriptRuns {
  const { key } = session;
  return {
    key,
    live: () => session.live(),
    reserve: async () => {
      if (key === undefined) throw new ServerRefusal('long_session_required');
      return { handle: randomBytes(16).toString('base64url') };
    },
    begin: async () => undefined,
    finish: async () => 'kept' as const,
    get: async () => undefined,
    list: async () => [],
    discard: async () => 'not-available' as const,
  };
}

/** What stops a call scope's work: told how it was stopped. */
export type CallStopListener = (by: ScriptRunStoppedBy) => void;

/**
 * One call's bound (RunScripts), opened by the owner (`openCall`) and found
 * by its `key` and `instance` until its `close()`. Its `stop()` — the call's
 * request abort, the session's end, the host's shutdown — runs every
 * listener once, synchronously: the call's scheduler starts no more items,
 * and each run held under it is stopped.
 */
export class CallScope {
  private stoppedBy: ScriptRunStoppedBy | undefined;
  private closed = false;
  /** One entry per registration, in registration order, until taken off. */
  private readonly listeners = new Set<{
    readonly listener: CallStopListener;
  }>();
  /** What `close()` tells, once each, in registration order. */
  private readonly closers: Array<() => void> = [];

  constructor(
    /** The session key of the call. */
    readonly key: SessionKey,
    /** The instance whose call opened it: its session-ending close stops it. */
    readonly instance: object,
    /** The owner lets the scope go. */
    private readonly release: (scope: CallScope) => void,
  ) {}

  /** Whether the scope was stopped: nothing more starts under it. */
  get stopped(): boolean {
    return this.stoppedBy !== undefined;
  }

  /**
   * Stops the scope (`stop` for the call's own abort): every listener runs
   * once, in registration order, unless it was taken off before its turn
   * (an earlier listener's take-off included); a listener's throw is
   * contained, the others still run. Idempotent; nothing after `close()`.
   */
  stop(by: ScriptRunStoppedBy = 'stop'): void {
    if (this.stoppedBy !== undefined || this.closed) return;
    this.stoppedBy = by;
    // Each entry still registered when its turn comes: one taken off by an
    // earlier listener during this stop is not run.
    for (const entry of [...this.listeners]) {
      if (!this.listeners.delete(entry)) continue;
      try {
        entry.listener(by);
      } catch {
        // One listener's fault stops none of the others.
      }
    }
  }

  /**
   * `listener` runs at the scope's stop — at once, synchronously, when the
   * scope is stopped already; its throw is contained either way. Nothing
   * after `close()`. Answers its take-off: once called, the listener is not
   * run and the scope holds nothing of it (a run that ended leaves the
   * scope so); idempotent.
   */
  onStop(listener: CallStopListener): () => void {
    if (this.closed) return () => {};
    if (this.stoppedBy !== undefined) {
      try {
        listener(this.stoppedBy);
      } catch {
        // Contained as at the stop: the registrant never sees its throw.
      }
      return () => {};
    }
    const entry = { listener };
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  }

  /**
   * `listener` runs at the scope's `close()`, once — at once when it is
   * closed already —, its throw contained: what a script's run waits for of
   * a nested call (its sub-runs ended).
   */
  onClose(listener: () => void): void {
    if (!this.closed) {
      this.closers.push(listener);
      return;
    }
    try {
      listener();
    } catch {
      // Contained as at the close.
    }
  }

  /** The call ended: the owner lets the scope go; nothing stops it from here. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.listeners.clear();
    this.release(this);
    for (const closer of this.closers.splice(0)) {
      try {
        closer();
      } catch {
        // One listener's fault tells the others all the same.
      }
    }
  }
}

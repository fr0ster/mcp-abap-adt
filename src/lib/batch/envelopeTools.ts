/**
 * The read envelopes' work (spec §2, §5.3, §6): what records a call into an
 * envelope, and what the four tools do.
 *
 * - **Recording.** A call's recorder records into the envelope through
 *   `envelopeTarget`: every request is kept as a pending part of the
 *   envelope, under the call's number, nothing sent — so execution can plan
 *   the parts into one ADT envelope, or several under the consumer's bound.
 *   The envelope holds at most one node structure (§5.4).
 * - **Create, discard, list** send nothing and take no connection.
 * - **Execute** claims the envelope (synchronously, before anything is
 *   awaited), plans its parts (`packByParts`, `checkedEnvelopes`), sends
 *   the runs one after another through the phases' sender (`sendPlanned`,
 *   no format correction, the first failed run ends the sending; a call's
 *   own follow-up request goes in its run's next envelope, adt-clients'
 *   mechanism — the owner, 2026-12-29), and
 *   answers every number at once: an answered run's calls resume with their
 *   parts first; only then are the calls of a failed or unsent run let go,
 *   each through its own signal, and answered the failure itself.
 */

import { AdtBatchConnection } from '@mcp-abap-adt/adt-clients';
import type {
  IAbapConnection,
  IAbapRequestOptions,
} from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces';
import type { McpResult } from '../answer';
import { failureOf } from '../auth/failures';
import {
  batchPartsMismatchWords,
  envelopeDependentWords,
  envelopeNodeStructureWords,
  ServerRefusal,
} from '../auth/serverRefusal';
import type { ToolArgs } from '../handlers/interfaces';
import { currentRequestSignal, RequestAbortedError } from '../requestSignal';
import type { SessionKey } from '../state/sessionKeys';
import { return_error } from '../utils';
import { batchAnswersAnswer } from './answers';
import { failureAnswer } from './execute';
import type { BatchAnswer } from './InstanceBatch';
import type {
  Envelope,
  EnvelopeCall,
  EnvelopeRecord,
  InstanceEnvelopes,
} from './InstanceEnvelopes';
import {
  envelopeBound,
  oversizedReadWords,
  type PartAnswer,
  type Pending,
  packByParts,
  type SentEnvelope,
  sendPlanned,
} from './phases';
import type { RecordingTarget } from './recorder';

/** The request a node structure is read with (§5.4). */
const NODE_STRUCTURE_PATH = '/sap/bc/adt/repository/nodestructure';

/** Whether `request` reads a node structure: a POST to its path, whatever its query. */
export function isNodeStructure(request: IAbapRequestOptions): boolean {
  const path = request.url.split('?')[0] ?? '';
  return (
    request.method.toUpperCase() === 'POST' &&
    path.endsWith(NODE_STRUCTURE_PATH)
  );
}

/** A connection that never sends: the validator's, which is never executed. */
const NEVER_SENT: IAbapConnection = {
  connect: async () => undefined,
  getBaseUrl: async () => undefined,
  getSessionId: () => null,
  setSessionType: () => undefined,
  makeAdtRequest: async () => {
    throw new ServerRefusal('batch_ended');
  },
};

/** The record of `envelope`'s calls: held by the envelope itself. */
export function recordOf(envelope: Envelope): EnvelopeRecord {
  return envelope.record;
}

/** The record's request-shape check, made at its first use. */
function validatorOf(record: EnvelopeRecord): AdtBatchConnection {
  record.validator ??= new AdtBatchConnection(NEVER_SENT, {
    endpoint: 'communication',
  });
  return record.validator;
}

/**
 * The recording target of one call into `envelope`, its waits racing
 * `signal` (the call's own). A second node structure is refused
 * `envelope_node_structure` before it is recorded (`admit`).
 */
export function envelopeTarget(
  envelope: Envelope,
  signal: AbortSignal,
  keepRawParts: boolean,
): RecordingTarget & {
  /** The refusal of `request` before it is recorded, when the envelope refuses it. */
  admit(
    request: IAbapRequestOptions,
    number: number | undefined,
  ): ServerRefusal | undefined;
  endedRefusal(tool: string): ServerRefusal;
} {
  const record = recordOf(envelope);
  let number: number | undefined;
  return {
    endpoint: 'communication',
    keepRawParts,
    signal: () => signal,
    // Open while recording, and while a run is sent: a call's follow-up
    // goes into the run's batch connection then.
    open: () => envelope.isOpen() || record.live !== undefined,
    nextNumber: () => {
      number = envelope.nextNumber();
      return number;
    },
    // A request once the envelope's sending is over is one built from an
    // answer after the last run: the read is no envelope's.
    endedRefusal: (tool) =>
      new ServerRefusal('batch_not_recordable', envelopeDependentWords(tool)),
    admit: (request, taken) => {
      if (!isNodeStructure(request)) return undefined;
      if (!record.nodeStructure) return undefined;
      return new ServerRefusal(
        'envelope_node_structure',
        envelopeNodeStructureWords(taken),
      );
    },
    record: (request) => {
      // A follow-up while a run is sent: into that run's batch connection,
      // its next envelope (adt-clients checks its shape there).
      const live = record.live;
      if (live !== undefined) {
        if (isNodeStructure(request)) record.nodeStructure = true;
        return live.makeAdtRequest(request);
      }
      // The request's shape as an envelope takes it, checked now: a shape
      // the envelope refuses throws here and the call takes no number.
      void validatorOf(record)
        .makeAdtRequest(request)
        .catch(() => undefined);
      if (isNodeStructure(request)) record.nodeStructure = true;
      // The call's item: its number less one — the number is taken right
      // after its first request is recorded.
      const item = (number ?? envelope.recorded() + 1) - 1;
      let answer: (final: PartAnswer) => void = () => {};
      const final = new Promise<PartAnswer>((resolve) => {
        answer = resolve;
      });
      record.parts.push({
        item,
        request,
        first: final,
        answer,
        invocation: undefined,
      });
      return final.then((settled) =>
        settled.ok ? settled.response : Promise.reject(settled.error),
      );
    },
    connect: async () => undefined,
    getBaseUrl: async () => undefined,
    getSessionId: () => null,
    setSessionType: () => undefined,
    getSessionType: () => 'stateless',
  };
}

/** What creating an envelope answers. */
export type EnvelopeCreated = {
  envelope_handle: string;
  state_handle?: string;
};

const json = (value: unknown): McpResult => ({
  isError: false,
  content: [{ type: 'text', text: JSON.stringify(value) }],
});

/** The instance's owner; refused `envelopes_unavailable` where the host gave none. */
function ownerOf(context: HandlerContext): {
  owner: InstanceEnvelopes;
  key: SessionKey | undefined;
} {
  const owner = context.envelopes;
  if (owner === undefined) {
    throw new ServerRefusal('envelopes_unavailable');
  }
  return { owner, key: context.envelopeKey?.() };
}

/** `CreateReadEnvelope`: a new envelope of the call's session; nothing is sent. */
export function createEnvelope(context: HandlerContext): McpResult {
  const { owner, key } = ownerOf(context);
  const envelope = owner.create(key);
  const answer: EnvelopeCreated = { envelope_handle: envelope.handle };
  if (context.state !== undefined) answer.state_handle = context.state.handle;
  return json(answer);
}

/** `DiscardReadEnvelope`: the envelope ended with nothing sent. */
export function discardEnvelope(
  context: HandlerContext,
  handle: string,
): McpResult {
  const { owner, key } = ownerOf(context);
  const envelope = owner.discard(handle, key);
  return json({ envelope_handle: handle, discarded: envelope.recorded() });
}

/** `ListReadEnvelopes`: the session's open envelopes, in creation order. */
export function listEnvelopes(context: HandlerContext): McpResult {
  const { owner, key } = ownerOf(context);
  return json(
    owner.list(key).map((envelope) => ({
      envelope_handle: envelope.handle,
      recorded: envelope.recorded(),
    })),
  );
}

/**
 * The refusal a call naming `handle` meets before anything else — the owner
 * absent, the envelope not of this session — or `undefined`: checked before
 * the dispatch takes a connection (spec §6.1 step 1), so a refused call
 * sends nothing.
 */
export function envelopeRefusal(
  context: Pick<HandlerContext, 'envelopes' | 'envelopeKey'>,
  handle: string,
): ServerRefusal | undefined {
  const owner = context.envelopes;
  if (owner === undefined) {
    return new ServerRefusal('envelopes_unavailable');
  }
  try {
    owner.find(handle, context.envelopeKey?.());
    return undefined;
  } catch (error) {
    if (error instanceof ServerRefusal) return error;
    throw error;
  }
}

/**
 * A failure answered under a number. `whole`: the envelope was refused, or
 * not sent, as a whole, so the failure says nothing of this read: read by
 * itself it may be answered.
 */
function failureUnder(
  number: number,
  answer: McpResult,
  whole = false,
): BatchAnswer {
  return {
    number,
    ...(whole ? { envelope_refused: true as const } : {}),
    content: answer.content,
    ...(answer.structuredContent === undefined
      ? {}
      : { structuredContent: answer.structuredContent }),
    ...(answer.isError ? { isError: true as const } : {}),
  };
}

/**
 * The failure answer of a run whose envelope failed: what the failure
 * reader knows (a credential refusal, the server's own refusal) as it
 * answers it; an envelope SAP answered with a success status whose parts
 * came short or did not split, `batch_parts_mismatch` / `batch_unsplit`;
 * anything else SAP's answer to the envelope, or the transport's error,
 * with the step.
 */
function runFailureAnswer(
  sent: SentEnvelope | undefined,
  error: unknown,
  parts: readonly PartAnswer[],
): McpResult {
  if (failureOf(error) !== undefined) return failureAnswer(error);
  const outer = sent?.failed?.outer;
  if (outer !== undefined && outer >= 200 && outer < 300) {
    const came = parts.filter((part) => part.ok || part.error !== error).length;
    return failureAnswer(
      came > 0 && came < parts.length
        ? new ServerRefusal(
            'batch_parts_mismatch',
            batchPartsMismatchWords(came, parts.length),
          )
        : new ServerRefusal('batch_unsplit'),
    );
  }
  return failureAnswer(error);
}

/** What a run not answered comes to: its failure, and whether the envelope was refused as a whole. */
interface RunFailure {
  readonly answer: McpResult;
  readonly whole: boolean;
}

/**
 * Executes `envelope`, already claimed, on the call's connection (spec
 * §6.1 steps 4–7): every number's answer, in recording order.
 */
export async function executeEnvelope(
  context: HandlerContext,
  envelope: Envelope,
): Promise<BatchAnswer[]> {
  const record = recordOf(envelope);
  const calls = [...record.calls].sort((a, b) => a.number - b.number);
  if (calls.length === 0) return [];
  const indexes = calls.map((call) => call.number - 1);
  const partsOf: number[] = indexes.map(() => 0);
  for (const part of record.parts) {
    partsOf[part.item] = (partsOf[part.item] ?? 0) + 1;
  }
  const bound = envelopeBound(context);
  const planned = packByParts(indexes, partsOf, bound);
  for (const run of planned) {
    let parts = 0;
    for (const item of run) parts += partsOf[item] ?? 0;
    if (parts > bound) {
      // Nothing is sent: every number answers the oversized words.
      const oversized = return_error(
        new Error(oversizedReadWords(parts, bound)),
      );
      for (const call of calls) call.letGo();
      return calls.map((call) =>
        call.refusal() !== undefined
          ? failureUnder(call.number, return_error(call.refusal()))
          : failureUnder(call.number, oversized, true),
      );
    }
  }
  const firsts = new Map<Pending, PartAnswer>();
  for (const part of record.parts) {
    void part.first.then((settled) => firsts.set(part, settled));
  }
  // What every run not sent answers.
  let ending: RunFailure | undefined;
  const signal = currentRequestSignal();
  const sent = await sendPlanned<never>(
    context,
    envelope,
    record.parts,
    planned,
    {
      correction: false,
      followUps: (batch) => {
        record.live = batch;
      },
      endsOn: ({ sent: run }) => {
        if (run.failed !== undefined) return { error: run.failed.error };
        if (run.end !== undefined) return run.end;
        // The call ended while a run was out (a stopped script, a closed
        // session): no further run of the claimed envelope is sent.
        if (signal?.aborted !== true) return undefined;
        const error = new RequestAbortedError();
        ending = { answer: failureAnswer(error), whole: false };
        return { error };
      },
    },
  );
  // Every part settled: let the settlements land.
  await new Promise((resolve) => setImmediate(resolve));
  // Each item's run, and what it came to.
  type RunAnswer =
    | { readonly answered: true }
    | ({ readonly answered: false } & RunFailure);
  const byItem = new Map<number, RunAnswer>();
  for (const run of sent.runs) {
    const runParts = record.parts.filter((part) => run.run.includes(part.item));
    const settled = runParts.map(
      (part): PartAnswer => firsts.get(part) ?? { ok: false, error: undefined },
    );
    let outcome: RunAnswer;
    if (run.sent === undefined) {
      outcome = {
        answered: false,
        ...(ending ?? {
          answer: failureAnswer(
            sent.stopped?.error ?? new ServerRefusal('batch_unsplit'),
          ),
          whole: false,
        }),
      };
    } else if (
      run.sent.oversized !== undefined ||
      run.sent.absent !== undefined
    ) {
      const error = run.sent.oversized ?? run.sent.absent;
      ending = { answer: failureAnswer(error), whole: true };
      outcome = { answered: false, ...ending };
    } else if (run.sent.failed !== undefined) {
      const { error } = run.sent.failed;
      // A credential refusal, or the server's own, is every read's, sent alone too.
      ending = {
        answer: runFailureAnswer(run.sent, error, settled),
        whole: failureOf(error) === undefined,
      };
      outcome = { answered: false, ...ending };
    } else if (run.sent.refused !== undefined) {
      ending = { answer: failureAnswer(run.sent.refused), whole: true };
      outcome = { answered: false, ...ending };
    } else {
      if (run.sent.end !== undefined)
        ending = { answer: failureAnswer(run.sent.end.error), whole: false };
      outcome = { answered: true };
    }
    for (const item of run.run) byItem.set(item, outcome);
  }
  // The answered runs first: their handlers resume and settle before
  // anything is let go.
  const answered = new Map<number, BatchAnswer>();
  await Promise.all(
    calls.map(async (call) => {
      const outcome = byItem.get(call.number - 1);
      if (outcome?.answered !== true) return;
      answered.set(call.number, await call.resume());
    }),
  );
  // Then the rest, each call let go through its own signal.
  return calls.map((call) => {
    const refusal = call.refusal();
    const done = answered.get(call.number);
    if (refusal !== undefined) {
      if (done === undefined) call.letGo();
      return failureUnder(call.number, return_error(refusal));
    }
    if (done !== undefined) return done;
    call.letGo();
    const outcome = byItem.get(call.number - 1);
    return failureUnder(
      call.number,
      outcome !== undefined && !outcome.answered
        ? outcome.answer
        : failureAnswer(new ServerRefusal('batch_unsplit')),
      outcome !== undefined && !outcome.answered && outcome.whole,
    );
  });
}

/** `ExecuteReadEnvelope`'s handler: the claim, then the answers as JSON. */
export async function executeEnvelopeTool(
  context: HandlerContext,
  handle: string,
): Promise<McpResult> {
  const { owner, key } = ownerOf(context);
  const envelope = owner.claim(handle, key);
  return batchAnswersAnswer(await executeEnvelope(context, envelope));
}

/** The parameter description of `envelope_handle` on an admitted read (spec §5.1). */
export const ENVELOPE_HANDLE_WORDS = 'Open read envelope handle.';

/** What a core tool's call carries for the envelopes, read before its own schema's keys are kept. */
export interface EnvelopeArgs {
  /** Whether the call gave `envelope_handle`, whatever its value. */
  readonly present: boolean;
  /** Its value, as given. */
  readonly handle: unknown;
  /** Whether the call stated `background: true`. */
  readonly background: boolean;
  /** The call's arguments its own schema declares: every other key dropped. */
  readonly args: ToolArgs;
}

/**
 * The envelope reading of a call of a loose core tool (spec §5.2):
 * `envelope_handle` and `background` as the call gave them, and the
 * arguments the tool's own schema declares — what its handler gets, as a
 * plain object schema would have stripped them.
 */
export function envelopeArgsOf(
  args: ToolArgs,
  declared: ReadonlySet<string>,
): EnvelopeArgs {
  const kept: ToolArgs = Object.fromEntries(
    Object.entries(args).filter(([name]) => declared.has(name)),
  );
  return {
    present: Object.hasOwn(args, 'envelope_handle'),
    handle: args.envelope_handle,
    background: args.background === true,
    args: kept,
  };
}

/** Whether `schema` refuses an undeclared key (a create tool's strict arguments). */
function isStrict(schema: z.ZodObject): boolean {
  const catchall = schema._zod.def.catchall;
  return catchall !== undefined && catchall._zod.def.type === 'never';
}

/**
 * A core tool's served schema (spec §5.2): loose, so a key it does not
 * declare reaches the dispatch; an admitted read's with the optional
 * `envelope_handle` declared. A strict schema (a create tool's) stays as it
 * is: it refuses an undeclared key, `envelope_handle` included, itself.
 */
export function envelopeSchemaOf(
  schema: z.ZodObject,
  admitted: boolean,
): z.ZodObject {
  if (isStrict(schema)) return schema;
  const loose = schema.loose();
  return admitted
    ? loose.extend({
        envelope_handle: z
          .string()
          .min(1)
          .optional()
          .describe(ENVELOPE_HANDLE_WORDS),
      })
    : loose;
}

export type { EnvelopeCall, EnvelopeRecord } from './InstanceEnvelopes';

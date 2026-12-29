/**
 * The recording of a call into an open batch or a read envelope: one
 * implementation for every call site — an instance's and a script run's.
 * The owners (`InstanceBatch`, `InstanceEnvelopes`) are the site's: the
 * instance's are its host's, a run's its own. Nothing here keeps state.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { asRecordedCall } from '../../lib/adtHeaders/scope.js';
import type { FailureAnswer } from '../../lib/auth/answerFailure.js';
import type { DestinationSystemContext } from '../../lib/auth/destinationSystemContext.js';
import {
  batchNotRecordableWords,
  batchNotServedWords,
  batchWholeChainWords,
  envelopeNotRecordableWords,
  ServerRefusal,
} from '../../lib/auth/serverRefusal.js';
import { runsBesideBatch } from '../../lib/batch/batchTools.js';
import { eligible, recordedForms } from '../../lib/batch/eligibility.js';
import {
  type EnvelopeCall,
  envelopeTarget,
  recordOf,
} from '../../lib/batch/envelopeTools.js';
import type {
  BatchAnswer,
  InstanceBatch,
  OpenBatch,
} from '../../lib/batch/InstanceBatch.js';
import type {
  Envelope,
  InstanceEnvelopes,
} from '../../lib/batch/InstanceEnvelopes.js';
import {
  batchTarget,
  createRecorder,
  untilSent,
} from '../../lib/batch/recorder.js';
import { isMessageClassType } from '../../lib/compact/compactObjectTypes.js';
import { withSystemKindOf } from '../../lib/connectionFactory.js';
import { isRfcConnection } from '../../lib/connectionKind.js';
import {
  isDebuggerOwnConnectionTool,
  recordableInDebugBatch,
} from '../../lib/debugger/ownConnectionTools.js';
import type {
  HandlerContext,
  HandlerEntry,
  ToolArgs,
} from '../../lib/handlers/interfaces.js';
import {
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../../lib/requestSignal.js';
import {
  type ResolvedSystemContext,
  withDestinationSystemContext,
  withKnownSystemContext,
} from '../../lib/requestSystemResolution.js';
import type { HeldLocks } from '../../lib/state/heldLocks.js';
import type { SessionKey } from '../../lib/state/sessionKeys.js';
import type { EnvelopeRecordedArm } from '../../lib/structuredAnswers/schemas.js';
import { plainToolAnswer, type ToolResultLike } from '../../lib/toolResult.js';
import {
  type CallAnswer,
  type CallSite,
  callHandler,
} from './admitAndExecute.js';

/** What the recording takes of its call site. */
export interface RecordingPorts {
  /** The site's owners, read at each call. */
  batch(): InstanceBatch | undefined;
  envelopes(): InstanceEnvelopes | undefined;
  heldLocks(): HeldLocks;
  /** The key the site's envelopes are opened under. */
  sessionKey(): SessionKey | undefined;
  searchStrategies(): ReturnType<CallSite['handlerParts']['searchStrategies']>;
  /** `fn` with the site's flow marked held on `connection`, when `holds`. */
  inHeldFlow<T>(
    holds: boolean,
    connection: IAbapConnection | undefined,
    fn: () => T,
  ): T;
  statedContextOf(
    connection: IAbapConnection,
  ): DestinationSystemContext | undefined;
  refusalAnswer(error: unknown): FailureAnswer;
  /** Whether `tool` answers a structured result beside its text. */
  structured(tool: string): boolean;
}

export class RecordedCalls {
  constructor(private readonly ports: RecordingPorts) {}

  /** The parts of a call site that record. */
  sites(): Pick<CallSite, 'envelopes' | 'batch'> {
    return {
      envelopes: {
        context: () => this.envelopeContext(),
        reserve: (handle) => this.reserveEnvelope(handle),
        release: (envelope) => this.ports.envelopes()?.release(envelope),
        record: (call) => this.recordIntoEnvelope(call),
      },
      batch: {
        owner: this.ports.batch(),
        openFor: (tool, args) => this.batchOpenFor(tool, args),
        inDebuggerBatch: (tool) => this.inDebuggerBatch(tool),
        record: (call) => this.recordCall(call),
      },
    };
  }

  /**
   * Whether a call of `tool` with `args` meets an open batch: a batch is
   * open and the call is neither a batch tool's nor a long-session tool's —
   * those run beside it, at once, never recorded (`runsBesideBatch`).
   */
  batchOpenFor(tool: string, args?: ToolArgs): boolean {
    const mode = this.ports.batch()?.mode() ?? 'off';
    return mode !== 'off' && !runsBesideBatch(tool, args);
  }

  /** Whether a call of `tool` meets the open debugger batch as a debugger tool. */
  inDebuggerBatch(tool: string): boolean {
    return (
      this.ports.batch()?.mode() === 'debugger' &&
      isDebuggerOwnConnectionTool(tool)
    );
  }

  /**
   * A call in its turn while a batch is open (spec §4.1). Refused — thrown
   * as the server's refusal, answered by the caller — unless the open
   * batch is a communication batch that admits it: a tool that works on a
   * connection of its own (a debugger tool, a background run) or a call
   * that holds no turn is not served; a listed long read given
   * `background: true` is refused `batch_no_background` (without it, it is
   * recorded); a call no entry of the eligibility table
   * admits — read on the arguments the handler receives, over the kind of
   * the instance's connection — is refused `batch_not_recordable`. A refusal
   * takes no number.
   *
   * Admitted, the handler runs on a recorder over the batch connection, in
   * the call's scopes but under the batch's signal, and the call waits until
   * it has recorded everything it sends before an answer, or settled. It
   * answers nothing (`{ content: [] }`) once it recorded; the handler goes on
   * and builds its answer when the batch end settles its parts — the answer of
   * its number. A handler that settled without recording answers its own
   * answer, with no number — or, when its request was of another session
   * kind than the batch holds, the refusal `batch_other_kind` (every batch
   * end sends one envelope). The late-bound target points at the call's
   * connection for its turn.
   */
  async recordCall(call: {
    tool: string;
    call: HandlerEntry['call'];
    context: HandlerContext;
    args: ToolArgs;
    /** A listed long read whose call stated `background: true`. */
    askedBackground: boolean;
    holdsFlow: boolean;
    runsInBackground: boolean;
    system: ResolvedSystemContext | undefined;
    signal: AbortSignal;
  }): Promise<CallAnswer> {
    const owner = this.ports.batch();
    const open = owner?.opened();
    const notServed = () =>
      new ServerRefusal('batch_not_recordable', batchNotServedWords(call.tool));
    if (owner === undefined || open === undefined) throw notServed();
    // The debugger batch records the operations of spec §7's table alone,
    // each at the stop it was opened on — the ABAP stop or the AMDP break;
    // every other call is refused.
    if (owner.mode() === 'debugger') {
      if (
        !recordableInDebugBatch(call.tool, call.args, open.debuggee ?? 'abap')
      )
        throw notServed();
      throwIfRequestAborted(call.signal);
      return this.runRecorded(call, owner, open);
    }
    if (owner.mode() !== 'communication') throw notServed();
    if (
      !call.holdsFlow ||
      call.runsInBackground ||
      isDebuggerOwnConnectionTool(call.tool)
    ) {
      throw notServed();
    }
    if (call.askedBackground) {
      throw new ServerRefusal('batch_no_background');
    }
    const connection = call.context.connection;
    const kind = isRfcConnection(connection) ? 'rfc' : 'http';
    if (!eligible(call.tool, call.args, kind, 'compact').ok) {
      const objectType = call.args.object_type;
      throw new ServerRefusal(
        'batch_not_recordable',
        typeof objectType === 'string' && isMessageClassType(objectType)
          ? batchWholeChainWords(call.tool, objectType)
          : batchNotRecordableWords(
              call.tool,
              recordedForms(call.tool, 'compact'),
            ),
      );
    }
    throwIfRequestAborted(call.signal);
    return this.runRecorded(call, owner, open);
  }

  /**
   * An admitted call recorded: its handler runs on a per-call recorder over
   * `open`'s batch connection, in the call's scopes but under the batch's
   * signal, and the call waits until it has recorded everything it sends
   * before an answer, or settled (`recordCall`). A communication batch's
   * late-bound target points at the call's connection for its turn.
   */
  private async runRecorded(
    call: {
      tool: string;
      call: HandlerEntry['call'];
      context: HandlerContext;
      args: ToolArgs;
      holdsFlow: boolean;
      system: ResolvedSystemContext | undefined;
    },
    owner: InstanceBatch,
    open: OpenBatch,
  ): Promise<CallAnswer> {
    const connection = call.context.connection;
    // The handler's promise, known only once it is started; its number is
    // taken at its first request, possibly before. Boxed: a promise resolved
    // with the handler's promise would adopt it, and a handler that throws
    // would then reject the answer instead of reaching `recordedAnswer`.
    let started: (started: { handler: Promise<ToolResultLike> }) => void =
      () => {};
    const handlerStarted = new Promise<{ handler: Promise<ToolResultLike> }>(
      (resolve) => {
        started = resolve;
      },
    );
    const recorder = createRecorder(
      batchTarget(open.connection, owner),
      (number) => {
        open.recorded.push({
          number,
          parts: () => recorder.parts(),
          // Read by its number: the handler, waiting at its first request,
          // meets its parts now and builds the number's answer.
          resume: () =>
            handlerStarted.then(({ handler }) => {
              recorder.release();
              return this.recordedAnswer(
                number,
                handler,
                owner,
                () => recorder.rawParts(),
                () => recorder.otherKind(),
              );
            }),
        });
      },
      call.tool,
    );
    const recordedContext: HandlerContext = {
      // An envelope reads whole: a 304 inside a multipart answer is not
      // measured (docs/architecture/ARCHITECTURE.md, "Transport Servers").
      ...withoutReadBuffer(call.context),
      // The server's own, whatever the recorded call's context carried.
      ...this.ports.searchStrategies(),
      // The call's connection's kind, as the server declared it for it.
      connection: withSystemKindOf(recorder, connection),
      // The debug sessions are bound to the call's own context, whose
      // connection outlives the batch (`requireDebugger`).
      ...(owner.mode() === 'debugger' ? { recordedFrom: call.context } : {}),
      // Its number is read later: a lock it answers is held only while the
      // SAP session its envelope went out on is still the instance's.
      heldLocks: this.ports.heldLocks().heldIn(() => open.lockSession),
    };
    open.target?.point(connection);
    try {
      let handler: Promise<ToolResultLike>;
      try {
        handler = Promise.resolve(
          this.ports.inHeldFlow(call.holdsFlow, connection, () =>
            runWithRequestSignal(owner.signal(), () =>
              withDestinationSystemContext(
                this.ports.statedContextOf(connection),
                () =>
                  withKnownSystemContext(call.system, () =>
                    asRecordedCall(() =>
                      callHandler(call.call, recordedContext, call.args),
                    ),
                  ),
              ),
            ),
          ),
        );
      } catch (error) {
        handler = Promise.reject(error);
      }
      // It never rejects unhandled: its answer is read by its number, or
      // below when it recorded nothing.
      handler.catch(() => undefined);
      started({ handler });
      await untilSent(handler, recorder);
      // A request of another session kind than the batch holds: refused
      // before it was recorded, whatever the handler made of it. With no
      // part recorded the call has no number; with an earlier part recorded
      // the words name its number, and that number answers the refusal too.
      const otherKind = recorder.otherKind();
      if (otherKind !== undefined) throw otherKind;
      if (recorder.number() !== undefined)
        return {
          content: [],
          ...(!this.ports.structured(call.tool)
            ? {}
            : {
                structuredContent: {
                  answer: { kind: 'batch_recorded', data: {} },
                },
              }),
        };
      // Settled without recording: nothing went into an envelope.
      const result = await handler;
      return plainToolAnswer({ result });
    } finally {
      open.target?.point(undefined);
    }
  }

  /**
   * A call recorded into its envelope (spec §5.2, §5.3), in its turn. The
   * tool is admitted for the core set with these arguments over this
   * connection kind, the call holds the flow, runs in no background and is
   * no debugger tool — else `envelope_not_recordable`, nothing recorded. Its
   * handler runs on a recorder over the envelope, its waits racing the
   * call's own signal; the call answers `{ envelope_handle, number }` once
   * it recorded, its own answer when it settled without recording, the
   * refusal when the envelope refused a part (another session kind, a
   * second node structure).
   */
  async recordIntoEnvelope(call: {
    tool: string;
    call: HandlerEntry['call'];
    context: HandlerContext;
    args: ToolArgs;
    holdsFlow: boolean;
    runsInBackground: boolean;
    system: ResolvedSystemContext | undefined;
    handle: string;
  }): Promise<CallAnswer> {
    const owner = this.ports.envelopes();
    if (owner === undefined) {
      throw new ServerRefusal('envelopes_unavailable');
    }
    const envelope = owner.find(call.handle, this.ports.sessionKey());
    const connection = call.context.connection;
    const kind = isRfcConnection(connection) ? 'rfc' : 'http';
    if (
      !call.holdsFlow ||
      call.runsInBackground ||
      isDebuggerOwnConnectionTool(call.tool) ||
      !eligible(call.tool, call.args, kind, 'core').ok
    ) {
      throw new ServerRefusal(
        'envelope_not_recordable',
        envelopeNotRecordableWords(call.tool),
      );
    }
    const controller = envelope.callSignal();
    let started: (started: { handler: Promise<ToolResultLike> }) => void =
      () => {};
    const handlerStarted = new Promise<{ handler: Promise<ToolResultLike> }>(
      (resolve) => {
        started = resolve;
      },
    );
    const recorder = createRecorder(
      envelopeTarget(envelope, controller.signal, owner.keepRawParts),
      (number) => {
        const recorded: EnvelopeCall = {
          number,
          resume: () =>
            handlerStarted.then(({ handler }) => {
              recorder.release();
              return this.recordedAnswer(
                number,
                handler,
                owner,
                () => recorder.rawParts(),
                () => recorder.otherKind(),
              );
            }),
          letGo: () => controller.abort(),
          refusal: () => recorder.otherKind(),
        };
        recordOf(envelope).calls.push(recorded);
      },
      call.tool,
    );
    const recordedContext: HandlerContext = {
      // An envelope reads whole (docs/architecture/ARCHITECTURE.md, "Transport Servers").
      ...withoutReadBuffer(call.context),
      ...this.ports.searchStrategies(),
      connection: withSystemKindOf(recorder, connection),
    };
    let handler: Promise<ToolResultLike>;
    try {
      handler = Promise.resolve(
        this.ports.inHeldFlow(call.holdsFlow, connection, () =>
          runWithRequestSignal(controller.signal, () =>
            withDestinationSystemContext(
              this.ports.statedContextOf(connection),
              () =>
                withKnownSystemContext(call.system, () =>
                  asRecordedCall(() =>
                    callHandler(call.call, recordedContext, call.args),
                  ),
                ),
            ),
          ),
        ),
      );
    } catch (error) {
      handler = Promise.reject(error);
    }
    handler.catch(() => undefined);
    started({ handler });
    await untilSent(handler, recorder);
    const refused = recorder.otherKind();
    if (refused !== undefined) throw refused;
    const number = recorder.number();
    if (number !== undefined) {
      const data: EnvelopeRecordedArm['data'] = {
        envelope_handle: call.handle,
        number,
      };
      return {
        ...(!this.ports.structured(call.tool)
          ? {}
          : {
              structuredContent: {
                answer: { kind: 'envelope_recorded', data },
              },
            }),
        content: [
          {
            type: 'text',
            text: JSON.stringify(data),
          },
        ],
      };
    }
    // Settled without recording: nothing went into the envelope.
    const result = await handler;
    return plainToolAnswer({ result });
  }

  /**
   * A recorded call's answer under its number, built when the number is
   * first read: the tool's answer its handler, resumed then, built from all
   * its parts, as this wrapper answers a tool — its
   * content, `isError` when it failed; a throw read by the failure reader,
   * else `return_error`. A call a part of which was refused for its session
   * kind (`otherKind`) answers that refusal, whatever its handler built.
   * Never rejects.
   */
  private async recordedAnswer(
    number: number,
    handler: Promise<ToolResultLike>,
    owner: { readonly keepRawParts: boolean },
    rawParts: () => BatchAnswer['raw'],
    otherKind: () => ServerRefusal | undefined,
  ): Promise<BatchAnswer> {
    let answer: Pick<BatchAnswer, 'content' | 'isError' | 'structuredContent'>;
    try {
      const result = await handler;
      const refused = otherKind();
      if (refused !== undefined) throw refused;
      answer = plainToolAnswer({ result });
    } catch (error) {
      answer = this.ports.refusalAnswer(otherKind() ?? error);
    }
    return {
      number,
      ...answer,
      ...(owner.keepRawParts ? { raw: rawParts() } : {}),
    };
  }

  /** An arriving execute's envelope, reserved for it; or its refusal (spec §6.1 step 1). */
  reserveEnvelope(
    handle: unknown,
  ): { envelope: Envelope } | { refused: unknown } {
    const owner = this.ports.envelopes();
    if (owner === undefined) {
      return { refused: new ServerRefusal('envelopes_unavailable') };
    }
    try {
      return {
        envelope: owner.reserve(
          typeof handle === 'string' ? handle : '',
          this.ports.sessionKey(),
        ),
      };
    } catch (error) {
      return { refused: error };
    }
  }

  /**
   * The read envelopes of a call's context: the owner, and the key of the
   * long session the call runs in (spec §6) — the session alone, whatever
   * credential headers the request carries; `undefined` outside a long
   * session. Nothing without an owner.
   */
  envelopeContext(): Pick<HandlerContext, 'envelopes' | 'envelopeKey'> {
    const owner = this.ports.envelopes();
    if (owner === undefined) return {};
    return {
      envelopes: owner,
      envelopeKey: () => this.ports.sessionKey(),
    };
  }
}

/**
 * `context` without its read buffer: a recorded call's connection is an
 * envelope (a batch view), and an envelope reads whole
 * (docs/architecture/ARCHITECTURE.md, "Transport Servers").
 */
function withoutReadBuffer(context: HandlerContext): HandlerContext {
  const { readBuffer: _envelopeReadsWhole, ...rest } = context;
  return rest;
}

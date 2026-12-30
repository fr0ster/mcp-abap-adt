/**
 * One admission-and-execution boundary (spec §6.1): every check that
 * decides whether a tool call runs, and the call itself, in their existing
 * order — the session's tool set, the raw-request refusal, the argument
 * validation, the wrapper, the call's body, the entry's own call. A script
 * run's dispatcher runs it whole with the converted arguments. The model's
 * call runs the same steps: the raw-request seam (`rawRefusal`) and the
 * SDK's validation against the same registered schema in front, then
 * `executeValidated` — step 1 and steps 4–6, the same code — from the tool's
 * registered callback. Every dependency comes from the call site — the instance's, or
 * a run's — never from a module global or the instance itself, so the two
 * paths cannot differ in anything that decides admission.
 */

import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import {
  getParseErrorMessage,
  safeParseAsync,
} from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import type * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import {
  type AbapGitAdmission,
  type AbapGitRestrictionSignal,
  admitAbapGitCall,
  type RawAdmissionContext,
  rawAbapGitRefusal,
} from '../../lib/abapGit/admission.js';
import type { CallEndpoints } from '../../lib/abapGit/endpointSources.js';
import { isAbapGitTool } from '../../lib/abapGit/tools.js';
import type { IAccessChecks } from '../../lib/access/accessChecks.js';
import {
  accessCallOf,
  type CheckedArguments,
} from '../../lib/access/checkedArguments.js';
import { refusalOf } from '../../lib/access/listedAccessChecks.js';
import { readableTablesField } from '../../lib/access/optionalTables.js';
import { lazyPackageReader } from '../../lib/access/packageReader.js';
import { runWithAdtFailureReader } from '../../lib/adtFailureReading.js';
import type { AdtHeaderPort } from '../../lib/adtHeaders/AdtHeaderPairs.js';
import type { FailureAnswer } from '../../lib/auth/answerFailure.js';
import type { DestinationSystemContext } from '../../lib/auth/destinationSystemContext.js';
import type { ReadFailure } from '../../lib/auth/failures.js';
import {
  batchNotServedWords,
  envelopeNotRecordableWords,
  ServerRefusal,
} from '../../lib/auth/serverRefusal.js';
import type { BackgroundRunKind } from '../../lib/backgroundRuns/run.js';
import {
  isBackgroundCall,
  scopesBackgroundByAction,
  withoutBackground,
} from '../../lib/backgroundRuns/tools.js';
import type { BatchAvailability } from '../../lib/batch/availability.js';
import { endsBatch } from '../../lib/batch/batchTools.js';
import {
  type EnvelopeArgs,
  envelopeArgsOf,
  envelopeRefusal,
} from '../../lib/batch/envelopeTools.js';
import { batchRefusal, endWithFailure } from '../../lib/batch/execute.js';
import type { InstanceBatch } from '../../lib/batch/InstanceBatch.js';
import type { Envelope } from '../../lib/batch/InstanceEnvelopes.js';
import { envelopeSentence } from '../../lib/batch/sentence.js';
import { runWithCallTransport } from '../../lib/callTransport.js';
import { capabilityRefusal } from '../../lib/capabilities/capabilityCheck.js';
import type { CapabilityMap } from '../../lib/capabilities/capabilityMap.js';
import type { DebuggerInstance } from '../../lib/debugger/DebuggerInstance.js';
import { isDebuggerOwnConnectionTool } from '../../lib/debugger/ownConnectionTools.js';
import type {
  HandlerEntry,
  SapEnvironment,
  ToolArgs,
} from '../../lib/handlers/interfaces.js';
import type { LeftoverSessions } from '../../lib/leftoverSessions/LeftoverSessions.js';
import { runLongCall } from '../../lib/longCall.js';
import {
  backgroundNotForRunWords,
  isLongRead,
  isLongTool,
  refusesBackground,
} from '../../lib/longTools.js';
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
import { lockNotHeldWords } from '../../lib/state/heldLocks.js';
import type { InstanceState } from '../../lib/state/InstanceState.js';
import type { LongSessionPort } from '../../lib/state/longSession.js';
import { withoutStateHandle } from '../../lib/state/stateHandleArgument.js';
import { declareSystemKind } from '../../lib/systemKind.js';
import { plainToolAnswer, type ToolResultLike } from '../../lib/toolResult.js';
import { return_error } from '../../lib/utils.js';

/** A tool call's answer, as the model's call answers it. */
export type CallAnswer = {
  structuredContent?: NonNullable<ToolResultLike['structuredContent']>;
  content: { type: 'text'; text: string }[];
  isError?: true;
};

/** A tool of the session's set, as the site registered it (step 1). */
export interface SiteTool {
  readonly entry: HandlerEntry;
  /** The selected synchronous output contract, independent of MCP delivery. */
  readonly outputSchema?: z.ZodObject;
  /** The schema the tool is registered with: the authoritative parse (step 3). */
  readonly inputSchema: z.ZodObject;
  /** What the access checks read of its calls; `undefined` without a strategy. */
  readonly checked: CheckedArguments | undefined;
  /**
   * The host's `state_handle` declaration was added to its schema: the
   * argument routes the call and reaches no handler.
   */
  readonly stateHandleDeclared: boolean;
  /**
   * A core tool beside the read envelopes: the keys its own schema
   * declares (`envelope_handle` and `background` are read, every other
   * undeclared key dropped); `undefined` for any other tool.
   */
  readonly envelopeDeclared: ReadonlySet<string> | undefined;
}

/** A call recorded into an envelope (`recordIntoEnvelope`). */
export interface EnvelopeRecording {
  readonly tool: string;
  readonly call: HandlerEntry['call'];
  readonly context: HandlerContext;
  readonly args: ToolArgs;
  readonly holdsFlow: boolean;
  readonly runsInBackground: boolean;
  readonly system: ResolvedSystemContext | undefined;
  readonly handle: string;
}

/** A call in its turn while a batch is open (`recordCall`). */
export interface BatchRecording {
  readonly tool: string;
  readonly call: HandlerEntry['call'];
  readonly context: HandlerContext;
  readonly args: ToolArgs;
  /** A listed long read whose call stated `background: true`. */
  readonly askedBackground: boolean;
  readonly holdsFlow: boolean;
  readonly runsInBackground: boolean;
  readonly system: ResolvedSystemContext | undefined;
  readonly signal: AbortSignal;
}

/**
 * Everything a call depends on, taken explicitly: the instance builds its
 * own (`BaseMcpServer.callSite`), a script run builds the other.
 */
export interface CallSite {
  /** Step 1: the session's tool set, by name. */
  readonly tools: ReadonlyMap<string, SiteTool>;
  /**
   * Step 4's registration: the call registered as active (the instance's,
   * or the run's), refused when shutting down, run with its request signal
   * — joined with `cancel`, the client's cancellation, when one is given.
   */
  track<T>(
    name: string,
    run: (signal: AbortSignal) => Promise<T>,
    cancel?: AbortSignal,
  ): Promise<T | FailureAnswer>;
  /** A failure answered as a tool's: the failure reader, else `return_error`. */
  refusalAnswer(error: unknown): FailureAnswer;
  readonly logger: Logger;
  readonly state: InstanceState;
  /** The host declares `state_handle` on its tools (`stateHandleArgument`). */
  readonly stateHandleDeclared: boolean;
  readonly heldLocks: HeldLocks;
  readonly systemType: SapEnvironment | undefined;
  readonly accessChecks: IAccessChecks | undefined;
  readonly abapGit: {
    readonly restrictions: AbapGitRestrictionSignal;
    rawContext(): RawAdmissionContext;
    servedOn(connection: IAbapConnection): Promise<boolean>;
    endpoints(): CallEndpoints;
  };
  readonly envelopes: {
    context(): Pick<HandlerContext, 'envelopes' | 'envelopeKey'>;
    reserve(handle: unknown): { envelope: Envelope } | { refused: unknown };
    release(envelope: Envelope): void;
    record(call: EnvelopeRecording): Promise<CallAnswer>;
  };
  readonly batch: {
    readonly owner: InstanceBatch | undefined;
    openFor(tool: string, args?: ToolArgs): boolean;
    inDebuggerBatch(tool: string): boolean;
    record(call: BatchRecording): Promise<CallAnswer>;
  };
  readonly background: {
    requested(args: ToolArgs): boolean;
    longReadInBackground(tool: string, args: ToolArgs): boolean;
    /**
     * Where a listed long read runs in the call: `own`, on a connection of
     * its own (`runLongCall`), which frees an instance's main flow; `call`,
     * on the call's connection, as any other call (a script run's session,
     * which has no main flow to free).
     */
    readonly longReadInCall: 'own' | 'call';
    start(
      tool: string,
      kind: BackgroundRunKind,
      call: HandlerEntry['call'],
      context: HandlerContext,
      args: ToolArgs,
      signal: AbortSignal,
    ): Promise<ToolResultLike>;
  };
  /**
   * The long session's admission (spec §1.2), before anything is sent: the
   * answer of a call that may not run where it came — one that creates
   * state outside a long session, one whose handle names no open long
   * session —, `undefined` when it runs. Only a Streamable HTTP instance
   * refuses anything: on stdio, and in a script run, every call is
   * inside its long session.
   */
  sessionAdmission(entry: HandlerEntry, args: ToolArgs): CallAnswer | undefined;
  /** A tool that works on no connection (`connectionless`). */
  runConnectionless(
    call: HandlerEntry['call'],
    args: ToolArgs,
    signal: AbortSignal,
  ): Promise<CallAnswer>;
  /** The connection source and the main flow. */
  readonly connections: {
    get(signal: AbortSignal): Promise<IAbapConnection>;
    /**
     * The connection an access check reads a package on, where it is not the
     * call's: a script's call that is recorded into an envelope opens no
     * session, and only a check that reads opens its key's.
     */
    forCheck?(signal: AbortSignal): Promise<IAbapConnection>;
    enterMainFlow(signal: AbortSignal): Promise<() => void>;
    isStale(connection: IAbapConnection): boolean;
    released(connection: IAbapConnection): void;
    systemBeforeTool(
      connection: IAbapConnection,
      holdsFlow: boolean,
      signal: AbortSignal,
      taken: (connection: IAbapConnection | undefined) => void,
    ): Promise<{
      connection: IAbapConnection;
      system: ResolvedSystemContext | undefined;
    }>;
    batchAvailabilityOf(connection: object): BatchAvailability | undefined;
    adtHeadersOf(connection: object): AdtHeaderPort;
    /**
     * The capability map of the system `connection` reaches, as its logon's
     * discovery built it (`AdtHeaderPairs.capabilities`); every capability
     * `unknown` where none was read. It sends nothing.
     */
    capabilitiesOf(connection: IAbapConnection): Promise<CapabilityMap>;
    onMainConnection<T>(
      signal: AbortSignal,
      send: (connection: IAbapConnection) => Promise<T>,
    ): Promise<T>;
    inHeldFlow<T>(
      holds: boolean,
      connection: IAbapConnection | undefined,
      fn: () => T,
    ): T;
    statedContextOf(
      connection: IAbapConnection,
    ): DestinationSystemContext | undefined;
    readAdtFailure(failed: IAdtError): ReadFailure | undefined;
  };
  /** What a handler's context carries beside its connection. */
  readonly handlerParts: {
    debugger(): DebuggerInstance;
    searchStrategies(): Pick<
      HandlerContext,
      | 'sapAnswerStrategy'
      | 'lineMatchStrategy'
      | 'codeAnalyzer'
      | 'partsPerEnvelope'
      | 'requestsInFlight'
      | 'sqlLineBreak'
      | 'servedTools'
    >;
    readBuffer(): Pick<HandlerContext, 'readBuffer'>;
    readonly longSession: LongSessionPort | undefined;
    readonly sessionFiles: LeftoverSessions | undefined;
    /**
     * The resource port of the call (the instance's store and providers),
     * so a tool may name a library script only where it is listed; absent
     * where the site serves no resources.
     */
    resources?(signal: AbortSignal): HandlerContext['resources'];
  };
}

/** The call's resource port as a context field, where the site serves resources. */
function resourcesOf(
  parts: CallSite['handlerParts'],
  signal: AbortSignal,
): Pick<HandlerContext, 'resources'> {
  const resources = parts.resources?.(signal);
  return resources === undefined ? {} : { resources };
}

/**
 * A refusal of the SDK's own (`InvalidParams`), in the words its tool-call
 * handler answers it: the protocol error's text as a tool error
 * (`McpServer.createToolError`). The parity test pins the words.
 */
function invalidParams(words: string): FailureAnswer {
  return {
    content: [
      { type: 'text', text: `MCP error ${ErrorCode.InvalidParams}: ${words}` },
    ],
    isError: true,
  };
}

/**
 * The call's arguments as a record, when they are one. Checked at run time
 * only because a script run's arguments come from outside the type system.
 */
function argumentsRecord(value: unknown): ToolArgs | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(value));
}

/**
 * Step 2: the abapGit admission's raw steps on the arguments as they came,
 * before any validation (spec §4.4) — for a tool of the site's set; the
 * raw-request seam answers it in front of the SDK's validation.
 */
export function rawRefusal(
  site: CallSite,
  name: string,
  args: ToolArgs,
): FailureAnswer | undefined {
  if (!site.tools.has(name) || !isAbapGitTool(name)) return undefined;
  const refused = rawAbapGitRefusal(
    { tool: name, args },
    site.abapGit.restrictions,
    site.abapGit.rawContext(),
  );
  return refused === undefined ? undefined : site.refusalAnswer(refused);
}

/**
 * Admits a call of `name` on `site` and executes it (spec §6.1, steps 1–6,
 * in their order): the answer the model's call would get.
 */
export async function admitAndExecute(
  site: CallSite,
  name: string,
  rawArgs: unknown,
): Promise<CallAnswer> {
  // 1. The session's tool set: a tool not in it is not offered, in the
  // SDK's words.
  const tool = site.tools.get(name);
  if (tool === undefined) {
    return invalidParams(`Tool ${name} not found`);
  }
  // 2. The raw-request refusal, on the arguments as they came.
  const record = argumentsRecord(rawArgs ?? {});
  if (record !== undefined) {
    const refused = rawRefusal(site, name, record);
    if (refused !== undefined) return refused;
  }
  // 3. The arguments against the registered schema, refused in the SDK's
  // words.
  const parsed = await safeParseAsync(tool.inputSchema, rawArgs ?? {});
  if (!parsed.success) {
    return invalidParams(
      `Input validation error: Invalid arguments for tool ${name}: ${getParseErrorMessage(parsed.error)}`,
    );
  }
  // 4–6.
  return execute(site, name, tool, parsed.data);
}

/**
 * The model's call, from the tool's registered callback: steps 2 and 3 have
 * run in front of it on the same request — the raw-request seam
 * (`rawRefusal`) and the SDK's validation against the same registered
 * schema — so it runs step 1 and steps 4–6 only, with the arguments the SDK
 * parsed. Nothing is awaited before the site's registration (`track`): the
 * call is registered in the tick the SDK hands it over, so neither `idle()`
 * nor the shutdown latch can miss it.
 */
export function executeValidated(
  site: CallSite,
  name: string,
  args: ToolArgs,
  cancel?: AbortSignal,
): Promise<CallAnswer> {
  const tool = site.tools.get(name);
  if (tool === undefined) {
    return Promise.resolve(invalidParams(`Tool ${name} not found`));
  }
  return execute(site, name, tool, args, cancel);
}

/**
 * Step 4, the wrapper: tracked from its entry, with its own request signal
 * (the site's registration). An envelope execute takes its envelope as it
 * arrives (spec §6.1 step 1 of the envelopes): the owner and the session
 * checked before a connection is taken — a refused execute sends nothing,
 * not even a logon —, the envelope reserved in arrival order, and given back
 * when the execution ends before its claim.
 */
function execute(
  site: CallSite,
  name: string,
  tool: SiteTool,
  args: ToolArgs,
  cancel?: AbortSignal,
): Promise<CallAnswer> {
  const declared = tool.stateHandleDeclared;
  return site.track(
    name,
    async (signal): Promise<CallAnswer> => {
      // Outside a long session a call that creates state is refused, and a
      // handle that names none is not run as a call without one (spec §1.2):
      // before anything else, a connection included.
      const outside = site.sessionAdmission(
        tool.entry,
        declared ? withoutStateHandle(args) : args,
      );
      if (outside !== undefined) return outside;
      if (name === 'ExecuteReadEnvelope') {
        const reserved = site.envelopes.reserve(args.envelope_handle);
        if ('refused' in reserved) {
          return site.refusalAnswer(reserved.refused);
        }
        try {
          return await runCall(
            site,
            tool.entry,
            tool.checked,
            declared ? withoutStateHandle(args) : args,
            signal,
          );
        } finally {
          site.envelopes.release(reserved.envelope);
        }
      }
      // A core tool's loose schema keeps every key the call gave:
      // `envelope_handle` and `background` are read, then every key its own
      // schema does not declare is dropped (spec §5.2).
      const envelope =
        tool.envelopeDeclared === undefined
          ? undefined
          : envelopeArgsOf(args, tool.envelopeDeclared);
      const given = envelope?.args ?? args;
      return runCall(
        site,
        tool.entry,
        tool.checked,
        declared ? withoutStateHandle(given) : given,
        signal,
        envelope,
      );
    },
    cancel,
  );
}

/**
 * Whether a call of `tool` works on a connection of its own and takes no
 * place in the instance's main flow: a background run, a listed long read,
 * a debugger tool whose SAP work is on the debugger's own connections. Read
 * only for a handler group's tools, whose handlers are known: a callback a
 * registry registers itself always takes its turn.
 */
function worksOnOwnConnection(
  tool: string,
  args: ToolArgs,
  inBackground: boolean,
): boolean {
  return (
    inBackground ||
    (isLongTool(tool) && isLongRead(tool, args)) ||
    isDebuggerOwnConnectionTool(tool)
  );
}

/**
 * Calls an entry's handler with `context`, in the call's own transport
 * request scope (the failure renderer's transport hint, `callTransport.ts`).
 */
export function callHandler(
  call: HandlerEntry['call'],
  context: HandlerContext,
  args: ToolArgs,
): Promise<ToolResultLike> {
  return runWithCallTransport(args, () => call(context, args));
}

/** Step 5, the call's body; step 6, the entry's own call, inside it. */
async function runCall(
  site: CallSite,
  entry: HandlerEntry,
  checked: CheckedArguments | undefined,
  args: ToolArgs,
  signal: AbortSignal,
  envelope?: EnvelopeArgs,
): Promise<CallAnswer> {
  // A call that names an envelope (spec §5.2): refused unless an
  // envelope admits the tool, and refused for an envelope not of
  // this session — before anything else, a connection included.
  if (envelope?.present === true) {
    const name = entry.toolDefinition.name;
    if (envelopeSentence(name) === undefined) {
      return site.refusalAnswer(
        new ServerRefusal(
          'envelope_not_recordable',
          envelopeNotRecordableWords(name),
        ),
      );
    }
    const refused = envelopeRefusal(
      site.envelopes.context(),
      typeof envelope.handle === 'string' ? envelope.handle : '',
    );
    if (refused !== undefined) return site.refusalAnswer(refused);
    if (envelope.background) {
      return site.refusalAnswer(new ServerRefusal('batch_no_background'));
    }
  }
  const recordInto =
    envelope?.present === true && typeof envelope.handle === 'string'
      ? envelope.handle
      : undefined;
  // A tool that works on no connection (the leftover-session
  // tools): called without one being built or connected first.
  if (
    entry.connectionless === true ||
    (typeof entry.connectionless === 'function' && entry.connectionless(args))
  ) {
    // While a batch is open such a tool is not served: it is
    // neither a batch tool nor recordable.
    if (site.batch.openFor(entry.toolDefinition.name, args)) {
      return site.refusalAnswer(
        new ServerRefusal(
          'batch_not_recordable',
          batchNotServedWords(entry.toolDefinition.name),
        ),
      );
    }
    return site.runConnectionless(entry.call, args, signal);
  }
  const batch = site.batch.owner;
  let inUse: IAbapConnection | undefined;
  let leaveFlow: (() => void) | undefined;
  // The batch an end call (`HandlerBatch` end, `DebugBatchEnd`) ends: the one
  // of its kind open when it came.
  const endingKind = endsBatch(entry.toolDefinition.name, args);
  const ending = endingKind !== undefined ? batch?.opened() : undefined;
  // An end with nothing to end is refused before a connection is
  // taken (spec §5.2 step 1).
  const nothingToEnd =
    endingKind !== undefined ? batchRefusal(batch, endingKind) : undefined;
  if (nothingToEnd !== undefined) {
    return site.refusalAnswer(nothingToEnd);
  }
  // A call under a lock handle this instance does not hold is
  // refused before a connection is taken: nothing is sent, no
  // logon either — an unknown handle and another instance's alike.
  const lockHandle = entry.heldLockOf?.(args);
  if (lockHandle !== undefined && !site.heldLocks.holds(lockHandle)) {
    return return_error(new Error(lockNotHeldWords(site.heldLocks)));
  }
  // A listed long tool's run mode (HandlerRead's run parts) is read
  // in the call: a `background` on it is refused, nothing sent.
  const longTool = isLongTool(entry.toolDefinition.name);
  const longRead = longTool && isLongRead(entry.toolDefinition.name, args);
  // A run tool's call: a group that serves a long read beside a run decides
  // by its action (`isBackgroundCall`), and a call of its other actions
  // keeps its `background` for the action's own refusal (§12.3).
  const runCall = isBackgroundCall(entry.toolDefinition.name, args);
  const byAction = scopesBackgroundByAction(entry.toolDefinition.name);
  if (
    longTool &&
    !longRead &&
    !byAction &&
    refusesBackground(entry.toolDefinition.name, args)
  ) {
    return return_error(
      new Error(backgroundNotForRunWords(entry.toolDefinition.name, args)),
    );
  }
  try {
    // A run tool's `background` is the wrapper's: read, refused
    // when it is not a boolean or when the host gave no strategy —
    // before any connection — and never handed to the handler. A
    // listed long read's is too: `false` by default (in the call),
    // and in the call when the host gave no strategy or a batch is open.
    // A call recorded into an envelope never runs in the
    // background: it is recorded, in the main flow.
    const runsInBackground =
      recordInto !== undefined
        ? false
        : runCall
          ? site.background.requested(args)
          : longRead &&
            site.background.longReadInBackground(
              entry.toolDefinition.name,
              args,
            );
    const handlerArgs = (byAction ? runCall || longRead : runCall || longTool)
      ? withoutBackground(args)
      : args;
    // The call's connection and its turn, taken once: by the access
    // checks' package reader when it reads first, else here.
    const acquire = async () => {
      // The connection from the site's source, with the call's signal
      // (the session's end).
      let connection = await site.connections.get(signal);
      inUse = connection;
      // One instance, one connection, one main flow: a call that works
      // on the instance's connection waits until the call before it
      // settled, whatever the client sends at once. Entered after the
      // connection is ready, so concurrent callers still share one
      // connect(). A background run and a listed long read work
      // on a connection of their own and take no place in it; so do the
      // debugger tools whose SAP work is on the debugger's own
      // connections — their sends on this one (`onMainConnection`)
      // still take their turn.
      // While a batch is open every call but a batch tool's takes its
      // turn: a recorded call is recorded in call order, a refused one
      // is refused there — a long read in batch mode gets no
      // connection of its own. The debugger batch is the debugger
      // tools': they keep working outside the flow, their numbers
      // in record order (spec §7).
      const ownConnection =
        recordInto === undefined &&
        (!site.batch.openFor(entry.toolDefinition.name, args) ||
          site.batch.inDebuggerBatch(entry.toolDefinition.name)) &&
        worksOnOwnConnection(entry.toolDefinition.name, args, runsInBackground);
      if (!ownConnection) {
        leaveFlow = await site.connections.enterMainFlow(signal);
        // The connection this call took before it waited may be one
        // whose session SAP already lost while the call ahead ran. It
        // is given back and the instance's connection taken again —
        // inside the flow, before the tool runs — so a queued batch
        // does not fail on the one lost session.
        if (site.connections.isStale(connection)) {
          inUse = undefined;
          site.connections.released(connection);
          connection = await site.connections.get(signal);
          inUse = connection;
        }
      }
      // The connection's system information, asked before the tool
      // runs when it has none; its failure is this call's answer, and
      // the tool never runs twice.
      const before = await site.connections.systemBeforeTool(
        connection,
        leaveFlow !== undefined,
        signal,
        (taken) => {
          inUse = taken;
        },
      );
      connection = before.connection;
      const system = before.system;
      // The call's destination's port, whichever connection
      // its reads go on (a long read's own one included).
      const batchAvailability =
        site.connections.batchAvailabilityOf(connection);
      // The variant of the call's ADT client: the kind this server
      // states, for a connection the factory did not build.
      declareSystemKind(connection, site.systemType);
      return { connection, system, batchAvailability };
    };
    let taken: ReturnType<typeof acquire> | undefined;
    const take = () => {
      taken ??= acquire();
      return taken;
    };
    // An abapGit call's one admission point (spec §4.3–§4.5,
    // §5.1), whether or not access checks are configured: its raw
    // steps again, then availability (decided here only: the
    // tools are always listed), the R1 pre-read, the package
    // check, the run-log pairing and the endpoint binding —
    // before foreground or background dispatch. A refused call
    // sends nothing but what admission read.
    const abapGitTool = isAbapGitTool(entry.toolDefinition.name);
    let abapGitAdmission: AbapGitAdmission | undefined;
    if (abapGitTool) {
      const verdict = await admitAbapGitCall(
        { tool: entry.toolDefinition.name, args },
        site.abapGit.restrictions,
        {
          ...site.abapGit.rawContext(),
          connection: async () => (await take()).connection,
          served: (connection) => site.abapGit.servedOn(connection),
          endpoints: () => site.abapGit.endpoints(),
          accessChecks: site.accessChecks,
          packageReader: () =>
            lazyPackageReader(
              async () => (await take()).connection,
              site.logger,
              signal,
            ),
          logger: site.logger,
        },
      );
      if ('refused' in verdict) {
        return site.refusalAnswer(verdict.refused);
      }
      abapGitAdmission = verdict.admitted;
    }
    // The access checks (spec §3.2): once, before the call takes
    // its connection; a refused call takes none, sends nothing and
    // takes no batch number. A strategy that reads takes the call's
    // connection through the reader, and the call goes on with it.
    // An abapGit call was checked by its admission.
    const accessCall =
      site.accessChecks === undefined || checked === undefined || abapGitTool
        ? undefined
        : accessCallOf(entry.toolDefinition.name, checked, args);
    if (site.accessChecks !== undefined && accessCall !== undefined) {
      const verdict = await site.accessChecks.check(
        accessCall,
        lazyPackageReader(
          async () => {
            const reading = await site.connections.forCheck?.(signal);
            if (reading === undefined) return (await take()).connection;
            declareSystemKind(reading, site.systemType);
            return reading;
          },
          site.logger,
          signal,
        ),
      );
      if (!verdict.allowed) {
        return site.refusalAnswer(refusalOf(verdict));
      }
    }
    const { connection, system, batchAvailability } = await take();
    // What the call needs of the system (spec, part 5): read against the
    // capability map its logon's discovery built — no request — and
    // refused here when a need is not served, before any handler, batch,
    // envelope or background run: nothing is sent. An unknown need goes on.
    const capabilities = await site.connections.capabilitiesOf(connection);
    const notServed = capabilityRefusal(
      entry.toolDefinition.name,
      args,
      capabilities,
    );
    if (notServed !== undefined) throw notServed;
    const parts = site.handlerParts;
    // The optional tables the access checks let this call read
    // (`OPTIONAL_TABLES`): asked as a fixed table is, when the tool asks, never refusing.
    const readable = readableTablesField(
      entry.toolDefinition.name,
      site.accessChecks,
      () => lazyPackageReader(async () => connection, site.logger, signal),
    );
    const context: HandlerContext = {
      ...readable,
      connection,
      logger: site.logger,
      adtHeaders: site.connections.adtHeadersOf(connection),
      capabilities,
      state: site.state,
      stateHandleDeclared: site.stateHandleDeclared,
      debugger: () => parts.debugger(),
      onMainConnection: (send) =>
        site.connections.onMainConnection(signal, send),
      ...(batch !== undefined ? { batch } : {}),
      ...site.envelopes.context(),
      ...(batchAvailability !== undefined ? { batchAvailability } : {}),
      ...parts.searchStrategies(),
      heldLocks: site.heldLocks,
      ...parts.readBuffer(),
      ...(abapGitAdmission !== undefined ? { abapGitAdmission } : {}),
      ...(parts.longSession !== undefined
        ? { longSession: parts.longSession }
        : {}),
      ...(site.systemType !== undefined ? { systemType: site.systemType } : {}),
      ...(parts.sessionFiles !== undefined
        ? { sessionFiles: parts.sessionFiles }
        : {}),
      ...resourcesOf(parts, signal),
    };

    // NOTE: Always await the handler result to ensure we get the resolved
    // value for normalization.
    // Every branch runs inside withKnownSystemContext: the
    // responsible/master system are what the system names
    // (src/lib/requestSystemResolution.ts), over anything stated.
    // The destination's own .env enters the scope first, below the
    // request's headers; it stands only where an on-premise system
    // has no systeminformation.
    // The whole call runs in the request signal scope, and
    // a call whose signal aborted before its tool starts — after
    // the connection is ready, after the system lookup — never
    // reaches the tool.
    const holdsFlow = leaveFlow !== undefined;
    const resolved = <T>(fn: () => Promise<T>) =>
      site.connections.inHeldFlow(holdsFlow, context.connection, () =>
        runWithRequestSignal(signal, () =>
          withDestinationSystemContext(
            site.connections.statedContextOf(context.connection),
            () =>
              // Asked before the tool (`systemBeforeTool`):
              // nothing is sent here.
              withKnownSystemContext(system, () => {
                throwIfRequestAborted(signal);
                // The call's own transport request, for the
                // failure renderer's transport hint.
                return runWithCallTransport(args, fn);
              }),
          ),
        ),
      );
    // An envelope (read inside the call's turn): the call is
    // recorded into it, before any open batch is looked at.
    if (recordInto !== undefined) {
      return await site.envelopes.record({
        tool: entry.toolDefinition.name,
        call: entry.call,
        context,
        args: handlerArgs,
        holdsFlow,
        runsInBackground,
        system,
        handle: recordInto,
      });
    }
    // Batch mode (read inside the call's turn): an eligible call is
    // recorded, every other refused — before any handler is chosen.
    if (site.batch.openFor(entry.toolDefinition.name, args)) {
      return await site.batch.record({
        tool: entry.toolDefinition.name,
        call: entry.call,
        context,
        args: handlerArgs,
        askedBackground: longRead && args.background === true,
        holdsFlow,
        runsInBackground,
        system,
        signal,
      });
    }
    let handlerPromise: Promise<ToolResultLike>;
    if (runsInBackground) {
      // A background run — a code run, or a listed long read — on
      // its one connection of its own (the read's handler runs on
      // it directly, no `runLongCall`), answered at once with its
      // handle; its answer goes to the strategy.
      handlerPromise = resolved(() =>
        site.background.start(
          entry.toolDefinition.name,
          longRead ? 'read' : 'code',
          entry.call,
          context,
          handlerArgs,
          signal,
        ),
      );
    } else if (longRead && site.background.longReadInCall === 'own') {
      // A listed long tool in the call: a read on a connection of
      // its own, logged off after the answer.
      handlerPromise = resolved(() =>
        runLongCall({
          name: entry.toolDefinition.name,
          connection,
          logger: site.logger,
          run: (own) =>
            callHandler(
              entry.call,
              { ...context, connection: own },
              handlerArgs,
            ),
        }),
      );
    } else {
      // On the instance's connection, a handler's failure is read
      // by the site first (`readAdtFailure`).
      handlerPromise = resolved(() =>
        holdsFlow
          ? runWithAdtFailureReader(
              (failed) => site.connections.readAdtFailure(failed),
              () => entry.call(context, handlerArgs),
            )
          : entry.call(context, handlerArgs),
      );
    }

    const result = await handlerPromise;

    // Shared with BaseHandlerGroup so the two registration paths
    // cannot drift apart.
    const answer = plainToolAnswer({ result });

    // A failed tool returns an isError result — it does not throw.
    // Throwing would make the SDK re-wrap the text with "MCP error -32603: ".
    if (answer.isError) {
      // the batch end answering its own error: every number of its
      // batch answers the same (spec §5.3).
      if (batch !== undefined && ending !== undefined) {
        endWithFailure(batch, answer, ending);
      }
    }

    return answer;
  } catch (error) {
    // The failure reader first: a chain failure or the
    // server's own refusal is answered as the failure answer, its diagnostics on
    // stderr only.
    // The reader may be an override or a host's: guarded, so its
    // own throw answers fixed words, never itself.
    // An uncaught throw (connection setup, handler, transport) becomes a
    // structured result. return_error extracts the ADT response body,
    // which the SDK's own error.message would discard.
    const failed = site.refusalAnswer(error);
    // the batch end failing before `execute()` — taking the connection,
    // the system lookup — ends batch mode with no map: every number
    // answers this failure, as the call answers it; nothing is
    // sent. Failing after (its own error thrown: a credential
    // refusal, `batch_parts_mismatch`, `batch_unsplit`), its batch
    // has already ended with no map, and its numbers answer this
    // same answer. A batch begun since is not this call's to end.
    if (batch !== undefined && ending !== undefined) {
      endWithFailure(batch, failed, ending);
    }
    return failed;
  } finally {
    if (inUse !== undefined) site.connections.released(inUse);
    leaveFlow?.();
  }
}

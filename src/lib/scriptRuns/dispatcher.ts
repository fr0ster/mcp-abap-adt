/**
 * A script run's detached execution context (spec §5.3) and its dispatcher
 * (spec §6): built at the run's start from a snapshot the starting call
 * took of its instance (`ScriptRunSnapshot`), owned by the run, referencing
 * nothing of the instance afterwards — an HTTP instance's eviction leaves it
 * whole.
 *
 * - **its call site**, built here from scratch — never a copy of the
 *   instance's — for the one admission-and-execution function
 *   (`admitAndExecute`, spec §6.1): the session's tools as registered, the
 *   access checks, the abapGit restrictions, the system type, the search
 *   strategies, the logger; the starting call's request context, system
 *   context and stated context; an `InstanceState` with `NO_IDLE_BOUND` and
 *   the run's own `HeldLocks` (`routedByStateHandle: false`); no envelope,
 *   no batch, no background run — those steps run and find nothing open;
 * - **its connection**: the run's main connection, opened from the starting
 *   session's settings (`openConnection`, under `runAsOwner(run)`), checked
 *   for the system kind on every take as an instance's (`system_type_required`,
 *   `admitOnKind`), replaced as an instance's is when SAP ended its session
 *   (the locks held in it then gone); every call registered with the run
 *   (`registerActiveTool`, under the run) and run as the run's
 *   (`runAsOwner`), so a connection a handler opens is the run's;
 * - **the dispatcher**: the run's exclusions only (spec §6.2) — a tool whose
 *   entry is not script-eligible, a `state_handle` or `background` argument
 *   — then the shared function, with the converted arguments as they came.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import {
  admitAndExecute,
  type CallAnswer,
  type CallSite,
  type SiteTool,
} from '../../embeddable/admission/admitAndExecute';
import type {
  AbapGitRestrictionSignal,
  RawAdmissionContext,
} from '../abapGit/admission';
import type { CallEndpoints } from '../abapGit/endpointSources';
import type { IAccessChecks } from '../access/accessChecks';
import { registerActiveTool, shutdownRefusalAnswer } from '../activeTools';
import type { AdtHeaderPort } from '../adtHeaders/AdtHeaderPairs';
import { answerRead, type FailureAnswer } from '../auth/answerFailure';
import type { DestinationSystemContext } from '../auth/destinationSystemContext';
import { type ReadFailure, readGuarded } from '../auth/failures';
import { ServerRefusal } from '../auth/serverRefusal';
import type { BatchAvailability } from '../batch/availability';
import { admitOnKind } from '../connectionFactory';
import type { HandlerContext, SapEnvironment } from '../handlers/interfaces';
import type { JsonValue } from '../json';
import { endConnection, isEnded, runAsOwner } from '../ownedConnections';
import {
  type getRequestContext,
  runWithRequestContext,
} from '../requestContext';
import { throwIfRequestAborted } from '../requestSignal';
import type { ResolvedSystemContext } from '../requestSystemResolution';
import { HeldLocks, type LockSession } from '../state/heldLocks';
import { InstanceState } from '../state/InstanceState';
import { NO_IDLE_BOUND } from '../state/idleBound';
import { statedSystemKind } from '../systemKind';
import { return_error } from '../utils';
import { scriptEligible } from './eligibility';
import { type MappedTool, scriptedDispatch } from './front';
import { sameSapUser } from './identity';
import type { RunContext } from './run';
import type { ScriptedRun } from './start';

/**
 * What a script run takes of the instance whose call starts it, at that
 * call: values fixed at the server's start (the admission snapshot, spec
 * §5.3) and the starting call's own context. Built by the instance
 * (`BaseMcpServer.scriptRunSource`); nothing in it is the instance's state.
 */
export interface ScriptRunSnapshot {
  /** The session's tools as registered (spec §6.1 step 1). */
  readonly tools: ReadonlyMap<string, SiteTool>;
  readonly logger: Logger;
  readonly systemType: SapEnvironment | undefined;
  readonly accessChecks: IAccessChecks | undefined;
  readonly abapGit: {
    readonly restrictions: AbapGitRestrictionSignal;
    readonly rawContext: RawAdmissionContext;
    /** The starting call's approved endpoints. */
    readonly endpoints: CallEndpoints;
    servedOn(connection: IAbapConnection): Promise<boolean>;
  };
  readonly searchStrategies: Pick<
    HandlerContext,
    | 'sapAnswerStrategy'
    | 'lineMatchStrategy'
    | 'codeAnalyzer'
    | 'partsPerEnvelope'
    | 'requestsInFlight'
  >;
  /** The starting call's system parameters (responsible, master system). */
  readonly system: ResolvedSystemContext | undefined;
  /** What the starting session's connection enters as stated. */
  readonly statedContext: DestinationSystemContext | undefined;
  /** The starting call's request context (its headers: responsible, language). */
  readonly requestContext: ReturnType<typeof getRequestContext>;
  readonly adtHeaders: AdtHeaderPort;
  readonly batchAvailability: BatchAvailability | undefined;
  /** The server's failure reader. */
  readFailure(thrown: unknown): ReadFailure | undefined;
  /** A connection of its own from the starting session's settings (`openFreshConnection`). */
  openConnection(): Promise<IAbapConnection>;
  /** The SAP user the starting session's connection authenticates as. */
  readonly expectedUser: string;
  /** The SAP user a connection authenticates as (`sapUserOf`). */
  sapUserOf(connection: IAbapConnection): Promise<string | undefined>;
}

/** The words of a tool a script may not call (spec §6.2). */
export function scriptExcludedWords(tool: string): string {
  return `${tool} cannot be called from a script: it is bound to a session, a batch, an envelope, the debugger, the background runs or the script runs, which a script does not reach; nothing was sent`;
}

/** The words of an argument a script's call may not give (spec §6.2). */
export function scriptArgumentWords(argument: string): string {
  return `${argument} cannot be given in a script's call: the call runs in the script's own run, in the call; nothing was sent`;
}

/** The words of the debugger asked from a script's call. */
export const DEBUGGER_NOT_IN_SCRIPT_WORDS =
  "a script's call does not reach the debugger";

/** The arguments a script's call may not give: routed or deferred by the session. */
export const REFUSED_ARGUMENTS = ['state_handle', 'background'] as const;

/**
 * The run's held locks: once the run let them go, a handler still running
 * holds nothing new (spec §11, state cleanup).
 */
export class RunHeldLocks extends HeldLocks {
  private closed = false;

  close(): void {
    this.closed = true;
  }

  override hold(handle: string, session?: LockSession): void {
    if (this.closed) return;
    super.hold(handle, session);
  }
}

/** Whether SAP already ended `connection`'s session (as the instance reads it). */
export function spent(connection: IAbapConnection): boolean {
  if (isEnded(connection)) return true;
  try {
    return connection.isConnected?.() === false;
  } catch {
    return false;
  }
}

/** A script's call refused by the dispatcher, answered as a tool's failure. */
export function refused(words: string): FailureAnswer {
  return return_error(new Error(words));
}

/**
 * One tool call of a script (spec §6): the run's exclusions, then the shared
 * admission-and-execution function with the arguments as the child sent
 * them.
 */
export function dispatchScriptCall(
  site: CallSite,
  name: string,
  args: JsonValue,
): Promise<CallAnswer> {
  const tool = site.tools.get(name);
  if (tool !== undefined && !scriptEligible(tool.entry)) {
    return Promise.resolve(refused(scriptExcludedWords(name)));
  }
  // The arguments came from the child: read as data.
  if (typeof args === 'object' && args !== null && !Array.isArray(args)) {
    for (const argument of REFUSED_ARGUMENTS) {
      if (Object.hasOwn(args, argument)) {
        return Promise.resolve(refused(scriptArgumentWords(argument)));
      }
    }
  }
  // A listed long tool runs in the call: the run's site answers
  // `longReadInBackground` false, so a long read runs in the call with its
  // arguments as they came, and a run mode (HandlerGet's UNIT_TEST,
  // CDS_UNIT_TEST, activation_status, activation_results, draft) is served
  // as the model's same call is — a `background` stated here would refuse
  // it. Nothing is added to the arguments: the schema is the one the
  // session registered, untouched (zod 4 refuses `.omit()` on a schema with
  // an object-level rule — measured on E19: GetWhereUsed,
  // GetPackageContents).
  return admitAndExecute(site, name, args);
}

/** A run's state: its own held locks and an `InstanceState` with no idle bound. */
export interface RunState {
  readonly heldLocks: RunHeldLocks;
  readonly state: InstanceState;
  /** The held locks closed to a late handler, the state let go. */
  dispose(): Promise<void>;
}

/** Builds a run's state (spec §5.3, §4.1): one for every run context. */
export function runState(): RunState {
  const heldLocks = new RunHeldLocks({ routedByStateHandle: false });
  const state = new InstanceState({ idleMinutes: NO_IDLE_BOUND });
  state.attach(heldLocks);
  return {
    heldLocks,
    state,
    dispose: async () => {
      heldLocks.close();
      try {
        await state.dispose();
      } finally {
        state.letGo();
      }
    },
  };
}

/** A run's main connection: opened at its start, taken for every call. */
export interface RunMainConnection {
  /** Opens the run's main connection (spec §5.2 step 3). */
  connect(): Promise<IAbapConnection>;
  /**
   * The main connection for a call: replaced when SAP ended its session
   * (the locks held in it gone), the system kind checked on every take.
   */
  take(signal: AbortSignal): Promise<IAbapConnection>;
}

/**
 * The run's main connection, taken as an instance's is (`getConnection`,
 * spec §5.6) — one implementation for every run context. `kindRequired`
 * (the server's) refuses `system_type_required` before anything is opened
 * when no kind is stated; without it (the exporter's) no kind stated is no
 * check here — the wrapped entry decides, as for a model's call.
 */
export function runMainConnection(options: {
  readonly open: () => Promise<IAbapConnection>;
  readonly heldLocks: HeldLocks;
  readonly systemType: SapEnvironment | undefined;
  readonly kindRequired: boolean;
}): RunMainConnection {
  const { open, heldLocks } = options;
  let main: IAbapConnection | undefined;
  return {
    connect: async () => {
      main = await open();
      return main;
    },
    take: async (signal) => {
      const kind = statedSystemKind(options.systemType);
      if (options.kindRequired && kind === undefined) {
        throw new ServerRefusal('system_type_required');
      }
      throwIfRequestAborted(signal);
      let current = main;
      if (current === undefined || spent(current)) {
        if (current !== undefined) {
          // Its session ended in SAP: the locks held in it went with it.
          heldLocks.mainSessionEnded();
          void endConnection(current);
        }
        current = await open();
        main = current;
      }
      const conflict = admitOnKind(current, kind);
      if (conflict !== undefined) throw conflict;
      return current;
    },
  };
}

/**
 * One call of a run, registered with the run (`registerActiveTool`, the run
 * its key) — not with an instance: an instance's close or eviction does not
 * reach it; the run's latch and the process's do, and `outer` (the script
 * call's signal: a stop) aborts it. Runs as the run's (`runAsOwner`),
 * inside `scope`. Answered in the shutdown's words once the run or the
 * process is latched.
 */
export function trackRunCall<T>(
  run: object,
  name: string,
  outer: AbortSignal | undefined,
  scope: <R>(fn: () => R) => R,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T | FailureAnswer> {
  const controller = new AbortController();
  const unregister = registerActiveTool(controller, { instance: run, name });
  if (unregister === undefined) {
    return Promise.resolve(shutdownRefusalAnswer());
  }
  const abort = () => controller.abort();
  if (outer?.aborted === true) abort();
  outer?.addEventListener('abort', abort, { once: true });
  const call = runAsOwner(run, () => scope(() => work(controller.signal)));
  void call
    .finally(() => {
      outer?.removeEventListener('abort', abort);
      controller.abort();
      unregister();
    })
    .catch(() => undefined);
  return call;
}

/** A run's detached context: its call site and what its run does with it. */
export interface DetachedRun {
  readonly site: CallSite;
  readonly context: RunContext;
}

/**
 * The strategy part of a run on a server given an exporter's registry
 * (spec §4.3): the run's capture and the session's tools as a map (§4.0).
 */
export interface DetachedFront {
  readonly scripted: ScriptedRun;
  readonly map: ReadonlyMap<string, MappedTool>;
}

/**
 * Builds the run's detached context (see the file header) from `snapshot`,
 * for `run` — the run's key: its connections' owner, its calls' instance.
 * With `front` (a server given an exporter's registry, spec §4.3), every
 * call meets the shared front first (`scriptedDispatch`: the embedder's
 * tools, the map — an unknown name `not a tool of this channel` —, the
 * exclusions, the strategy, the abort check); without it, 26.2.0's
 * dispatch.
 */
export function detachedContext(
  snapshot: ScriptRunSnapshot,
  run: object,
  front?: DetachedFront | undefined,
): DetachedRun {
  const { heldLocks, state, dispose } = runState();
  /** The signal of the script's call in flight: a stop aborts it. */
  let callSignal: AbortSignal | undefined;
  const main = runMainConnection({
    open: () => runAsOwner(run, () => snapshot.openConnection()),
    heldLocks,
    systemType: snapshot.systemType,
    kindRequired: true,
  });
  const take = main.take;
  const refusalAnswer = (error: unknown): FailureAnswer => {
    const read = readGuarded((thrown) => snapshot.readFailure(thrown), error);
    return read !== undefined ? answerRead(read) : return_error(error);
  };
  const site: CallSite = {
    tools: snapshot.tools,
    track: <T>(name: string, work: (signal: AbortSignal) => Promise<T>) => {
      const requestContext = snapshot.requestContext;
      return trackRunCall(
        run,
        name,
        callSignal,
        (fn) =>
          requestContext === undefined
            ? fn()
            : runWithRequestContext(requestContext, fn),
        work,
      );
    },
    refusalAnswer,
    logger: snapshot.logger,
    state,
    heldLocks,
    systemType: snapshot.systemType,
    accessChecks: snapshot.accessChecks,
    abapGit: {
      restrictions: snapshot.abapGit.restrictions,
      rawContext: () => snapshot.abapGit.rawContext,
      servedOn: (connection) => snapshot.abapGit.servedOn(connection),
      endpoints: () => snapshot.abapGit.endpoints,
    },
    envelopes: {
      context: () => ({}),
      reserve: () => ({ refused: new ServerRefusal('envelopes_unavailable') }),
      release: () => undefined,
      record: () => Promise.reject(new ServerRefusal('envelopes_unavailable')),
    },
    batch: {
      owner: undefined,
      openFor: () => false,
      inDebuggerBatch: () => false,
      record: () => Promise.reject(new ServerRefusal('batch_mode_unavailable')),
    },
    background: {
      // A script's `background` is refused before admission: every call
      // runs in the call.
      requested: () => false,
      longReadInBackground: () => false,
      start: () =>
        Promise.reject(new ServerRefusal('background_runs_unavailable')),
    },
    runConnectionless: () =>
      Promise.resolve(refused(scriptExcludedWords('a connectionless tool'))),
    // The run's connection source, pinned in `connectionAcquisition.test.ts`:
    // `get` checks the system kind on every take, as `getConnection` does.
    connections: {
      get: (signal) => take(signal),
      // One call at a time per run (spec §3.4): its main flow is its order.
      enterMainFlow: () => Promise.resolve(() => undefined),
      isStale: (connection) => spent(connection),
      released: () => undefined,
      systemBeforeTool: (connection) =>
        Promise.resolve({ connection, system: snapshot.system }),
      batchAvailabilityOf: () => snapshot.batchAvailability,
      adtHeadersOf: () => snapshot.adtHeaders,
      onMainConnection: async <T>(
        signal: AbortSignal,
        send: (connection: IAbapConnection) => Promise<T>,
      ) => send(await take(signal)),
      inHeldFlow: <T>(
        _holds: boolean,
        _connection: IAbapConnection | undefined,
        fn: () => T,
      ) => fn(),
      statedContextOf: () => snapshot.statedContext,
      readAdtFailure: () => undefined,
    },
    handlerParts: {
      debugger: () => {
        throw new Error(DEBUGGER_NOT_IN_SCRIPT_WORDS);
      },
      searchStrategies: () => snapshot.searchStrategies,
      readBuffer: () => ({}),
      longSession: undefined,
      sessionFiles: undefined,
    },
  };
  const context: RunContext = {
    connect: () => main.connect(),
    sameUser: async (connection) =>
      sameSapUser(snapshot.expectedUser, await snapshot.sapUserOf(connection)),
    dispatch: async (name, args, signal) => {
      callSignal = signal;
      try {
        if (front === undefined) {
          return await dispatchScriptCall(site, name, args);
        }
        return await scriptedDispatch(
          front.scripted,
          front.map,
          name,
          args,
          signal,
          () => dispatchScriptCall(site, name, args),
          { notOfferedWords: true },
        ).catch((thrown: unknown) => refusalAnswer(thrown));
      } finally {
        callSignal = undefined;
      }
    },
    dispose,
  };
  return { site, context };
}

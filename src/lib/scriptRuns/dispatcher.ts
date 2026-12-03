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
import { schemaWithoutBackground } from '../backgroundRuns/tools';
import type { BatchAvailability } from '../batch/availability';
import { admitOnKind } from '../connectionFactory';
import type { HandlerContext, SapEnvironment } from '../handlers/interfaces';
import type { JsonValue } from '../json';
import { isLongTool } from '../longTools';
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
import { sameSapUser } from './identity';
import type { RunContext } from './run';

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
const REFUSED_ARGUMENTS = ['state_handle', 'background'] as const;

/**
 * The run's held locks: once the run let them go, a handler still running
 * holds nothing new (spec §11, state cleanup).
 */
class RunHeldLocks extends HeldLocks {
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
function spent(connection: IAbapConnection): boolean {
  if (isEnded(connection)) return true;
  try {
    return connection.isConnected?.() === false;
  } catch {
    return false;
  }
}

/**
 * The session's tools as a script's call parses them: a listed long tool
 * runs in the call, so its schema is the one without `background`.
 */
function scriptTools(
  tools: ReadonlyMap<string, SiteTool>,
): ReadonlyMap<string, SiteTool> {
  const own = new Map<string, SiteTool>();
  for (const [name, tool] of tools) {
    own.set(
      name,
      isLongTool(name) && 'background' in tool.inputSchema.shape
        ? // The in-the-call twin its rules were built with, as a listing
          // without background runs hands it out: zod 4 refuses `.omit()` on
          // a schema with an object-level rule (measured on E19, GetWhereUsed).
          { ...tool, inputSchema: schemaWithoutBackground(tool.inputSchema) }
        : tool,
    );
  }
  return own;
}

/** A script's call refused by the dispatcher, answered as a tool's failure. */
function refused(words: string): FailureAnswer {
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
  return admitAndExecute(site, name, args);
}

/** A run's detached context: its call site and what its run does with it. */
export interface DetachedRun {
  readonly site: CallSite;
  readonly context: RunContext;
}

/**
 * Builds the run's detached context (see the file header) from `snapshot`,
 * for `run` — the run's key: its connections' owner, its calls' instance.
 */
export function detachedContext(
  snapshot: ScriptRunSnapshot,
  run: object,
): DetachedRun {
  const heldLocks = new RunHeldLocks({ routedByStateHandle: false });
  const state = new InstanceState({ idleMinutes: NO_IDLE_BOUND });
  state.attach(heldLocks);
  let main: IAbapConnection | undefined;
  /** The signal of the script's call in flight: a stop aborts it. */
  let callSignal: AbortSignal | undefined;
  const open = (): Promise<IAbapConnection> =>
    runAsOwner(run, () => snapshot.openConnection());
  /**
   * The run's main connection for a call: the system kind checked as an
   * instance's (`getConnection`), replaced when SAP ended its session.
   */
  const take = async (signal: AbortSignal): Promise<IAbapConnection> => {
    const kind = statedSystemKind(snapshot.systemType);
    if (kind === undefined) throw new ServerRefusal('system_type_required');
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
  };
  const refusalAnswer = (error: unknown): FailureAnswer => {
    const read = readGuarded((thrown) => snapshot.readFailure(thrown), error);
    return read !== undefined ? answerRead(read) : return_error(error);
  };
  const site: CallSite = {
    tools: scriptTools(snapshot.tools),
    track: <T>(name: string, work: (signal: AbortSignal) => Promise<T>) => {
      // Registered with the run, not the instance: the instance's close or
      // eviction does not reach it; the run's latch and the process's do.
      const controller = new AbortController();
      const unregister = registerActiveTool(controller, {
        instance: run,
        name,
      });
      if (unregister === undefined) {
        return Promise.resolve(shutdownRefusalAnswer());
      }
      const outer = callSignal;
      const abort = () => controller.abort();
      if (outer?.aborted === true) abort();
      outer?.addEventListener('abort', abort, { once: true });
      const inContext = () => work(controller.signal);
      const requestContext = snapshot.requestContext;
      const call = runAsOwner(run, () =>
        requestContext === undefined
          ? inContext()
          : runWithRequestContext(requestContext, inContext),
      );
      void call
        .finally(() => {
          outer?.removeEventListener('abort', abort);
          controller.abort();
          unregister();
        })
        .catch(() => undefined);
      return call;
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
    connect: async () => {
      main = await open();
      return main;
    },
    sameUser: async (connection) =>
      sameSapUser(snapshot.expectedUser, await snapshot.sapUserOf(connection)),
    dispatch: async (name, args, signal) => {
      callSignal = signal;
      try {
        return await dispatchScriptCall(site, name, args);
      } finally {
        callSignal = undefined;
      }
    },
    dispose: async () => {
      heldLocks.close();
      try {
        await state.dispose();
      } finally {
        state.letGo();
      }
    },
  };
  return { site, context };
}

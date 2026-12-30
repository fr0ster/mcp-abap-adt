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
 *   the held locks of the call's own session (`routedByStateHandle: false`);
 *   read envelopes and batches of its own, made of the same owners as the
 *   instance's (`InstanceEnvelopes`, one per run, under a key of the run's;
 *   `InstanceBatch`, one per session key: `begin` on a key records the calls
 *   made on that key), recorded by the same code (`RecordedCalls`), attached
 *   to that state, so what is open when the run ends is let go with nothing
 *   sent; a call recorded into an envelope opens no session; no background
 *   run — that step runs and finds nothing open; a debugger of its own (`runDebugger`): one per run,
 *   attached to that state, so a debugger tool's `state_handle` is the
 *   run's — the exclusions admit that one alone —, ended by the run's
 *   cleanup before its sessions end;
 * - **its sessions by key** (`runSessions`): a call runs on the session its
 *   `{ session: n }` names, 0 by default, `n` from 0 to the run's bound − 1
 *   (`parallelCalls`), any other refused at once. A session's connection is
 *   opened by its first call from the starting session's settings
 *   (`openConnection`, under `runAsOwner(run)`); session 0's is the run's
 *   main one. Calls on one session run one at a time, in the order the
 *   script made them — each takes its place before anything is awaited, the
 *   strategy's `admit` included —; sessions run in parallel. From a lock
 *   until its unlock a session takes any call, a lock of another object
 *   included (SAP alone refuses a second lock of the same object); a call
 *   naming no handle goes outside the lock's context and neither sees nor
 *   releases it. A handle another session holds, or none
 *   holds, is refused in the session's turn, nothing sent.
 *   Checked for the system kind on every take as an instance's
 *   (`system_type_required`, `admitOnKind`), replaced as an instance's is
 *   when SAP ended its session (only the locks held in it then gone); every
 *   call registered with the run (`registerActiveTool`, under the run) and
 *   run as the run's (`runAsOwner`), so a connection a handler opens is the
 *   run's;
 * - **its sub-runs** (`nested`, the owner's ports for this run): the
 *   script's own `RunScript` — connectionless tools, run on
 *   no connection of the run — start runs one level below it from this same
 *   snapshot: the same tools (the script view), session and resources;
 * - **the dispatcher**: the run's exclusions only (spec §6.2) — a tool whose
 *   entry is not script-eligible, a `background` argument, a `state_handle`
 *   but the run's own on a debugger tool — then the shared function, with
 *   the converted arguments as they came.
 */

import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import {
  admitAndExecute,
  type CallAnswer,
  type CallSite,
  type SiteTool,
} from '../../embeddable/admission/admitAndExecute';
import { RecordedCalls } from '../../embeddable/admission/recordedCalls';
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
import { InstanceBatch } from '../batch/InstanceBatch';
import { InstanceEnvelopes } from '../batch/InstanceEnvelopes';
import {
  type CapabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../capabilities/capabilityMap';
import { servesResourceAction } from '../compact/resourceGroup.js';
import { admitOnKind } from '../connectionFactory';
import type { BreakpointConflict } from '../debugger/ids';
import type { HandlerContext, SapEnvironment } from '../handlers/interfaces';
import { noConnection } from '../handlers/noConnection.js';
import { isJsonObject, type JsonValue } from '../json';
import {
  endConnection,
  isEnded,
  runAsOwner,
  withCleanupPermit,
} from '../ownedConnections';
import {
  type getRequestContext,
  runWithRequestContext,
} from '../requestContext';
import {
  RequestAbortedError,
  raceRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal';
import type { ResolvedSystemContext } from '../requestSystemResolution';
import type { ResourceTools } from '../resources/port.js';
import { schemaFields } from '../schemaFields.js';
import {
  type HeldLockEntry,
  HeldLocks,
  type LockedObject,
  type LockRelease,
  type LockSession,
  lockNotHeldWords,
} from '../state/heldLocks';
import { InstanceState } from '../state/InstanceState';
import { NO_IDLE_BOUND } from '../state/idleBound';
import { LiveSessionKeys, type SessionKey } from '../state/sessionKeys';
import { statedSystemKind } from '../systemKind';
import { plainToolAnswer } from '../toolResult.js';
import { return_error } from '../utils';
import { refused, scriptExclusion } from './exclusions';
import { type MappedTool, scriptedDispatch } from './front';
import { sameSapUser } from './identity';
import type { NestedRunPorts } from './port';
import { rfcOpenerOf } from './rfc';
import type { RunContext } from './run';
import { runDebugger } from './runDebugger';
import type { ScriptedRun } from './start';
import { RunTemporaryObjects } from './temporaryObjects';

/**
 * What a script run takes of the instance whose call starts it, at that
 * call: values fixed at the server's start (the admission snapshot, spec
 * §5.3) and the starting call's own context. Built by the instance
 * (`BaseMcpServer.scriptRunSource`); nothing in it is the instance's state.
 */
export interface ScriptRunSnapshot {
  /** The session's tools as registered (spec §6.1 step 1). */
  readonly tools: ReadonlyMap<string, SiteTool>;
  /**
   * The connection whose factory record opens the run's RFC conversation
   * (`rfcOpenerOf`): the instance's starting connection, the one its
   * listing of `@rfc` scripts reads. Absent: the run's own main connection.
   */
  readonly rfcConnection?: IAbapConnection | undefined;
  /**
   * The tools that change nothing (`readOnlyToolNames`): what a script's
   * call states as `readOnly` to the strategy's `admit`.
   */
  readonly readOnlyTools: ReadonlySet<string>;
  /**
   * The run's resource tools: the store bound to the key of the session that
   * started the run, through the live-key port — refused once that session
   * ended (spec §2.4).
   */
  readonly resources?: (signal: AbortSignal) => ResourceTools;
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
    | 'sqlLineBreak'
    | 'servedTools'
  >;
  /** The starting call's system parameters (responsible, master system). */
  readonly system: ResolvedSystemContext | undefined;
  /**
   * The id of the SAP system the starting call's connection reaches, as
   * SAP's own `systeminformation` names it (its lookup, made once per
   * connection): what a run's answer names as `system`. Absent where no
   * lookup named one.
   */
  readonly systemId?: string | undefined;
  /** What the starting session's connection enters as stated. */
  readonly statedContext: DestinationSystemContext | undefined;
  /** The starting call's request context (its headers: responsible, language). */
  readonly requestContext: ReturnType<typeof getRequestContext>;
  readonly adtHeaders: AdtHeaderPort;
  /**
   * The capability map of the system the starting call's connection
   * reaches (`AdtHeaderPairs.capabilities`): what the run's calls are
   * checked against, and what `mcp.capabilities()` answers. Absent: every
   * capability `unknown`.
   */
  readonly capabilities?: CapabilityMap | undefined;
  readonly batchAvailability: BatchAvailability | undefined;
  /** The instance's batch settings, for the run's own batches; absent where it has no owner. */
  readonly batch?: ConstructorParameters<typeof InstanceBatch>[0] | undefined;
  /** The instance's envelope settings, for the run's own; absent where it has no owner. */
  readonly envelopes?:
    | ConstructorParameters<typeof InstanceEnvelopes>[0]
    | undefined;
  /** The server's failure reader. */
  readFailure(thrown: unknown): ReadFailure | undefined;
  /**
   * A connection of its own from the starting session's settings
   * (`openFreshConnection`); `born`, when given, is handed it once owned,
   * before its connect.
   */
  openConnection(
    born?: (connection: IAbapConnection) => void,
  ): Promise<IAbapConnection>;
  /**
   * The breakpoint-conflict policy of the instance's own debugger (an
   * embedder's `debuggerFor()` may state one): the run's debugger follows
   * it where the request scope states none.
   */
  readonly debuggerBreakpointConflict?: BreakpointConflict | undefined;
  /**
   * Whether the run may create temporary objects (`--allow-workaround`,
   * never on ABAP Cloud): its calls are judged by the rule, and its cleanup
   * deletes what it left. Absent: no permission.
   */
  readonly temporaryObjects?: boolean | undefined;
  /**
   * Whether the run may make temporary abapGit links (`--allow-workaround`,
   * on ABAP Cloud alone): its link calls are judged by the rule, and its
   * cleanup removes what it left. Absent: no permission.
   */
  readonly temporaryLinks?: boolean | undefined;
  /** What `mcp.writes` tells the run: whether the served set writes. Absent: `false`. */
  readonly writes?: boolean | undefined;
  /** The SAP user the starting session's connection authenticates as. */
  readonly expectedUser: string;
  /** The SAP user a connection authenticates as (`sapUserOf`). */
  sapUserOf(connection: IAbapConnection): Promise<string | undefined>;
}

/**
 * The run's held locks: once the run let them go, a handler still running
 * holds nothing new (spec §11, state cleanup).
 */
export class RunHeldLocks extends HeldLocks {
  private closed = false;

  close(): void {
    this.closed = true;
  }

  override hold(
    handle: string,
    session?: LockSession,
    release?: LockRelease,
    object?: LockedObject,
  ): void {
    if (this.closed) return;
    super.hold(handle, session, release, object);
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
  const excluded = scriptExclusion(
    site.tools.get(name)?.entry,
    name,
    args,
    () => site.state.handle,
  );
  if (excluded !== undefined) return Promise.resolve(excluded);
  // A listed long tool runs in the call: the run's site answers
  // `longReadInBackground` false, so a long read runs in the call with its
  // arguments as they came, and a run mode (HandlerRead's UNIT_TEST,
  // CDS_UNIT_TEST, activation_status, activation_results, draft) is served
  // as the model's same call is — a `background` stated here would refuse
  // it. Nothing is added to the arguments: the schema is the one the
  // session registered, untouched (zod 4 refuses `.omit()` on a schema with
  // an object-level rule — measured on premise: GetWhereUsed,
  // GetPackageContents).
  return admitAndExecute(site, name, args);
}

/**
 * A run's state: one `InstanceState` with no idle bound, and the held locks
 * of each of its sessions attached to it.
 */
export interface RunState {
  readonly state: InstanceState;
  /** The held locks of a new session of the run, attached to the state. */
  sessionLocks(): RunHeldLocks;
  /** Every lock the run's sessions hold now. */
  held(): HeldLockEntry[];
  /** Every session's held locks closed to a late handler, the state let go. */
  dispose(): Promise<void>;
}

/** Builds a run's state (spec §5.3, §4.1): one for every run context. */
export function runState(): RunState {
  const state = new InstanceState({ idleMinutes: NO_IDLE_BOUND });
  const sessions: RunHeldLocks[] = [];
  let closed = false;
  return {
    state,
    sessionLocks: () => {
      const locks = new RunHeldLocks({ routedByStateHandle: false });
      if (closed) locks.close();
      sessions.push(locks);
      state.attach(locks);
      return locks;
    },
    held: () => sessions.flatMap((locks) => locks.held()),
    dispose: async () => {
      closed = true;
      for (const locks of sessions) locks.close();
      try {
        await state.dispose();
      } finally {
        state.letGo();
      }
    },
  };
}

/** The words of a call naming a session outside the run's (spec "Connections"). */
export const SESSION_OUT_OF_RANGE_WORDS =
  "the session a script's call names is not one of the run's: a session is a whole number from 0 to the run's bound of parallel calls minus 1; nothing was sent";

/** The words of a call naming a lock handle another session of the run holds. */
export const LOCK_ON_ANOTHER_SESSION_WORDS =
  'lock_handle is held by another session of this run: send the call on the session whose HandlerWrite lock issued it; nothing was sent';

/**
 * The refusal of `key` for a run of `parallelCalls`: `undefined` for a whole
 * number from 0 to `parallelCalls` − 1.
 */
export function sessionKeyRefusal(
  key: number,
  parallelCalls: number,
): string | undefined {
  return Number.isSafeInteger(key) && key >= 0 && key < parallelCalls
    ? undefined
    : SESSION_OUT_OF_RANGE_WORDS;
}

/** One session of a run: its connection and the locks held in it. */
interface SessionEntry {
  /** Opened by the session's first call (key 0's by `connect`); replaced when spent. */
  connection: IAbapConnection | undefined;
  /** The open in flight, shared by the takes that wait for it. */
  opening: Promise<IAbapConnection> | undefined;
  /**
   * The connection that open made, once owned and while it still connects
   * (`born`): the session's end logs it off too.
   */
  born: IAbapConnection | undefined;
  readonly heldLocks: RunHeldLocks;
  /** A call (or the cleanup's release of its locks) has the session's turn. */
  busy: boolean;
  /** The calls waiting for the session's turn, in the order they came. */
  readonly waiting: Array<() => void>;
  /**
   * Calls admitted on the session that take a lock (`takesLock`), not yet
   * answered: the cleanup waits for them before the session's logoff.
   */
  lockCalls: number;
}

/** One session of a run, as a call holding its turn uses it. */
export interface RunSession {
  /** The locks held in the session. */
  readonly heldLocks: RunHeldLocks;
  /**
   * The session's connection: opened by its first take, replaced when SAP
   * ended its session (only the locks held in it gone), the system kind
   * checked on every take.
   */
  take(signal: AbortSignal): Promise<IAbapConnection>;
}

/** A call's turn on its session, held until the call answers. */
export interface RunSessionTurn extends RunSession {
  /** The call answered: the session's next call takes its turn. */
  release(): void;
}

/**
 * A call's place in its session's order, once the session's turn is the
 * call's; held until `release` (idempotent), whatever the call answered.
 */
export interface RunSessionPlace {
  /**
   * The call admitted against the session's locks, in the turn: the
   * session, or the refusal, nothing sent — a handle another session holds,
   * or a handle no session holds. A call that takes a lock (`takesLock`) is
   * counted until it answers, for the cleanup. The turn stays held either
   * way.
   */
  admit(call: SessionCall): RunSession | { readonly refused: string };
  /** The call answered: the session's next call takes its turn. */
  release(): void;
}

/** What a call is, as its session admits it. */
export interface SessionCall {
  /** The lock handle the call names, by its tool's own declaration. */
  readonly lockHandle: string | undefined;
  /** The call takes a lock that outlives it, by its tool's own declaration. */
  readonly takesLock: boolean;
}

/** A run's sessions by key (spec "Connections"). */
export interface RunSessions {
  /** Opens session 0's connection, the run's main one (spec §5.2 step 3). */
  connect(): Promise<IAbapConnection>;
  /** Session 0's connection as it is now: what a call that sends nothing reads the connection's kind of. */
  main(): IAbapConnection | undefined;
  /** Session `key`, used without a turn (a call site built for one direct call). */
  session(key: number): RunSession;
  /**
   * A call's place in session `key`'s order, taken at once — calls on one
   * session run in the order they were placed —; settles once every call
   * placed on it before answered, refused with `RequestAbortedError` (the
   * place given up) once `signal` is aborted. `key` is one of the run's
   * (`sessionKeyRefusal`).
   */
  place(key: number, signal: AbortSignal): Promise<RunSessionPlace>;
  /**
   * `place`, then the call admitted against the session's locks in its turn
   * (`RunSessionPlace.admit`), the turn given back when refused.
   */
  turn(
    key: number,
    call: SessionCall,
    signal: AbortSignal,
  ): Promise<RunSessionTurn | { readonly refused: string }>;
  /**
   * Ends every session of the run, each on its own and all at once: a
   * session that holds no lock and has no lock-taking call in flight
   * (`takesLock`; such a call records its lock when it answers) is logged
   * off at once; any other takes its turn first — after the call in flight
   * on it answers —, under `signal` (aborted only by the host's shutdown,
   * which cuts the wait too: then nothing is sent), releases its locks in
   * its own session, then is logged off. `false` when any lock was not
   * released. Called before the run's other connections are logged off.
   */
  endSessions(signal: AbortSignal): Promise<boolean>;
  /** How many lock-taking calls are in flight on the run's sessions (each records its lock when it answers). */
  lockCallsInFlight(): number;
  /**
   * Releases the locks every session holds, each in its own turn — after
   * the call in flight on it answered —, under `signal`, logging none off:
   * the cleanup's deletion of the run's temporary classes comes after it.
   * `false` when any lock was not released.
   */
  releaseLocks(signal: AbortSignal): Promise<boolean>;
}

/**
 * A run's sessions (spec "Connections"), each taken as an instance's
 * connection is (`getConnection`, spec §5.6) — one implementation for every
 * run context. A session's connection is opened by its first call through
 * `open()`, as a replacement is; session 0's by `connect()`, the run's main
 * connection. `kindRequired` (the server's) refuses `system_type_required`
 * before anything is opened when no kind is stated; without it (the
 * exporter's) no kind stated is no check here — the wrapped entry decides,
 * as for a model's call.
 */
export function runSessions(options: {
  /**
   * Opens a connection of the run; `born` is handed it as soon as it is
   * owned, before its connect.
   */
  readonly open: (
    born: (connection: IAbapConnection) => void,
  ) => Promise<IAbapConnection>;
  readonly runState: RunState;
  readonly systemType: SapEnvironment | undefined;
  readonly kindRequired: boolean;
}): RunSessions {
  const { open, runState: locks } = options;
  const sessions = new Map<number, SessionEntry>();
  const sessionOf = (key: number): SessionEntry => {
    const known = sessions.get(key);
    if (known !== undefined) return known;
    const entry: SessionEntry = {
      connection: undefined,
      opening: undefined,
      born: undefined,
      heldLocks: locks.sessionLocks(),
      busy: false,
      waiting: [],
      lockCalls: 0,
    };
    sessions.set(key, entry);
    return entry;
  };
  /**
   * The session's connection is spent: the next take opens its
   * replacement. Only when SAP ended its session did the locks held in it
   * go with it; a logoff this process started itself (the process's
   * shutdown, `forceClose`) leaves them held, so the cleanup records each
   * as not released.
   */
  const dropSpent = (entry: SessionEntry) => {
    const current = entry.connection;
    if (current === undefined || !spent(current)) return;
    if (!isEnded(current)) entry.heldLocks.mainSessionEnded();
    void endConnection(current);
    entry.connection = undefined;
  };
  const take = async (
    entry: SessionEntry,
    signal: AbortSignal,
  ): Promise<IAbapConnection> => {
    const kind = statedSystemKind(options.systemType);
    if (options.kindRequired && kind === undefined) {
      throw new ServerRefusal('system_type_required');
    }
    throwIfRequestAborted(signal);
    dropSpent(entry);
    let current = entry.connection;
    if (current === undefined) {
      entry.opening ??= open((made) => {
        entry.born = made;
      }).then(
        (opened) => {
          entry.opening = undefined;
          entry.born = undefined;
          entry.connection = opened;
          return opened;
        },
        (error: unknown) => {
          // A failed open leaves nothing: the session's next take opens.
          entry.opening = undefined;
          entry.born = undefined;
          throw error;
        },
      );
      // Raced with the call's signal: a stopped call stops waiting for the
      // open — the cleanup waits for the call, never for a logon —, while
      // the open runs on and its connection is the run's (ended on arrival
      // once the run was latched).
      current = await raceRequestSignal(entry.opening, signal);
    }
    const conflict = admitOnKind(current, kind);
    if (conflict !== undefined) throw conflict;
    return current;
  };
  const sessionView = (entry: SessionEntry): RunSession => ({
    heldLocks: entry.heldLocks,
    take: (signal) => take(entry, signal),
  });
  /** The session's turn to the next call waiting, else idle. */
  const giveBack = (entry: SessionEntry) => {
    const next = entry.waiting.shift();
    if (next !== undefined) next();
    else entry.busy = false;
  };
  /**
   * The session's turn: at once when idle, else after the calls waiting
   * before; refused once `signal` is aborted.
   */
  const turnOf = (entry: SessionEntry, signal: AbortSignal) => {
    if (signal.aborted) return Promise.reject(new RequestAbortedError());
    if (!entry.busy) {
      entry.busy = true;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const at = entry.waiting.indexOf(turn);
        if (at >= 0) entry.waiting.splice(at, 1);
        reject(new RequestAbortedError());
      };
      const turn = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      entry.waiting.push(turn);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  };
  /** Why the session refuses `call`, in its turn; `undefined` when admitted. */
  const refusalOf = (entry: SessionEntry, call: SessionCall) => {
    const handle = call.lockHandle;
    if (handle !== undefined) {
      if (entry.heldLocks.holds(handle)) return undefined;
      for (const other of sessions.values()) {
        if (other.heldLocks.holds(handle)) return LOCK_ON_ANOTHER_SESSION_WORDS;
      }
      return lockNotHeldWords(entry.heldLocks);
    }
    // Any other call is admitted, another lock included: SAP alone refuses
    // a second lock of the same object.
    return undefined;
  };
  /**
   * A call's place in `entry`'s order, taken at once (`turnOf` queues it
   * before anything is awaited); the place once the turn is the call's.
   */
  const placeOn = (
    entry: SessionEntry,
    signal: AbortSignal,
  ): Promise<RunSessionPlace> =>
    turnOf(entry, signal).then(() => {
      let released = false;
      let locking = false;
      return {
        admit: (call) => {
          // A session whose SAP session ended holds no lock any more.
          dropSpent(entry);
          const refused = refusalOf(entry, call);
          if (refused !== undefined) return { refused };
          if (call.takesLock && !locking) {
            locking = true;
            entry.lockCalls += 1;
          }
          return sessionView(entry);
        },
        release: () => {
          if (released) return;
          released = true;
          if (locking) entry.lockCalls -= 1;
          giveBack(entry);
        },
      };
    });
  /**
   * The session's connection logged off, and one its open made that still
   * connects (an open whose connection does not exist yet ends it on
   * arrival: the run is latched).
   */
  const logOff = async (entry: SessionEntry) => {
    const ends: Promise<void>[] = [];
    for (const current of [entry.connection, entry.born]) {
      if (current !== undefined) ends.push(endConnection(current));
    }
    await Promise.all(ends);
  };
  /**
   * One session's end (the cleanup): a session that holds no lock and takes
   * none is logged off at once, which ends a call still in flight on it (a
   * call held at SAP included). Any other waits for its turn — after the
   * call in flight on it answers: no UNLOCK goes into a session while a call
   * is in flight, and a lock call in flight records its lock only when it
   * answers —, under `signal` (aborted only by the host's shutdown, which
   * cuts the wait: then nothing is sent); then its locks are released in it
   * — a lock whose session SAP ended went with it — and it is logged off.
   * `false` when any of its locks was not released.
   */
  const endSession = async (
    entry: SessionEntry,
    signal: AbortSignal,
  ): Promise<boolean> => {
    if (entry.heldLocks.count() === 0 && entry.lockCalls === 0) {
      await logOff(entry);
      return true;
    }
    let turn = false;
    try {
      await turnOf(entry, signal);
      turn = true;
    } catch {
      // Aborted: `releaseHeld` sends nothing under the aborted signal.
    }
    try {
      dropSpent(entry);
      if (entry.heldLocks.count() === 0) return true;
      return await runWithRequestSignal(signal, () =>
        entry.heldLocks.releaseHeld(signal),
      );
    } finally {
      try {
        await logOff(entry);
      } finally {
        if (turn) giveBack(entry);
      }
    }
  };
  /** One session's locks released in its turn, the session kept. */
  const releaseIn = async (
    entry: SessionEntry,
    signal: AbortSignal,
  ): Promise<boolean> => {
    if (entry.heldLocks.count() === 0 && entry.lockCalls === 0) return true;
    await turnOf(entry, signal);
    try {
      dropSpent(entry);
      if (entry.heldLocks.count() === 0) return true;
      return await runWithRequestSignal(signal, () =>
        entry.heldLocks.releaseHeld(signal),
      );
    } finally {
      giveBack(entry);
    }
  };
  return {
    lockCallsInFlight: () =>
      [...sessions.values()].reduce((sum, entry) => sum + entry.lockCalls, 0),
    releaseLocks: async (signal) => {
      const released = await Promise.all(
        [...sessions.values()].map((entry) =>
          releaseIn(entry, signal).catch(() => false),
        ),
      );
      return released.every((each) => each);
    },
    connect: async () => {
      const entry = sessionOf(0);
      const main = await open((made) => {
        entry.born = made;
      }).finally(() => {
        entry.born = undefined;
      });
      entry.connection = main;
      return main;
    },
    main: () => sessionOf(0).connection,
    session: (key) => sessionView(sessionOf(key)),
    place: (key, signal) => placeOn(sessionOf(key), signal),
    turn: async (key, call, signal) => {
      const place = await placeOn(sessionOf(key), signal);
      let admitted: RunSession | { readonly refused: string };
      try {
        admitted = place.admit(call);
      } catch (thrown) {
        // The turn comes back whatever threw: the session's next call runs.
        place.release();
        throw thrown;
      }
      if ('refused' in admitted) {
        place.release();
        return admitted;
      }
      return { ...admitted, release: () => place.release() };
    },
    endSessions: async (signal) => {
      // Each session on its own, all at once: one waiting for its turn holds
      // up no other session's logoff.
      const ended = await Promise.all(
        [...sessions.values()].map((entry) =>
          endSession(entry, signal).catch(() => false),
        ),
      );
      return ended.every((released) => released);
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
  /** A call site for one direct call, as each of the run's calls gets one. */
  callSite(): CallSite;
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
 * dispatch. With `nested` (the owner's, for this run), the script's own
 * `RunScript` calls start its sub-runs through it; a saved
 * script is read for them where the run's tools hold the resource read
 * (`ReadResource`, compact's `HandlerResource` `read`).
 */
export function detachedContext(
  snapshot: ScriptRunSnapshot,
  run: object,
  parallelCalls: number,
  front?: DetachedFront | undefined,
  nested?: NestedRunPorts | undefined,
): DetachedRun {
  const locks = runState();
  const { state } = locks;
  const { rfcConnection } = snapshot;
  const sessions = runSessions({
    open: (born) => runAsOwner(run, () => snapshot.openConnection(born)),
    runState: locks,
    systemType: snapshot.systemType,
    kindRequired: true,
  });
  const refusalAnswer = (error: unknown): FailureAnswer => {
    const read = readGuarded((thrown) => snapshot.readFailure(thrown), error);
    return read !== undefined ? answerRead(read) : return_error(error);
  };
  /** The starting call's request scope, as every call of the run runs in. */
  const inRequestScope = <T>(fn: () => T): T =>
    snapshot.requestContext === undefined
      ? fn()
      : runWithRequestContext(snapshot.requestContext, fn);
  const debug = runDebugger({
    run,
    state,
    breakpointConflict: snapshot.debuggerBreakpointConflict,
    scope: inRequestScope,
  });
  // The run's read envelopes: one owner, under a key no one else has.
  const envelopes =
    snapshot.envelopes === undefined
      ? undefined
      : new InstanceEnvelopes(snapshot.envelopes);
  if (envelopes !== undefined) state.attach(envelopes);
  let envelopeKey: SessionKey | undefined;
  const envelopeKeyOf = (): SessionKey => {
    envelopeKey ??= new LiveSessionKeys().begin();
    return envelopeKey;
  };
  // The run's batches: one owner per session key, made at the key's first call.
  const batches = new Map<number, InstanceBatch>();
  const batchOf = (key: number): InstanceBatch | undefined => {
    if (snapshot.batch === undefined) return undefined;
    const known = batches.get(key);
    if (known !== undefined) return known;
    const made = new InstanceBatch(snapshot.batch);
    batches.set(key, made);
    state.attach(made);
    return made;
  };
  /**
   * The call site of one call on session `key`, its turn held by the caller.
   * `callSignal` is that call's script signal: a stop aborts it. A call
   * recorded into an envelope (`recorded`) sends nothing: it reads the kind
   * of the run's main connection and opens no session.
   */
  const siteFor = (
    key: number,
    session: RunSession,
    callSignal: AbortSignal | undefined,
    recorded = false,
    /** What the call is registered under: the run, or the cleanup's own key once the run is latched. */
    trackedAs: object = run,
  ): CallSite => {
    const own = (signal: AbortSignal) => session.take(signal);
    const take = async (signal: AbortSignal) =>
      (recorded ? sessions.main() : undefined) ?? (await own(signal));
    const batch = batchOf(key);
    const recording = new RecordedCalls({
      batch: () => batch,
      envelopes: () => envelopes,
      heldLocks: () => session.heldLocks,
      sessionKey: envelopeKeyOf,
      searchStrategies: () => snapshot.searchStrategies,
      // Each call holds its session's turn: its flow is its own.
      inHeldFlow: (_holds, _connection, fn) => fn(),
      statedContextOf: () => snapshot.statedContext,
      refusalAnswer,
      structured: (tool) =>
        snapshot.tools.get(tool)?.outputSchema !== undefined,
    });
    const track = <T>(
      name: string,
      work: (signal: AbortSignal) => Promise<T>,
    ) => {
      const requestContext = snapshot.requestContext;
      return trackRunCall(
        trackedAs,
        name,
        callSignal,
        (fn) =>
          requestContext === undefined
            ? fn()
            : runWithRequestContext(requestContext, fn),
        work,
      );
    };
    return {
      tools: snapshot.tools,
      track,
      refusalAnswer,
      logger: snapshot.logger,
      state,
      // A run's calls declare no state_handle: the run's state is its own.
      stateHandleDeclared: false,
      heldLocks: session.heldLocks,
      systemType: snapshot.systemType,
      accessChecks: snapshot.accessChecks,
      abapGit: {
        restrictions: snapshot.abapGit.restrictions,
        rawContext: () => snapshot.abapGit.rawContext,
        servedOn: (connection) => snapshot.abapGit.servedOn(connection),
        endpoints: () => snapshot.abapGit.endpoints,
      },
      ...recording.sites(),
      background: {
        // A script's `background` is refused before admission: every call
        // runs in the call.
        requested: () => false,
        longReadInBackground: () => false,
        // On the call's session, in its turn: a run has no main flow to
        // free, and a session's calls share its one connection.
        longReadInCall: 'call',
        start: () =>
          Promise.reject(new ServerRefusal('background_runs_unavailable')),
      },
      // A run's call is inside the long session that started the run.
      sessionAdmission: () => undefined,
      // A script's connectionless tools: the resource tools, where the
      // host keeps a store, the tools that start its sub-runs, where the
      // owner gave the run its ports, and the envelopes' and the batch's,
      // on the run's own owners.
      runConnectionless: async (call, args, signal) => {
        const resources = snapshot.resources?.(signal);
        // A saved script is read for a sub-run where the run's script view
        // serves reading; the read ends with the call's signal.
        const readScript =
          resources !== undefined &&
          servesResourceAction(snapshot.tools, 'read', (tool) =>
            schemaFields(tool.entry.toolDefinition.inputSchema).values(
              'action',
            ),
          )
            ? async (uri: string): Promise<string> => {
                const record = await raceRequestSignal(
                  resources.read(uri),
                  signal,
                );
                if (record.kind !== 'script') {
                  throw new ServerRefusal('resource_kind_mismatch');
                }
                return record.text;
              }
            : undefined;
        try {
          const result = await runWithRequestSignal(signal, () => {
            throwIfRequestAborted(signal);
            return call(
              {
                connection: noConnection,
                logger: snapshot.logger,
                ...(resources !== undefined ? { resources } : {}),
                ...(batch !== undefined ? { batch } : {}),
                ...recording.envelopeContext(),
                ...nested?.(readScript),
              },
              args,
            );
          });
          return plainToolAnswer({ result });
        } catch (error) {
          return refusalAnswer(error);
        }
      },
      // The run's connection source, pinned in `connectionAcquisition.test.ts`:
      // `get` checks the system kind on every take, as `getConnection` does.
      connections: {
        get: (signal) => take(signal),
        ...(recorded ? { forCheck: own } : {}),
        // Each call holds its session's turn until it answers: no other
        // call sends on its connection, so the call's flow is its own.
        enterMainFlow: () => Promise.resolve(() => undefined),
        isStale: (connection) => spent(connection),
        released: () => undefined,
        systemBeforeTool: (connection) =>
          Promise.resolve({ connection, system: snapshot.system }),
        batchAvailabilityOf: () => snapshot.batchAvailability,
        adtHeadersOf: () => snapshot.adtHeaders,
        // The run's connections reach the starting call's system: its map.
        capabilitiesOf: () =>
          Promise.resolve(snapshot.capabilities ?? UNKNOWN_CAPABILITIES),
        onMainConnection: async <T>(
          signal: AbortSignal,
          send: (connection: IAbapConnection) => Promise<T>,
        ) => send(await own(signal)),
        inHeldFlow: <T>(
          _holds: boolean,
          _connection: IAbapConnection | undefined,
          fn: () => T,
        ) => fn(),
        statedContextOf: () => snapshot.statedContext,
        readAdtFailure: () => undefined,
      },
      handlerParts: {
        // The run's own debugger, never the instance's: created by the
        // first call that asks, in that call's scope.
        debugger: () => debug.take(),
        searchStrategies: () => snapshot.searchStrategies,
        readBuffer: () => ({}),
        longSession: undefined,
        sessionFiles: undefined,
      },
    };
  };
  /**
   * Whether the call is one an envelope records, which sends nothing: only an
   * access check that reads a package opens the call's session (`forCheck`).
   */
  const recordedCall = (name: string, args: JsonValue): boolean =>
    snapshot.tools.get(name)?.envelopeDeclared !== undefined &&
    isJsonObject(args) &&
    Object.hasOwn(args, 'envelope_handle');
  /** What a call is, read by its tool's own declarations. */
  const callOf = (name: string, args: JsonValue): SessionCall => {
    const entry = snapshot.tools.get(name)?.entry;
    const heldLockOf = entry?.heldLockOf;
    return {
      lockHandle:
        heldLockOf !== undefined && isJsonObject(args)
          ? heldLockOf(args)
          : undefined,
      takesLock:
        entry?.takesLock !== undefined && isJsonObject(args)
          ? entry.takesLock(args)
          : false,
    };
  };
  /**
   * The call on `key`, in that session's turn, held until it answers: taken
   * here, or — with `place` — already taken by the shared front, which
   * gives it back.
   */
  const onSession = async (
    key: number,
    name: string,
    args: JsonValue,
    signal: AbortSignal,
    place?: RunSessionPlace,
  ): Promise<CallAnswer> => {
    // A refusal that needs no session state answers at once, before the
    // turn: a tool not in the session's set, or one a script may not call
    // (its words are the shared function's; nothing is taken or sent).
    const entry = snapshot.tools.get(name)?.entry;
    if (
      entry === undefined ||
      scriptExclusion(entry, name, args, () => state.handle) !== undefined
    ) {
      return dispatchScriptCall(
        siteFor(key, sessions.session(key), signal),
        name,
        args,
      );
    }
    if (place !== undefined) {
      // The lock-state check, in the turn the front took.
      const admitted = place.admit(callOf(name, args));
      if ('refused' in admitted) return refused(admitted.refused);
      return dispatchScriptCall(
        siteFor(key, admitted, signal, recordedCall(name, args)),
        name,
        args,
      );
    }
    const turn = await sessions.turn(key, callOf(name, args), signal);
    if ('refused' in turn) return refused(turn.refused);
    try {
      return await dispatchScriptCall(
        siteFor(key, turn, signal, recordedCall(name, args)),
        name,
        args,
      );
    } finally {
      turn.release();
    }
  };
  const context: RunContext = {
    connect: () => sessions.connect(),
    sameUser: async (connection) =>
      sameSapUser(snapshot.expectedUser, await snapshot.sapUserOf(connection)),
    dispatch: async (name, args, signal, session) => {
      const outside = sessionKeyRefusal(session, parallelCalls);
      if (outside !== undefined) return refused(outside);
      if (front === undefined) {
        return onSession(session, name, args, signal).catch((thrown: unknown) =>
          refusalAnswer(thrown),
        );
      }
      return scriptedDispatch<RunSessionPlace>(
        front.scripted,
        front.map,
        name,
        args,
        signal,
        (scope, place) => onSession(session, name, args, scope, place),
        {
          notOfferedWords: true,
          // The call's place in its session's order, taken before `admit`.
          place: (scope) => sessions.place(session, scope),
          // A debugger tool's `state_handle`: the run's own state's only.
          ownStateHandle: () => state.handle,
        },
      ).catch((thrown: unknown) => refusalAnswer(thrown));
    },
    // As the run's, in the starting call's request context: a connection
    // an unlock opens is the run's.
    endSessions: (signal) =>
      runAsOwner(run, () => inRequestScope(() => sessions.endSessions(signal))),
    heldLocks: () => ({
      held: locks.held(),
      inFlight: sessions.lockCallsInFlight(),
    }),
    endDebugger: (shutdown) => debug.end(shutdown),
    debuggerShutdown: () => debug.shutdown(),
    dispose: () => locks.dispose(),
    logger: snapshot.logger,
    writes: snapshot.writes === true,
    systemType: snapshot.systemType,
    capabilities: snapshot.capabilities ?? UNKNOWN_CAPABILITIES,
    // The run's answer is placed in the store its resource tools reach,
    // under the key of the session that started it.
    ...(snapshot.resources !== undefined
      ? { answerResources: snapshot.resources }
      : {}),
    ...(snapshot.temporaryObjects === true || snapshot.temporaryLinks === true
      ? {
          temporaryObjects: new RunTemporaryObjects(
            (tool) => snapshot.tools.get(tool)?.entry.temporaryObject === true,
            {
              classes: snapshot.temporaryObjects === true,
              links: snapshot.temporaryLinks === true,
            },
          ),
          // The run is latched by now: each deletion is registered under a
          // key of the cleanup's own, its connection opened under the run's
          // cleanup permit — a run's connection all the same.
          removeTemporary: (deletions, shutdown) =>
            runAsOwner(run, () =>
              inRequestScope(() =>
                withCleanupPermit(run, async () => {
                  if (shutdown.aborted) return undefined;
                  await sessions.releaseLocks(shutdown);
                  const answers: CallAnswer[] = [];
                  for (const deletion of deletions) {
                    if (shutdown.aborted) return undefined;
                    const turn = await sessions.turn(
                      0,
                      { lockHandle: undefined, takesLock: false },
                      shutdown,
                    );
                    if ('refused' in turn) {
                      answers.push(refused(turn.refused));
                      continue;
                    }
                    try {
                      answers.push(
                        await dispatchScriptCall(
                          siteFor(0, turn, shutdown, false, {}),
                          deletion.tool,
                          deletion.args,
                        ),
                      );
                    } finally {
                      turn.release();
                    }
                  }
                  return answers;
                }),
              ),
            ),
        }
      : {}),
    ...(rfcConnection !== undefined
      ? { rfcOpener: () => rfcOpenerOf(rfcConnection) }
      : {}),
  };
  return {
    callSite: () => siteFor(0, sessions.session(0), undefined),
    context,
  };
}

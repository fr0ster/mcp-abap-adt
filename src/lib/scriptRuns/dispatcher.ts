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
 *   the held locks of the call's own pooled connection
 *   (`routedByStateHandle: false`); no envelope, no batch, no background
 *   run — those steps run and find nothing open;
 * - **its connections** (`runConnectionPool`): the main one, then one more
 *   per call in flight up to the run's bound (`parallelCalls`, opens in
 *   flight counted), opened from the starting session's settings
 *   (`openConnection`, under `runAsOwner(run)`). Each call leases one until
 *   it answers: an idle one holding no lock, else a new one within the
 *   bound, else the next one given back — or, under a lock handle, the one
 *   whose session holds that lock. A connection holding a lock is reserved
 *   for that lock's calls until its unlock (a parallel call neither sees
 *   nor releases it), counted against the bound meanwhile. Checked
 *   for the system kind on every take as an instance's
 *   (`system_type_required`, `admitOnKind`), replaced as an instance's is
 *   when SAP ended its session (only the locks held in it then gone);
 *   every call registered with the run (`registerActiveTool`, under the
 *   run) and run as the run's (`runAsOwner`), so a connection a handler
 *   opens is the run's;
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
import { noConnection } from '../handlers/noConnection.js';
import { isJsonObject, type JsonValue } from '../json';
import { endConnection, isEnded, runAsOwner } from '../ownedConnections';
import {
  type getRequestContext,
  runWithRequestContext,
} from '../requestContext';
import {
  RequestAbortedError,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal';
import type { ResolvedSystemContext } from '../requestSystemResolution';
import type { ResourceTools } from '../resources/port.js';
import {
  HeldLocks,
  type LockRelease,
  type LockSession,
  lockNotHeldWords,
} from '../state/heldLocks';
import { InstanceState } from '../state/InstanceState';
import { NO_IDLE_BOUND } from '../state/idleBound';
import { statedSystemKind } from '../systemKind';
import { plainToolAnswer } from '../toolResult.js';
import { return_error } from '../utils';
import { refused, scriptExcludedWords, scriptExclusion } from './exclusions';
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

/** The words of the debugger asked from a script's call. */
export const DEBUGGER_NOT_IN_SCRIPT_WORDS =
  "a script's call does not reach the debugger";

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
  ): void {
    if (this.closed) return;
    super.hold(handle, session, release);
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
  const excluded = scriptExclusion(site.tools.get(name)?.entry, name, args);
  if (excluded !== undefined) return Promise.resolve(excluded);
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

/**
 * A run's state: one `InstanceState` with no idle bound, and the held locks
 * of each pooled connection's session attached to it.
 */
export interface RunState {
  readonly state: InstanceState;
  /** The held locks of a new pooled connection's session, attached to the state. */
  sessionLocks(): RunHeldLocks;
  /** The held locks of a call that has no connection yet: none, ever. */
  readonly none: RunHeldLocks;
  /** Every session's held locks closed to a late handler, the state let go. */
  dispose(): Promise<void>;
}

/** Builds a run's state (spec §5.3, §4.1): one for every run context. */
export function runState(): RunState {
  const state = new InstanceState({ idleMinutes: NO_IDLE_BOUND });
  const none = new RunHeldLocks({ routedByStateHandle: false });
  none.close();
  const sessions: RunHeldLocks[] = [];
  let closed = false;
  return {
    state,
    none,
    sessionLocks: () => {
      const locks = new RunHeldLocks({ routedByStateHandle: false });
      if (closed) locks.close();
      sessions.push(locks);
      state.attach(locks);
      return locks;
    },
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

/** One connection of a run's pool, and the locks held in its session. */
interface PooledConnection {
  connection: IAbapConnection;
  readonly heldLocks: RunHeldLocks;
  /**
   * Leased to a call (or to the cleanup's release of its locks). An idle
   * one whose session holds a lock is reserved: only a call naming that
   * lock's handle takes it, until its unlock.
   */
  busy: boolean;
  /** The calls routed here by a lock handle, waiting for it, in order. */
  readonly waiting: Array<() => void>;
}

/** A call waiting at the bound for any connection. */
interface AnyWaiter {
  /** Hands it `entry`: `false` when it no longer waits (aborted). */
  take(entry: PooledConnection): boolean;
  /** Its open in a freed place failed: the call gets the failure. */
  fail(error: unknown): void;
}

/**
 * One call's lease of a pooled connection: taken at the call's first need
 * of a connection, kept until the call answers, then returned.
 */
export interface RunLease {
  /**
   * The locks held in the session of the leased connection — before a
   * connection is leased, the one routed to by a lock handle, else none.
   */
  readonly heldLocks: RunHeldLocks;
  /**
   * The call's connection: leased once (a routed call waits for its own),
   * replaced when SAP ended its session (only the locks held in it gone),
   * the system kind checked on every take.
   */
  take(signal: AbortSignal): Promise<IAbapConnection>;
  /** The call answered: its connection goes back to the pool. */
  release(): void;
}

/** A run's connections: the main one first, one more per call in flight. */
export interface RunConnectionPool {
  /** Opens the run's main connection, the pool's first (spec §5.2 step 3). */
  connect(): Promise<IAbapConnection>;
  /**
   * A lease for one call. A call under `lockHandle` is routed to the pooled
   * connection whose session holds that lock; under a handle no session of
   * the run holds, its lease holds no lock and is refused before it takes
   * a connection.
   */
  lease(lockHandle: string | undefined): RunLease;
  /**
   * Releases every lock a script left held, each in its own session, each
   * session in its turn — after the call in flight on it settles, as a call
   * routed to it waits —, under `signal` (aborted only by the host's
   * shutdown, which cuts the wait too): `false` when any was not released.
   * Called before the run's connections are logged off.
   */
  releaseLocks(signal: AbortSignal): Promise<boolean>;
}

/**
 * The run's connection pool (spec "Connections"), taken as an instance's
 * connection is (`getConnection`, spec §5.6) — one implementation for every
 * run context. A call takes an idle connection holding no lock, else opens
 * one through `open()`, as a replacement is opened, while the pool and the
 * opens in flight stay under the run's bound; at the bound it waits for an
 * ordinary connection given back (or a place a failed open freed). A
 * connection whose session holds a lock is reserved from the lock until its
 * unlock: only a call routed by that lock's handle takes it, waiting while
 * another such call has it, and it counts against the bound meanwhile;
 * once its last lock is released it is an ordinary connection again. `kindRequired` (the server's) refuses `system_type_required`
 * before anything is opened when no kind is stated; without it (the
 * exporter's) no kind stated is no check here — the wrapped entry decides,
 * as for a model's call.
 */
export function runConnectionPool(options: {
  readonly open: () => Promise<IAbapConnection>;
  readonly runState: RunState;
  /** The run's bound of calls in flight: the most connections it opens. */
  readonly parallelCalls: number;
  readonly systemType: SapEnvironment | undefined;
  readonly kindRequired: boolean;
}): RunConnectionPool {
  const { open, runState: locks } = options;
  const pool: PooledConnection[] = [];
  const pooled = (connection: IAbapConnection, busy: boolean) => {
    const entry: PooledConnection = {
      connection,
      heldLocks: locks.sessionLocks(),
      busy,
      waiting: [],
    };
    pool.push(entry);
    return entry;
  };
  /** Opens in flight: each holds its place against the bound. */
  let opening = 0;
  /** Calls under no lock handle waiting for any connection, at the bound. */
  const anyWaiting: AnyWaiter[] = [];
  /**
   * `entry` back to the pool: to the first call routed to it, else — when
   * its session holds no lock — to the first call waiting for any
   * connection, else idle (reserved while it holds a lock).
   */
  const giveBack = (entry: PooledConnection) => {
    const next = entry.waiting.shift();
    if (next !== undefined) {
      next();
      return;
    }
    entry.busy = false;
    if (entry.heldLocks.count() > 0) return;
    for (let any = anyWaiting.shift(); any !== undefined; ) {
      entry.busy = true;
      if (any.take(entry)) return;
      entry.busy = false;
      any = anyWaiting.shift();
    }
  };
  /**
   * A new pooled connection, its open counted against the bound until it
   * settles. A failed open frees its place, and a call waiting at the bound
   * opens in it.
   */
  const opened = async (): Promise<PooledConnection> => {
    opening += 1;
    let connection: IAbapConnection;
    try {
      connection = await open();
    } catch (error) {
      opening -= 1;
      serveWaiting();
      throw error;
    }
    opening -= 1;
    return pooled(connection, true);
  };
  /** The first call waiting at the bound opens, where a place is free. */
  const serveWaiting = () => {
    if (pool.length + opening >= options.parallelCalls) return;
    const waiter = anyWaiting.shift();
    if (waiter === undefined) return;
    opened().then(
      (entry) => {
        // Aborted while its open was in flight: the connection goes back.
        if (!waiter.take(entry)) giveBack(entry);
      },
      (error: unknown) => waiter.fail(error),
    );
  };
  /**
   * `entry` for a call routed to it (or the cleanup's release): at once
   * when idle, else in its turn; refused once `signal` is aborted.
   */
  const turnOf = (entry: PooledConnection, signal: AbortSignal) => {
    if (signal.aborted) return Promise.reject(new RequestAbortedError());
    if (!entry.busy) {
      entry.busy = true;
      return Promise.resolve(entry);
    }
    return new Promise<PooledConnection>((resolve, reject) => {
      const onAbort = () => {
        const at = entry.waiting.indexOf(turn);
        if (at >= 0) entry.waiting.splice(at, 1);
        reject(new RequestAbortedError());
      };
      const turn = () => {
        signal.removeEventListener('abort', onAbort);
        resolve(entry);
      };
      entry.waiting.push(turn);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  };
  /**
   * For a call under no lock handle: an idle connection holding no lock;
   * else a new one, within the bound counting the opens in flight; else the
   * next ordinary connection given back. A connection holding a lock is
   * never taken here, idle or not: it is reserved for its lock's calls.
   */
  const anyIdle = async (signal: AbortSignal): Promise<PooledConnection> => {
    const taken = (entry: PooledConnection) => {
      entry.busy = true;
      return entry;
    };
    const free = pool.find(
      (entry) => !entry.busy && entry.heldLocks.count() === 0,
    );
    if (free !== undefined) return taken(free);
    if (pool.length + opening < options.parallelCalls) return opened();
    // At the bound with every ordinary connection leased (the others
    // reserved by their locks): the next one given back, one whose last
    // lock was released, or a place freed by a failed open. Every lock ends
    // with the run at the latest, so the wait ends.
    return new Promise<PooledConnection>((resolve, reject) => {
      let done = false;
      const settle = () => {
        done = true;
        signal.removeEventListener('abort', onAbort);
      };
      const waiter: AnyWaiter = {
        take: (entry) => {
          if (done) return false;
          settle();
          resolve(entry);
          return true;
        },
        fail: (error) => {
          if (done) return;
          settle();
          reject(error);
        },
      };
      const onAbort = () => {
        const at = anyWaiting.indexOf(waiter);
        if (at >= 0) anyWaiting.splice(at, 1);
        settle();
        reject(new RequestAbortedError());
      };
      anyWaiting.push(waiter);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  };
  return {
    connect: async () => {
      const first = await open();
      pooled(first, false);
      return first;
    },
    lease: (lockHandle) => {
      const routed =
        lockHandle === undefined
          ? undefined
          : pool.find((entry) => entry.heldLocks.holds(lockHandle));
      let leased: PooledConnection | undefined;
      let leasing: Promise<PooledConnection> | undefined;
      let returned = false;
      const lease = (signal: AbortSignal) => {
        leasing ??= (
          routed !== undefined ? turnOf(routed, signal) : anyIdle(signal)
        ).then((entry) => {
          if (returned) {
            // The call answered while its lease was pending: the
            // connection goes back at once, and the late take is refused.
            giveBack(entry);
            throw new RequestAbortedError();
          }
          leased = entry;
          return entry;
        });
        return leasing;
      };
      return {
        get heldLocks() {
          return (leased ?? routed)?.heldLocks ?? locks.none;
        },
        take: async (signal) => {
          const kind = statedSystemKind(options.systemType);
          if (options.kindRequired && kind === undefined) {
            throw new ServerRefusal('system_type_required');
          }
          if (lockHandle !== undefined && routed === undefined) {
            // A lock no session of this run holds: no connection is its.
            throw new Error(lockNotHeldWords(locks.none));
          }
          throwIfRequestAborted(signal);
          const entry = await lease(signal);
          let current = entry.connection;
          if (spent(current)) {
            // Its session ended in SAP: the locks held in it went with it.
            entry.heldLocks.mainSessionEnded();
            void endConnection(current);
            current = await open();
            entry.connection = current;
          }
          const conflict = admitOnKind(current, kind);
          if (conflict !== undefined) throw conflict;
          return current;
        },
        release: () => {
          if (returned) return;
          returned = true;
          if (leased !== undefined) giveBack(leased);
          leased = undefined;
        },
      };
    },
    releaseLocks: async (signal) => {
      let all = true;
      for (const entry of [...pool]) {
        if (entry.heldLocks.count() === 0) continue;
        // The session's turn: no UNLOCK goes into a session while a call
        // is in flight on it. Only the host's shutdown cuts the wait; then
        // nothing is sent, and the session's logoff ends the lock.
        let turn = false;
        try {
          await turnOf(entry, signal);
          turn = true;
        } catch {
          // Aborted: `releaseHeld` sends nothing under the aborted signal.
        }
        try {
          // Every session is handled, whatever an earlier one answered.
          const released = await runWithRequestSignal(signal, () =>
            entry.heldLocks.releaseHeld(signal),
          );
          if (!released) all = false;
        } finally {
          if (turn) giveBack(entry);
        }
      }
      return all;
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
 * dispatch.
 */
export function detachedContext(
  snapshot: ScriptRunSnapshot,
  run: object,
  parallelCalls: number,
  front?: DetachedFront | undefined,
): DetachedRun {
  const locks = runState();
  const { state } = locks;
  const pool = runConnectionPool({
    open: () => runAsOwner(run, () => snapshot.openConnection()),
    runState: locks,
    parallelCalls,
    systemType: snapshot.systemType,
    kindRequired: true,
  });
  const refusalAnswer = (error: unknown): FailureAnswer => {
    const read = readGuarded((thrown) => snapshot.readFailure(thrown), error);
    return read !== undefined ? answerRead(read) : return_error(error);
  };
  /**
   * The call site of one call at a time: each call it tracks takes a lease
   * of its own (routed by `lockHandle`), returned when the call answers.
   * `callSignal` is that call's script signal: a stop aborts it.
   */
  const siteFor = (
    lockHandle: string | undefined,
    callSignal: AbortSignal | undefined,
  ): CallSite => {
    let lease: RunLease | undefined;
    const take = (signal: AbortSignal) => {
      if (lease === undefined) {
        return Promise.reject(new Error('a run call took no lease'));
      }
      return lease.take(signal);
    };
    const track = <T>(
      name: string,
      work: (signal: AbortSignal) => Promise<T>,
    ) => {
      const requestContext = snapshot.requestContext;
      const own = pool.lease(lockHandle);
      lease = own;
      return trackRunCall(
        run,
        name,
        callSignal,
        (fn) =>
          requestContext === undefined
            ? fn()
            : runWithRequestContext(requestContext, fn),
        (signal) => work(signal).finally(() => own.release()),
      );
    };
    return {
      tools: snapshot.tools,
      track,
      refusalAnswer,
      logger: snapshot.logger,
      state,
      get heldLocks() {
        return lease?.heldLocks ?? locks.none;
      },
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
        reserve: () => ({
          refused: new ServerRefusal('envelopes_unavailable'),
        }),
        release: () => undefined,
        record: () =>
          Promise.reject(new ServerRefusal('envelopes_unavailable')),
      },
      batch: {
        owner: undefined,
        openFor: () => false,
        inDebuggerBatch: () => false,
        record: () =>
          Promise.reject(new ServerRefusal('batch_mode_unavailable')),
      },
      background: {
        // A script's `background` is refused before admission: every call
        // runs in the call.
        requested: () => false,
        longReadInBackground: () => false,
        start: () =>
          Promise.reject(new ServerRefusal('background_runs_unavailable')),
      },
      // A run's call is inside the long session that started the run.
      sessionAdmission: () => undefined,
      runConnectionless: async (call, args, signal) => {
        if (snapshot.resources === undefined) {
          return refused(scriptExcludedWords('a connectionless tool'));
        }
        try {
          throwIfRequestAborted(signal);
          const result = await call(
            {
              connection: noConnection,
              logger: snapshot.logger,
              resources: snapshot.resources(signal),
            },
            args,
          );
          return plainToolAnswer({ result });
        } catch (error) {
          return refusalAnswer(error);
        }
      },
      // The run's connection source, pinned in `connectionAcquisition.test.ts`:
      // `get` checks the system kind on every take, as `getConnection` does.
      connections: {
        get: (signal) => take(signal),
        // Each call holds its leased connection until it answers: no other
        // call sends on it, so the call's flow is its own.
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
  };
  /** The lock handle a call names, read by its tool's own declaration. */
  const lockHandleOf = (name: string, args: JsonValue) => {
    const heldLockOf = snapshot.tools.get(name)?.entry.heldLockOf;
    return heldLockOf !== undefined && isJsonObject(args)
      ? heldLockOf(args)
      : undefined;
  };
  const context: RunContext = {
    connect: () => pool.connect(),
    sameUser: async (connection) =>
      sameSapUser(snapshot.expectedUser, await snapshot.sapUserOf(connection)),
    dispatch: async (name, args, signal) => {
      const callSite = siteFor(lockHandleOf(name, args), signal);
      if (front === undefined) {
        return dispatchScriptCall(callSite, name, args);
      }
      return scriptedDispatch(
        front.scripted,
        front.map,
        name,
        args,
        signal,
        () => dispatchScriptCall(callSite, name, args),
        { notOfferedWords: true },
      ).catch((thrown: unknown) => refusalAnswer(thrown));
    },
    // As the run's, in the starting call's request context: a connection
    // an unlock opens is the run's.
    releaseLocks: (signal) =>
      runAsOwner(run, () =>
        snapshot.requestContext === undefined
          ? pool.releaseLocks(signal)
          : runWithRequestContext(snapshot.requestContext, () =>
              pool.releaseLocks(signal),
            ),
      ),
    dispose: () => locks.dispose(),
    logger: snapshot.logger,
  };
  return { callSite: () => siteFor(undefined, undefined), context };
}

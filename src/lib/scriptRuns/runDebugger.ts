/**
 * A script run's own debugger (spec "The debugger in a script"): a script
 * is the user automated, so its calls reach every debugger tool the model
 * has — but the debug session they work on belongs to the run, never to the
 * server instance whose call started it.
 *
 * - **One `DebuggerInstance` per run**, created by the first call that asks
 *   for it, inside that call's scope — so the SAP ids are resolved as the
 *   tools resolve them (`resolveDebuggerIds`: the request scope, then the
 *   environment) — and attached to the run's state: the handle a start
 *   answers is the run's state's, and only that run's calls are admitted
 *   with it.
 * - **Its connections are the run's**: opened through the debugger's own
 *   ports from the connection of the call's session, under the run as owner.
 *   An open still pending when the run's cleanup begins is no longer waited
 *   for; its connection is ended on arrival (the run is latched).
 * - **The run's cleanup ends it** (`end`), before the run's sessions end and
 *   its connections are logged off: the debugger's own end, the path of the
 *   model's `DebugStop` and `dispose()` — an AMDP stop waiting for a
 *   debuggee goes on at once, then both sides stop: the listener stopped
 *   (which deletes the key's breakpoints; they are deleted by id only when
 *   that stop fails), a held debuggee released. Because no call follows a
 *   run's end, it also stops the listener of every identity a compact `end`
 *   left behind and releases a debuggee a listen caught and no call
 *   attached (`DebugSessionOptions.runOwned`). It runs
 *   under the run's cleanup permit (`withCleanupPermit`): where only a
 *   polling connection is left, the control connection the stop needs is
 *   still opened; any other open of the latched run stays refused. What SAP
 *   keeps after a final refusal comes back as notes; what could not be
 *   undone as failures.
 * - **It shares the SAP user's one debugging slot** (the owner's decision,
 *   2026-12-13, on SAP's measured semantics): breakpoints belong to the SAP
 *   user (with the request user, in user mode), the listener conflict is
 *   keyed by the IDE id, and a stopListener is the user's — it ends whoever
 *   of that user listens. So a run's cleanup can end the listener, and
 *   delete the breakpoints, of the model or an IDE debugging as the same
 *   SAP user and request user at the same time, as the model's own stop
 *   can; the race accepted for the model (2026-10-12) is accepted for runs.
 *   Isolation is the consumer's: another SAP user, or no parallel
 *   debugging.
 * - **From the run's latch on, only the cleanup sends**: a debugger request
 *   a call queued before the stop is refused when its turn comes, and a
 *   start's target is not launched on a connection that opened before it.
 *   Two requests of the AMDP client go on all the same (`amdpGoesOn`): its
 *   session's event read, from the run's stop until the cleanup settled —
 *   the stop's waits are answered in it —, and, while the cleanup runs, a
 *   `deleteDebuggee` from any flow: the session's read loop sends it for a
 *   debuggee the stop's last batch names at a break, and a script's own
 *   delete queued before the stop (`AmdpDebugCancel`) passes with it.
 * - **On the host's shutdown nothing is sent**: as for the model's debugger
 *   and for locks, the process logs off everything at once and SAP frees
 *   the listener. A cleanup under way when the shutdown begins is no longer
 *   waited for, and sends nothing more.
 * - **The host's breakpoint-conflict policy** (an embedder's, given to its
 *   own debugger) holds for the run's debugger too.
 * - **The state's own disposal sends nothing**: it runs after the run's
 *   logoffs, and the cleanup above already ended the debugger.
 */
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { isLatched } from '../activeTools';
import {
  createDebuggerInstance,
  type DebuggerInstance,
} from '../debugger/DebuggerInstance';
import { DebugCleanupError } from '../debugger/DebugSession';
import {
  type DebugFailure,
  describeFailures,
  thrownFailure,
} from '../debugger/failures';
import { type BreakpointConflict, resolveDebuggerIds } from '../debugger/ids';
import { liveAmdpPorts, liveDebugPorts } from '../debugger/ports';
import {
  hasCleanupPermit,
  runAsOwner,
  withCleanupPermit,
} from '../ownedConnections';
import {
  RequestAbortedError,
  raceRequestSignal,
  runWithRequestSignal,
} from '../requestSignal';
import {
  type InstanceState,
  type StatePart,
  StateUnavailableError,
} from '../state/InstanceState';
import { DEBUGGER_NOT_ENDED_WORDS } from './run';

/** What the cleanup of a run's debugger answers: each entry one line. */
export interface RunDebuggerEnd {
  /** What could not be undone. */
  readonly failures: readonly string[];
  /** What SAP answered that is no debt: a final refusal, the breakpoints it keeps. */
  readonly notes: readonly string[];
}

/** A run's debugger: taken by its calls, ended by its cleanup. */
export interface RunDebugger {
  /**
   * The run's debugger, created by the first call and attached to the run's
   * state; refused (`StateUnavailableError`) once the run's cleanup began.
   */
  take(): DebuggerInstance;
  /**
   * The cleanup's step: the debugger ended on the connections the run still
   * holds, before they are logged off. `shutdown` is aborted by the host's
   * shutdown alone: then nothing is sent, and a cleanup under way is not
   * waited for. Never throws.
   */
  end(shutdown: AbortSignal): Promise<RunDebuggerEnd>;
  /**
   * The host's shutdown began (the owner's `killAll()` too, which sets no
   * process latch): from here on no debugger request of the run is sent,
   * the AMDP event read included.
   */
  shutdown(): void;
}

const NOTHING: RunDebuggerEnd = { failures: [], notes: [] };

/** Whether a member of a debugger client is one of its methods. */
function isMethod(member: unknown): member is (...args: unknown[]) => unknown {
  return typeof member === 'function';
}

/** A session's open, as its ports declare it. */
type Open<O, S> = (origin: O, session?: S) => Promise<IAbapConnection>;

/**
 * The debugger of `run` (the connections' owner), its state part attached
 * to `state` at its creation. Its sessions work on the live debugger ports;
 * `scope` runs the cleanup in the starting call's request scope, as every
 * call of the run runs.
 */
export function runDebugger(options: {
  readonly run: object;
  readonly state: InstanceState;
  /** The host's breakpoint-conflict policy, where the request scope states none. */
  readonly breakpointConflict?: BreakpointConflict | undefined;
  readonly scope: <T>(fn: () => T) => T;
}): RunDebugger {
  const { run, state } = options;
  /** Aborted when the run's cleanup begins. */
  const closing = new AbortController();
  /** The host's shutdown began while the cleanup ran, or before it. */
  let shutdownBegan = false;
  /** The run's debugger cleanup settled, or was not to run. */
  let settled = false;
  let created: DebuggerInstance | undefined;

  /**
   * The run takes no new debugger work: it is latched (its stop, its end —
   * before its cleanup reaches the debugger, while it still joins its
   * sub-runs — or the host's shutdown), or its cleanup began.
   */
  const stopped = (): boolean => closing.signal.aborted || isLatched(run);

  /**
   * Whether a debugger request may be sent here: any, until the run is
   * stopped; from then on the cleanup's own alone (its permit) — work a
   * call queued before the stop sends nothing once its turn comes — and
   * none once the host's shutdown began.
   */
  const maySend = (): boolean =>
    stopped() ? !shutdownBegan && hasCleanupPermit(run) : true;

  /**
   * Whether a read the cleanup depends on may still be sent: from the run's
   * stop until its debugger cleanup settled, and never once the host's
   * shutdown began.
   */
  const mayRead = (): boolean => !settled && !shutdownBegan && !isLatched();

  /**
   * What of the AMDP client goes on where `maySend()` refuses it: the
   * session's event read, from the run's stop until its cleanup settled —
   * the stop's waits are answered in it —, and, while the cleanup runs, the
   * delete of a debuggee that read's last batch names at a break (the read
   * loop runs outside the cleanup's own flow, so without its permit).
   */
  const amdpGoesOn = (key: PropertyKey): boolean =>
    mayRead() &&
    (key === 'getEvents' ||
      (key === 'deleteDebuggee' && closing.signal.aborted));

  /**
   * `client`, each request of it refused where `maySend()` says so — but
   * those `goesOn` admits.
   */
  const guarded = <T extends object>(
    client: T,
    goesOn: (key: PropertyKey) => boolean = () => false,
  ): T =>
    new Proxy(client, {
      get: (target, key, receiver) => {
        const member: unknown = Reflect.get(target, key, receiver);
        if (!isMethod(member)) return member;
        return (...args: unknown[]) =>
          maySend() || goesOn(key)
            ? member.apply(target, args)
            : Promise.reject(new RequestAbortedError());
      },
    });

  /**
   * A launch of a target for the run's debugger (a start's `run`), refused
   * where `maySend()` says so: its connection may have opened before the
   * run was stopped.
   */
  const launched =
    <A extends unknown[], R>(
      launch: (...args: A) => Promise<R>,
    ): ((...args: A) => Promise<R>) =>
    (...args) =>
      maySend() ? launch(...args) : Promise.reject(new RequestAbortedError());

  /**
   * An open of the run's debugger: awaited only until the cleanup begins —
   * the open runs on, and its connection is ended on arrival —; the
   * cleanup's own opens (under its permit) are awaited whole, and none is
   * made once the host's shutdown began.
   */
  const gated =
    <O, S>(open: Open<O, S>): Open<O, S> =>
    (origin, session) => {
      // The host's shutdown began — the owner's `killAll()` too, which sets
      // no process latch —: no connection is opened any more, the
      // cleanup's own included.
      if (shutdownBegan) return Promise.reject(new RequestAbortedError());
      if (hasCleanupPermit(run)) return open(origin, session);
      if (stopped()) return Promise.reject(new RequestAbortedError());
      return raceRequestSignal(open(origin, session), closing.signal);
    };

  const make = (): DebuggerInstance => {
    const abap = liveDebugPorts();
    const amdp = liveAmdpPorts();
    const made = createDebuggerInstance(resolveDebuggerIds(), {
      ports: {
        abap: {
          ...abap,
          openConnection: gated((origin, session) =>
            abap.openConnection(origin, session),
          ),
          abapDebugger: (connection, onConflict) =>
            guarded(abap.abapDebugger(connection, onConflict)),
          run: launched((connection, target, debuggee) =>
            abap.run(connection, target, debuggee),
          ),
        },
        amdp: {
          ...amdp,
          openConnection: gated((origin, session) =>
            amdp.openConnection(origin, session),
          ),
          amdpDebugger: (connection) =>
            guarded(amdp.amdpDebugger(connection), amdpGoesOn),
          run: launched((connection, target) => amdp.run(connection, target)),
        },
      },
      runOwned: true,
      ...(options.breakpointConflict !== undefined
        ? { breakpointConflict: options.breakpointConflict }
        : {}),
    });
    const part: StatePart = {
      holdsState: () => made.holdsState(),
      pending: () => made.pending(),
      failures: () => made.failures(),
      observe: (onChange) => made.observe(onChange),
      // The run's cleanup ends the debugger, before the logoffs; the
      // state's disposal comes after them and sends nothing.
      dispose: () => Promise.resolve(),
    };
    state.attach(part);
    return made;
  };

  const lines = (entries: readonly DebugFailure[]): string[] =>
    entries.map((entry) => describeFailures([entry]));

  return {
    shutdown: () => {
      shutdownBegan = true;
    },
    take: () => {
      if (stopped()) throw new StateUnavailableError();
      created ??= make();
      return created;
    },
    end: async (shutdown) => {
      closing.abort();
      const made = created;
      // The host's shutdown: nothing is sent — the process's logoffs end
      // what the debugger held, and SAP frees the listener.
      if (made === undefined || shutdown.aborted || isLatched()) {
        settled = true;
        return NOTHING;
      }
      // A shutdown that begins while the cleanup runs: it sends nothing more.
      shutdown.addEventListener(
        'abort',
        () => {
          shutdownBegan = true;
        },
        { once: true },
      );
      // The run's end is the model's stop of both sides (`stop()`), which
      // answers the notes that are no debt — SAP's final refusal, the
      // breakpoints it keeps — for the run's answer. Not `dispose()`: that
      // ends the AMDP stop's wait at once (`endWaits`), and the run's
      // logoffs follow this stop — it waits, as the model's `AmdpDebugStop`
      // does, for a cancelled AMDP debuggee's end before the stop (measured
      // 2026-10-19: a stop and logoffs sent before it leave the AMDP
      // debugger's sessions alive).
      // Its waits end with what they wait for or with the host's shutdown,
      // not with the starting call's own signal: a cancelled run is cleaned
      // up like any other.
      const ended = runAsOwner(run, () =>
        options.scope(() =>
          runWithRequestSignal(shutdown, () =>
            withCleanupPermit(run, () => made.stop()),
          ),
        ),
      );
      try {
        return {
          failures: [],
          notes: lines(await raceRequestSignal(ended, shutdown)),
        };
      } catch (error) {
        // Cut by the host's shutdown: as if it had begun before.
        if (shutdown.aborted) return NOTHING;
        const cleanup = error instanceof DebugCleanupError ? error : undefined;
        const failures =
          cleanup !== undefined
            ? [...cleanup.failures]
            : [thrownFailure(error, 'stop')];
        const notAttempted = cleanup?.notAttempted ?? [];
        return {
          failures: [
            `${DEBUGGER_NOT_ENDED_WORDS}: ${describeFailures(failures)}${
              notAttempted.length > 0
                ? `; not attempted: ${notAttempted.join(', ')}`
                : ''
            }`,
          ],
          notes: lines(cleanup?.notes ?? []),
        };
      } finally {
        settled = true;
      }
    },
  };
}

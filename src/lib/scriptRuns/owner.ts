/**
 * The owner of a process's script runs (spec §5): the host creates one
 * beside its store (`IScriptRuns`) and its runner, and hands it to its
 * server instances — no module global holds a run.
 *
 * - **It holds each run from its reservation until the store kept its
 *   terminal record** (`ScriptRun`); while it holds a run, a get and a list
 *   answer from it, after the session check. A record the store refused stays
 *   here, ended, with `store_failure`, until it is discarded — unless the
 *   refusal was its session's end (`state_unavailable`): then it is let go,
 *   and nothing of the ended session stays.
 * - **A run is its starting session's** (spec §5): every get, stop and
 *   discard is asked with the caller's session store (`SessionScriptRuns`,
 *   bound to the call's session key); a held run answers only when its
 *   captured key is the caller's, the store only for that key. A handle is
 *   an identifier, never authorization: an unknown handle and another
 *   session's answer the same.
 * - **Stop** (spec §2.3): a `starting`, `running` or `finishing` run is
 *   stopped and answered `stopped` once its record was asked; a run already
 *   stopping is joined; a run in cleanup after its script ended is awaited
 *   and answered with its state; an ended run is discarded — the store's
 *   `discard` first, the held record dropped only when it succeeded — and
 *   leaves a trace (its times, never its result) that its task answers
 *   `cancelled` until its session ends (`discardedTask`).
 * - **The runs of one call** (RunScripts, `callScriptRuns`): held like any
 *   run, under the session's key — the session's end and the shutdown stop
 *   them —, but never shown or touched by `list`, `get` and `stop`; each
 *   call's scope (`openCall`) is stopped by the same ends.
 * - **A script's sub-runs** (its own `RunScript`): started
 *   through the ports the owner gives each run (`nestedScriptRunPorts`),
 *   call-local runs under the top run's session key and instance, refused
 *   beyond `scriptNestingDepth`. A run's stop stops its sub-runs first and
 *   its cleanup joins them, so every end here — a stop, a session's cut,
 *   the shutdown — ends the whole tree.
 * - **Its children**: every child whose end is not confirmed stays in its
 *   set until its `exit`; `killAll()` (the host's shutdown, at its start and
 *   again when forced) stops every run and kills every child, synchronously,
 *   and no run starts after it; `joined()` resolves once every run ended.
 *
 * No timer: every wait ends by an event.
 */

import { isLatched } from '../activeTools';
import { ServerRefusal } from '../auth/serverRefusal';
import type { IResourceStore } from '../resources/index.js';
import type { ScriptRunChildren } from '../shutdownSequence';
import type { HeldLockEntry } from '../state/heldLocks';
import type { SessionKey } from '../state/sessionKeys';
import {
  answerMaxKbRefusal,
  DEFAULT_SCRIPT_ANSWER_MAX_KB,
  isAnswerMaxKb,
} from './answerMaxKb';
import { CallScope } from './callRuns';
import type {
  IScriptRuns,
  ScriptRunAnswer,
  ScriptRunListing,
} from './contract';
import {
  DEFAULT_PARALLEL_CALLS,
  DEFAULT_SCRIPT_NESTING_DEPTH,
  DEFAULT_SCRIPT_RUNS_PARALLEL,
  isNestingDepth,
  isParallelCalls,
  nestingDepthRefusal,
  parallelCallsRefusal,
} from './parallelCalls';
import { nestedScriptRunPorts } from './port';
import { isRfcModuleName } from './rfcModuleName';
import type {
  RunnerChild,
  ScriptRun,
  ScriptRunner,
  ScriptRunStoppedBy,
} from './run';
import type { SessionScriptRuns } from './sessionRuns';
import {
  type ScriptRunStartInput,
  type StartAnswer,
  type StartPort,
  type StartRefusal,
  startScriptRun,
} from './start';

/** A stop's answer (spec §2.3). */
export type StopAnswer =
  | {
      readonly handle: string;
      readonly state: 'stopped' | 'finished' | 'failed' | 'discarded';
    }
  | {
      readonly refused:
        | 'script_run_not_available'
        | 'script_run_discard_failed';
    };

export interface ScriptRunOwnerOptions {
  /**
   * The host's resource store, served by the four resource tools; every
   * instance reaches it through its live-key registry, which must hold it
   * (an instance's or a host's own registry does).
   */
  readonly resources?: IResourceStore | undefined;
  /**
   * Where runs and their answers are kept: the host's store, keyed by
   * session. Reached only bound to a key through the live-key port
   * (`sessionScriptRuns`); the host's registry must hold it, so a session's
   * end drops its records (`endSession`).
   */
  readonly store: IScriptRuns;
  /** The host's runner: launches a child and reads its messages. */
  readonly runner: ScriptRunner;
  /** The clock of `started_at` / `ended_at`; for tests. */
  readonly now?: (() => Date) | undefined;
  /**
   * How many SAP sessions a run may use at once: its session keys run from 0
   * to this number minus 1, and the runner keeps at most this many calls in
   * flight. A whole number of at least 1, handed to every run and its runner;
   * absent, `DEFAULT_PARALLEL_CALLS`; any other value makes the constructor
   * throw (`parallelCallsRefusal`).
   */
  readonly parallelCalls?: number | undefined;
  /**
   * How many scripts of one RunScripts call run at once: the call's own
   * bound, apart from the session's run limit and from `parallelCalls`. A
   * whole number of at least 1; absent, `DEFAULT_SCRIPT_RUNS_PARALLEL`; any
   * other value makes the constructor throw (`parallelCallsRefusal`).
   */
  readonly scriptRunsParallel?: number | undefined;
  /**
   * How many levels of scripts a script may start below itself: 0, no
   * script runs a script; 1, a script the model started runs scripts and
   * those run none. A whole number of at least 0; absent,
   * `DEFAULT_SCRIPT_NESTING_DEPTH`; any other value makes the constructor
   * throw (`nestingDepthRefusal`).
   */
  readonly scriptNestingDepth?: number | undefined;
  /**
   * The threshold of a script's answer, in KiB: a whole number of at least
   * 1; absent, `DEFAULT_SCRIPT_ANSWER_MAX_KB`; any other value makes the
   * constructor throw (`answerMaxKbRefusal`). Read once into
   * `answerMaxBytes`.
   */
  readonly answerMaxKb?: number | undefined;
  /**
   * The function modules a script may call with `mcp.rfcCall` on an RFC
   * destination: exact names (1 to 30 characters of `A`–`Z`, `0`–`9`, `_`,
   * `/`; no pattern). Absent or empty: no module is called. A name that is
   * not one makes the constructor throw (`rfcModuleRefusal`). The launchers
   * read it from the config file's `rfc.allow` (`readRfcAllow`).
   */
  readonly rfcModules?: readonly string[] | undefined;
}

/** The refusal of an `rfcModules` entry that is no function module name: fixed words, its index. */
export function rfcModuleRefusal(index: number): string {
  return `rfcModules[${index}] is not a function module name: 1 to 30 characters of A-Z, 0-9, _ and /`;
}

/** A call the owner does not open: the host's shutdown began. */
export interface CallRefusal {
  readonly refused: 'shutdown';
}

const NOT_AVAILABLE = { refused: 'script_run_not_available' } as const;

/**
 * How `stop` and `cancel` find a run (`lookUp`): held by the owner, or a
 * reservation stopped as it was held; a kept record no start holds; or not
 * available.
 */
type Found =
  | { readonly held: 'held' | 'reserved'; readonly run: ScriptRun }
  | { readonly kept: ScriptRunAnswer }
  | 'not-available';

/** What a discarded run's task still answers: its times, never its result. */
export interface DiscardedTask {
  /** The run's `started_at`. */
  readonly createdAt: string;
  /** The run's `ended_at`, else its `started_at`. */
  readonly lastUpdatedAt: string;
}

/** A discarded run's trace, under the session it was discarded in. */
interface DiscardedTrace extends DiscardedTask {
  readonly runs: SessionScriptRuns;
}

/** Stops waiting for a start to hold their handle (`heldAfterReservations`). */
interface AwaitingHold {
  /** The first stop's `stopped_by`. */
  readonly by: ScriptRunStoppedBy;
  /** The reservations under way at the first stop, until each settled. */
  readonly pending: Set<object>;
  readonly answers: Array<(run: ScriptRun | undefined) => void>;
}

/**
 * Whether a held run is the caller's: its captured session key is the
 * caller's, and that session is live — a key no longer live reaches no held
 * run either; the store's port then answers `state_unavailable`.
 */
function sameSession(run: ScriptRun, runs: SessionScriptRuns): boolean {
  return runs.key !== undefined && run.runs.key === runs.key && runs.live();
}

/** Whether a held run is one a session's tools see: never a call's own. */
function visibleTo(run: ScriptRun, runs: SessionScriptRuns): boolean {
  return !run.callLocal && sameSession(run, runs);
}

export class ScriptRunOwner implements ScriptRunChildren {
  private readonly runs = new Map<string, ScriptRun>();
  private readonly children = new Set<RunnerChild>();
  /** Reservations not yet handed to `hold` (or ended without a run), one token each. */
  private readonly reservations = new Set<object>();
  /**
   * Stops of a handle the store already shows and no start holds yet, per
   * handle: the run is stopped as `hold` takes it, before its startup goes
   * on, and handed to those stops; when every reservation under way at the
   * first stop settled without it, they are answered `undefined`.
   */
  private readonly stopsAwaitingHold = new Map<string, AwaitingHold>();
  /** What waits for every reservation under way to settle (`joined`). */
  private readonly reservationWaiters: Array<() => void> = [];
  /** The open call scopes (RunScripts), until each one's close. */
  private readonly calls = new Set<CallScope>();
  /** `killAll()` ran: no call opens and no run starts from here. */
  private shutDown = false;
  /**
   * The runs `stop` discarded, per handle: the trace their task answers
   * (`discardedTask`) until their session ends — its times alone, never
   * its result; checked under the caller's session as a held run is. No
   * timer and no limit: an entry goes once its session is no longer live
   * (`dropEndedTraces`, at every use of the traces and at a session's cut).
   */
  private readonly discardedTraces = new Map<string, DiscardedTrace>();
  private readonly port: StartPort;
  readonly resources: IResourceStore | undefined;
  /** How many of a run's calls are in flight at once (`ScriptRunOwnerOptions.parallelCalls`). */
  readonly parallelCalls: number;
  /** How many scripts of one call run at once (`ScriptRunOwnerOptions.scriptRunsParallel`). */
  readonly scriptRunsParallel: number;
  /** How many levels of scripts a script may start below itself (`ScriptRunOwnerOptions.scriptNestingDepth`). */
  readonly scriptNestingDepth: number;
  /** The threshold of a script's answer in bytes (`ScriptRunOwnerOptions.answerMaxKb` × 1024). */
  readonly answerMaxBytes: number;
  /** The function modules a script may call (`ScriptRunOwnerOptions.rfcModules`), in order. */
  readonly rfcModules: readonly string[];
  /**
   * The host's store of runs: bound to a key before any use
   * (`sessionScriptRuns`), and held by the host's live-key registry.
   *
   * @internal Host-only.
   */
  readonly store: IScriptRuns;

  constructor(options: ScriptRunOwnerOptions) {
    const own = { ...options };
    this.resources = own.resources;
    this.store = own.store;
    const now = own.now ?? (() => new Date());
    const parallelCalls = own.parallelCalls ?? DEFAULT_PARALLEL_CALLS;
    if (!isParallelCalls(parallelCalls)) {
      throw new RangeError(parallelCallsRefusal('parallelCalls'));
    }
    this.parallelCalls = parallelCalls;
    const scriptRunsParallel =
      own.scriptRunsParallel ?? DEFAULT_SCRIPT_RUNS_PARALLEL;
    if (!isParallelCalls(scriptRunsParallel)) {
      throw new RangeError(parallelCallsRefusal('scriptRunsParallel'));
    }
    this.scriptRunsParallel = scriptRunsParallel;
    const scriptNestingDepth =
      own.scriptNestingDepth ?? DEFAULT_SCRIPT_NESTING_DEPTH;
    if (!isNestingDepth(scriptNestingDepth)) {
      throw new RangeError(nestingDepthRefusal('scriptNestingDepth'));
    }
    this.scriptNestingDepth = scriptNestingDepth;
    const answerMaxKb = own.answerMaxKb ?? DEFAULT_SCRIPT_ANSWER_MAX_KB;
    if (!isAnswerMaxKb(answerMaxKb)) {
      throw new RangeError(answerMaxKbRefusal('answerMaxKb'));
    }
    this.answerMaxBytes = answerMaxKb * 1024;
    const rfcModules = [...(own.rfcModules ?? [])];
    rfcModules.forEach((name, index) => {
      if (!isRfcModuleName(name)) throw new RangeError(rfcModuleRefusal(index));
    });
    this.rfcModules = Object.freeze(rfcModules);
    this.port = {
      runner: own.runner,
      liveChildren: this.children,
      parallelCalls: this.parallelCalls,
      rfcModules: this.rfcModules,
      answerMaxBytes: this.answerMaxBytes,
      now,
      hold: (run, scope) => {
        this.runs.set(run.handle, run);
        if (scope !== undefined) {
          // Taken off at the run's end: a scope outliving it (the call's
          // other scripts) keeps nothing of an ended run.
          const off = scope.onStop((by) => {
            void run.stop(by);
          });
          void run.ended.then(off, off);
        }
        const awaiting = this.stopsAwaitingHold.get(run.handle);
        if (awaiting !== undefined) {
          this.stopsAwaitingHold.delete(run.handle);
          void run.stop(awaiting.by);
          for (const answer of awaiting.answers) answer(run);
        }
      },
      reserving: () => {
        const token = {};
        this.reservations.add(token);
        return () => {
          this.reservations.delete(token);
          if (this.reservations.size === 0) {
            for (const settled of this.reservationWaiters.splice(0)) settled();
          }
          for (const [handle, awaiting] of [...this.stopsAwaitingHold]) {
            awaiting.pending.delete(token);
            if (awaiting.pending.size > 0) continue;
            // Every reservation under way at the stop settled: none was it.
            this.stopsAwaitingHold.delete(handle);
            for (const answer of awaiting.answers) answer(undefined);
          }
        };
      },
      kept: (run) => {
        if (this.runs.get(run.handle) === run) this.runs.delete(run.handle);
      },
      closed: () => this.shutDown,
      nested: (run, input) =>
        nestedScriptRunPorts({
          owner: this,
          instance: input.instance,
          runs: input.runs,
          parent: run,
          source:
            'context' in input
              ? {
                  context: input.context,
                  ...(input.scripted !== undefined
                    ? { scripted: input.scripted }
                    : {}),
                }
              : { snapshot: input.snapshot },
        }),
    };
  }

  /**
   * Starts a run of the session `input.runs` is bound to (spec §5.2).
   * Refused `shutdown` once `killAll()` ran, nothing reserved; a start
   * whose reservation was pending then is stopped as it is held
   * (`host_shutdown`), nothing opened.
   */
  start(input: ScriptRunStartInput): Promise<StartAnswer | StartRefusal> {
    return startScriptRun(this.port, input);
  }

  /** The session's run `handle` (spec §4); `undefined` for an unknown handle and another session's alike. */
  async get(
    handle: string,
    runs: SessionScriptRuns,
  ): Promise<ScriptRunAnswer | undefined> {
    const run = this.visible(handle);
    if (run !== undefined) {
      return sameSession(run, runs) ? run.answer() : undefined;
    }
    return runs.get(handle);
  }

  /** The session's runs, `starting` ones included: the held ones as held. */
  async list(runs: SessionScriptRuns): Promise<ScriptRunListing[]> {
    const held = [...this.runs.values()].filter((run) => visibleTo(run, runs));
    const heldHandles = new Set(held.map((run) => run.handle));
    const kept = await runs.list();
    return [
      ...held.map((run) => run.listing()),
      ...kept.filter((listing) => !heldHandles.has(listing.handle)),
    ];
  }

  /** Stops the session's run `handle`, or discards it once ended (spec §2.3). */
  async stop(
    handle: string,
    runs: SessionScriptRuns,
    by: ScriptRunStoppedBy,
  ): Promise<StopAnswer> {
    // A held run is found in this tick: a stop decides before any await.
    const found =
      this.heldFound(handle, runs) ?? (await this.lookUp(handle, runs, by));
    if (found === 'not-available') return NOT_AVAILABLE;
    // Ended and not live: discarded.
    if ('kept' in found) return this.discard(handle, runs, found.kept);
    const { run } = found;
    if (found.held === 'held' && run.recorded) {
      return this.discard(handle, runs, run.answer(), run);
    }
    // Stopped, or joined; a reservation stopped as it was held: its own end
    // answers, wherever the owner keeps it by then.
    await run.stop(by);
    return { handle, state: run.terminalState() ?? 'failed' };
  }

  /**
   * Cancels the session's run `handle` (a task's `tasks/cancel`, spec §3):
   * found as `stop` finds it (`lookUp`); a run a stop still changes is
   * stopped (`stopped_by` `stop`: its sub-runs too, its cleanup run) and
   * answered `stopped`, a run already stopping is joined and answered
   * `stopped`; an ended run — kept, or in its cleanup after its script
   * ended — answers `ended` and is never discarded. `not-available`: an
   * unknown handle and another session's alike.
   */
  async cancel(
    handle: string,
    runs: SessionScriptRuns,
  ): Promise<'stopped' | 'ended' | 'not-available'> {
    const found =
      this.heldFound(handle, runs) ?? (await this.lookUp(handle, runs, 'stop'));
    if (found === 'not-available') {
      // A run `stop` discarded is ended, not unknown: its trace answers.
      return this.discardedTask(handle, runs) === undefined ? found : 'ended';
    }
    if ('kept' in found) return 'ended';
    const { run } = found;
    if (found.held === 'held' && run.recorded) return 'ended';
    await run.stop('stop');
    return run.terminalState() === 'stopped' ? 'stopped' : 'ended';
  }

  /**
   * The session's run `handle` as `stop` and `cancel` find it (spec §2.3),
   * once no held run answered (`heldFound`): the store is read, and an
   * asynchronous store may answer before or after a start takes the run, so
   * the live run is looked up again (`heldFound`); a record the store shows
   * `starting` or `running` that no start holds yet may be a reservation not
   * yet handed over, awaited (`heldAfterReservations`, stopped `by` as it is
   * held: `reserved`); else a kept record no start holds (`kept`, as kept).
   * `not-available`: an unknown handle and another session's alike.
   */
  private async lookUp(
    handle: string,
    runs: SessionScriptRuns,
    by: ScriptRunStoppedBy,
  ): Promise<Found> {
    const kept = await runs.get(handle);
    if (kept === undefined) return 'not-available';
    const held = this.heldFound(handle, runs);
    if (held !== undefined) return held;
    if (kept.state === 'starting' || kept.state === 'running') {
      const run = await this.heldAfterReservations(handle, by);
      if (run !== undefined) return { held: 'reserved', run };
    }
    return { kept };
  }

  /**
   * The held run `handle`, synchronously: `held` when it is the caller's,
   * `not-available` when another session's; `undefined` when none is held.
   */
  private heldFound(
    handle: string,
    runs: SessionScriptRuns,
  ): Found | undefined {
    const run = this.visible(handle);
    if (run === undefined) return undefined;
    return sameSession(run, runs) ? { held: 'held', run } : 'not-available';
  }

  /**
   * The run `handle` once a start holds it: an asynchronous store may show
   * a reservation before its start holds the run, so a stop of a handle the
   * store knows and the owner does not is left for `hold` — the run stopped
   * as it is held, before its startup opens anything — and answered with
   * that run as soon as it is held, no timer, whatever other reservation is
   * still under way. The reservation that made the handle began before the
   * store showed it, so it is among those under way now, unless it was
   * handed over already. `undefined`: every reservation under way settled
   * without it — the store's record is no run this owner holds.
   */
  private heldAfterReservations(
    handle: string,
    by: ScriptRunStoppedBy,
  ): Promise<ScriptRun | undefined> {
    const held = this.visible(handle);
    if (held !== undefined || this.reservations.size === 0) {
      return Promise.resolve(held);
    }
    return new Promise<ScriptRun | undefined>((answer) => {
      const awaiting = this.stopsAwaitingHold.get(handle);
      if (awaiting !== undefined) {
        // A stop already waits for this handle: joined, its stop decides.
        awaiting.answers.push(answer);
        return;
      }
      this.stopsAwaitingHold.set(handle, {
        by,
        pending: new Set(this.reservations),
        answers: [answer],
      });
    });
  }

  /**
   * The locks the runs `instance` started hold now, per run (its handle),
   * runs holding none left out: a long session's close is refused while one
   * is held.
   */
  heldLocksOf(instance: object): Array<{
    readonly run: string;
    readonly locks: readonly HeldLockEntry[];
    readonly inFlight: number;
  }> {
    return [...this.runs.values()]
      .filter((run) => run.instance === instance)
      .map((run) => {
        const { held, inFlight } = run.heldLocks();
        return { run: run.handle, locks: held, inFlight };
      })
      .filter((entry) => entry.locks.length > 0 || entry.inFlight > 0);
  }

  /**
   * The session-ending close (`cutScriptRuns`): stops every run `instance`
   * started that a stop still changes (`stopped_by` `by`), and joins those
   * already stopping or in cleanup — their own end, never a second stop;
   * resolves once each ended.
   */
  cutBy(instance: object, by: ScriptRunStoppedBy): Promise<void> {
    this.dropEndedTraces();
    const cut = this.cut(
      [...this.runs.values()].filter((run) => run.instance === instance),
      by,
    );
    this.stopCalls((scope) => scope.instance === instance, by);
    return cut;
  }

  /**
   * The end of the session `key` where no instance close names its runs
   * (an exporter's server session): stops every run of that key a stop
   * still changes (`stopped_by` `by`), joins the others; resolves once each
   * ended.
   */
  cutSession(key: SessionKey, by: ScriptRunStoppedBy): Promise<void> {
    this.dropEndedTraces();
    const cut = this.cut(
      [...this.runs.values()].filter((run) => run.runs.key === key),
      by,
    );
    this.stopCalls((scope) => scope.key === key, by);
    return cut;
  }

  /**
   * Opens one call's scope (RunScripts) for the session `key`, started by
   * `instance`: found from here by `cutSession(key)`, `cutBy(instance)` and
   * `killAll()`, until its `close()`. Refused once the host's shutdown
   * began (`killAll()`, or the process latch): the call starts nothing.
   */
  openCall(key: SessionKey, instance: object): CallScope | CallRefusal {
    if (this.shutDown || isLatched()) return { refused: 'shutdown' };
    const scope = new CallScope(key, instance, (closed) => {
      this.calls.delete(closed);
    });
    this.calls.add(scope);
    return scope;
  }

  /** Stops every open call scope `which` names (`by`), synchronously. */
  private stopCalls(
    which: (scope: CallScope) => boolean,
    by: ScriptRunStoppedBy,
  ): void {
    for (const scope of [...this.calls]) {
      if (which(scope)) scope.stop(by);
    }
  }

  /** The held run `handle` a session's tools may see: never a call's own. */
  private visible(handle: string): ScriptRun | undefined {
    const run = this.runs.get(handle);
    return run === undefined || run.callLocal ? undefined : run;
  }

  /**
   * Stops each of `runs` a stop still changes, joins the others, and once
   * each ended lets go of those the owner still holds — a record the store
   * refused to keep (`store_failure`): its session is over, so nothing of it
   * stays.
   */
  private async cut(
    runs: readonly ScriptRun[],
    by: ScriptRunStoppedBy,
  ): Promise<void> {
    await Promise.all(
      runs.map((run) => (run.stoppable ? run.stop(by) : run.ended)),
    );
    for (const run of runs) {
      if (this.runs.get(run.handle) === run) this.runs.delete(run.handle);
    }
  }

  /**
   * The host's shutdown (spec §5.5), synchronous: every run a stop still
   * changes is stopped (`host_shutdown`); every run already stopping or in
   * its cleanup keeps its end, and its cleanup's lock releases are cut — no
   * UNLOCK is sent after this —; every child not confirmed ended is killed
   * (`SIGKILL`); then every open call scope is stopped (a listener's throw
   * contained by the scope), and no call opens from here. Idempotent.
   */
  killAll(): void {
    this.shutDown = true;
    for (const run of [...this.runs.values()]) void run.stop('host_shutdown');
    for (const child of [...this.children]) {
      try {
        child.kill('SIGKILL');
      } catch {
        // A child that cannot be signalled ends itself with its parent.
      }
    }
    // Last: a call's listener is consumer-side work, never in the way of
    // the kills.
    this.stopCalls(() => true, 'host_shutdown');
  }

  /**
   * Resolves once every run the owner holds ended (its record asked) — a
   * run with its sub-runs joined first, so the whole tree —, a run whose
   * reservation is still under way included: what the host's
   * orderly shutdown waits for after `killAll()` and its logoffs. No timer:
   * each run ends by its own cleanup.
   */
  async joined(): Promise<void> {
    for (;;) {
      // A reservation under way first (an asynchronous store): once it
      // settled its run is held — stopped at its hold after `killAll()` —
      // and joined below, through its cleanup and its record.
      if (this.reservations.size > 0) {
        await new Promise<void>((settled) => {
          this.reservationWaiters.push(settled);
        });
        continue;
      }
      const open = [...this.runs.values()].filter((run) => !run.recorded);
      if (open.length === 0) return;
      await Promise.all(open.map((run) => run.ended));
    }
  }

  /**
   * How many runs the owner holds: from their reservation until the store
   * kept their record (or their session ended).
   *
   * @internal Host-only.
   */
  heldRuns(): number {
    return this.runs.size;
  }

  /** How many children the owner still owns: those whose end is not confirmed. */
  liveChildren(): number {
    return this.children.size;
  }

  /**
   * The trace of the session's run `handle` that `stop` discarded: its
   * task's times; `undefined` for an unknown handle, another session's, a
   * run never discarded and a session that ended alike.
   */
  discardedTask(
    handle: string,
    runs: SessionScriptRuns,
  ): DiscardedTask | undefined {
    this.dropEndedTraces();
    const trace = this.discardedTraces.get(handle);
    if (trace === undefined) return undefined;
    if (runs.key === undefined || trace.runs.key !== runs.key) return undefined;
    if (!runs.live()) return undefined;
    return { createdAt: trace.createdAt, lastUpdatedAt: trace.lastUpdatedAt };
  }

  /** The traces of sessions no longer live go: their session ended. */
  private dropEndedTraces(): void {
    for (const [handle, trace] of this.discardedTraces) {
      if (!trace.runs.live()) this.discardedTraces.delete(handle);
    }
  }

  /**
   * The ended run's discard: the store's first (it accepts any state); the
   * held record is dropped only once it succeeded. A refusal changes nothing.
   */
  private async discard(
    handle: string,
    runs: SessionScriptRuns,
    ended: ScriptRunAnswer,
    held?: ScriptRun,
  ): Promise<StopAnswer> {
    let discarded: Awaited<ReturnType<SessionScriptRuns['discard']>>;
    try {
      discarded = await runs.discard(handle);
    } catch (error) {
      // The caller's session ended: its own refusal, as every call's.
      if (
        error instanceof ServerRefusal &&
        error.serverRefusal === 'state_unavailable'
      ) {
        throw error;
      }
      return { refused: 'script_run_discard_failed' };
    }
    if (discarded === 'refused') {
      return { refused: 'script_run_discard_failed' };
    }
    if (discarded === 'not-available' && held === undefined) {
      return NOT_AVAILABLE;
    }
    // The store holds it no more (or never kept it): the held record goes.
    if (held !== undefined && this.runs.get(handle) === held) {
      this.runs.delete(handle);
    }
    // Its task answers the discard until the session ends (owner,
    // 2026-12-16): the times alone, never the result.
    this.dropEndedTraces();
    this.discardedTraces.set(handle, {
      runs,
      createdAt: ended.started_at,
      lastUpdatedAt: ended.ended_at ?? ended.started_at,
    });
    return { handle, state: 'discarded' };
  }
}

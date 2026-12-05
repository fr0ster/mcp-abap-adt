/**
 * The owner of a process's script runs (spec §5): the host creates one
 * beside its store (`IScriptRuns`) and its runner, and hands it to its
 * server instances — no module global holds a run.
 *
 * - **It holds each run from its reservation until the store kept its
 *   terminal record** (`ScriptRun`); while it holds a run, a get and a list
 *   answer from it, after the owner check. A record the store refused stays
 *   here, ended, with `store_failure`, until it is discarded.
 * - **The handle is an identifier, never authorization:** every get, stop
 *   and discard compares the caller with the run's owner — the held run's,
 *   or the store's — before anything else; an unknown handle and someone
 *   else's answer the same.
 * - **Stop** (spec §2.3): a `starting`, `running` or `finishing` run is
 *   stopped and answered `stopped` once its record was asked; a run already
 *   stopping is joined; a run in cleanup after its script ended is awaited
 *   and answered with its state; an ended run is discarded — the store's
 *   `discard` first, the held record dropped only when it succeeded.
 * - **Its children**: every child whose end is not confirmed stays in its
 *   set until its `exit`; `killAll()` (the host's shutdown, at its start and
 *   again when forced) stops every run and kills every child, synchronously.
 *
 * No timer: every wait ends by an event.
 */

import type { IResourceStore } from '../resources/index.js';
import type { ScriptRunChildren } from '../shutdownSequence';
import type {
  IScriptRuns,
  ScriptRunAnswer,
  ScriptRunListing,
  ScriptRunOwnerKey,
} from './contract';
import type {
  RunnerChild,
  ScriptRun,
  ScriptRunner,
  ScriptRunStoppedBy,
} from './run';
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
  /** Where runs and their answers are kept: the host's store. */
  readonly store: IScriptRuns;
  /** The host's runner: launches a child and reads its messages. */
  readonly runner: ScriptRunner;
  /** The clock of `started_at` / `ended_at`; for tests. */
  readonly now?: (() => Date) | undefined;
}

const NOT_AVAILABLE = { refused: 'script_run_not_available' } as const;

/** Stops waiting for a start to hold their handle (`heldAfterReservations`). */
interface AwaitingHold {
  /** The first stop's `stopped_by`. */
  readonly by: ScriptRunStoppedBy;
  /** The reservations under way at the first stop, until each settled. */
  readonly pending: Set<object>;
  readonly answers: Array<(run: ScriptRun | undefined) => void>;
}

/** Whether two owners are the same caller. */
function sameOwner(a: ScriptRunOwnerKey, b: ScriptRunOwnerKey): boolean {
  return a.system === b.system && a.client === b.client && a.user === b.user;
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
  private readonly port: StartPort;
  readonly resources: IResourceStore | undefined;

  constructor(options: ScriptRunOwnerOptions) {
    const own = { ...options };
    this.resources = own.resources;
    const now = own.now ?? (() => new Date());
    this.port = {
      store: own.store,
      runner: own.runner,
      liveChildren: this.children,
      now,
      hold: (run) => {
        this.runs.set(run.handle, run);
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
    };
  }

  /** Starts a run for `input.owner` (spec §5.2). */
  start(input: ScriptRunStartInput): Promise<StartAnswer | StartRefusal> {
    return startScriptRun(this.port, input);
  }

  /** The owner's run `handle` (spec §4); `undefined` for an unknown handle and someone else's alike. */
  async get(
    handle: string,
    owner: ScriptRunOwnerKey,
  ): Promise<ScriptRunAnswer | undefined> {
    const run = this.runs.get(handle);
    if (run !== undefined) {
      return sameOwner(run.owner, owner) ? run.answer() : undefined;
    }
    return this.port.store.get(handle, owner);
  }

  /** The owner's runs, `starting` ones included: the held ones as held. */
  async list(owner: ScriptRunOwnerKey): Promise<ScriptRunListing[]> {
    const held = [...this.runs.values()].filter((run) =>
      sameOwner(run.owner, owner),
    );
    const heldHandles = new Set(held.map((run) => run.handle));
    const kept = await this.port.store.list(owner);
    return [
      ...held.map((run) => run.listing()),
      ...kept.filter((listing) => !heldHandles.has(listing.handle)),
    ];
  }

  /** Stops the owner's run `handle`, or discards it once ended (spec §2.3). */
  async stop(
    handle: string,
    owner: ScriptRunOwnerKey,
    by: ScriptRunStoppedBy,
  ): Promise<StopAnswer> {
    let run = this.runs.get(handle);
    if (run === undefined) {
      const kept = await this.port.store.get(handle, owner);
      if (kept === undefined) return NOT_AVAILABLE;
      // The store's answer may come after a start took the run (an
      // asynchronous store): the live run is looked up again, and a held
      // run is stopped or joined, never discarded as a record.
      run = this.runs.get(handle);
      if (
        run === undefined &&
        (kept.state === 'starting' || kept.state === 'running')
      ) {
        // A record no start holds yet may be a reservation not yet handed
        // over: the stop waits for its own handle's.
        const held = await this.heldAfterReservations(handle, by);
        if (held !== undefined) {
          // Stopped as it was held: its own end answers, wherever the
          // owner keeps it by then.
          await held.stop(by);
          return { handle, state: held.terminalState() ?? 'failed' };
        }
      }
      // Ended and not live: discarded.
      if (run === undefined) return this.discard(handle, owner, undefined);
    }
    if (!sameOwner(run.owner, owner)) return NOT_AVAILABLE;
    if (run.recorded) return this.discard(handle, owner, run);
    await run.stop(by);
    return { handle, state: run.terminalState() ?? 'failed' };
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
    const held = this.runs.get(handle);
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
   * The session-ending close (`cutScriptRuns`): stops every run `instance`
   * started that a stop still changes (`stopped_by` `by`), and joins those
   * already stopping or in cleanup — their own end, never a second stop;
   * resolves once each ended.
   */
  cutBy(instance: object, by: ScriptRunStoppedBy): Promise<void> {
    const ends = [...this.runs.values()]
      .filter((run) => run.instance === instance)
      .map((run) => (run.stoppable ? run.stop(by) : run.ended));
    return Promise.all(ends).then(() => undefined);
  }

  /**
   * The host's shutdown (spec §5.5), synchronous: every run a stop still
   * changes is stopped (`host_shutdown`) and every child not confirmed
   * ended is killed (`SIGKILL`). Idempotent.
   */
  killAll(): void {
    for (const run of [...this.runs.values()]) {
      if (run.stoppable) void run.stop('host_shutdown');
    }
    for (const child of [...this.children]) {
      try {
        child.kill('SIGKILL');
      } catch {
        // A child that cannot be signalled ends itself with its parent.
      }
    }
  }

  /** How many children the owner still owns: those whose end is not confirmed. */
  liveChildren(): number {
    return this.children.size;
  }

  /**
   * The ended run's discard: the store's first (it accepts any state); the
   * held record is dropped only once it succeeded. A refusal changes nothing.
   */
  private async discard(
    handle: string,
    owner: ScriptRunOwnerKey,
    held: ScriptRun | undefined,
  ): Promise<StopAnswer> {
    let discarded: Awaited<ReturnType<IScriptRuns['discard']>>;
    try {
      discarded = await this.port.store.discard(handle, owner);
    } catch {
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
    return { handle, state: 'discarded' };
  }
}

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
  /** Where runs and their answers are kept: the host's store. */
  readonly store: IScriptRuns;
  /** The host's runner: launches a child and reads its messages. */
  readonly runner: ScriptRunner;
  /** The clock of `started_at` / `ended_at`; for tests. */
  readonly now?: (() => Date) | undefined;
}

const NOT_AVAILABLE = { refused: 'script_run_not_available' } as const;

/** Whether two owners are the same caller. */
function sameOwner(a: ScriptRunOwnerKey, b: ScriptRunOwnerKey): boolean {
  return a.system === b.system && a.client === b.client && a.user === b.user;
}

export class ScriptRunOwner implements ScriptRunChildren {
  private readonly runs = new Map<string, ScriptRun>();
  private readonly children = new Set<RunnerChild>();
  private readonly port: StartPort;

  constructor(options: ScriptRunOwnerOptions) {
    const own = { ...options };
    const now = own.now ?? (() => new Date());
    this.port = {
      store: own.store,
      runner: own.runner,
      liveChildren: this.children,
      now,
      hold: (run) => {
        this.runs.set(run.handle, run);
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
    const run = this.runs.get(handle);
    if (run === undefined) {
      const kept = await this.port.store.get(handle, owner);
      if (kept === undefined) return NOT_AVAILABLE;
      return this.discard(handle, owner, undefined);
    }
    if (!sameOwner(run.owner, owner)) return NOT_AVAILABLE;
    if (run.recorded) return this.discard(handle, owner, run);
    await run.stop(by);
    return { handle, state: run.terminalState() ?? 'failed' };
  }

  /**
   * Stops every run `instance` started that a stop still changes
   * (`stopped_by` `by`); resolves once each ended. The session-ending close
   * (`cutScriptRuns`).
   */
  cutBy(instance: object, by: ScriptRunStoppedBy): Promise<void> {
    const stops = [...this.runs.values()]
      .filter((run) => run.instance === instance && run.stoppable)
      .map((run) => run.stop(by));
    return Promise.all(stops).then(() => undefined);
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

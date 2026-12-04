/**
 * Script runs: the strategy's contract.
 *
 * A model's JavaScript runs in a QuickJS child process and calls the
 * session's tools; each run is recorded here, from its reservation to its
 * discard. The strategy decides only where runs and their answers are kept
 * and how a handle is found — the servers' in memory
 * (`@mcp-abap-adt/script-runs`, created by the launchers; lib ships no
 * implementation), an embedder's its own.
 *
 * **Every call is checked against the owner.** The owner is the system, the
 * client and the SAP user the connection authenticated as. A handle is not
 * authorization: `get` and `discard` of an unknown handle and of someone
 * else's answer the same — not available.
 *
 * **No timeouts.** A kept run stays until its owner discards it or the store
 * ends. A limit per owner (reserved, running and kept) keeps forgotten runs
 * from piling up: a reservation beyond it is refused.
 *
 * Every method may answer a value or a promise of one.
 */

/** A value or a promise of it. */
export type Awaitable<T> = T | Promise<T>;

/** Who owns a run: the system, the client and the authenticated SAP user. */
export interface ScriptRunOwnerKey {
  readonly system: string;
  /** The client; `''` when none is stated. */
  readonly client: string;
  readonly user: string;
}

/** A run's state: `starting` (reserved), `running` (committed), then one terminal. */
export type ScriptRunState =
  | 'starting'
  | 'running'
  | 'finished'
  | 'failed'
  | 'stopped';

/** What a run answers, as recorded. */
export interface ScriptRunAnswer {
  readonly state: ScriptRunState;
  /** ISO 8601. */
  readonly started_at: string;
  /** ISO 8601; once ended. */
  readonly ended_at?: string;
  /** Only when `stopped`. */
  readonly stopped_by?: 'stop' | 'session_closed' | 'host_shutdown';
  readonly result?: unknown;
  readonly error?: { readonly message: string; readonly stack?: string };
  /** Tool calls the script made. */
  readonly calls: number;
  readonly log: readonly string[];
  /** Only when a cleanup step failed: fixed words per step. */
  readonly cleanup_failures?: readonly string[];
  /** Only when the store refused the terminal record: fixed words. */
  readonly store_failure?: string;
}

/** A run as listed: no output. */
export interface ScriptRunListing {
  readonly handle: string;
  readonly state: ScriptRunState;
  readonly started_at: string;
  readonly ended_at?: string;
}

/** A reservation: the new run's handle, or refused at the owner's limit. */
export type ScriptRunReserved =
  | { readonly handle: string }
  | { readonly refused: 'limit'; readonly limit: number };

/** A discard: removed (any state), not available (unknown, someone else's), or refused by the store. */
export type ScriptRunDiscarded = 'discarded' | 'not-available' | 'refused';

/** Where script runs and their answers are kept: the host's strategy. */
export interface IScriptRuns {
  /**
   * Takes a place for a new run of `owner`, `starting`, atomically; answers
   * its handle (opaque, at least 128 random bits), or refuses it at the
   * owner's limit.
   */
  reserve(
    owner: ScriptRunOwnerKey,
    startedAt: string,
  ): Awaitable<ScriptRunReserved>;
  /** The run `handle` is committed: `starting` becomes `running`. */
  begin(handle: string): Awaitable<void>;
  /**
   * The run's terminal record, asked once. `kept`: the store answers from
   * now on; `refused`: nothing was recorded.
   */
  finish(
    handle: string,
    answer: ScriptRunAnswer,
  ): Awaitable<'kept' | 'refused'>;
  /** The owner's run `handle`; `undefined` for an unknown handle and someone else's alike. */
  get(
    handle: string,
    owner: ScriptRunOwnerKey,
  ): Awaitable<ScriptRunAnswer | undefined>;
  /** The owner's runs in every state; no output. */
  list(owner: ScriptRunOwnerKey): Awaitable<ScriptRunListing[]>;
  /** Removes the owner's run `handle`, whatever its state. */
  discard(
    handle: string,
    owner: ScriptRunOwnerKey,
  ): Awaitable<ScriptRunDiscarded>;
}

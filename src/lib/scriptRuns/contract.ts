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
 * **A run belongs to the long session that started it** (spec §2.2, §5):
 * every call names its session key (`SessionKey`, opaque), never a SAP
 * user — the connection's identity is checked at the start
 * (`script_owner_mismatch`) and is no owner. A handle is not authorization:
 * `get` and `discard` of an unknown handle and of another session's answer
 * the same — not available. The server calls a store only with the key it
 * resolved for the call, through its live-key port: a store needs no
 * lifecycle logic beyond `endSession`.
 *
 * **No timeouts.** A kept run stays until its session discards it, the
 * session ends (`endSession`) or the store ends. The limit per session
 * counts the runs that are not terminal — from `reserve` until `finish`
 * recorded its terminal answer —: a reservation beyond it is refused; kept
 * answers count nothing.
 *
 * Every method may answer a value or a promise of one.
 */

import type { SessionKey, SessionScopedStore } from '../state/sessionKeys';

/** A value or a promise of it. */
export type Awaitable<T> = T | Promise<T>;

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
  /**
   * The id of the SAP system the run's starting call reached, as SAP's
   * `systeminformation` names it; absent where it named none (a sub-run's,
   * a host's connection without the lookup).
   */
  readonly system?: string;
  /** ISO 8601. */
  readonly started_at: string;
  /** ISO 8601; once ended. */
  readonly ended_at?: string;
  /** Only when `stopped`. */
  readonly stopped_by?: 'stop' | 'session_closed' | 'host_shutdown';
  readonly result?: unknown;
  /**
   * Only beside a `result` the server placed and could not place as the
   * threshold asks (a store that refused it, a summary above the
   * threshold): what the model is told of it, in fixed words.
   */
  readonly warning?: string;
  readonly error?: { readonly message: string; readonly stack?: string };
  /** Tool calls the script made. */
  readonly calls: number;
  readonly log: readonly string[];
  /** Only when a cleanup step failed: fixed words per step. */
  readonly cleanup_failures?: readonly string[];
  /**
   * Only when the run's cleanup has something to tell that is no failure:
   * what SAP answered to the end of the run's debugger and keeps on the
   * system (a final refusal of its listener's stop, the breakpoints that
   * stay).
   */
  readonly cleanup_notes?: readonly string[];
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

/** A reservation: the new run's handle, or refused at the session's limit. */
export type ScriptRunReserved =
  | { readonly handle: string }
  | { readonly refused: 'limit'; readonly limit: number };

/** A discard: removed (any state), not available (unknown, another session's), or refused by the store. */
export type ScriptRunDiscarded = 'discarded' | 'not-available' | 'refused';

/** Where script runs and their answers are kept: the host's strategy. */
export interface IScriptRuns extends SessionScopedStore {
  /**
   * Takes a place for a new run of the session `key`, `starting`,
   * atomically; answers its handle (opaque, at least 128 random bits), or
   * refuses it at the session's limit of runs that are not terminal.
   */
  reserve(key: SessionKey, startedAt: string): Awaitable<ScriptRunReserved>;
  /** The run `handle` of `key` is committed: `starting` becomes `running`. */
  begin(key: SessionKey, handle: string): Awaitable<void>;
  /**
   * The run's terminal record, asked once; from then on the run is
   * terminal and counts nothing. `kept`: the store answers from now on;
   * `refused`: nothing was recorded.
   */
  finish(
    key: SessionKey,
    handle: string,
    answer: ScriptRunAnswer,
  ): Awaitable<'kept' | 'refused'>;
  /** The session's run `handle`; `undefined` for an unknown handle and another session's alike. */
  get(key: SessionKey, handle: string): Awaitable<ScriptRunAnswer | undefined>;
  /** The session's runs in every state; no output. */
  list(key: SessionKey): Awaitable<ScriptRunListing[]>;
  /** Removes the session's run `handle`, whatever its state. */
  discard(key: SessionKey, handle: string): Awaitable<ScriptRunDiscarded>;
  /**
   * The session `key` ended: every record of it dropped. Called by the
   * server's own end sequence alone, after the session's executing runs
   * were stopped (`ScriptRunOwner`) and its store operations in flight
   * settled.
   */
  endSession(key: SessionKey): Promise<void>;
}

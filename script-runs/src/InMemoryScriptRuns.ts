/**
 * The servers' script-run store: in the process's memory — a package of its
 * own, so a consumer of `@mcp-abap-adt/lib` that keeps runs elsewhere never
 * installs it. The launchers create one and hand it to their server
 * instances; lib creates none.
 *
 * - **Handles**: 128 random bits as hex, after the host's `prefix`.
 * - **A run is its session's**: each record is kept under the session key
 *   that reserved it; another session's handle reads exactly as an unknown
 *   one. `endSession(key)` drops every record of the key.
 * - **Limit**: {@link SCRIPT_RUNS_PER_SESSION} runs executing per session —
 *   from the reservation until `finish` recorded the terminal answer (the
 *   record's terminal marker); kept answers count nothing. The reservation
 *   is one synchronous step, so two reservations in one tick cannot both
 *   take the last place.
 * - **Discard** accepts a run in any state.
 * - **No timeouts**: a kept answer stays until it is discarded, its session
 *   ends or the process ends.
 */

import { randomBytes } from 'node:crypto';
import type {
  IScriptRuns,
  ScriptRunAnswer,
  ScriptRunDiscarded,
  ScriptRunListing,
  ScriptRunReserved,
} from '@mcp-abap-adt/lib/embeddable';

/** A long session's key, as the contract names it (opaque). */
type SessionKey = Parameters<IScriptRuns['reserve']>[0];

/** Runs one long session may have executing at once (the user's number). */
export const SCRIPT_RUNS_PER_SESSION = 16;

export interface InMemoryScriptRunsOptions {
  /** Put before every handle: the host's instance id, for its own routing. */
  prefix?: string;
}

interface Kept {
  readonly key: SessionKey;
  readonly started_at: string;
  state: 'starting' | 'running';
  /** The terminal marker: `finish` recorded the run's end; it counts nothing from then on. */
  terminal: boolean;
  /** The terminal record, once `finish` kept it. */
  ended?: ScriptRunAnswer;
}

export class InMemoryScriptRuns implements IScriptRuns {
  private readonly prefix: string;
  /** By handle, in reservation order. */
  private readonly runs = new Map<string, Kept>();

  constructor(options: InMemoryScriptRunsOptions = {}) {
    this.prefix = options.prefix ?? '';
  }

  reserve(key: SessionKey, startedAt: string): ScriptRunReserved {
    let executing = 0;
    for (const kept of this.runs.values()) {
      if (kept.key === key && !kept.terminal) executing += 1;
    }
    if (executing >= SCRIPT_RUNS_PER_SESSION) {
      return { refused: 'limit', limit: SCRIPT_RUNS_PER_SESSION };
    }
    const handle = `${this.prefix}${randomBytes(16).toString('hex')}`;
    this.runs.set(handle, {
      key,
      started_at: startedAt,
      state: 'starting',
      terminal: false,
    });
    return { handle };
  }

  begin(key: SessionKey, handle: string): void {
    const kept = this.mine(key, handle);
    if (kept === undefined || kept.terminal) return;
    kept.state = 'running';
  }

  finish(
    key: SessionKey,
    handle: string,
    answer: ScriptRunAnswer,
  ): 'kept' | 'refused' {
    const kept = this.mine(key, handle);
    if (kept === undefined || kept.terminal) return 'refused';
    kept.terminal = true;
    kept.ended = answer;
    return 'kept';
  }

  get(key: SessionKey, handle: string): ScriptRunAnswer | undefined {
    const kept = this.mine(key, handle);
    if (kept === undefined) return undefined;
    if (kept.ended !== undefined) return kept.ended;
    return {
      state: kept.state,
      started_at: kept.started_at,
      calls: 0,
      log: [],
    };
  }

  list(key: SessionKey): ScriptRunListing[] {
    const listed: ScriptRunListing[] = [];
    for (const [handle, kept] of this.runs) {
      if (kept.key !== key) continue;
      const ended = kept.ended;
      listed.push(
        ended === undefined
          ? { handle, state: kept.state, started_at: kept.started_at }
          : {
              handle,
              state: ended.state,
              started_at: kept.started_at,
              ...(ended.ended_at === undefined
                ? {}
                : { ended_at: ended.ended_at }),
            },
      );
    }
    return listed;
  }

  discard(key: SessionKey, handle: string): ScriptRunDiscarded {
    if (this.mine(key, handle) === undefined) return 'not-available';
    this.runs.delete(handle);
    return 'discarded';
  }

  async endSession(key: SessionKey): Promise<void> {
    for (const [handle, kept] of [...this.runs]) {
      if (kept.key === key) this.runs.delete(handle);
    }
  }

  /** The session's run `handle`; `undefined` for an unknown handle and another session's alike. */
  private mine(key: SessionKey, handle: string): Kept | undefined {
    const kept = this.runs.get(handle);
    return kept !== undefined && kept.key === key ? kept : undefined;
  }
}

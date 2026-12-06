/**
 * The servers' background-run store: in the process's memory — a package of
 * its own, so a consumer of `@mcp-abap-adt/lib` that keeps runs elsewhere
 * never installs it. The launchers of `mcp-abap-adt`, `mcp-abap-adt-http`
 * and `mcp-abap-adt-sse` (and the compact binaries on them) create one and
 * hand it to their server instances; lib creates none — an embedder passes
 * this, its own strategy, or none (then a code run's `background: true` is
 * refused, and a listed long tool answers its result in the call).
 *
 * - **Handles**: 128 random bits as hex, after the host's `prefix` (an
 *   instance id, when the host routes handles between instances — the
 *   routing is the host's).
 * - **A run is its session's**: each record is kept under the session key
 *   that started it; another session's handle reads exactly as an unknown
 *   one. `endSession(key)` drops every record of the key.
 * - **Limit**: {@link BACKGROUND_RUNS_PER_SESSION} runs running per session —
 *   from `start` until `finish` (the record's terminal marker); kept answers
 *   count nothing. No process-wide limit.
 * - **State**: `running`; `finished`; `cancelled` — a kept answer carrying
 *   `cancelled: true` (a read run its session cancelled).
 * - **No timeouts**: an ended run's answer stays until it is discarded (a
 *   read run's right after it was read, by the library), its session ends
 *   or the process ends.
 */

import { randomBytes } from 'node:crypto';
import type {
  BackgroundRunAnswer,
  BackgroundRunDiscarded,
  BackgroundRunListing,
  BackgroundRunRecord,
  BackgroundRunStart,
  BackgroundRunStarted,
  BackgroundRunState,
  IBackgroundRuns,
} from '@mcp-abap-adt/lib/embeddable';

/** A long session's key, as the contract names it (opaque). */
type SessionKey = Parameters<IBackgroundRuns['start']>[0];

/** Runs one long session may have running at once (the user's number). */
export const BACKGROUND_RUNS_PER_SESSION = 16;

export interface InMemoryBackgroundRunsOptions {
  /** Put before every handle: the host's instance id, for its own routing. */
  prefix?: string;
}

interface Kept {
  readonly key: SessionKey;
  readonly run: BackgroundRunStart;
  /** The terminal marker: the run's end, once `finish` recorded it. */
  finished?: { at: string; answer: BackgroundRunAnswer };
}

/** An ended run's state: `cancelled` when its answer says so. */
function endedState(
  answer: BackgroundRunAnswer,
): Exclude<BackgroundRunState, 'running'> {
  return answer.cancelled === true ? 'cancelled' : 'finished';
}

export class InMemoryBackgroundRuns implements IBackgroundRuns {
  private readonly prefix: string;
  /** By handle, in start order. */
  private readonly runs = new Map<string, Kept>();

  constructor(options: InMemoryBackgroundRunsOptions = {}) {
    this.prefix = options.prefix ?? '';
  }

  start(key: SessionKey, run: BackgroundRunStart): BackgroundRunStarted {
    let running = 0;
    for (const kept of this.runs.values()) {
      if (kept.key === key && kept.finished === undefined) running += 1;
    }
    if (running >= BACKGROUND_RUNS_PER_SESSION) {
      return { refused: 'limit', limit: BACKGROUND_RUNS_PER_SESSION };
    }
    const handle = `${this.prefix}${randomBytes(16).toString('hex')}`;
    this.runs.set(handle, {
      key,
      run: { tool: run.tool, object: run.object, started_at: run.started_at },
    });
    return { handle };
  }

  finish(
    key: SessionKey,
    handle: string,
    answer: BackgroundRunAnswer,
    finishedAt: string,
  ): void {
    const kept = this.mine(key, handle);
    if (kept === undefined || kept.finished !== undefined) return;
    kept.finished = { at: finishedAt, answer };
  }

  get(key: SessionKey, handle: string): BackgroundRunRecord | undefined {
    const kept = this.mine(key, handle);
    if (kept === undefined) return undefined;
    if (kept.finished === undefined) {
      return { ...kept.run, run_handle: handle, state: 'running' };
    }
    return {
      ...kept.run,
      run_handle: handle,
      state: endedState(kept.finished.answer),
      finished_at: kept.finished.at,
      answer: kept.finished.answer,
    };
  }

  list(key: SessionKey): BackgroundRunListing[] {
    const listed: BackgroundRunListing[] = [];
    for (const [handle, kept] of this.runs) {
      if (kept.key !== key) continue;
      listed.push(
        kept.finished === undefined
          ? { ...kept.run, run_handle: handle, state: 'running' }
          : {
              ...kept.run,
              run_handle: handle,
              state: endedState(kept.finished.answer),
              finished_at: kept.finished.at,
            },
      );
    }
    return listed;
  }

  discard(key: SessionKey, handle: string): BackgroundRunDiscarded {
    const kept = this.mine(key, handle);
    if (kept === undefined) return 'not-available';
    if (kept.finished === undefined) return 'running';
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

/**
 * The servers' script-run store: in the process's memory — a package of its
 * own, so a consumer of `@mcp-abap-adt/lib` that keeps runs elsewhere never
 * installs it. The launchers create one and hand it to their server
 * instances; lib creates none.
 *
 * - **Handles**: 128 random bits as hex, after the host's `prefix`.
 * - **Ownership**: each run is its owner's (system, client, SAP user);
 *   another owner's handle reads exactly as an unknown one.
 * - **Limit**: {@link SCRIPT_RUNS_PER_OWNER} per owner, reserved, running
 *   and kept together; the reservation is one synchronous step, so two
 *   reservations in one tick cannot both take the last place.
 * - **Discard** accepts a run in any state.
 * - **No timeouts**: a kept answer stays until it is discarded or the
 *   process ends.
 */

import { randomBytes } from 'node:crypto';
import type {
  IScriptRuns,
  ScriptRunAnswer,
  ScriptRunDiscarded,
  ScriptRunListing,
  ScriptRunOwnerKey,
  ScriptRunReserved,
} from '@mcp-abap-adt/lib/embeddable';

/** Runs an owner may hold at once, reserved, running and kept (the user's number). */
export const SCRIPT_RUNS_PER_OWNER = 16;

export interface InMemoryScriptRunsOptions {
  /** Put before every handle: the host's instance id, for its own routing. */
  prefix?: string;
}

interface Kept {
  owner: string;
  started_at: string;
  state: 'starting' | 'running';
  /** The terminal record, once `finish` kept it. */
  ended?: ScriptRunAnswer;
}

function ownerKey(owner: ScriptRunOwnerKey): string {
  return JSON.stringify([owner.system, owner.client, owner.user]);
}

export class InMemoryScriptRuns implements IScriptRuns {
  private readonly prefix: string;
  /** By handle, in reservation order. */
  private readonly runs = new Map<string, Kept>();

  constructor(options: InMemoryScriptRunsOptions = {}) {
    this.prefix = options.prefix ?? '';
  }

  reserve(owner: ScriptRunOwnerKey, startedAt: string): ScriptRunReserved {
    const key = ownerKey(owner);
    let held = 0;
    for (const kept of this.runs.values()) if (kept.owner === key) held += 1;
    if (held >= SCRIPT_RUNS_PER_OWNER) {
      return { refused: 'limit', limit: SCRIPT_RUNS_PER_OWNER };
    }
    const handle = `${this.prefix}${randomBytes(16).toString('hex')}`;
    this.runs.set(handle, {
      owner: key,
      started_at: startedAt,
      state: 'starting',
    });
    return { handle };
  }

  begin(handle: string): void {
    const kept = this.runs.get(handle);
    if (kept === undefined || kept.ended !== undefined) return;
    kept.state = 'running';
  }

  finish(handle: string, answer: ScriptRunAnswer): 'kept' | 'refused' {
    const kept = this.runs.get(handle);
    if (kept === undefined || kept.ended !== undefined) return 'refused';
    kept.ended = answer;
    return 'kept';
  }

  get(handle: string, owner: ScriptRunOwnerKey): ScriptRunAnswer | undefined {
    const kept = this.mine(handle, owner);
    if (kept === undefined) return undefined;
    if (kept.ended !== undefined) return kept.ended;
    return {
      state: kept.state,
      started_at: kept.started_at,
      calls: 0,
      log: [],
    };
  }

  list(owner: ScriptRunOwnerKey): ScriptRunListing[] {
    const key = ownerKey(owner);
    const listed: ScriptRunListing[] = [];
    for (const [handle, kept] of this.runs) {
      if (kept.owner !== key) continue;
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

  discard(handle: string, owner: ScriptRunOwnerKey): ScriptRunDiscarded {
    if (this.mine(handle, owner) === undefined) return 'not-available';
    this.runs.delete(handle);
    return 'discarded';
  }

  /** The owner's run `handle`; `undefined` for an unknown handle and another owner's alike. */
  private mine(handle: string, owner: ScriptRunOwnerKey): Kept | undefined {
    const kept = this.runs.get(handle);
    return kept !== undefined && kept.owner === ownerKey(owner)
      ? kept
      : undefined;
  }
}

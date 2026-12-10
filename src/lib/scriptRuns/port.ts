/**
 * What the three script-run tools ask of their server instance (spec §2,
 * §5): the process's `ScriptRunOwner`, bound to one call — the instance that
 * starts a run, and the store bound to the call's session key
 * (`SessionScriptRuns`). `BaseMcpServer` fills it when its host gave an owner
 * (`scriptRunOwner`); a context without it answers `script_runs_unavailable`.
 *
 * - **A run is its starting session's:** `get`, `list` and `stop` are asked
 *   under the call's session key alone — no SAP user is resolved, nothing is
 *   sent. A start resolves what the run's connection-identity check needs
 *   (`source`): refused there, nothing is reserved.
 * - **The handle is an identifier, never authorization:** `get` and `stop`
 *   of an unknown handle and of another session's are refused alike
 *   (`script_run_not_available`).
 */
import {
  type NO_RUN_CONNECTION_SOURCE_WORDS,
  ServerRefusal,
} from '../auth/serverRefusal';
import type { JsonObject } from '../json';
import type { ScriptRunAnswer, ScriptRunListing } from './contract';
import type { ScriptRunSnapshot } from './dispatcher';
import type { ScriptOwnerRefusal } from './identity';
import type { ScriptRunOwner } from './owner';
import type { RunContext } from './run';
import type { SessionScriptRuns } from './sessionRuns';
import type { ScriptedRun, StartAnswer, StartRefusal } from './start';

/** A stop's answer once the run was the caller's (spec §2.3). */
export interface StoppedScriptRun {
  readonly handle: string;
  readonly state: 'stopped' | 'finished' | 'failed' | 'discarded';
}

export interface ScriptRunTools {
  /**
   * Starts a run of `script` in the caller's session, its global `args`
   * given (absent: `{}`); refused with nothing reserved.
   */
  start(script: string, args?: JsonObject): Promise<StartAnswer | StartRefusal>;
  /** Resolves a saved script where the host serves resource reading. */
  readScript?: (uri: string) => Promise<string>;
  /** The session's run `handle`; refused `script_run_not_available` otherwise. */
  get(handle: string): Promise<ScriptRunAnswer>;
  /** Settles once the session's run `handle` ended; at once when it is not held. */
  ended(handle: string): Promise<void>;
  /** The session's runs, `starting` ones included. */
  list(): Promise<ScriptRunListing[]>;
  /** Stops the session's run `handle`, or discards it once ended. */
  stop(handle: string): Promise<StoppedScriptRun>;
}

/** What the instance gives the port for one call. */
export interface ScriptRunToolsSource {
  /** The process's runs. */
  readonly owner: ScriptRunOwner;
  /** The instance whose call starts a run: its session-ending close cuts it. */
  readonly instance: object;
  /** The store bound to the call's session key (a run captures it at its start). */
  readonly runs: SessionScriptRuns;
  readonly readScript?: (uri: string) => Promise<string>;
  /** What the run's identity check needs, and the run's snapshot (`scriptRunSource`). */
  source(): Promise<
    | {
        readonly refused: ScriptOwnerRefusal;
        /** `fresh_connection_unavailable` on the exporter paths (spec §8.1). */
        readonly words?: typeof NO_RUN_CONNECTION_SOURCE_WORDS;
      }
    | { readonly snapshot: ScriptRunSnapshot }
    | {
        readonly context: (run: object) => RunContext;
        readonly scripted?: ScriptedRun;
      }
  >;
}

/** The port over `from` for one call. */
export function scriptRunTools(from: ScriptRunToolsSource): ScriptRunTools {
  const runs = from.runs;
  return {
    ...(from.readScript !== undefined ? { readScript: from.readScript } : {}),
    start: async (script, args) => {
      // Outside a long session nothing is reserved, nothing resolved.
      if (runs.key === undefined) {
        throw new ServerRefusal('long_session_required');
      }
      const source = await from.source();
      if ('refused' in source) {
        if (
          source.refused === 'fresh_connection_unavailable' &&
          source.words !== undefined
        ) {
          throw new ServerRefusal(source.refused, source.words);
        }
        throw new ServerRefusal(source.refused);
      }
      if ('context' in source) {
        return from.owner.start({
          instance: from.instance,
          runs,
          script,
          ...(args !== undefined ? { args } : {}),
          context: source.context,
          ...(source.scripted !== undefined
            ? { scripted: source.scripted }
            : {}),
        });
      }
      return from.owner.start({
        instance: from.instance,
        runs,
        script,
        ...(args !== undefined ? { args } : {}),
        snapshot: source.snapshot,
      });
    },
    get: async (handle) => {
      const answer = await from.owner.get(handle, runs);
      if (answer === undefined) {
        throw new ServerRefusal('script_run_not_available');
      }
      return answer;
    },
    ended: (handle) => from.owner.ended(handle, runs),
    list: async () => from.owner.list(runs),
    stop: async (handle) => {
      const stopped = await from.owner.stop(handle, runs, 'stop');
      if ('refused' in stopped) throw new ServerRefusal(stopped.refused);
      return stopped;
    },
  };
}

/**
 * What the three script-run tools ask of their server instance (spec §2):
 * the process's `ScriptRunOwner`, bound to one call — the instance that
 * starts a run, and the call's caller as the instance resolves it.
 * `BaseMcpServer` fills it when its host gave an owner (`scriptRunOwner`);
 * a context without it answers `script_runs_unavailable`.
 *
 * - **Every call resolves the caller first** (spec §5.1): an owner that
 *   cannot be established is refused, nothing reserved, nothing read.
 * - **The handle is an identifier, never authorization:** `get` and `stop`
 *   of an unknown handle and of someone else's are refused alike
 *   (`script_run_not_available`).
 */

import {
  type NO_RUN_CONNECTION_SOURCE_WORDS,
  ServerRefusal,
} from '../auth/serverRefusal';
import type {
  ScriptRunAnswer,
  ScriptRunListing,
  ScriptRunOwnerKey,
} from './contract';
import type { ScriptRunSnapshot } from './dispatcher';
import type { ScriptOwnerRefusal } from './identity';
import type { ScriptRunOwner } from './owner';
import type { RunContext } from './run';
import type { ScriptedRun, StartAnswer, StartRefusal } from './start';

/** A stop's answer once the run was the caller's (spec §2.3). */
export interface StoppedScriptRun {
  readonly handle: string;
  readonly state: 'stopped' | 'finished' | 'failed' | 'discarded';
}

export interface ScriptRunTools {
  /** Starts a run of `script` for the caller; refused with nothing reserved. */
  start(script: string): Promise<StartAnswer | StartRefusal>;
  /** Resolves a saved script where the host serves resource reading. */
  readScript?: (uri: string) => Promise<string>;
  /** The caller's run `handle`; refused `script_run_not_available` otherwise. */
  get(handle: string): Promise<ScriptRunAnswer>;
  /** The caller's runs, `starting` ones included. */
  list(): Promise<ScriptRunListing[]>;
  /** Stops the caller's run `handle`, or discards it once ended. */
  stop(handle: string): Promise<StoppedScriptRun>;
}

/** What the instance gives the port for one call. */
export interface ScriptRunToolsSource {
  /** The process's runs. */
  readonly owner: ScriptRunOwner;
  /** The instance whose call starts a run: its session-ending close cuts it. */
  readonly instance: object;
  readonly readScript?: (uri: string) => Promise<string>;
  /** The caller's owner and the run's snapshot (`scriptRunSource`). */
  source(): Promise<
    | {
        readonly refused: ScriptOwnerRefusal;
        /** `fresh_connection_unavailable` on the exporter paths (spec §8.1). */
        readonly words?: typeof NO_RUN_CONNECTION_SOURCE_WORDS;
      }
    | {
        readonly owner: ScriptRunOwnerKey;
        readonly snapshot: ScriptRunSnapshot;
      }
    | {
        readonly owner: ScriptRunOwnerKey;
        readonly context: (run: object) => RunContext;
        readonly scripted?: ScriptedRun;
      }
  >;
  /** The caller's owner alone (`scriptRunCaller`). */
  caller(): Promise<
    | { readonly refused: ScriptOwnerRefusal }
    | { readonly owner: ScriptRunOwnerKey }
  >;
}

/** The port over `from` for one call. */
export function scriptRunTools(from: ScriptRunToolsSource): ScriptRunTools {
  const caller = async (): Promise<ScriptRunOwnerKey> => {
    const resolved = await from.caller();
    if ('refused' in resolved) throw new ServerRefusal(resolved.refused);
    return resolved.owner;
  };
  return {
    ...(from.readScript !== undefined ? { readScript: from.readScript } : {}),
    start: async (script) => {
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
          owner: source.owner,
          script,
          context: source.context,
          ...(source.scripted !== undefined
            ? { scripted: source.scripted }
            : {}),
        });
      }
      return from.owner.start({
        instance: from.instance,
        owner: source.owner,
        script,
        snapshot: source.snapshot,
      });
    },
    get: async (handle) => {
      const answer = await from.owner.get(handle, await caller());
      if (answer === undefined) {
        throw new ServerRefusal('script_run_not_available');
      }
      return answer;
    },
    list: async () => from.owner.list(await caller()),
    stop: async (handle) => {
      const stopped = await from.owner.stop(handle, await caller(), 'stop');
      if ('refused' in stopped) throw new ServerRefusal(stopped.refused);
      return stopped;
    },
  };
}

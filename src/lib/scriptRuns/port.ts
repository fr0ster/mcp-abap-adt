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
  scriptNestingDepthWords,
} from '../auth/serverRefusal';
import type { JsonObject } from '../json';
import { RequestAbortedError } from '../requestSignal';
import { type CallScope, callScriptRuns } from './callRuns';
import type { ScriptRunAnswer, ScriptRunListing } from './contract';
import type { ScriptRunSnapshot } from './dispatcher';
import type { ScriptOwnerRefusal } from './identity';
import type { ScriptRunOwner, StopAnswer } from './owner';
import type { ScriptRun } from './run';
import type { SessionScriptRuns } from './sessionRuns';
import type {
  CallLocalStart,
  RunContextBuilder,
  ScriptedRun,
  StartAnswer,
  StartRefusal,
} from './start';

/**
 * A stop's answer once the run was the caller's (spec §2.3): `already_ended`
 * when the run had ended before the stop, kept as it was.
 */
export type StoppedScriptRun = Exclude<
  StopAnswer,
  { readonly refused: string }
>;

export interface ScriptRunTools {
  /**
   * Starts a run of `script` in the caller's session, its global `args`
   * given (absent: `{}`); refused with nothing reserved. `cancel`, the
   * waiting call's cancellation: its abort stops the run, the startup
   * included (a cancelled start sends no program).
   */
  start(
    script: string,
    args?: JsonObject,
    cancel?: AbortSignal,
  ): Promise<StartAnswer | StartRefusal>;
  /** Resolves a saved script where the host serves resource reading. */
  readScript?: (uri: string) => Promise<string>;
  /** The session's run `handle`; refused `script_run_not_available` otherwise. */
  get(handle: string): Promise<ScriptRunAnswer>;
  /** The session's runs, `starting` ones included. */
  list(): Promise<ScriptRunListing[]>;
  /** Stops the session's run `handle`; an ended one is answered as it is, kept. */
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
    | RunStartSource
  >;
}

/** What a run is started from: the instance's snapshot, or a path's own context builder. */
export type RunStartSource =
  | { readonly snapshot: ScriptRunSnapshot }
  | {
      readonly context: RunContextBuilder;
      readonly scripted?: ScriptedRun | undefined;
    };

/**
 * What RunScripts asks of its server instance, apart from `ScriptRunTools`
 * so a context that serves only `RunScript` still type-checks: the call's
 * scope, and starts of runs of one call (`callScriptRuns`) — outside the
 * session's runs, each bound to the scope at its hold.
 */
export interface ScriptRunBatchTools {
  /**
   * The call is a script's own `RunScript` (`nestedScriptRunPorts`), which
   * runs through this port: its start is a sub-run of the script's run —
   * in wait mode, answered without a handle. No script calls `RunScripts`.
   */
  readonly inScript?: true;
  /**
   * The call's scope (the owner's `openCall` under the call's session key
   * and instance); refused `{ refused: 'shutdown' }` once the shutdown
   * began. Outside a long session refused `long_session_required`, and
   * once the session ended `state_unavailable`, as `RunScript`'s start is.
   */
  openCall(): CallScope | { readonly refused: 'shutdown' };
  /**
   * Starts a run of the call under `scope`, as `start` does — on
   * `callScriptRuns`. Once the session ended the scope is stopped
   * (`session_closed`) and the start refused `state_unavailable`, no
   * source asked.
   */
  startInCall(
    scope: CallScope,
    script: string,
    args: JsonObject | undefined,
  ): Promise<StartAnswer | StartRefusal>;
  /** Resolves a saved script where the host serves resource reading. */
  readScript?: (uri: string) => Promise<string>;
  /** How many scripts of one call run at once (the owner's bound). */
  readonly scriptRunsParallel: number;
}

/**
 * A start over `from`'s source on `runs`: refused when the source refuses,
 * nothing reserved; a call's run when `scope` is given.
 */
async function startOn(
  from: ScriptRunToolsSource,
  runs: SessionScriptRuns,
  script: string,
  args: JsonObject | undefined,
  scope: CallScope | undefined,
  cancel?: AbortSignal,
): Promise<StartAnswer | StartRefusal> {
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
  const group: CallLocalStart =
    scope !== undefined ? { callLocal: true, scope } : {};
  return startFrom(from, runs, script, args, source, group, cancel);
}

/** A start on `runs` from a settled `source`. */
function startFrom(
  from: Pick<ScriptRunToolsSource, 'owner' | 'instance'>,
  runs: SessionScriptRuns,
  script: string,
  args: JsonObject | undefined,
  source: RunStartSource,
  group: CallLocalStart,
  cancel?: AbortSignal,
): Promise<StartAnswer | StartRefusal> {
  const cancelled = cancel !== undefined ? { cancel } : {};
  if ('context' in source) {
    return from.owner.start({
      instance: from.instance,
      runs,
      script,
      ...(args !== undefined ? { args } : {}),
      context: source.context,
      ...(source.scripted !== undefined ? { scripted: source.scripted } : {}),
      ...group,
      ...cancelled,
    });
  }
  return from.owner.start({
    instance: from.instance,
    runs,
    script,
    ...(args !== undefined ? { args } : {}),
    snapshot: source.snapshot,
    ...group,
    ...cancelled,
  });
}

/** The port over `from` for one call. */
export function scriptRunTools(from: ScriptRunToolsSource): ScriptRunTools {
  const runs = from.runs;
  return {
    ...(from.readScript !== undefined ? { readScript: from.readScript } : {}),
    start: async (script, args, cancel) =>
      startOn(from, runs, script, args, undefined, cancel),
    get: async (handle) => {
      const answer = await from.owner.get(handle, runs);
      if (answer === undefined) {
        throw new ServerRefusal('script_run_not_available');
      }
      return answer;
    },
    list: async () => from.owner.list(runs),
    stop: async (handle) => {
      const stopped = await from.owner.stop(handle, runs, 'stop');
      if ('refused' in stopped) throw new ServerRefusal(stopped.refused);
      return stopped;
    },
  };
}

/** The RunScripts port over `from` for one call. */
export function scriptRunBatchTools(
  from: ScriptRunToolsSource,
): ScriptRunBatchTools {
  const runs = callScriptRuns(from.runs);
  return {
    ...(from.readScript !== undefined ? { readScript: from.readScript } : {}),
    scriptRunsParallel: from.owner.scriptRunsParallel,
    openCall: () => {
      const key = from.runs.key;
      if (key === undefined) throw new ServerRefusal('long_session_required');
      // A session that ended before the call reached here (its end ran
      // while the connection provider was pending) cut no scope of this
      // call: refused as `RunScript`'s start is, nothing opened.
      if (!from.runs.live()) throw new ServerRefusal('state_unavailable');
      return from.owner.openCall(key, from.instance);
    },
    startInCall: async (scope, script, args) => {
      // The session ended while the scope was open and its end did not
      // reach the scope: stopped here, so no queued item starts, and this
      // one asks no source.
      if (!from.runs.live()) {
        scope.stop('session_closed');
        throw new ServerRefusal('state_unavailable');
      }
      return startOn(from, runs, script, args, scope);
    },
  };
}

/**
 * Both ports over one source: `RunScript`'s and `RunScripts`', what a
 * context serving script runs carries.
 */
export function scriptRunPorts(from: ScriptRunToolsSource): {
  readonly scriptRuns: ScriptRunTools;
  readonly scriptRunBatch: ScriptRunBatchTools;
} {
  return {
    scriptRuns: scriptRunTools(from),
    scriptRunBatch: scriptRunBatchTools(from),
  };
}

/**
 * What a run's script reaches with a script-run tool (spec "A script runs
 * scripts"): the port of one of its calls, given how that call reads a
 * saved script (absent where the run's script view serves no reading).
 */
export type NestedRunPorts = (
  readScript?: ((uri: string) => Promise<string>) | undefined,
) => { readonly scriptRunBatch: ScriptRunBatchTools };

/** What a run gives the starts of its sub-runs. */
export interface NestedRunsSource {
  /** The process's runs. */
  readonly owner: ScriptRunOwner;
  /** The instance whose call started the top run: its session-ending close cuts the tree. */
  readonly instance: object;
  /** The store of the session that started the top run, as the parent holds it: its key and liveness. */
  readonly runs: SessionScriptRuns;
  /** The run whose script calls. */
  readonly parent: ScriptRun;
  /**
   * What the parent was started from: its sub-runs start from the same —
   * the same script view, session, resources and captured strategy.
   */
  readonly source: RunStartSource;
}

/**
 * The ports of a script's own `RunScript` calls: every start
 * a sub-run of `from.parent`, one level below it — a call-local run
 * (`callScriptRuns`: no place of the session's limit, no record, no
 * handle), started from the parent's own source.
 *
 * - **The depth is checked where the call opens** (`openCall`, before any
 *   script is read or anything reserved): a sub-run beyond the owner's
 *   `scriptNestingDepth` refuses the call itself, `script_nesting_depth`,
 *   naming the depth in effect.
 * - **The call's scope is the parent's too**: registered with it in that
 *   tick (`ScriptRun.adopt`), so the parent's stop stops the scope — a
 *   start still pending never starts, a held sub-run is stopped — and the
 *   parent's cleanup waits for the scope's close. A parent that admits no
 *   sub-run any more (stopped, ended) ends the call `RequestAbortedError`.
 */
export function nestedScriptRunPorts(from: NestedRunsSource): NestedRunPorts {
  const runs = callScriptRuns(from.runs);
  const depth = from.parent.depth + 1;
  return (readScript) => ({
    scriptRunBatch: {
      inScript: true,
      ...(readScript !== undefined ? { readScript } : {}),
      scriptRunsParallel: from.owner.scriptRunsParallel,
      openCall: () => {
        const limit = from.owner.scriptNestingDepth;
        if (depth > limit) {
          throw new ServerRefusal(
            'script_nesting_depth',
            scriptNestingDepthWords(limit),
          );
        }
        const key = from.runs.key;
        if (key === undefined) throw new ServerRefusal('long_session_required');
        if (!from.runs.live()) throw new ServerRefusal('state_unavailable');
        const scope = from.owner.openCall(key, from.instance);
        if ('refused' in scope) return scope;
        const ended = from.parent.adopt((by) => scope.stop(by));
        if (ended === undefined) {
          scope.close();
          throw new RequestAbortedError();
        }
        scope.onClose(ended);
        return scope;
      },
      startInCall: async (scope, script, args) => {
        if (!from.runs.live()) {
          scope.stop('session_closed');
          throw new ServerRefusal('state_unavailable');
        }
        return startFrom(from, runs, script, args, from.source, {
          callLocal: true,
          scope,
          depth,
        });
      },
    },
  });
}

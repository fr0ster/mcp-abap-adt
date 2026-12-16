/**
 * A script run as an MCP task (spec §3, §7): the task id is the run's
 * handle, and the task store is the owner and its `IScriptRuns` — there is
 * no second store. What a host's shim answers `tasks/get` and
 * `tasks/cancel` from, under the caller's session store, as `GetScriptRun`
 * and `StopScript` read it.
 *
 * - `starting` / `running` → `working`; `finished` / `failed` →
 *   `completed`, its `result` the answer the waiting call would have given
 *   (`runAnswer`); `stopped`, by anyone → `cancelled` (§7.7). The task
 *   status `failed` is never used: a script's failure is a run state.
 * - A run `StopScript` discarded answers `cancelled`, with
 *   `DISCARDED_TASK_WORDS` as its status message and no result, until its
 *   session ends (the owner's trace, `discardedTask`).
 * - An unknown handle, another session's and a session that ended answer
 *   the same: not available (`undefined`).
 */

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ServerRefusal } from '../auth/serverRefusal';
import { runAnswer, type ScriptRunToolAnswer } from './answers';
import type { ScriptRunAnswer, ScriptRunState } from './contract';
import type { ScriptRunOwner } from './owner';
import type { SessionScriptRuns } from './sessionRuns';

/** A task's status (spec §7.7). */
export type ScriptTaskStatus = 'working' | 'completed' | 'cancelled';

/** The task status of a run in `state`. */
export function taskStatusOf(state: ScriptRunState): ScriptTaskStatus {
  switch (state) {
    case 'starting':
    case 'running':
      return 'working';
    case 'finished':
    case 'failed':
      return 'completed';
    case 'stopped':
      return 'cancelled';
  }
}

/** A run as its task answers it. */
export interface ScriptRunTaskView {
  readonly status: ScriptTaskStatus;
  /** The run's `started_at`. */
  readonly createdAt: string;
  /** The run's `ended_at`, else its `started_at`. */
  readonly lastUpdatedAt: string;
  /** Only when `completed`: the waiting call's result. */
  readonly result?: CallToolResult;
  /** Only for a run `StopScript` discarded: `DISCARDED_TASK_WORDS`. */
  readonly statusMessage?: string;
}

/** The status message of a task whose run `StopScript` discarded. */
export const DISCARDED_TASK_WORDS =
  'The run was discarded by StopScript after it ended; its result is gone.';

/** The tasks of one session's script runs. */
export interface ScriptRunTasks {
  /** The task `taskId`; `undefined`: not available. */
  get(taskId: string): Promise<ScriptRunTaskView | undefined>;
  /**
   * Cancels the task `taskId`: `cancelled` when its run was stopped,
   * `unchanged` when it had ended; `undefined`: not available.
   */
  cancel(taskId: string): Promise<'cancelled' | 'unchanged' | undefined>;
}

export interface ScriptRunTasksOptions {
  readonly owner: ScriptRunOwner;
  /** The caller's session store. */
  readonly runs: SessionScriptRuns;
  /** The tool answer as the waiting call delivers it. */
  readonly render: (answer: ScriptRunToolAnswer) => CallToolResult;
}

/**
 * `answer`, or `undefined` when the session it is asked under ended:
 * a closed session's task is not available, like an unknown one.
 */
async function unlessEnded<T>(
  answer: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await answer();
  } catch (error) {
    if (
      error instanceof ServerRefusal &&
      error.serverRefusal === 'state_unavailable'
    ) {
      return undefined;
    }
    throw error;
  }
}

/** The view of the run `handle` answered `answer`. */
function viewOf(
  handle: string,
  answer: ScriptRunAnswer,
  render: ScriptRunTasksOptions['render'],
): ScriptRunTaskView {
  const status = taskStatusOf(answer.state);
  return {
    status,
    createdAt: answer.started_at,
    lastUpdatedAt: answer.ended_at ?? answer.started_at,
    ...(status === 'completed'
      ? { result: render(runAnswer(handle, answer)) }
      : {}),
  };
}

/** The tasks of the session `options.runs` is bound to. */
export function scriptRunTasks(options: ScriptRunTasksOptions): ScriptRunTasks {
  const { owner, runs, render } = { ...options };
  return {
    get: async (taskId) => {
      const answer = await unlessEnded(() => owner.get(taskId, runs));
      if (answer !== undefined) return viewOf(taskId, answer, render);
      const discarded = owner.discardedTask(taskId, runs);
      return discarded === undefined
        ? undefined
        : {
            status: 'cancelled',
            createdAt: discarded.createdAt,
            lastUpdatedAt: discarded.lastUpdatedAt,
            statusMessage: DISCARDED_TASK_WORDS,
          };
    },
    cancel: async (taskId) => {
      const cancelled = await unlessEnded(() => owner.cancel(taskId, runs));
      if (cancelled === 'stopped') return 'cancelled';
      if (cancelled === 'ended') return 'unchanged';
      return undefined;
    },
  };
}

import {
  TOOL_DEFINITION as GetScriptRun_Tool,
  handleGetScriptRun,
} from '../../../handlers/script_run/handleGetScriptRun';
import {
  handleRunScript,
  TOOL_DEFINITION as RunScript_Tool,
  READ_ONLY_TOOL_DEFINITION as RunScriptReadOnly_Tool,
} from '../../../handlers/script_run/handleRunScript';
import {
  handleRunScripts,
  TOOL_DEFINITION as RunScripts_Tool,
  READ_ONLY_TOOL_DEFINITION as RunScriptsReadOnly_Tool,
} from '../../../handlers/script_run/handleRunScripts';
import {
  handleStopScript,
  TOOL_DEFINITION as StopScript_Tool,
} from '../../../handlers/script_run/handleStopScript';
import {
  withParallelCallsNote,
  withScriptRunsParallelNote,
} from '../../description/index.js';
import { excludedFromScripts } from '../../scriptRuns/eligibility.js';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../interfaces.js';

/**
 * Which script-run tools a set serves: `all` where the set changes the
 * system, `reads` in the read-only sets — the same tools, RunScript
 * `[read-only]` there, its programs reaching only the read tools those sets
 * serve. StopScript and GetScriptRun are `[read-only]` in every set.
 */
export type ScriptRunScope = 'all' | 'reads';

/**
 * The script-run tools (spec §2): a model's JavaScript program started,
 * stopped and read by its handle. Each works on no connection of the
 * instance (`connectionless`): the process's owner of script runs keeps
 * them, and the caller is resolved from the request. A script starts its
 * sub-runs with RunScript (`scriptRunStart`), up to the owner's nesting
 * depth; it calls none of the others (`scriptExcluded: 'script'`):
 * RunScripts is the model's call of several runs, and a sub-run has no
 * handle for StopScript or GetScriptRun. Listed only where the host gave an
 * owner of script runs. `parallelCalls`: the owner's bound of a run's
 * calls, stated in RunScript's and RunScripts' descriptions;
 * `scriptRunsParallel`: its bound of one RunScripts call's scripts, stated
 * in RunScripts' (a server states its own).
 */
export function scriptRunEntries(
  scope: ScriptRunScope,
  parallelCalls?: number | undefined,
  scriptRunsParallel?: number | undefined,
): HandlerEntry[] {
  const runScript = scope === 'reads' ? RunScriptReadOnly_Tool : RunScript_Tool;
  const runScripts =
    scope === 'reads' ? RunScriptsReadOnly_Tool : RunScripts_Tool;
  const withCalls = <T extends { readonly description: string }>(
    definition: T,
  ): T =>
    parallelCalls === undefined
      ? definition
      : withParallelCallsNote(definition, parallelCalls);
  return [
    {
      ...defineTool(withCalls(runScript), handleRunScript),
      // The run it starts is state of the long session.
      createsState: true as const,
      // A script starts its sub-runs with it.
      scriptRunStart: true as const,
    },
    // The model's alone: several runs in one call, and a run by its
    // handle — a script runs its sub-runs side by side itself (RunScript
    // on several of its sessions), and a sub-run has no handle.
    ...excludedFromScripts('script', [
      {
        ...defineTool(
          scriptRunsParallel === undefined
            ? withCalls(runScripts)
            : withScriptRunsParallelNote(
                withCalls(runScripts),
                scriptRunsParallel,
              ),
          handleRunScripts,
        ),
        // Its scripts' resources are state of the long session.
        createsState: true as const,
      },
      defineTool(StopScript_Tool, handleStopScript),
      defineTool(GetScriptRun_Tool, handleGetScriptRun),
    ]),
  ].map((entry) => ({ ...entry, connectionless: true as const }));
}

export class ScriptRunHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ScriptRunHandlers';

  /** `reads`: the read-only sets' tools. */
  constructor(
    context: HandlerContext,
    private readonly scope: ScriptRunScope = 'all',
    private readonly parallelCalls?: number | undefined,
    private readonly scriptRunsParallel?: number | undefined,
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return scriptRunEntries(
      this.scope,
      this.parallelCalls,
      this.scriptRunsParallel,
    );
  }
}

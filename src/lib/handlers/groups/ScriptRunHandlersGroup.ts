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
  handleStopScript,
  TOOL_DEFINITION as StopScript_Tool,
  READ_ONLY_TOOL_DEFINITION as StopScriptReadOnly_Tool,
} from '../../../handlers/script_run/handleStopScript';
import { excludedFromScripts } from '../../scriptRuns/eligibility.js';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../interfaces.js';

/**
 * Which script-run tools a set serves: `all` where the set changes the
 * system, `reads` in the read-only sets — the same tools, `[read-only]`,
 * whose programs reach only the read tools those sets serve.
 */
export type ScriptRunScope = 'all' | 'reads';

/**
 * The script-run tools (spec §2): a model's JavaScript program started,
 * stopped and read by its handle. Each works on no connection of the
 * instance (`connectionless`): the process's owner of script runs keeps
 * them, and the caller is resolved from the request. A script calls none of
 * them (`scriptExcluded: 'script'`). Listed only where the host gave an
 * owner of script runs.
 */
export function scriptRunEntries(scope: ScriptRunScope): HandlerEntry[] {
  return excludedFromScripts(
    'script',
    [
      defineTool(
        scope === 'reads' ? RunScriptReadOnly_Tool : RunScript_Tool,
        handleRunScript,
      ),
      defineTool(
        scope === 'reads' ? StopScriptReadOnly_Tool : StopScript_Tool,
        handleStopScript,
      ),
      defineTool(GetScriptRun_Tool, handleGetScriptRun),
    ].map((entry) => ({ ...entry, connectionless: true as const })),
  );
}

export class ScriptRunHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ScriptRunHandlers';

  /** `reads`: the read-only sets' tools. */
  constructor(
    context: HandlerContext,
    private readonly scope: ScriptRunScope = 'all',
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return scriptRunEntries(this.scope);
  }
}

/**
 * The compact script-run tools (spec §2): a model's JavaScript program
 * started, stopped and read by its handle. Each works on no connection of
 * the instance (`connectionless`); a script starts its sub-runs with
 * HandlerScriptRun (`scriptRunStart`), up to the owner's nesting depth, and
 * calls none of the others (`scriptExcluded: 'script'`): HandlerScriptRuns
 * is the model's call of several runs, and a sub-run has no handle.
 * They are listed only where the host gave an owner of script runs.
 */

import type { ScriptRunScope } from '../../handlers/groups/ScriptRunHandlersGroup';
import {
  BaseHandlerGroup,
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../../handlers/index';
import { excludedFromScripts } from '../../scriptRuns/eligibility';
import {
  TOOL_DEFINITION as HandlerScriptGet_Tool,
  handleHandlerScriptGet,
} from './handleHandlerScriptGet';
import {
  TOOL_DEFINITION as HandlerScriptRun_Tool,
  READ_ONLY_TOOL_DEFINITION as HandlerScriptRunReadOnly_Tool,
  handleHandlerScriptRun,
} from './handleHandlerScriptRun';
import {
  TOOL_DEFINITION as HandlerScriptRuns_Tool,
  READ_ONLY_TOOL_DEFINITION as HandlerScriptRunsReadOnly_Tool,
  handleHandlerScriptRuns,
} from './handleHandlerScriptRuns';
import {
  TOOL_DEFINITION as HandlerScriptStop_Tool,
  handleHandlerScriptStop,
} from './handleHandlerScriptStop';

/** `reads`: the read-only compact set's tools — HandlerScriptRun `[read-only]` there. */
export function compactScriptRunEntries(scope: ScriptRunScope): HandlerEntry[] {
  const run =
    scope === 'reads' ? HandlerScriptRunReadOnly_Tool : HandlerScriptRun_Tool;
  const runs =
    scope === 'reads' ? HandlerScriptRunsReadOnly_Tool : HandlerScriptRuns_Tool;
  return [
    {
      // The bound's note is the server's, put on at registration.
      ...defineTool(run, handleHandlerScriptRun),
      // The run it starts is state of the long session.
      createsState: true as const,
      // A script starts its sub-runs with it.
      scriptRunStart: true as const,
    },
    // The model's alone: several runs in one call, and a run by its
    // handle — a script runs its sub-runs side by side itself, and a
    // sub-run has no handle.
    ...excludedFromScripts('script', [
      {
        // The bounds' notes are the server's, put on at registration.
        ...defineTool(runs, handleHandlerScriptRuns),
        // Its scripts' resources are state of the long session.
        createsState: true as const,
      },
      defineTool(HandlerScriptStop_Tool, handleHandlerScriptStop),
      defineTool(HandlerScriptGet_Tool, handleHandlerScriptGet),
    ]),
  ].map((entry) => ({ ...entry, connectionless: true as const }));
}

export class CompactScriptRunHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactScriptRunHandlers';

  constructor(
    context: HandlerContext,
    private readonly scope: ScriptRunScope = 'all',
  ) {
    super(context);
  }

  getHandlers(): HandlerEntry[] {
    return compactScriptRunEntries(this.scope);
  }
}

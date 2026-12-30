/**
 * Whether a caller can run a script on this server: the one check the
 * guides, the script library, the finders, the instructions and where-used
 * make before they name a script or its run.
 */
import type { Caller } from '../access/toolAccess.js';
import { servesResourceAction } from '../compact/resourceGroup.js';
import { servesScriptRun } from '../scriptRuns/tools.js';
import {
  offersValue,
  type ProviderSetKind,
  type ProviderView,
  runToolOf,
  toolFields,
  type ViewTool,
} from './providerView.js';

/**
 * Whether `tool` as served starts a script run: compact's `HandlerScript`
 * only where it offers `run`, which an access decision may cut from it.
 */
export function startsRuns(tool: ViewTool | undefined): boolean {
  return (
    tool !== undefined &&
    servesScriptRun(tool.name, (action) => offersValue(tool, action))
  );
}

/** Whether a caller served `tools` can run a script. */
export function canRunScripts(tools: ReadonlyMap<string, ViewTool>): boolean {
  return [...tools.values()].some(startsRuns);
}

/**
 * The call that starts a script run in `setKind`, for a check by name (a
 * profile's grants, the access decision): the run tool, compact's by its
 * `run`.
 */
export function runCallOf(setKind: ProviderSetKind): {
  readonly tool: string;
  readonly value?: string;
} {
  const tool = runToolOf(setKind);
  return setKind === 'compact' ? { tool, value: 'run' } : { tool };
}

/**
 * Whether `caller` can run a script by its URI (`script_uri`) on this
 * server: the host's own conditions.
 *
 * - The model: its run tool starts a run ({@link startsRuns}), and the
 *   resource read (`ReadResource`, compact's `HandlerResource` `read`) is in
 *   its or the script view (a stored script is read where either view keeps
 *   it).
 * - A script: the model can start one at all, the run tool and the resource
 *   read are in the script view, and a script may start scripts below itself
 *   (`nestingDepth` ≥ 1).
 */
export function uriRunnable(view: ProviderView, caller: Caller): boolean {
  const run = runToolOf(view.setKind);
  const reads = (tools: ReadonlyMap<string, ViewTool>) =>
    servesResourceAction(tools, 'read', (tool) =>
      toolFields(tool).values('action'),
    );
  if (caller === 'model') {
    return (
      startsRuns(view.modelTools.get(run)) &&
      (reads(view.modelTools) || reads(view.scriptTools))
    );
  }
  return (
    canRunScripts(view.modelTools) &&
    startsRuns(view.scriptTools.get(run)) &&
    reads(view.scriptTools) &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  );
}

/**
 * The launchers' script runs (spec §3.1, §5.1): one owner per process —
 * the in-memory store and the runner of `@mcp-abap-adt/script-runs`, the
 * runner's launch configuration resolved once, here, at the start — handed
 * to every instance the process makes and to its shutdown, which kills
 * every child the owner holds.
 */

import type { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import type { ToolSet } from '@mcp-abap-adt/lib/tool-set';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunOwner,
} from '@mcp-abap-adt/script-runs';

/** The start's line where the running Node cannot launch the runner. */
export const SCRIPT_RUNS_NOT_SERVED_LINE = `[MCP] ${SCRIPT_RUNS_UNSUPPORTED}: the script-run tools are not served`;

/**
 * The process's owner of script runs where `toolSet` serves them; none
 * where it does not, or where the running Node cannot launch the runner —
 * that one said once on stderr. Without an owner no script-run tool is
 * listed.
 */
export function launcherScriptRuns(
  toolSet: ToolSet,
  stderr: (line: string) => void,
): ScriptRunOwner | undefined {
  if (!toolSet.scriptRuns) return undefined;
  const owner = scriptRunOwner();
  if (owner === undefined) stderr(SCRIPT_RUNS_NOT_SERVED_LINE);
  return owner;
}

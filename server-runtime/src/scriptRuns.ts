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
import { standaloneResourceStore } from './resourceStore.js';

/** The start's line where the running Node cannot launch the runner. */
export const SCRIPT_RUNS_NOT_SERVED_LINE = `[MCP] ${SCRIPT_RUNS_UNSUPPORTED}: the script-run tools are not served`;

/**
 * The start's line where the runner's launch configuration could not be
 * resolved (its packages not found where Node's lookup finds them — a
 * package not installed, a malformed manifest, a Yarn PnP install). Fixed
 * words: no path, no error's message.
 */
export const SCRIPT_RUNS_NOT_INSTALLED_LINE =
  "[MCP] script runs: the runner's packages could not be found where Node finds them: the script-run tools are not served";

/**
 * The process's owner of script runs where `toolSet` serves them; none
 * where it does not, where the running Node cannot launch the runner, or
 * where the runner's launch configuration cannot be resolved — each of the
 * last two said once on stderr, in fixed words. Without an owner no
 * script-run tool is listed; the launcher starts either way.
 */
export function launcherScriptRuns(
  toolSet: ToolSet,
  stderr: (line: string) => void,
): ScriptRunOwner | undefined {
  if (!toolSet.scriptRuns) return undefined;
  let owner: ScriptRunOwner | undefined;
  try {
    owner = scriptRunOwner({
      resources: standaloneResourceStore(
        process.env.MCP_RESOURCE_DIR,
        process.env.MCP_SCRIPT_DIR,
      ),
    });
  } catch {
    // The manifest walk threw: its words name paths, so none of them is
    // printed.
    stderr(SCRIPT_RUNS_NOT_INSTALLED_LINE);
    return undefined;
  }
  if (owner === undefined) stderr(SCRIPT_RUNS_NOT_SERVED_LINE);
  return owner;
}

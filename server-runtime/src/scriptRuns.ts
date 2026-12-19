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
import {
  profileFileOf,
  RESOURCE_DIRECTORY_REFUSAL_WORDS,
  ResourceDirectoryRefusal,
  standaloneResourceStore,
} from './resourceStore.js';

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
 * The start's line where `MCP_RESOURCE_DIR` names a directory the resource
 * store cannot use (spec §3.4): the start stops. Fixed words: no path.
 */
export const RESOURCE_DIRECTORY_REFUSED_LINE = `[MCP] MCP_RESOURCE_DIR: ${RESOURCE_DIRECTORY_REFUSAL_WORDS}; the server does not start`;

/** What a launcher's start reads for the resource store. */
export interface LauncherResourceSettings {
  /** `--resource-max-mb` / `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb`; absent, the default. */
  readonly maxMegabytes?: number | undefined;
  /** `--script-parallel-calls` / `MCP_SCRIPT_PARALLEL_CALLS` / YAML `script-runs.parallel-calls`; absent, the default. */
  readonly parallelCalls?: number | undefined;
  /** `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML `script-runs.parallel`; absent, the default. */
  readonly scriptRunsParallel?: number | undefined;
  /** `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth`; absent, the default. */
  readonly scriptNestingDepth?: number | undefined;
}

/** The file this launch's resource store keeps the profile `uri` in (`MCP_RESOURCE_DIR`). */
export const launcherProfileFile = (uri: string): string | undefined =>
  profileFileOf(process.env.MCP_RESOURCE_DIR, uri);

/**
 * The process's owner of script runs where `toolSet` serves them, its
 * resource store built from `MCP_RESOURCE_DIR`, `MCP_SCRIPT_DIR` and
 * `settings`; `'stopped'` — the line said on stderr — where the resource
 * directory cannot be used: the launcher then stops its start. None
 * where it does not, where the running Node cannot launch the runner, or
 * where the runner's launch configuration cannot be resolved — each of the
 * last two said once on stderr, in fixed words. Without an owner no
 * script-run tool is listed; the launcher starts either way.
 */
export function launcherScriptRuns(
  toolSet: ToolSet,
  stderr: (line: string) => void,
  settings: LauncherResourceSettings = {},
): ScriptRunOwner | undefined | 'stopped' {
  if (!toolSet.scriptRuns) return undefined;
  let resources: ReturnType<typeof standaloneResourceStore>;
  try {
    resources = standaloneResourceStore({
      directory: process.env.MCP_RESOURCE_DIR,
      scriptDirectory: process.env.MCP_SCRIPT_DIR,
      maxMegabytes: settings.maxMegabytes,
    });
  } catch (error) {
    if (!(error instanceof ResourceDirectoryRefusal)) throw error;
    stderr(RESOURCE_DIRECTORY_REFUSED_LINE);
    return 'stopped';
  }
  let owner: ScriptRunOwner | undefined;
  try {
    owner = scriptRunOwner({
      resources,
      parallelCalls: settings.parallelCalls,
      scriptRunsParallel: settings.scriptRunsParallel,
      scriptNestingDepth: settings.scriptNestingDepth,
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

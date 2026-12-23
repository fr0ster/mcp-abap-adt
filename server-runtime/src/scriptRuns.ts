/**
 * The launchers' script runs (spec §3.1, §5.1): one owner per process —
 * the in-memory store and the runner of `@mcp-abap-adt/script-runs`, the
 * runner's launch configuration resolved once, here, at the start — handed
 * to every instance the process makes and to its shutdown, which kills
 * every child the owner holds.
 */

import { RESOURCE_DIR_ENV } from '@mcp-abap-adt/lib/config';
import type {
  IResourceStore,
  ScriptRunOwner,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolSet } from '@mcp-abap-adt/lib/tool-set';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunOwner,
} from '@mcp-abap-adt/script-runs';
import {
  brokenResourceFiles,
  type JudgedKind,
  RESOURCE_DIRECTORY_REFUSAL_WORDS,
  ResourceDirectoryRefusal,
  resourceDirectoryMissing,
  resourceFileOf,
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
 * The fault of a start whose resource directory (`--resource-dir`,
 * `MCP_RESOURCE_DIR`, `resources.dir`) names a directory the resource
 * store cannot use (spec §3.4), naming the form it came from. Fixed words:
 * no path.
 */
export function resourceDirectoryFault(form = RESOURCE_DIR_ENV): string {
  return `${form}: ${RESOURCE_DIRECTORY_REFUSAL_WORDS}`;
}

/** The fault of a resource directory given in `MCP_RESOURCE_DIR`. */
export const RESOURCE_DIRECTORY_FAULT = resourceDirectoryFault();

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
  /** `--script-answer-max-kb` / `MCP_SCRIPT_ANSWER_MAX_KB` / YAML `script-runs.answer-max-kb`; absent, the default. */
  readonly answerMaxKb?: number | undefined;
  /** The config file's `rfc.allow` (`readRfcAllow`); absent, no function module is called. */
  readonly rfcModules?: readonly string[] | undefined;
  /** `--resource-dir` / `MCP_RESOURCE_DIR` / YAML `resources.dir`; absent, no global resources. */
  readonly directory?: string | undefined;
  /** The form `directory` came from, for its fault; absent, `MCP_RESOURCE_DIR`. */
  readonly directorySource?: string | undefined;
  /** `--script-dir` / `MCP_SCRIPT_DIR` / YAML `resources.script-dir`; absent, no operator scripts. */
  readonly scriptDirectory?: string | undefined;
}

/** What a launch keeps resources and runs scripts with. */
export interface LauncherResources {
  /** The owner of script runs; absent where none can run. */
  readonly scriptRuns: ScriptRunOwner | undefined;
  /**
   * The store the own profiles and prompts are read from: the owner's, and where no
   * script can run the one over a configured directory.
   */
  readonly own: LauncherOwnStore | undefined;
}

/** The store of own profiles and prompts, and what a start asks of its directory beside it. */
export interface LauncherOwnStore {
  readonly store: IResourceStore;
  /** The file `uri`, of `kind`, is kept in. */
  fileOf(kind: JudgedKind, uri: string): string | undefined;
  /** The files of `kind` the store passes over (`brokenResourceFiles`). */
  broken(kind: JudgedKind): Promise<readonly string[]>;
}

/**
 * The process's resource store, built from `settings` — the resource
 * directory and the operator scripts' among them — and its owner of script runs where
 * `toolSet` serves them; the `fault` where the resource directory cannot
 * be used: the launcher then stops its start, telling it with the others. No
 * owner where the set serves none, where the running Node cannot launch the
 * runner, or where the runner's launch configuration cannot be resolved —
 * each of the last two said once on stderr, in fixed words. Without an
 * owner no script-run tool and no resource tool is listed; the launcher
 * starts either way, and the own profiles and prompts of a configured
 * directory are judged and served all the same.
 */
export function launcherResources(
  toolSet: ToolSet,
  stderr: (line: string) => void,
  settings: LauncherResourceSettings = {},
): LauncherResources | { readonly fault: string } {
  const { maxMegabytes, directory } = settings;
  // Nothing could be written: a directory not there yet holds nothing
  // and is not made.
  if (!toolSet.scriptRuns && resourceDirectoryMissing(directory)) {
    return { scriptRuns: undefined, own: undefined };
  }
  let store: IResourceStore;
  try {
    store = standaloneResourceStore({
      directory,
      scriptDirectory: settings.scriptDirectory,
      maxMegabytes,
    });
  } catch (error) {
    if (!(error instanceof ResourceDirectoryRefusal)) throw error;
    return { fault: resourceDirectoryFault(settings.directorySource) };
  }
  // The RFC allow list, read with the configuration (`rfc.allow`).
  const scriptRuns = toolSet.scriptRuns
    ? ownerOver(store, stderr, settings, settings.rfcModules)
    : undefined;
  return {
    scriptRuns,
    own:
      scriptRuns === undefined && !directory?.trim()
        ? undefined
        : {
            store,
            fileOf: (kind, uri) => resourceFileOf(directory, kind, uri),
            broken: (kind) =>
              brokenResourceFiles(directory, kind, { maxMegabytes }),
          },
  };
}

function ownerOver(
  resources: IResourceStore,
  stderr: (line: string) => void,
  settings: LauncherResourceSettings,
  rfcModules: readonly string[] | undefined,
): ScriptRunOwner | undefined {
  let owner: ScriptRunOwner | undefined;
  try {
    owner = scriptRunOwner({
      resources,
      parallelCalls: settings.parallelCalls,
      scriptRunsParallel: settings.scriptRunsParallel,
      scriptNestingDepth: settings.scriptNestingDepth,
      answerMaxKb: settings.answerMaxKb,
      rfcModules,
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

/**
 * What a host takes to serve script runs: the runner as lib's owner of runs
 * calls it (`scriptRunner`), and one owner of the process's runs over the
 * in-memory store (`scriptRunOwner`) — the launchers make one at start and
 * hand it to every instance; an embedder may do the same.
 */

import {
  type IResourceStore,
  type ScriptRunner,
  ScriptRunOwner,
} from '@mcp-abap-adt/lib/embeddable';
import {
  InMemoryScriptRuns,
  type InMemoryScriptRunsOptions,
} from './InMemoryScriptRuns';
import {
  type LaunchConfiguration,
  launchConfiguration,
  launchRunner,
  scriptRunsSupported,
} from './launch';
import { readChildMessage } from './runner/wire';

/** The runner as an owner calls it: each launch forks with `configuration`. */
export function scriptRunner(configuration: LaunchConfiguration): ScriptRunner {
  return {
    launch: () => launchRunner(configuration),
    readMessage: (raw) => readChildMessage(raw),
  };
}

/**
 * The owner of a process's script runs: an `InMemoryScriptRuns` (handles
 * under `options.prefix`) and the runner, its launch configuration resolved
 * now, once. `undefined` where the running Node cannot launch the runner
 * (`scriptRunsSupported()`): the host then registers no script tools.
 *
 * Throws where the launch configuration cannot be resolved: the walk of
 * the QuickJS package's manifest (`launchConfiguration`) throws when a
 * package is not installed where Node's `node_modules` lookup finds it (a
 * Yarn PnP install among others) or a manifest is not JSON. Its error's
 * message names paths; a host that catches it serves no script tools and
 * says so in its own words.
 */
export function scriptRunOwner(
  options: InMemoryScriptRunsOptions & {
    resources?: IResourceStore;
    parallelCalls?: number | undefined;
    scriptRunsParallel?: number | undefined;
    scriptNestingDepth?: number | undefined;
    answerMaxKb?: number | undefined;
    rfcModules?: readonly string[] | undefined;
  } = {},
): ScriptRunOwner | undefined {
  if (!scriptRunsSupported()) return undefined;
  return new ScriptRunOwner({
    store: new InMemoryScriptRuns(options),
    runner: scriptRunner(launchConfiguration()),
    resources: options.resources,
    parallelCalls: options.parallelCalls,
    scriptRunsParallel: options.scriptRunsParallel,
    scriptNestingDepth: options.scriptNestingDepth,
    answerMaxKb: options.answerMaxKb,
    rfcModules: options.rfcModules,
  });
}

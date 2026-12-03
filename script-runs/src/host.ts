/**
 * What a host takes to serve script runs: the runner as lib's owner of runs
 * calls it (`scriptRunner`), and one owner of the process's runs over the
 * in-memory store (`scriptRunOwner`) — the launchers make one at start and
 * hand it to every instance; an embedder may do the same.
 */

import {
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
 */
export function scriptRunOwner(
  options: InMemoryScriptRunsOptions = {},
): ScriptRunOwner | undefined {
  if (!scriptRunsSupported()) return undefined;
  return new ScriptRunOwner({
    store: new InMemoryScriptRuns(options),
    runner: scriptRunner(launchConfiguration()),
  });
}

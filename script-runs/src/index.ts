/**
 * @mcp-abap-adt/script-runs — the in-memory store of script runs: an
 * `IScriptRuns` (the contract of `@mcp-abap-adt/lib`) keeping each long session's
 * runs and their answers in the process's memory. The launchers create one
 * and hand it to their server instances; an embedder takes it, or
 * implements `IScriptRuns` itself. `scriptRunsSupported()` tells whether
 * the running Node can launch the runner; `launchRunner` forks it.
 * `scriptRunOwner()` makes the owner of a process's runs from the two —
 * `undefined` on a Node that cannot launch the runner —, `scriptRunner`
 * the runner alone, for an owner over another store.
 */

export { scriptRunner, scriptRunOwner } from './host';
export {
  InMemoryScriptRuns,
  type InMemoryScriptRunsOptions,
  SCRIPT_RUNS_PER_SESSION,
} from './InMemoryScriptRuns';
export {
  type LaunchConfiguration,
  launchConfiguration,
  launchRunner,
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from './launch';
export {
  type ChildToParent,
  type ParentToChild,
  readChildMessage,
} from './runner/wire';

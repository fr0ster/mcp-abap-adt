/**
 * @mcp-abap-adt/script-runs — the in-memory store of script runs: an
 * `IScriptRuns` (the contract of `@mcp-abap-adt/lib`) keeping each owner's
 * runs and their answers in the process's memory. The launchers create one
 * and hand it to their server instances; an embedder takes it, or
 * implements `IScriptRuns` itself.
 */
export {
  InMemoryScriptRuns,
  type InMemoryScriptRunsOptions,
  SCRIPT_RUNS_PER_OWNER,
} from './InMemoryScriptRuns';

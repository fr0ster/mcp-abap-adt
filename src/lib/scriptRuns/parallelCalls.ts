/**
 * The bound of a run's tool calls in flight at once: its default, its rule
 * and the words every refusal of it uses — the owner's construction and the
 * launchers' `--script-parallel-calls` alike.
 */

/** The bound of a run's calls in flight when the host gives none. */
export const DEFAULT_PARALLEL_CALLS = 16;

/** The bound of one RunScripts call's scripts running at once when the host gives none. */
export const DEFAULT_SCRIPT_RUNS_PARALLEL = 16;

/** Whether `value` is a bound: a whole number of at least 1. */
export function isParallelCalls(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

/** The words that refuse a bound named `name`: fixed, the value never repeated. */
export function parallelCallsRefusal(name: string): string {
  return `Invalid ${name}: must be a whole number of at least 1`;
}

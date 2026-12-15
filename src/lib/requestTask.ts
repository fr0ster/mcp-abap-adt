/**
 * The task request scope: whether the MCP request a tool call serves asked
 * for its run as a task (spec §4) — a modern-era `tools/call` of a task
 * tool whose `_meta` names the tasks extension. The instance's registered
 * callback runs the call inside `runAsTaskRequest`; the start of a script
 * run reads `taskRequested()`.
 *
 * Its own `AsyncLocalStorage`, as the request signal's
 * (`requestSignal.ts`): set only around the call the host decided on.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

const scope = new AsyncLocalStorage<true>();

/** Runs `fn` as a call whose request asked for a task. */
export function runAsTaskRequest<T>(fn: () => T): T {
  return scope.run(true, fn);
}

/** Whether the request this code runs for asked for a task. */
export function taskRequested(): boolean {
  return scope.getStore() === true;
}

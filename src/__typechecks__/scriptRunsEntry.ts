/**
 * RunScripts' library contract, reachable by package name (checked by
 * `test:check`; never emitted): what the PR's "Library contract" names —
 * the call's scope and its refusal, the session's store as a call's run
 * reaches it, the call's bound, and the ports a custom `HandlerContext`
 * carries — from `@mcp-abap-adt/lib/embeddable` and from the root entry,
 * which re-exports it. A name dropped from the entry fails this file.
 */

import type * as root from '@mcp-abap-adt/lib';
import type * as embeddable from '@mcp-abap-adt/lib/embeddable';

/** `true` only when `A` and `B` are the same type. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** The types an embedder names. */
export type Named = [
  embeddable.CallScope,
  embeddable.CallRefusal,
  embeddable.CallStopListener,
  embeddable.ScriptRunStoppedBy,
  embeddable.SessionScriptRuns,
  embeddable.ScriptRunTools,
  embeddable.ScriptRunBatchTools,
  root.CallScope,
  root.ScriptRunBatchTools,
];

/** `openCall` answers the exported scope or the exported refusal. */
export const openCallAnswers: Same<
  ReturnType<embeddable.ScriptRunOwner['openCall']>,
  embeddable.CallScope | embeddable.CallRefusal
> = true;

/** `callScriptRuns` takes and answers the exported session store. */
export const callScriptRunsShape: Same<
  typeof embeddable.callScriptRuns,
  (session: embeddable.SessionScriptRuns) => embeddable.SessionScriptRuns
> = true;

/** The call's bound is a number, the same value from both entries. */
export const boundIsNumber: [
  typeof embeddable.DEFAULT_SCRIPT_RUNS_PARALLEL extends number ? true : false,
  Same<
    typeof root.DEFAULT_SCRIPT_RUNS_PARALLEL,
    typeof embeddable.DEFAULT_SCRIPT_RUNS_PARALLEL
  >,
] = [true, true];

/** The nesting depth's default is a number, the same value from both entries. */
export const depthIsNumber: [
  typeof embeddable.DEFAULT_SCRIPT_NESTING_DEPTH extends number ? true : false,
  Same<
    typeof root.DEFAULT_SCRIPT_NESTING_DEPTH,
    typeof embeddable.DEFAULT_SCRIPT_NESTING_DEPTH
  >,
  Same<embeddable.ScriptRunOwner['scriptNestingDepth'], number>,
] = [true, true, true];

/** The context's batch port is the exported one. */
export const batchPortIsExported: Same<
  NonNullable<root.HandlerContext['scriptRunBatch']>,
  embeddable.ScriptRunBatchTools
> = true;

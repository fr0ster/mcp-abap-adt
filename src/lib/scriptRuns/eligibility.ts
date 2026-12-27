/**
 * Which tools a script run may call (spec §6.2): one in the session's tool
 * set whose entry names no `scriptExcluded` reason. A connectionless tool
 * needs an explicit marker: the resource tools' (`scriptResource`), or the
 * marker of the tool a script starts its sub-runs with (`scriptRunStart`), or
 * that of the tools of the read envelopes and of the communication batch
 * (`scriptBatch`: the envelopes and the batch are the run's own). Compact
 * actions follow their tool. The debugger's tools are callable (`scriptDebugger`:
 * the debug state is the run's own); the debugger's batch tools are not — a
 * script calls the steps directly.
 * A tool a registry registers on
 * its own (`IHandlersRegistry.registerAllTools`, with no entry) is not in the
 * call site's tool map, so no script reaches it.
 */
import type { HandlerEntry, ScriptExclusion } from '../handlers/interfaces.js';

/**
 * The actions of a tool that a script may not call although the tool is
 * eligible, each with its reason: the debugger's batch — a script calls the
 * steps directly —, and compact `HandlerScript`'s but `run`.
 */
const EXCLUDED_ACTIONS: ReadonlyMap<
  string,
  ReadonlyMap<string, ScriptExclusion>
> = new Map([
  [
    'HandlerDebug',
    new Map<string, ScriptExclusion>([
      ['batch_begin', 'debugger'],
      ['batch_end', 'debugger'],
      ['batch_answers', 'debugger'],
    ]),
  ],
  // A sub-run has no handle, finding a script is the model's (FindScript
  // was the model's alone), and the background runs are the model's: a
  // script calls `run` alone.
  [
    'HandlerScript',
    new Map<string, ScriptExclusion>([
      ['stop', 'script'],
      ['get', 'script'],
      ['list', 'script'],
      ['find', 'script'],
      ['run_get', 'background_runs'],
      ['run_list', 'background_runs'],
      ['run_discard', 'background_runs'],
    ]),
  ],
]);

/** Why `action` of `tool` is no call for a script; `undefined`: it may be one. */
export function scriptExcludedAction(
  tool: string,
  action: string,
): ScriptExclusion | undefined {
  return EXCLUDED_ACTIONS.get(tool)?.get(action);
}

/** The actions of `tool` no script may call although the tool is eligible ({@link scriptExcludedAction}). */
export function scriptExcludedActionsOf(tool: string): readonly string[] {
  return [...(EXCLUDED_ACTIONS.get(tool)?.keys() ?? [])];
}

/** Whether a script run may call the tool of `entry`. */
export function scriptEligible(
  entry: Pick<
    HandlerEntry,
    | 'connectionless'
    | 'scriptExcluded'
    | 'scriptResource'
    | 'scriptRunStart'
    | 'scriptBatch'
  >,
): boolean {
  return (
    entry.scriptExcluded === undefined &&
    (entry.connectionless === undefined ||
      entry.scriptResource === true ||
      entry.scriptRunStart === true ||
      entry.scriptBatch === true)
  );
}

/**
 * `entries`, each a debugger tool a script may call (`scriptDebugger`): the
 * debug state its calls work on is the run's own.
 */
export function ofRunDebugger(
  entries: readonly HandlerEntry[],
): HandlerEntry[] {
  return entries.map((entry) => ({ ...entry, scriptDebugger: true as const }));
}

/**
 * `entries`, each a tool of the read envelopes or of the communication batch
 * (`scriptBatch`): the owner its calls work on is the run's own.
 */
export function ofRunBatch(entries: readonly HandlerEntry[]): HandlerEntry[] {
  return entries.map((entry) => ({ ...entry, scriptBatch: true as const }));
}

/** `entries`, each excluded from scripts for `reason`. */
export function excludedFromScripts(
  reason: ScriptExclusion,
  entries: readonly HandlerEntry[],
): HandlerEntry[] {
  return entries.map((entry) => ({ ...entry, scriptExcluded: reason }));
}

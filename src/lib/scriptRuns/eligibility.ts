/**
 * Which tools a script run may call (spec §6.2): one in the session's tool
 * set whose entry names no `scriptExcluded` reason. A connectionless tool
 * needs an explicit marker: the resource tools' (`scriptResource`), or the
 * marker of the tool a script starts its sub-runs with (`scriptRunStart`). Compact
 * actions follow their tool.
 * A tool a registry registers on
 * its own (`IHandlersRegistry.registerAllTools`, with no entry) is not in the
 * call site's tool map, so no script reaches it.
 */
import type { HandlerEntry, ScriptExclusion } from '../handlers/interfaces.js';

/** Whether a script run may call the tool of `entry`. */
export function scriptEligible(
  entry: Pick<
    HandlerEntry,
    'connectionless' | 'scriptExcluded' | 'scriptResource' | 'scriptRunStart'
  >,
): boolean {
  return (
    entry.scriptExcluded === undefined &&
    (entry.connectionless === undefined ||
      entry.scriptResource === true ||
      entry.scriptRunStart === true)
  );
}

/** `entries`, each excluded from scripts for `reason`. */
export function excludedFromScripts(
  reason: ScriptExclusion,
  entries: readonly HandlerEntry[],
): HandlerEntry[] {
  return entries.map((entry) => ({ ...entry, scriptExcluded: reason }));
}

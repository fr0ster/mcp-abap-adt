/**
 * The entries an access decision narrowed: a compact tool with values, an
 * action, a row or a code taken out (`narrowedEntries`, `withoutDenied.ts`).
 * A registry refuses to re-register such a tool from its original entry
 * (`CompositeHandlersRegistry.registerTool`), which would bring back what
 * the decision took out. Kept by identity: a narrowed group hands out the
 * same entry objects it holds.
 */
import type { HandlerEntry } from '../handlers/interfaces.js';

const narrowed = new WeakSet<HandlerEntry>();

/** Records `entry` as one an access decision narrowed. */
export function markNarrowed(entry: HandlerEntry): void {
  narrowed.add(entry);
}

/** Whether an access decision narrowed `entry`. */
export function isNarrowedEntry(entry: HandlerEntry): boolean {
  return narrowed.has(entry);
}

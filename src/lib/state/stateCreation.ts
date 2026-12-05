/**
 * Whether a call creates caller-visible state (spec §2.1): read before
 * anything is sent, on the arguments the tool's schema parsed. Its entry's
 * declaration (`HandlerEntry.createsState`) decides for the tool and its
 * dispatching argument; beside it, a call that runs in the background
 * creates a run whatever its tool — a run tool's `background: true`, a
 * listed long read's explicit `background: true`. A listed long read that
 * states no `background` is decided by the caller: in the call outside a
 * long session (Streamable HTTP), in the background inside one.
 *
 * Not state: anything a call acquires and releases inside itself (a
 * high-level update's own lock, a stateful SAP session used and closed in
 * the call, the read buffer's entries).
 */
import { isBackgroundTool } from '../backgroundRuns/tools';
import type { HandlerEntry, ToolArgs } from '../handlers/interfaces';
import { isLongRead, isLongTool } from '../longTools';

/** Whether the entry's declaration names this call as one that creates state. */
export function declaredStateCreation(
  entry: Pick<HandlerEntry, 'createsState'>,
  args: ToolArgs,
): boolean {
  const declared = entry.createsState;
  if (declared === undefined) return false;
  if (declared === true) return true;
  const given = args[declared.argument];
  const value = given === undefined ? declared.absent : given;
  return typeof value === 'string' && declared.values.includes(value);
}

/** Whether the call asks to run in the background: a run tool's, or a listed long read's, explicit `background: true`. */
export function asksBackground(tool: string, args: ToolArgs): boolean {
  if (args.background !== true) return false;
  return isBackgroundTool(tool) || (isLongTool(tool) && isLongRead(tool, args));
}

/** Whether a call of `entry` with `args` creates caller-visible state. */
export function callCreatesState(entry: HandlerEntry, args: ToolArgs): boolean {
  return (
    declaredStateCreation(entry, args) ||
    asksBackground(entry.toolDefinition.name, args)
  );
}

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
import type {
  HandlerEntry,
  StateCreatingCalls,
  ToolArgs,
} from '../handlers/interfaces';
import { isLongRead, isLongTool } from '../longTools';

/** Whether the entry's declaration names this call as one that creates state. */
export function declaredStateCreation(
  entry: Pick<HandlerEntry, 'createsState'>,
  args: ToolArgs,
): boolean {
  const declared = entry.createsState;
  if (declared === undefined) return false;
  if (declared === true) return true;
  const each: readonly StateCreatingCalls[] = isCallsList(declared)
    ? declared
    : [declared];
  return each.some((calls) => matches(calls, args));
}

/** Whether a declaration is a list of them (`StateCreation`'s third form). */
function isCallsList(
  declared: StateCreatingCalls | readonly StateCreatingCalls[],
): declared is readonly StateCreatingCalls[] {
  return Array.isArray(declared);
}

/** Whether `args` is one of the calls `calls` names. */
function matches(calls: StateCreatingCalls, args: ToolArgs): boolean {
  const given = args[calls.argument];
  const value = given === undefined ? calls.absent : given;
  if (typeof value !== 'string' || !calls.values.includes(value)) {
    return false;
  }
  if (calls.when === undefined) return true;
  const other = args[calls.when.argument];
  return typeof other === 'string' && calls.when.values.includes(other);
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

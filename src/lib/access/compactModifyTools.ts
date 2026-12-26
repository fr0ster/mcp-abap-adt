import { ACTION_FACTS } from '../compact/actionFacts';

/**
 * The tool names of the compact half that writes and runs
 * (`compactModifyEntries()` of `@mcp-abap-adt/compact-modify`), which lib
 * does not import: a constant, pinned by a test against that builder, like
 * `COMPACT_READ_ONLY_TOOL_NAMES`. With it every binary knows the names of
 * both families, so one restriction list can serve all four.
 */
export const COMPACT_MODIFY_TOOL_NAMES: readonly string[] = [
  'HandlerCreate',
  'HandlerUpdate',
  'HandlerUpdatePartial',
  'HandlerDelete',
  'HandlerActivate',
  'HandlerTransport',
  'HandlerLock',
  'HandlerUnitTestRun',
  'HandlerProfileSchedule',
  'HandlerProfileRun',
];

/**
 * Whether the call of `tool` — of its `action`, where given and known to
 * `ACTION_FACTS` — writes or runs: an action that is no read. Otherwise the
 * name decides, as before.
 */
export function isCompactModify(tool: string, action?: string): boolean {
  const of =
    action === undefined ? undefined : ACTION_FACTS.get(tool)?.get(action);
  return of === undefined ? COMPACT_MODIFY_TOOL_NAMES.includes(tool) : !of.read;
}

import { ACTION_FACTS } from '../compact/actionFacts';

/**
 * The tool names of the compact read-only half and of the compact data tool
 * (`compactReadOnlyEntries()` and `compactDataEntries()` of
 * `@mcp-abap-adt/compact-readonly-entries`), which lib does not import: a
 * constant, pinned by a test against those two builders, so a new read tool
 * fails the test until it is listed here (the owner's decision).
 */
export const COMPACT_READ_ONLY_TOOL_NAMES: readonly string[] = [
  'HandlerGet',
  'HandlerGetPartial',
  'HandlerSystem',
  'HandlerRepository',
  'HandlerVersionHistory',
  'HandlerValidate',
  'HandlerCheckRun',
  'HandlerDeletionCheck',
  'HandlerUnitTestStatus',
  'HandlerUnitTestResult',
  'HandlerCdsUnitTestStatus',
  'HandlerCdsUnitTestResult',
  'HandlerProfileList',
  'HandlerProfileView',
  'HandlerFeed',
  'HandlerServiceBindingListTypes',
  'HandlerServiceBindingValidate',
  'HandlerGetData',
];

/**
 * Whether the call of `tool` — of its `action`, where it is given and the
 * group's action is known to `ACTION_FACTS` — is a compact read. Without an
 * action, or for a tool whose actions that table does not hold, the name
 * decides, as before. A group's read is the fact `ACTION_FACTS` holds, not a
 * second table.
 */
export function isCompactRead(tool: string, action?: string): boolean {
  const of =
    action === undefined ? undefined : ACTION_FACTS.get(tool)?.get(action);
  return of === undefined
    ? COMPACT_READ_ONLY_TOOL_NAMES.includes(tool)
    : of.read;
}

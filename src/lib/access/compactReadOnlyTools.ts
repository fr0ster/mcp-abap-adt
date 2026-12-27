import { ACTION_FACTS } from '../compact/actionFacts';
import { isJsonObject, type JsonValue } from '../json';

/**
 * The tool names of the compact read-only half and of the compact data tool
 * (`compactReadOnlyEntries()` and `compactDataEntries()` of
 * `@mcp-abap-adt/compact-readonly-entries`), which lib does not import: a
 * constant, pinned by a test against those two builders, so a new read tool
 * fails the test until it is listed here (the owner's decision).
 */
export const COMPACT_READ_ONLY_TOOL_NAMES: readonly string[] = [
  'HandlerRead',
  'HandlerSearch',
  'HandlerTest',
  'HandlerFeed',
  'HandlerWrite',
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

/**
 * Whether a call of `tool` with `args` is a read by its action: a group that
 * serves reads beside writes (HandlerWrite's validate and delete_check) is
 * no read as a whole, but a call of one of its read actions is
 * (`ACTION_FACTS`). `false` for a tool or action that table does not hold:
 * the name decides there (`readOnlyToolNames`).
 */
export function readsByAction(tool: string, args: JsonValue): boolean {
  // A script's arguments are its own data, from outside the type system.
  const action = isJsonObject(args) ? args.action : undefined;
  return (
    typeof action === 'string' &&
    ACTION_FACTS.get(tool)?.get(action)?.read === true
  );
}

/** The read actions of `tool` (`ACTION_FACTS`), none for a tool that table does not hold. */
export function readActionsOf(tool: string): readonly string[] {
  const facts = ACTION_FACTS.get(tool);
  return facts === undefined
    ? []
    : [...facts].flatMap(([action, of]) => (of.read ? [action] : []));
}

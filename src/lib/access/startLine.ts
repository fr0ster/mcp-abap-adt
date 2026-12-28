/**
 * The start line (spec §2.3): written once per process after the table is
 * read. It names counts, not entries — but the entries that match nothing
 * in this start (a tool only the other family, another set, transport,
 * system type or switch serves; a mistyped name stops a launcher's start before it) — and the
 * strategy only for the tree strategy. The script-only list counts its
 * entries, names those matching nothing, counts the tools it closed for
 * everyone and names the actions it closed for everyone, each tool once,
 * and a model ceiling how many of its tools the model is served (script-only
 * spec §5.7).
 */
import type { AccessRestrictions } from './accessLists.js';

/** The entries of each list that match nothing in this start. */
export interface UnmatchedEntries {
  readonly allowed?: readonly string[] | undefined;
  readonly denied: readonly string[];
  readonly scriptOnly: readonly string[];
}

/** What the script-only clause and the ceiling clause count. */
export interface ScriptOnlyCounts {
  readonly closedForEveryone: number;
  /**
   * The actions, as `Tool.action`, closed for everyone in tools scripts may
   * call (`ToolAccess.closedActionsForEveryone`), named after the count.
   */
  readonly closedActions?: readonly string[] | undefined;
  readonly ceiling: number | undefined;
}

export function accessStartLine(
  restrictions: AccessRestrictions,
  unmatched: UnmatchedEntries,
  tree: boolean,
  scriptOnly?: ScriptOnlyCounts,
): string;
/**
 * The call of 26.5 and before: `unmatched` is the deny list's unmatched
 * entries. Kept so that call compiles and answers as it did; declared last,
 * so the types inferred from the function (`Parameters<typeof
 * accessStartLine>`) are still that call's.
 */
export function accessStartLine(
  restrictions: AccessRestrictions,
  unmatched: readonly string[],
  tree: boolean,
): string;
export function accessStartLine(
  restrictions: AccessRestrictions,
  given: readonly string[] | UnmatchedEntries,
  tree: boolean,
  scriptOnly?: ScriptOnlyCounts,
): string {
  const unmatched: UnmatchedEntries = isEntryList(given)
    ? { denied: given, scriptOnly: [] }
    : given;
  const { allowedActions, defaultAction, deniedActions, lists } = restrictions;
  const scriptOnlyActions = restrictions.scriptOnlyActions ?? [];
  const closed = scriptOnly?.closedForEveryone ?? 0;
  const closedActions = scriptOnly?.closedActions ?? [];
  const ceiling = scriptOnly?.ceiling;
  const scriptOnlyParts = [
    ...(unmatched.scriptOnly.length > 0
      ? [`matching nothing here: ${unmatched.scriptOnly.join(', ')}`]
      : []),
    ...(closed > 0 || closedActions.length > 0
      ? [
          `closed for everyone: ${[...(closed > 0 ? [`${closed}`] : []), ...byTool(closedActions)].join(', ')}`,
        ]
      : []),
  ];
  const clauses = [
    ...(allowedActions === undefined
      ? []
      : [
          `allow-actions ${allowedActions.length}${nothingHere(unmatched.allowed ?? [])}`,
        ]),
    ...(defaultAction === undefined ? [] : [`default-action ${defaultAction}`]),
    ...(deniedActions.length > 0
      ? [`deny-actions ${deniedActions.length}${nothingHere(unmatched.denied)}`]
      : []),
    ...(scriptOnlyActions.length > 0
      ? [
          `script-only-actions ${scriptOnlyActions.length}${scriptOnlyParts.length > 0 ? ` (${scriptOnlyParts.join('; ')})` : ''}`,
        ]
      : []),
    ...(ceiling === undefined ? [] : [`model ceiling ${ceiling}`]),
    ...(lists.allowedPackages !== undefined
      ? [
          `allowed-packages ${lists.allowedPackages.length}${tree ? ' (package tree read)' : ''}`,
        ]
      : []),
    ...(lists.allowedRequests !== undefined
      ? [`allowed-requests ${lists.allowedRequests.length}`]
      : []),
    ...(lists.deniedTables !== undefined
      ? [`denied-tables ${lists.deniedTables.length}`]
      : []),
    ...(lists.allowedTables !== undefined
      ? [`allowed-tables ${lists.allowedTables.length}`]
      : []),
  ];
  return `[MCP] Access restrictions: ${clauses.length > 0 ? clauses.join(', ') : 'none'}`;
}

/**
 * `actions` (`Tool.action`) with each tool named once (T24 M-c): one
 * action as it is, several as `Tool.{a, b}`, in the order first given.
 */
function byTool(actions: readonly string[]): string[] {
  const tools = new Map<string, string[]>();
  for (const action of actions) {
    const dot = action.indexOf('.');
    const tool = dot === -1 ? action : action.slice(0, dot);
    const of = tools.get(tool) ?? [];
    of.push(dot === -1 ? '' : action.slice(dot + 1));
    tools.set(tool, of);
  }
  return [...tools].map(([tool, of]) =>
    of.length === 1
      ? of[0] === ''
        ? tool
        : `${tool}.${of[0]}`
      : `${tool}.{${of.join(', ')}}`,
  );
}

/** The entries of a list that match nothing in this start, in brackets after its count. */
function nothingHere(entries: readonly string[]): string {
  return entries.length > 0
    ? ` (matching nothing here: ${entries.join(', ')})`
    : '';
}

/** Whether `given` is the list of 26.5's call rather than the two lists. */
function isEntryList(
  given: readonly string[] | UnmatchedEntries,
): given is readonly string[] {
  return Array.isArray(given);
}

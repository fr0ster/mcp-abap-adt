/**
 * The start line (spec §2.3): written once per process after the table is
 * read. It names counts, not entries — but the deny entries that match
 * nothing in this binary, which is how a mistyped name shows — and the
 * strategy only for the tree strategy. The script-only list counts its
 * entries, names those matching nothing and the tools it closed for everyone,
 * and a model ceiling its size (script-only spec §5.7).
 */
import type { AccessRestrictions } from './accessLists.js';

export function accessStartLine(
  restrictions: AccessRestrictions,
  unmatched: {
    readonly denied: readonly string[];
    readonly scriptOnly: readonly string[];
  },
  tree: boolean,
  scriptOnly?: {
    readonly closedForEveryone: number;
    readonly ceiling: number | undefined;
  },
): string {
  const { allowedActions, defaultAction, deniedActions, lists } = restrictions;
  const scriptOnlyActions = restrictions.scriptOnlyActions ?? [];
  const closed = scriptOnly?.closedForEveryone ?? 0;
  const ceiling = scriptOnly?.ceiling;
  const scriptOnlyParts = [
    ...(unmatched.scriptOnly.length > 0
      ? [`matching nothing here: ${unmatched.scriptOnly.join(', ')}`]
      : []),
    ...(closed > 0 ? [`closed for everyone: ${closed}`] : []),
  ];
  const clauses = [
    ...(allowedActions === undefined
      ? []
      : [`allow-actions ${allowedActions.length}`]),
    ...(defaultAction === undefined ? [] : [`default-action ${defaultAction}`]),
    ...(deniedActions.length > 0
      ? [
          `deny-actions ${deniedActions.length}${unmatched.denied.length > 0 ? ` (matching nothing here: ${unmatched.denied.join(', ')})` : ''}`,
        ]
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

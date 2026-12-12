/**
 * `accessStartLine`'s types as 26.5 left them: the call of 26.5 and before
 * is its last overload, so the types inferred from the function are that
 * call's (script-only Codex review, L6). A typed wrapper forwarding 26.5's
 * list compiles; each line marked `@ts-expect-error` fails
 * `npm run test:check` the moment it compiles.
 *
 * Nothing runs here: it is not a test file, and the runner never loads it.
 */

import {
  accessStartLine,
  type UnmatchedEntries,
} from '../../lib/access/startLine';

type Given = Parameters<typeof accessStartLine>;

/** 26.5's wrapper: it forwards the deny list's unmatched entries as a list. */
export function wrapped(...given: Given): string {
  return accessStartLine(...given);
}

export const unmatchedList: Given[1] = ['DebugStep'];
export const tree: Given[2] = true;
declare const both: UnmatchedEntries;
// @ts-expect-error the inferred parameter is 26.5's list, not the two lists.
export const unmatchedBoth: Given[1] = both;
// @ts-expect-error 26.5's call takes three arguments: no script-only counts.
export const counts: Given[3] = undefined;

/** The call with the two lists and the counts still compiles. */
export const line = accessStartLine(
  { deniedActions: [], lists: {} },
  both,
  false,
  { closedForEveryone: 0, ceiling: undefined },
);

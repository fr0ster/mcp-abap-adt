/**
 * `ORDER BY` and the freestyle data preview.
 *
 * **Why.** The preview (`/datapreview/freestyle`) does not run the statement
 * as sent: it appends its own target and bound after it — `<statement> INTO
 * TABLE @DATA(LT_RESULT) UP TO <n> ROWS .`, as its `executedQueryString`
 * shows (measured on premise, 2026-12-23). Where the release's grammar takes
 * no `INTO` after `ORDER BY`, SAP refuses the statement with `"INTO" is
 * invalid here (due to grammar).`, which names a clause the caller never
 * wrote. Newer releases take it and sort, so the statement is sent as given
 * and nothing is refused before SAP has answered; only that refusal of a
 * statement holding `ORDER BY` is answered first in {@link ORDER_BY_WORDS}.
 *
 * Plain code, no regular expression.
 */

import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtMessageFailure } from '../../../lib/readings/refusals/analyse';

/** A failure of the preview: the contract, and the messages when our reading made them. */
type PreviewFailure = IAdtError & {
  readonly messages?: IAdtMessageFailure['messages'] | undefined;
};

/** The fixed words answered first when SAP refused `ORDER BY`. */
export const ORDER_BY_WORDS =
  'The data preview of this system does not accept ORDER BY: it appends its own INTO … UP TO n ROWS after the statement, and SAP refuses INTO after ORDER BY (its message names INTO, not ORDER BY). Send the statement without ORDER BY; the rows then come unsorted — sort them yourself.';

function isWordChar(ch: string): boolean {
  return (
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= 'a' && ch <= 'z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_' ||
    ch === '/'
  );
}

function isLineBreak(ch: string): boolean {
  return ch === '\n' || ch === '\r';
}

function isBlank(ch: string): boolean {
  return ch === ' ' || ch === '\t' || isLineBreak(ch);
}

/**
 * Whether the statement holds `ORDER BY` as code: the two words next to each
 * other, any case, outside a `'…'` or `` `…` `` literal, a `"` comment and a
 * `*` comment line.
 */
export function hasOrderBy(statement: string): boolean {
  let previous = '';
  let at = 0;
  let lineStart = true;
  while (at < statement.length) {
    const ch = statement.charAt(at);
    if (isLineBreak(ch)) {
      lineStart = true;
      at += 1;
      continue;
    }
    if ((lineStart && ch === '*') || ch === '"') {
      while (at < statement.length && !isLineBreak(statement.charAt(at))) {
        at += 1;
      }
      continue;
    }
    lineStart = false;
    if (isBlank(ch)) {
      at += 1;
      continue;
    }
    if (ch === "'" || ch === '`') {
      at += 1;
      while (at < statement.length) {
        if (statement.charAt(at) === ch) {
          if (statement.charAt(at + 1) !== ch) break;
          at += 1;
        }
        at += 1;
      }
      at += 1;
      previous = '';
      continue;
    }
    if (!isWordChar(ch)) {
      previous = '';
      at += 1;
      continue;
    }
    const start = at;
    while (at < statement.length && isWordChar(statement.charAt(at))) at += 1;
    const word = statement.slice(start, at).toUpperCase();
    if (previous === 'ORDER' && word === 'BY') return true;
    previous = word;
  }
  return false;
}

/**
 * Whether SAP refused a statement holding `ORDER BY` for the `INTO` the
 * preview appended: a `400` one of whose messages names `INTO` (a keyword,
 * the same in every language).
 */
export function refusedOrderBy(
  statement: string,
  error: PreviewFailure,
): boolean {
  return (
    error.response?.status === 400 &&
    (error.messages ?? []).some((message) => message.text.includes('INTO')) &&
    hasOrderBy(statement)
  );
}

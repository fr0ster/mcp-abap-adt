import {
  punctuationOf,
  statementLine,
} from '../strategies/abapIncludeStatement';
import type {
  LineMatchStrategy,
  ScanHit,
  ScanInput,
  ScanResult,
} from './lineMatch';
import { patternFinder } from './linePattern';

export type { ScanHit, ScanInput, ScanResult } from './lineMatch';

function isCommentLine(line: string): boolean {
  if (line.length === 0) return false;
  if (line[0] === '*') return true;
  return line.trimStart().startsWith('"');
}

/** One line read for its statement: its code, and where its statement or chain element ends on it. */
interface StatementReading {
  comment: boolean;
  code: string;
  /** Past the first period, or comma of a chain, outside literals; `undefined` when none. */
  end: number | undefined;
  /** Where each period, or comma of a chain, outside literals stands on the line. */
  terminators: number[];
}

/**
 * Every line of an ABAP source read once, in one pass: its code (the line
 * before a trailing comment, outside literals) and where an element ends on
 * it — at a period, or at a comma of a chained statement (one with a colon).
 */
function statementReadings(lines: readonly string[]): StatementReading[] {
  let chained = false;
  return lines.map((line) => {
    if (isCommentLine(line)) {
      return { comment: true, code: '', end: undefined, terminators: [] };
    }
    const { code } = statementLine(line);
    let end: number | undefined;
    const terminators: number[] = [];
    for (const { at, mark } of punctuationOf(code)) {
      if (mark === ':') chained = true;
      else if (mark === ',' && chained) {
        end ??= at + 1;
        terminators.push(at);
      } else if (mark === '.') {
        end ??= at + 1;
        terminators.push(at);
        chained = false;
      }
    }
    return { comment: false, code, end, terminators };
  });
}

/** For each line, the first line from it on that ends an element; `undefined` when none follows. */
function endLines(
  readings: readonly StatementReading[],
): (number | undefined)[] {
  const ends: (number | undefined)[] = new Array(readings.length);
  let next: number | undefined;
  for (let at = readings.length - 1; at >= 0; at--) {
    const reading = readings[at];
    if (
      reading !== undefined &&
      !reading.comment &&
      reading.end !== undefined
    ) {
      next = at;
    }
    ends[at] = next;
  }
  return ends;
}

/**
 * A hit's snippet: its line, and — where its statement goes on past it, as a
 * declaration with its additions on the next lines does — the code of every
 * following line up to the period that ends it, or the comma that ends its
 * element of a chain, each trimmed and joined by a space, comments left out.
 * The element is the hit's own: a comma before the hit on its line ends an
 * earlier one. A line that ends the hit's statement or element, a comment
 * line, or a line no period follows, is the whole line alone.
 */
function snippetAt(
  lines: readonly string[],
  readings: readonly StatementReading[],
  ends: readonly (number | undefined)[],
  at: number,
  column: number,
): string {
  const first = lines[at] ?? '';
  const opening = readings[at];
  if (opening === undefined || opening.comment) return first;
  // The hit's own element ends on its line when a period or a chain's comma
  // stands at or after the hit; one before it ends an earlier element.
  if (opening.terminators.some((terminator) => terminator >= column)) {
    return first;
  }
  const last = ends[at + 1];
  if (last === undefined) return first;
  const parts = [opening.code.trimEnd()];
  for (let next = at + 1; next <= last; next++) {
    const reading = readings[next];
    if (reading === undefined || reading.comment) continue;
    const code = (
      next === last ? reading.code.slice(0, reading.end) : reading.code
    ).trim();
    if (code !== '') parts.push(code);
  }
  return parts.join(' ');
}

/** Where a text stands on a line; -1 when it does not. */
type Finder = (line: string) => number;

/** Where the first of `finders` finds its text on `raw`; `undefined` when the line is no match. */
function matchAt(
  raw: string,
  finders: readonly Finder[],
  needle2: string | undefined,
  excludes: string[] | undefined,
  skipComments: boolean,
): number | undefined {
  if (skipComments && isCommentLine(raw)) return undefined;
  const lower = raw.toLowerCase();
  const found = finders.map((find) => find(raw)).filter((at) => at !== -1);
  if (found.length === 0) return undefined;
  if (needle2 !== undefined && lower.indexOf(needle2) === -1) return undefined;
  if (excludes?.some((e) => lower.indexOf(e) !== -1)) return undefined;
  return Math.min(...found);
}

export function scanLines(
  lines: readonly string[],
  input: ScanInput,
): ScanResult {
  const hits: ScanHit[] = [];
  let capped = false;

  if (!input.query) return { hits, capped };

  const finders = [input.query, ...(input.or_queries ?? [])].map(
    (text): Finder => {
      if (input.regex === true) return patternFinder(text);
      const needle = text.toLowerCase();
      return (line) => line.toLowerCase().indexOf(needle);
    },
  );
  const needle2 = input.query2 ? input.query2.toLowerCase() : undefined;
  const excludes =
    input.exclude && input.exclude.length > 0
      ? input.exclude.map((e) => e.toLowerCase())
      : undefined;
  const skipComments = input.exclude_comments === true;

  // Read once for every hit, and only when there is one to carry.
  let statements:
    | {
        readings: StatementReading[];
        ends: (number | undefined)[];
      }
    | undefined;
  const statementsOf = () => {
    if (statements === undefined) {
      const readings = statementReadings(lines);
      statements = { readings, ends: endLines(readings) };
    }
    return statements;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const column = matchAt(raw, finders, needle2, excludes, skipComments);
    if (column === undefined) continue;
    if (input.max_hits !== undefined && hits.length >= input.max_hits) {
      capped = true;
      break;
    }
    hits.push({
      line: i + 1,
      snippet:
        input.abap_statements === true
          ? snippetAt(
              lines,
              statementsOf().readings,
              statementsOf().ends,
              i,
              column,
            )
          : raw,
    });
  }

  return { hits, capped };
}

/**
 * The shipped line match: a case-insensitive substring per line — `query`
 * or one of `or_queries`, each a regular expression with `regex`, and `query2` on the same line when given; a line holding an `exclude`
 * entry is dropped; with `exclude_comments`, col-1 `*` and full-line `"`
 * comment lines are skipped; a snippet is the whole line, uncut, and — in
 * an ABAP source (`abap_statements`) where the statement goes on past it —
 * its following lines up to its period, trimmed and joined by a space.
 */
export const substringLineMatch: LineMatchStrategy = {
  match: scanLines,
  hitsHoldQuery: true,
};

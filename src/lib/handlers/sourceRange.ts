/**
 * The line range of a `Get<Type>` source read (`start_line`, `end_line`;
 * the owner's DO1).
 *
 * ADT serves no part of a source: measured on premise (2026-11-04),
 * `Range: bytes=…`, `Range: lines=…`, `?start/end`, `?startLine/endLine`
 * and a `#start=…;end=…` fragment each answer `200` with the whole text and
 * no `Accept-Ranges` / `Content-Range`, and no discovery template of a
 * `source` resource has a range parameter. So the read sends its one GET
 * as without a range, and the server answers only the lines asked.
 *
 * A line that is not a whole number from 1 is refused by the schema. What
 * the schema cannot see is refused here before the GET: `end_line` before
 * `start_line`, and a range given with `part` `metadata`. Whether a range
 * lies inside the source is known only from the answer, so a range outside
 * it is refused after the one GET, naming the source's line count.
 *
 * **The lines answered are exactly the lines asked.** A line ends at a line
 * feed, and a carriage return before it belongs to the line end (SAP sends
 * CRLF; a read answers it as LF, `withLfLineEnds`). The lines are joined as the source joined them — the line ends
 * between them kept as they came — and the last one answered carries no
 * line end: neither its line feed nor its carriage return. In a range's
 * answer each line stands after its number in the source (`numberedLines`);
 * its typed record (`structuredContent`) keeps the bare lines.
 */

import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { type AnswerContext, answer, type McpResult } from '../answer';
import type { JsonObject } from '../json';
import type { AdtReading } from '../strategies/reading';
import { return_error } from '../utils';
import type { ReadPart } from './readPart';

/** The `start_line` field of a source read's zod input schema. */
export const START_LINE_FIELD = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe('First source line to answer, from 1; absent: the first.');

/** The `end_line` field of a source read's zod input schema. */
export const END_LINE_FIELD = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe('Last source line to answer, included; absent: the last.');

/** A source read's range fields, spread into its input schema. */
export const SOURCE_RANGE_SHAPE = {
  start_line: START_LINE_FIELD,
  end_line: END_LINE_FIELD,
};

/** The range fields alone, as an object: the type of what a call gives. */
const SOURCE_RANGE_SCHEMA = z.object(SOURCE_RANGE_SHAPE);

/** The range a call gave, as its fields: the output of the shape every source read spreads. */
export type SourceRangeArgs = z.output<typeof SOURCE_RANGE_SCHEMA>;

/** A range the call asked for: each end, where given. */
export interface SourceRange {
  readonly start: number | undefined;
  readonly end: number | undefined;
}

/** The lines answered: the cut text, its first and last line, the source's count. */
export interface SourceCut {
  readonly text: string;
  readonly start_line: number;
  readonly end_line: number;
  readonly line_count: number;
}

/**
 * The range `args` asks for: `undefined` when it gives neither end, the
 * refusal for what is refused before any request — `end_line` before
 * `start_line`, or a range with `part` `metadata` (it cuts a source only).
 * A line's own value is the schema's.
 */
export function sourceRangeOf(
  args: SourceRangeArgs,
  part: ReadPart = 'source',
): SourceRange | undefined | Error {
  const { start_line: start, end_line: end } = args;
  if (start === undefined && end === undefined) return undefined;
  if (part === 'metadata') {
    return new Error(
      'start_line and end_line cut the source: give them with part "source"',
    );
  }
  if (start !== undefined && end !== undefined && end < start) {
    return new Error('end_line must not be before start_line');
  }
  return { start, end };
}

/**
 * The lines of `source`, split at each line feed; a line feed at the end
 * closes the last line and opens none. A carriage return before a line feed
 * stays on its line here, so the lines join back with `\n` to the text they
 * came from.
 */
function linesOf(source: string): string[] {
  const lines = source.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * How many lines `source` has, as the ranges count them: a line ends at a
 * line feed, a final line feed closes the last line and opens none, and an
 * empty source has none.
 */
export function lineCountOf(source: string): number {
  return source === '' ? 0 : linesOf(source).length;
}

/**
 * The lines of `source` that `range` names. An end past the source ends at
 * its last line, which the answer names with the source's line count; a
 * range that starts past it is refused.
 */
export function cutSource(
  source: string,
  range: SourceRange,
): SourceCut | Error {
  const lines = linesOf(source);
  const count = lineCountOf(source);
  const start = range.start ?? 1;
  const end = Math.min(range.end ?? count, count);
  if (start > count) {
    return new Error(
      `line ${start} lies outside the source: the source has ${count} lines`,
    );
  }
  const text = lines.slice(start - 1, end).join('\n');
  return {
    // The last line's own line end is not answered: a CRLF's CR stays only
    // where a line follows.
    text: text.endsWith('\r') ? text.slice(0, -1) : text,
    start_line: start,
    end_line: end,
    line_count: count,
  };
}

/**
 * `source` with each CRLF line end answered as LF. SAP sends source text
 * with CRLF; inside a JSON answer each `\r\n` is escaped into four
 * characters, about 5 % more text for the model to read than the source
 * itself (a 5,713-line report: 220,253 characters against 208,947), for no
 * information. A line count, a line number and a range are the same either
 * way (a line ends at its line feed); a carriage return that ends no line
 * stays. What a write sends is not changed: a source given back with LF is
 * accepted as it always was.
 */
export function withLfLineEnds(source: string): string {
  return source.split('\r\n').join('\n');
}

/**
 * `text` with each line's number in its include before it (`12: code`),
 * `first` the number of its first line: what a range of a source read and a
 * part read at `detail: terse` answer, so a line is cited and asked for by
 * the number read, not counted. A whole source and a part at `full` are the
 * bare lines.
 */
export function numberedLines(text: string, first: number): string {
  return text
    .split('\n')
    .map((line, at) => `${first + at}: ${line}`)
    .join('\n');
}

/**
 * A source read's answer: `call` sent once; on success its text, or the
 * lines `range` names, numbered (`answerOf` given the cut), or the refusal when the
 * range lies outside the text. The answer is read inside `answer()`'s
 * boundary on both paths, so a throw there is answered as any other; SAP's
 * refusal and a throw of the call as `answer()` gives them. `answerOf` and
 * the cut get the text with LF line ends; `structure` gets SAP's text as it
 * came (its hash is the include's) beside the cut.
 */
export async function answerSourceRead<R>(
  ctx: AnswerContext,
  range: SourceRange | undefined,
  call: () => Promise<IAdtResponse<AdtReading<string>, IAdtError>>,
  answerOf: (source: string, cut: SourceCut | undefined) => R,
  structure?: (raw: string, cut: SourceCut | undefined) => JsonObject,
): Promise<McpResult> {
  let outside: Error | undefined;
  let structuredContent: JsonObject | undefined;
  const answered = await answer(ctx, call, (reading) => {
    // The text answered with LF line ends (`withLfLineEnds`); `structure`
    // is given SAP's text, whose hash a partial update checks.
    const text = withLfLineEnds(reading.raw);
    if (range === undefined) {
      structuredContent = structure?.(reading.raw, undefined);
      return answerOf(text, undefined);
    }
    const cut = cutSource(text, range);
    if (cut instanceof Error) {
      outside = cut;
      return cut.message;
    }
    structuredContent = structure?.(reading.raw, cut);
    return answerOf(numberedLines(cut.text, cut.start_line), cut);
  });
  if (outside !== undefined) return return_error(outside);
  return answered.isError || structuredContent === undefined
    ? answered
    : { ...answered, structuredContent };
}

/** The range answered beside the lines: nothing when the whole source was asked. */
export function rangeFields(cut: SourceCut | undefined): {
  start_line?: number;
  end_line?: number;
  line_count?: number;
} {
  return cut === undefined
    ? {}
    : {
        start_line: cut.start_line,
        end_line: cut.end_line,
        line_count: cut.line_count,
      };
}

/** The sentence a ranged read's description ends with: what a range answers. */
export const SOURCE_RANGE_WORDS =
  'With start_line and/or end_line, returns only those lines of the source, with start_line, end_line and line_count (the number of lines of the whole source).';

/**
 * `part: "size"` of a source read (spec §5.2, design §8): the size of exactly
 * the source the tool's whole read answers, from the same one GET with the
 * same `version` — its ADT address, `bytes` (the UTF-8 bytes of the text as
 * received), `lines` (as the line ranges count them), `source_hash`
 * (`sourceHash`) and the `etag` SAP sent with the read, where it sent one —
 * and no text.
 *
 * SAP gives no size without the body (measured on premise, 2026-11-29: no
 * size attribute in the metadata, `HEAD` on a source `400`, the GET handlers
 * read no size or range parameter): the size read reads the whole source
 * from SAP and answers only its size. It saves the model's context, not
 * SAP's work.
 *
 * A range with it is `range_with_size`, before the GET. On a stated legacy
 * system (SAP_BASIS 7.40, not measured) it is refused before anything is
 * sent.
 */

import type { IAdtError, IAdtResponse } from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import { type AnswerContext, answer, type McpResult } from '../answer';
import type { AnswerObject, JsonObject } from '../json';
import { refusalAnswer } from '../sourceParts/answers';
import { legacyRefusal } from '../sourceParts/legacy';
import { sourceHash } from '../sourceParts/sourceHash';
import { rawOf } from '../strategies/reading';
import type { HandlerContext } from './interfaces';
import type { SourceRangeArgs } from './sourceRange';
import { lineCountOf, withLfLineEnds } from './sourceRange';

/** What `part: "size"` adds to a read's description. */
export const SIZE_PART_WORDS =
  '"size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.';

/** The `part` field of a source read that also answers metadata. */
export const READ_PART_SIZED_FIELD = z
  .enum(['source', 'metadata', 'size'])
  .default('source')
  .optional()
  .describe(
    `The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), ${SIZE_PART_WORDS}`,
  );

/** The `part` field of a source read with no metadata (a class's local include). */
export const SOURCE_PART_SIZED_FIELD = z
  .enum(['source', 'size'])
  .default('source')
  .optional()
  .describe(
    `What to read: "source" (default) the source code, ${SIZE_PART_WORDS}`,
  );

/**
 * What refuses a size read before its GET: a line range with it
 * (`range_with_size`), or a stated legacy system. `undefined`: it is sent.
 */
export function sizeRefusal(
  context: Pick<HandlerContext, 'systemType'>,
  args: SourceRangeArgs,
): McpResult | undefined {
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return legacy;
  if (args.start_line !== undefined || args.end_line !== undefined) {
    return refusalAnswer({
      code: 'range_with_size',
      message:
        'part "size" answers the size of the whole source: give start_line and end_line with part "source"',
    });
  }
  return undefined;
}

/** A name as it enters an ADT address: lowercased and percent-encoded, as adt-clients sends it. */
export function sourceSegment(name: string): string {
  return encodeURIComponent(name.toLowerCase());
}

/** The `etag` header of a wire answer, by its name in any case; `undefined` when SAP sent none. */
function etagOf(wire: IAdtWireResponse): string | undefined {
  for (const [name, value] of Object.entries(wire.headers ?? {})) {
    if (name.toLowerCase() !== 'etag') continue;
    const first: unknown = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') return first;
  }
  return undefined;
}

/**
 * The size of a source as answered: from its text and its read's headers.
 * `bytes` is the size of the text a whole read answers — with LF line ends
 * (`withLfLineEnds`) —; `lines` and `source_hash` are of SAP's text, as a
 * partial update checks them (a line count is the same either way).
 */
export function sizeOf(
  text: string,
  etag: string | undefined,
): {
  bytes: number;
  lines: number;
  source_hash: string;
  etag?: string;
} {
  return {
    bytes: Buffer.byteLength(withLfLineEnds(text), 'utf8'),
    lines: lineCountOf(text),
    source_hash: sourceHash(text),
    ...(etag === undefined ? {} : { etag }),
  };
}

/**
 * A size read's answer: `call` (the whole read's one GET, its answer the
 * wire response itself) sent once; on success `fields` (the tool's own
 * names), `version`, `part: "size"`, the source's `address` and its size.
 * SAP's refusal and a throw of the call as `answer()` gives them.
 */
export function answerSizeRead(
  ctx: AnswerContext,
  read: { address: string; version: string; fields: AnswerObject },
  call: () => Promise<IAdtResponse<IAdtWireResponse, IAdtError>>,
  structure?: (size: ReturnType<typeof sizeOf>) => JsonObject,
): Promise<McpResult> {
  let structuredContent: JsonObject | undefined;
  return answer(ctx, call, (wire) => {
    const size = sizeOf(rawOf(wire), etagOf(wire));
    structuredContent = structure?.(size);
    return {
      success: true,
      ...read.fields,
      version: read.version,
      part: 'size',
      source: read.address,
      ...size,
    };
  }).then((result) =>
    result.isError || structuredContent === undefined
      ? result
      : { ...result, structuredContent },
  );
}

/**
 * `GetSourcePart`'s arguments (spec §5.4), shared with compact `HandlerGet`'s
 * `source_part`: the object, its version, the targets — each an address
 * (whole, or a short form) or the outline's `ref` — and a line range
 * relative to one element.
 */

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { READ_VERSION_FIELD } from '../handlers/readVersion';

/** The object kinds read in parts (the analyzer's `SourceObject`). */
export const SOURCE_PART_TYPES = [
  'CLAS/OC',
  'INTF/OI',
  'PROG/P',
  'PROG/I',
  'FUGR/F',
  'FUGR/FF',
] as const satisfies readonly AdtTypeCode[];

/** An element's address, whole or a short form. */
const ADDRESS_FIELD = z
  .object({
    type: z
      .string()
      .describe(
        "The element's ADT type, as the outline's parts view names it.",
      ),
    name: z.string().describe("The element's name."),
    include: z
      .string()
      .optional()
      .describe('The ADT address of the include the element lives in.'),
    scope: z
      .array(z.string())
      .optional()
      .describe('The names of the enclosing elements, outermost first.'),
    side: z
      .enum(['definition', 'implementation'])
      .optional()
      .describe(
        'Which side of the element: its definition or its implementation.',
      ),
    occurrence: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        "An event handler's place among that event's handlers in its include, from 1.",
      ),
  })
  .describe(
    "An element's address as the outline's parts view answers it; a short form (type and name, with any of the other fields) is resolved only when exactly one element matches.",
  );

/**
 * One target: an address or the outline's `ref` for the element, never both
 * (spec §5.4): each branch is strict, so a target carrying both, or any other
 * member, is refused by the schema before any request.
 */
const TARGET_FIELD = z.union([
  z.strictObject({ address: ADDRESS_FIELD }),
  z.strictObject({
    ref: z
      .string()
      .describe(
        "The outline's ref for the element, as the parts view answers it.",
      ),
  }),
]);

export const SOURCE_PART_SHAPE = {
  object_type: z
    .enum(SOURCE_PART_TYPES)
    .describe(
      `ADT type of the object: ${SOURCE_PART_TYPES.join(', ')} (class, interface, program, include, function group, function module).`,
    ),
  object_name: z.string().describe('Object name.'),
  function_group: z
    .string()
    .optional()
    .describe(
      'The function group of a function module (FUGR/FF): required with it.',
    ),
  version: READ_VERSION_FIELD,
  targets: z
    .array(TARGET_FIELD)
    .describe('The elements to read, at least one.'),
  start_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "First line to answer, counted from the element's first line (1). Only with one target.",
    ),
  end_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "Last line to answer, included, counted from the element's first line. Only with one target.",
    ),
};

const LINE = z.number().int().min(1);

/**
 * One edit of a partial update (spec §2.1): of a part (its lines in the
 * include, as `reader` gave them), or of the whole include. Each branch is
 * strict: a part edit without its lines, an include edit with them, or any
 * other member is refused by the schema before any request.
 */
export function editField(reader: string) {
  return z.union([
    z.strictObject({
      relative_to: z
        .literal('part')
        .describe(`The diff is of the part ${reader} gave.`),
      first_line: LINE.describe(
        `The part's first_line in the include, as ${reader} gave it.`,
      ),
      last_line: LINE.describe(
        `The part's last_line in the include, as ${reader} gave it.`,
      ),
      diff: z
        .string()
        .describe(
          "A unified diff of the part's text. Hunk line numbers count within the part: line 1 is first_line (a three-line part: @@ -1,3 +1,3 @@). Never use the include's line numbers in the hunks; those go in first_line and last_line.",
        ),
    }),
    z.strictObject({
      relative_to: z.literal('include').describe('The diff is of the include.'),
      diff: z
        .string()
        .describe(
          "A unified diff of the include's text. Hunk line numbers count within the whole include: line 1 is the include's first line.",
        ),
    }),
  ]);
}

/**
 * `GetSourcePart`'s arguments (spec §5.4), shared with compact `HandlerRead`'s
 * `source_part`: the object, its version, the targets — each an address
 * (whole, or a short form) or the outline's `ref` — and a line range
 * relative to one element.
 */

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { READ_VERSION_FIELD } from '../handlers/readVersion';
import { levelWords } from '../strategies/detail';

/** The object kinds read in parts (the analyzer's `SourceObject`). */
export const SOURCE_PART_TYPES = [
  'CLAS/OC',
  'INTF/OI',
  'PROG/P',
  'PROG/I',
  'FUGR/F',
  'FUGR/FF',
] as const satisfies readonly AdtTypeCode[];

/** The words of a target's fields: each tool family passes its own. */
export interface TargetWords {
  readonly address_type: string;
  readonly address_include: string;
  readonly address_scope: string;
  readonly address_occurrence: string;
  readonly address: string;
  readonly ref: string;
}

/** GetSourcePart's own words of a target. */
const TARGET_WORDS: TargetWords = {
  address_type: 'ADT element type.',
  address_include: 'ADT include address.',
  address_scope: 'Enclosing names, outermost first.',
  address_occurrence: 'Ordinal of same-event handlers in the include.',
  address: 'Short addresses must match uniquely.',
  ref: 'Verbatim outline ref.',
};

/**
 * One target, in `words`: an address (whole, or a short form) or the
 * outline's `ref` for the element, never both (spec §5.4): each branch is
 * strict, so a target carrying both, or any other member, is refused by the
 * schema before any request.
 */
export function targetField(words: TargetWords) {
  return z.union([
    z.strictObject({
      address: z
        .object({
          type: z.string().describe(words.address_type),
          name: z.string(),
          include: z.string().optional().describe(words.address_include),
          scope: z.array(z.string()).optional().describe(words.address_scope),
          side: z.enum(['definition', 'implementation']).optional(),
          occurrence: z
            .number()
            .int()
            .min(1)
            .optional()
            .describe(words.address_occurrence),
        })
        .describe(words.address),
    }),
    z.strictObject({
      ref: z.string().describe(words.ref),
    }),
  ]);
}

const TARGET_FIELD = targetField(TARGET_WORDS);

export const SOURCE_PART_SHAPE = {
  object_type: z.enum(SOURCE_PART_TYPES),
  object_name: z.string(),
  function_group: z
    .string()
    .optional()
    .describe(
      'The function group of a FUGR/FF; without it, the group the repository search names.',
    ),
  version: READ_VERSION_FIELD,
  targets: z
    .array(TARGET_FIELD)
    .describe('At least one; ranges require one target.'),
  start_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('First element-relative line.'),
  end_line: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Inclusive last element-relative line.'),
};

const LINE = z.number().int().min(1);

/**
 * One edit of a partial update (spec §2.1): of a part (its lines in the
 * include, as the read gave them), or of the whole include, in `words`. Each
 * branch is strict: a part edit without its lines, an include edit with them,
 * or any other member is refused by the schema before any request.
 */
export function editField(words: EditWords = EDIT_WORDS) {
  return z.union([
    z.strictObject({
      relative_to: z.literal('part'),
      first_line: LINE,
      last_line: LINE,
      diff: z.string().describe(words.part_diff),
    }),
    z.strictObject({
      relative_to: z.literal('include'),
      diff: z.string().describe(words.include_diff),
    }),
  ]);
}

/** The words of an edit's diff: each tool family passes its own. */
export interface EditWords {
  readonly part_diff: string;
  readonly include_diff: string;
}

/** UpdateSourcePart's own words of an edit. */
const EDIT_WORDS: EditWords = {
  part_diff:
    'Hunk line 1 is first_line (e.g. @@ -1,3 +1,3 @@), not include numbering.',
  include_diff: "Hunk line 1 is the include's first line.",
};

/**
 * `detail` of a part read (`GetSourcePart`, the granular unit reads):
 * terse (default) the source with a head line per part — the unit, its
 * include and lines, the include's `source_hash` — and each line's number
 * before it; full the JSON answer with
 * its typed record. No medium (`detailOf` reads it as full) and no raw: the
 * parts are assembled.
 */
export const PART_DETAIL_SHAPE = {
  detail: z
    .enum(['terse', 'full'])
    .default('terse')
    .optional()
    .describe(levelWords(['terse', 'full'])),
};

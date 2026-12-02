/**
 * `UpdateSourcePart` (spec §2): a model's unified diffs of a part of an ABAP
 * include it read with `GetSourcePart`, or of the whole include, applied to
 * the include as SAP holds it — under the object's lock, the hash compared,
 * the merged include written once and read back (`updateOwnLocked`).
 *
 * Refused before any request: a stated legacy system, a function module
 * without its group, `edits_empty` and the diff grammar (`parsedEditsOf`);
 * the schema refuses a part edit without its lines and an include edit with
 * them. On the cloud `object_type` offers no program kind: a cloud system
 * has no program to write (spec §2).
 */

import * as z from 'zod';
import type { ProjectionVariant } from '../../../lib/adtProjections';
import {
  purpose,
  sourcePartUpdate,
  updateTool,
} from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { refusalAnswer } from '../../../lib/sourceParts/answers';
import { legacyRefusal } from '../../../lib/sourceParts/legacy';
import {
  type EditArg,
  parsedEditsOf,
  updateOwnLocked,
} from '../../../lib/sourceParts/partialUpdate';
import {
  SOURCE_PART_SHAPE,
  type SOURCE_PART_TYPES,
} from '../../../lib/sourceParts/schema';
import type { SourceObject } from '../../../lib/sourceParts/types';
import { DETAIL_SHAPE, detailOf } from '../../../lib/strategies/detail';
import { return_error } from '../../../lib/utils';
import { byVariant } from '../../../lib/variantDefinition';

/** The kinds written in parts, per variant: no program on the cloud. */
export const UPDATE_PART_TYPES = {
  onprem: ['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/F', 'FUGR/FF'],
  cloud: ['CLAS/OC', 'INTF/OI', 'FUGR/F', 'FUGR/FF'],
} as const satisfies Record<
  ProjectionVariant,
  readonly (typeof SOURCE_PART_TYPES)[number][]
>;

const LINE = z.number().int().min(1);

/** One edit: of a part (its lines in the include), or of the whole include. */
const EDIT_FIELD = z.union([
  z.strictObject({
    relative_to: z
      .literal('part')
      .describe('The diff is of the part GetSourcePart gave.'),
    first_line: LINE.describe(
      "The part's first_line in the include, as GetSourcePart gave it.",
    ),
    last_line: LINE.describe(
      "The part's last_line in the include, as GetSourcePart gave it.",
    ),
    diff: z
      .string()
      .describe(
        "A unified diff of the part's text, its hunks numbered from the part's first line (1).",
      ),
  }),
  z.strictObject({
    relative_to: z.literal('include').describe('The diff is of the include.'),
    diff: z
      .string()
      .describe(
        "A unified diff of the include's text, its hunks numbered from the include's first line (1).",
      ),
  }),
]);

/** UpdateSourcePart's input on `variant`. */
function updateSourcePartSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: z
      .enum(UPDATE_PART_TYPES[variant])
      .describe(
        `ADT type of the object: ${UPDATE_PART_TYPES[variant].join(', ')}.`,
      ),
    object_name: SOURCE_PART_SHAPE.object_name,
    function_group: SOURCE_PART_SHAPE.function_group,
    include: z
      .string()
      .describe('The include GetSourcePart gave the part in (its include).'),
    source_hash: z
      .string()
      .describe(
        'The source_hash of the version the diff rests on: as GetSourcePart gave it, or as this tool gave it after a change not yet activated.',
      ),
    version: z
      .enum(['active', 'inactive'])
      .default('active')
      .optional()
      .describe(
        "The version the diff rests on: active (default), or inactive for one's own unactivated change.",
      ),
    edits: z
      .array(EDIT_FIELD)
      .describe('The edits to apply, at least one, each to its own place.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    activate: z
      .boolean()
      .default(false)
      .optional()
      .describe('Activate after update. Default: false.'),
    ...DETAIL_SHAPE,
  });
}

export const TOOL_DEFINITION = {
  name: 'UpdateSourcePart',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: updateTool({
      purpose: purpose(
        variant === 'onprem'
          ? 'Updates part of the source of an ABAP class, interface, program, include or function module by a unified diff of the part or of its include.'
          : 'Updates part of the source of an ABAP class, interface or function module by a unified diff of the part or of its include.',
      ),
      notes: [sourcePartUpdate],
    }),
    inputSchema: updateSourcePartSchema(variant),
  })),
} as const;

export type UpdateSourcePartArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The object a call names, as the partial update takes it. */
function sourceObjectOf(args: UpdateSourcePartArgs): SourceObject | Error {
  const name = args.object_name.toUpperCase();
  if (args.object_type === 'FUGR/FF') {
    if (args.function_group === undefined || args.function_group === '') {
      return new Error('function_group is required with object_type FUGR/FF');
    }
    return {
      type: 'FUGR/FF',
      name,
      group: args.function_group.toUpperCase(),
    };
  }
  return { type: args.object_type, name };
}

/** An edit as the partial update takes it: only the fields its branch has. */
function editOf(edit: UpdateSourcePartArgs['edits'][number]): EditArg {
  return edit.relative_to === 'part'
    ? {
        relative_to: 'part',
        first_line: edit.first_line,
        last_line: edit.last_line,
        diff: edit.diff,
      }
    : { relative_to: 'include', diff: edit.diff };
}

export async function handleUpdateSourcePart(
  context: HandlerContext,
  args: UpdateSourcePartArgs,
) {
  const legacy = legacyRefusal(context);
  if (legacy !== undefined) return legacy;
  const object = sourceObjectOf(args);
  if (object instanceof Error) return return_error(object);
  const edits = parsedEditsOf(args.edits.map(editOf));
  if (!Array.isArray(edits)) return refusalAnswer(edits);
  return updateOwnLocked(
    context,
    {
      object,
      include: args.include,
      sourceHash: args.source_hash,
      version: args.version ?? 'active',
      edits,
      transportRequest: args.transport_request,
      detail: detailOf(args),
    },
    args.activate === true,
  );
}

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
import { answerFailure } from '../../../lib/answer';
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
  editField,
  SOURCE_PART_SHAPE,
  type SOURCE_PART_TYPES,
} from '../../../lib/sourceParts/schema';
import type { SourceObject } from '../../../lib/sourceParts/types';
import { DETAIL_SHAPE, detailOf } from '../../../lib/strategies/detail';
import { moduleGroupOf } from '../../../lib/strategies/functionModuleGroup';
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

/** One edit: of a part (its lines in the include), or of the whole include. */
const EDIT_FIELD = editField();

/** UpdateSourcePart's input on `variant`. */
function updateSourcePartSchema(variant: ProjectionVariant) {
  return z.object({
    object_type: z.enum(UPDATE_PART_TYPES[variant]),
    object_name: SOURCE_PART_SHAPE.object_name,
    function_group: SOURCE_PART_SHAPE.function_group,
    include: z.string(),
    source_hash: z.string(),
    version: z
      .enum(['active', 'inactive'])
      .default('active')
      .optional()
      .describe('Inactive for your own unactivated change.'),
    edits: z.array(EDIT_FIELD).describe('At least one edit.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request (not task), required for transportable packages.',
      ),
    activate: z.boolean().default(false).optional(),
    ...DETAIL_SHAPE,
  });
}

export const TOOL_DEFINITION = {
  name: 'UpdateSourcePart',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: updateTool({
      purpose: purpose('Updates ABAP source in parts by unified diffs.'),
      notes: [sourcePartUpdate],
    }),
    inputSchema: updateSourcePartSchema(variant),
  })),
} as const;

export type UpdateSourcePartArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The object a call names, as the partial update takes it. */
export function sourceObjectOf(
  args: UpdateSourcePartArgs,
): SourceObject | Error {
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
  // A function module without its group: the group SAP's repository search
  // names (one search).
  let group = args.function_group;
  if (args.object_type === 'FUGR/FF' && !group?.trim()) {
    const found = await moduleGroupOf(context, args.object_name, undefined);
    if (!found.ok) return answerFailure(found.getError());
    group = found.getResult().value;
  }
  const object = sourceObjectOf({ ...args, function_group: group });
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

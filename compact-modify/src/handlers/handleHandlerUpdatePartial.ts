/**
 * Compact `HandlerUpdatePartial` (spec §8): a model's unified diffs of a part
 * of an include it read with `HandlerGetPartial`, or of the whole include,
 * written under the lock the model holds — the base read(s), the hash
 * compared, the merged include written once with `lock_handle` and read back
 * (`updateUnderHandle`). One operation: no lock, no unlock, no check, no
 * activation; the model locks before and unlocks and activates after.
 *
 * Refused before any request: a handle this instance does not hold, a
 * stated legacy system, `edits_empty`, the diff grammar, an include of
 * another object — or of another compact type: a program's include is
 * written as INCLUDE, a function module as FUNCTION_MODULE —, the function
 * group's main source and a function module of another group. On the cloud
 * `object_type` offers no program and no include.
 */

import {
  byVariant,
  COMPACT_PARTIAL_ROWS,
  COMPACT_SOURCE_PART_ADT_TYPES,
  COMPACT_UPDATE_PARTIAL,
  handlerUpdatePartialDefinitionFor,
  lockHeldHere,
  lockNotHeldWords,
  sourcePartRefusalAnswer,
  writableIncludeOf,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  type EditArg,
  parsedEditsOf,
  updateUnderHandle,
} from '@mcp-abap-adt/lib/handlers/write';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';

export const TOOL_DEFINITION = {
  name: 'HandlerUpdatePartial',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) =>
    handlerUpdatePartialDefinitionFor(COMPACT_UPDATE_PARTIAL[variant]),
  ),
} as const;

type PartialUpdate = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** An edit as the partial update takes it: only the fields its branch has. */
function editOf(edit: PartialUpdate['edits'][number]): EditArg {
  return edit.relative_to === 'part'
    ? {
        relative_to: 'part',
        first_line: edit.first_line,
        last_line: edit.last_line,
        diff: edit.diff,
      }
    : { relative_to: 'include', diff: edit.diff };
}

/**
 * The compact type an include of another type's row is written as: a
 * program's include as INCLUDE, a function group's module as FUNCTION_MODULE.
 */
const WRITE_AS: Readonly<
  Partial<Record<string, 'INCLUDE' | 'FUNCTION_MODULE'>>
> = {
  program_include: 'INCLUDE',
  function_module: 'FUNCTION_MODULE',
};

export async function handleHandlerUpdatePartial(
  context: HandlerContext,
  args: PartialUpdate,
) {
  // Trimmed, as the server's held-lock reader reads it (`updateHeldLockOf`).
  const lockHandle = args.lock_handle.trim();
  if (!lockHeldHere(context.heldLocks, lockHandle)) {
    return return_error(new Error(lockNotHeldWords(context.heldLocks)));
  }
  const name = args.object_name.toUpperCase();
  const type = COMPACT_SOURCE_PART_ADT_TYPES[args.object_type];
  let object: Parameters<typeof updateUnderHandle>[1]['object'];
  if (type === 'FUGR/FF') {
    // The schema requires the group with a function module.
    if (args.function_group_name === undefined) {
      return return_error(
        new Error('function_group_name is required for a function module'),
      );
    }
    object = {
      type,
      name,
      group: args.function_group_name.toUpperCase(),
    };
  } else {
    object = { type, name };
  }
  // Each object under its own compact type (spec §8): a program's include is
  // written as INCLUDE, a function module as FUNCTION_MODULE — so a denial of
  // that type closes its partial write. A link of no row is refused by the
  // update itself, in its words.
  const writable = writableIncludeOf(object, args.include);
  if (
    'row' in writable &&
    !COMPACT_PARTIAL_ROWS[args.object_type].includes(writable.row)
  ) {
    const writeAs = WRITE_AS[writable.row];
    return sourcePartRefusalAnswer(
      writeAs === undefined
        ? { code: 'include_not_member', include: args.include }
        : {
            code: 'include_not_member',
            include: args.include,
            write_as: writeAs,
            message: `The include is not written as ${args.object_type}: write it with object_type ${writeAs}, nothing was sent.`,
          },
    );
  }
  const edits = parsedEditsOf(args.edits.map(editOf));
  if (!Array.isArray(edits)) return sourcePartRefusalAnswer(edits);
  return updateUnderHandle(
    context,
    {
      object,
      include: args.include,
      sourceHash: args.source_hash,
      version: args.version ?? 'active',
      edits,
      transportRequest: args.transport_request,
    },
    lockHandle,
  );
}

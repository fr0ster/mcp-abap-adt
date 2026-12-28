/**
 * `HandlerWrite`'s writes (spec §7, §12): create, update (a whole source, a
 * part, or unified diffs of the source: `part: edits`), delete, lock,
 * unlock, activate. Each action's object is `object_type` + `object_name`,
 * its holder `parent_name`. create, update and delete place them in the
 * fields their targets read (`placedWriteArgs`) and call the targets
 * directly (`writeTargets`), each type's rules the group's own
 * (`writeTypeIssues`); lock and unlock place them as their targets read
 * them (`placedLockArgs`, a blank unlock handle refused: `blankNeedIssues`)
 * and activate as the activation reads them (`activationArgs`), each
 * calling its target directly (`lockObject`, `unlockAction`,
 * `activateObjects`). The reads are the read-only half's
 * (`compact-readonly-entries`).
 */

import {
  acceptedOf,
  blankNeedIssues,
  CLASS_INCLUDE_TYPES,
  COMPACT_PARTIAL_ROWS,
  COMPACT_SOURCE_PART_ADT_TYPES,
  COMPACT_UPDATE_PARTIAL,
  EMPTIED_INCLUDE_TYPES,
  type HandlerWriteArgs,
  handlerWriteToolDefinition,
  lockHeldHere,
  lockNotHeldWords,
  MODULE_ALONE_WORDS,
  namesModuleWithGroup,
  placedLockArgs,
  placedWriteArgs,
  sourcePartRefusalAnswer,
  type WriteEdit,
  writableIncludeOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  answerFailure,
  type HandlerContext,
  invalidArgumentsWords,
  moduleGroupOf,
  type ToolArgs,
  variantOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  type EditArg,
  parsedEditsOf,
  updateUnderHandle,
} from '@mcp-abap-adt/lib/handlers/write';
import { return_error } from '@mcp-abap-adt/lib/utils';
import { type ActivationArgs, activateObjects } from './activateTargets';
import { lockObject } from './lockTargets';
import { unlockAction } from './unlockAction';
import { createObject, deleteObject, updateObject } from './writeTargets';

export const TOOL_DEFINITION = handlerWriteToolDefinition('writes');

type WriteArgs = HandlerWriteArgs;

/** The words of a refusal before anything is sent. */
const refused = (words: string) => return_error(new Error(words));

/** A name as an ADT link writes it: lower case, a namespace slash as `%2f`. */
const linked = (name: string) =>
  encodeURIComponent(name.toLowerCase()).toLowerCase();

const ADT = '/sap/bc/adt/';
const MAIN = '/source/main';

/** An edit as the partial update takes it: only the fields its branch has. */
function editOf(edit: WriteEdit): EditArg {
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

/**
 * update with `part: edits` (spec §8): the model's unified diffs of the
 * include it read, written under the lock it holds, once, and read back.
 * The include is a class's local `include`, or `program_include` of a
 * function group; the object's own source when neither is given.
 */
async function updateEdits(context: HandlerContext, args: WriteArgs) {
  const variant = variantOf(context.connection);
  const member =
    args.object_type === undefined
      ? undefined
      : acceptedOf(args.object_type, COMPACT_UPDATE_PARTIAL[variant]);
  if (member === undefined) {
    return refused(
      `part edits takes object_type ${COMPACT_UPDATE_PARTIAL[variant].join(', ')}; nothing was sent`,
    );
  }
  if (namesModuleWithGroup(member, args.object_name)) {
    return refused(`${MODULE_ALONE_WORDS}; nothing was sent`);
  }
  if (args.lock_handle === undefined) {
    return refused(
      'lock_handle is required for part edits: lock the object first and pass the handle the lock gave; nothing was sent',
    );
  }
  if (args.source_hash === undefined || args.edits === undefined) {
    return refused(
      'source_hash and edits are required for part edits; nothing was sent',
    );
  }
  if (args.include !== undefined && member !== 'CLASS') {
    return refused(
      "include is a class's local include: taken by CLASS alone; nothing was sent",
    );
  }
  if (
    args.program_include !== undefined &&
    member !== 'FUNCTION_GROUP' &&
    member !== 'PROGRAM'
  ) {
    return refused(
      'program_include is taken by PROGRAM and FUNCTION_GROUP alone; nothing was sent',
    );
  }
  const lockHandle = args.lock_handle.trim();
  if (!lockHeldHere(context.heldLocks, lockHandle)) {
    return refused(lockNotHeldWords(context.heldLocks));
  }
  const name = String(args.object_name).toUpperCase();
  const type = COMPACT_SOURCE_PART_ADT_TYPES[member];
  const named = linked(name);
  let object: Parameters<typeof updateUnderHandle>[1]['object'];
  let include: string;
  if (type === 'FUGR/FF') {
    // The group given, else the one SAP's repository search names.
    const found = await moduleGroupOf(context, name, args.parent_name);
    if (!found.ok) return answerFailure(found.getError());
    const group = found.getResult().value;
    object = { type, name, group };
    include = `${ADT}functions/groups/${linked(group)}/fmodules/${named}${MAIN}`;
  } else {
    if (args.parent_name !== undefined) {
      return refused(
        `parent_name is not taken by part edits of ${member}: the object has no holder there; nothing was sent`,
      );
    }
    object = { type, name };
    const own = args.program_include;
    switch (member) {
      case 'CLASS':
        include =
          args.include === undefined
            ? `${ADT}oo/classes/${named}${MAIN}`
            : `${ADT}oo/classes/${named}/includes/${args.include}`;
        break;
      case 'INTERFACE':
        include = `${ADT}oo/interfaces/${named}${MAIN}`;
        break;
      case 'PROGRAM':
        include =
          own === undefined
            ? `${ADT}programs/programs/${named}${MAIN}`
            : `${ADT}programs/includes/${linked(own)}${MAIN}`;
        break;
      case 'INCLUDE':
        include = `${ADT}programs/includes/${named}${MAIN}`;
        break;
      default:
        include =
          own === undefined
            ? `${ADT}functions/groups/${named}${MAIN}`
            : `${ADT}functions/groups/${named}/includes/${linked(own)}${MAIN}`;
    }
  }
  // Each object under its own compact type (spec §8): a program's include is
  // written as INCLUDE, a function module as FUNCTION_MODULE.
  const writable = writableIncludeOf(object, include);
  if (
    'row' in writable &&
    !COMPACT_PARTIAL_ROWS[member].includes(writable.row)
  ) {
    const writeAs = WRITE_AS[writable.row];
    return sourcePartRefusalAnswer(
      writeAs === undefined
        ? { code: 'include_not_member', include }
        : {
            code: 'include_not_member',
            include,
            write_as: writeAs,
            message: `The include is not written as ${member}: write it with object_type ${writeAs}, nothing was sent.`,
          },
    );
  }
  const edits = parsedEditsOf(args.edits.map(editOf));
  if (!Array.isArray(edits)) return sourcePartRefusalAnswer(edits);
  return updateUnderHandle(
    context,
    {
      object,
      include,
      sourceHash: args.source_hash,
      version: args.version ?? 'active',
      edits,
      transportRequest: args.transport_request,
    },
    lockHandle,
  );
}

/** The types whose update takes a `part`: the rest write their one content. */
const PARTED = ['INCLUDE', 'ADOBE_FORM'];

/** activate: the single form's names, or the list's, as the activation reads them. */
function activationArgs(args: WriteArgs): ActivationArgs {
  const module = args.object_type === 'FUNCTION_MODULE';
  return {
    object_type: args.object_type,
    object_name: args.object_name,
    object_adt_type: args.object_adt_type,
    function_group_name: module ? args.parent_name : undefined,
    parentName: module ? undefined : args.parent_name,
    preaudit: args.preaudit,
    objects: args.objects?.map((item) => ({
      name: item.object_name,
      type: item.object_adt_type,
      uri: item.uri,
      parentName: item.parent_name,
    })),
  };
}

export async function handleHandlerWrite(
  context: HandlerContext,
  args: WriteArgs,
) {
  switch (args.action) {
    case 'create': {
      const placed = placedWriteArgs('create', args);
      if (!placed.ok) return refused(placed.words);
      return createObject(context, placed.args);
    }
    case 'update': {
      if (args.part === 'edits') return updateEdits(context, args);
      const placed = placedWriteArgs('update', args);
      if (!placed.ok) return refused(placed.words);
      // `part: source` is every type's default: only a parted type's write takes it.
      const { part, ...whole } = placed.args;
      return updateObject(
        context,
        part === 'source' && !PARTED.includes(placed.args.object_type)
          ? whole
          : placed.args,
      );
    }
    case 'delete': {
      const placed = placedWriteArgs('delete', args);
      if (!placed.ok) return refused(placed.words);
      return deleteObject(context, placed.args);
    }
    case 'lock': {
      const placed = placedLockArgs('lock', args);
      if (!placed.ok) return refused(placed.words);
      return lockObject(context, placed.args);
    }
    case 'unlock': {
      const placed = placedLockArgs('unlock', args);
      if (!placed.ok) return refused(placed.words);
      const blank = blankNeedIssues('unlock', args);
      const lockHandle = args.lock_handle;
      if (blank.length > 0 || lockHandle === undefined) {
        return refused(invalidArgumentsWords('HandlerWrite', blank));
      }
      return unlockAction(context, {
        ...placed.args,
        lock_handle: lockHandle,
      });
    }
    case 'activate':
      // One name across the tool (SC2): the module alone, its group in
      // parent_name, in the single form and in every item of the list.
      if (
        namesModuleWithGroup(
          args.object_type ?? args.object_adt_type,
          args.object_name,
        ) ||
        (args.objects ?? []).some((item) =>
          namesModuleWithGroup(item.object_adt_type, item.object_name),
        )
      ) {
        return refused(`${MODULE_ALONE_WORDS}; nothing was sent`);
      }
      return activateObjects(context, activationArgs(args));
    default:
      return refused(
        `HandlerWrite: action ${String(args.action)} is not served here; nothing was sent`,
      );
  }
}

/** A non-blank string, trimmed, as the handlers read it. */
const text = (value: ToolArgs[string]): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

/**
 * The lock handle a write would be sent under (#4), read from its
 * arguments as they reach the server: an update's (a service binding's
 * empty one aside), an emptied class include's delete, an unlock's (a
 * service binding's empty one aside); a lock and the rest are sent under
 * none.
 */
export function writeHeldLockOf(args: ToolArgs): string | undefined {
  const binding = args.object_type === 'SERVICE_BINDING';
  switch (args.action) {
    case 'update':
      return binding && args.lock_handle === ''
        ? undefined
        : text(args.lock_handle);
    case 'delete': {
      const include = Object.entries(CLASS_INCLUDE_TYPES).find(
        ([key]) => key === args.include,
      )?.[1];
      const type =
        args.object_type === 'CLASS' && include !== undefined
          ? include
          : String(args.object_type);
      return acceptedOf(type, EMPTIED_INCLUDE_TYPES) === undefined
        ? undefined
        : text(args.lock_handle);
    }
    case 'unlock': {
      const handle = args.lock_handle;
      if (typeof handle !== 'string') return undefined;
      return binding && handle === '' ? undefined : handle;
    }
    default:
      return undefined;
  }
}

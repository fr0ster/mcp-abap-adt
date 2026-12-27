/**
 * `HandlerWrite`'s writes (spec §7, §12): create, update (a whole source, a
 * part, or unified diffs of the source: `part: edits`), delete, lock,
 * unlock, activate. Each action's object is `object_type` + `object_name`,
 * its holder `parent_name`; `routeArgumentsOf` places them where today's
 * route reads them, and the route's own schema checks what the type takes
 * before anything is sent, in its own words. The reads are the read-only
 * half's (`compact-readonly-entries`).
 */

import {
  acceptedOf,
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
  type RoutedAction,
  routeArgumentsOf,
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
import type * as z from 'zod';
import {
  TOOL_DEFINITION as ACTIVATE,
  handleHandlerActivate,
} from './handleHandlerActivate';
import {
  TOOL_DEFINITION as CREATE,
  handleHandlerCreate,
} from './handleHandlerCreate';
import {
  TOOL_DEFINITION as DELETE,
  handleHandlerDelete,
} from './handleHandlerDelete';
import {
  handleHandlerLock,
  TOOL_DEFINITION as LOCK,
} from './handleHandlerLock';
import {
  handleHandlerUpdate,
  TOOL_DEFINITION as UPDATE,
} from './handleHandlerUpdate';

export const TOOL_DEFINITION = handlerWriteToolDefinition('writes');

type WriteArgs = HandlerWriteArgs;

/** The words of a refusal before anything is sent. */
const refused = (words: string) => return_error(new Error(words));

/**
 * `args` parsed by today's route schema `schema`, then run by `run`: the
 * route's schema checks what the type takes, in its own words.
 */
async function routed<S extends z.ZodType, R>(
  schema: S,
  args: ToolArgs,
  run: (parsed: z.output<S>) => Promise<R>,
) {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    return refused(invalidArgumentsWords('HandlerWrite', parsed.error.issues));
  }
  return run(parsed.data);
}

/** `args` as `action`'s route takes them, or the words they are refused in. */
function placed(action: RoutedAction, args: WriteArgs) {
  return routeArgumentsOf(action, args);
}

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

/** activate: the single form's names, or the list's, as the activation route reads them. */
function activationArgs(args: WriteArgs): ToolArgs {
  const activation: Record<string, ToolArgs[string]> = {};
  if (args.object_type !== undefined) activation.object_type = args.object_type;
  if (args.object_name !== undefined) activation.object_name = args.object_name;
  if (args.object_adt_type !== undefined) {
    activation.object_adt_type = args.object_adt_type;
  }
  if (args.parent_name !== undefined) {
    if (args.object_type === 'FUNCTION_MODULE') {
      activation.function_group_name = args.parent_name;
    } else activation.parentName = args.parent_name;
  }
  if (args.preaudit !== undefined) activation.preaudit = args.preaudit;
  if (args.objects !== undefined) {
    activation.objects = args.objects.map((item) => ({
      name: String(item.object_name),
      type: String(item.object_adt_type),
      ...(item.uri === undefined ? {} : { uri: String(item.uri) }),
      ...(item.parent_name === undefined
        ? {}
        : { parentName: String(item.parent_name) }),
    }));
  }
  return activation;
}

export async function handleHandlerWrite(
  context: HandlerContext,
  args: WriteArgs,
) {
  switch (args.action) {
    case 'create': {
      const route = placed('create', args);
      if (!route.ok) return refused(route.words);
      return routed(CREATE.inputSchema, route.args, (parsed) =>
        handleHandlerCreate(context, parsed),
      );
    }
    case 'update': {
      if (args.part === 'edits') return updateEdits(context, args);
      const route = placed('update', args);
      if (!route.ok) return refused(route.words);
      // `part: source` is every type's default: only a parted type's route takes it.
      const { part, ...whole } = route.args;
      const update =
        part === 'source' && !PARTED.includes(String(route.args.object_type))
          ? whole
          : route.args;
      return routed(UPDATE.inputSchema, update, (parsed) =>
        handleHandlerUpdate(context, parsed),
      );
    }
    case 'delete': {
      const route = placed('delete', args);
      if (!route.ok) return refused(route.words);
      return routed(DELETE.inputSchema, route.args, (parsed) =>
        handleHandlerDelete(context, parsed),
      );
    }
    case 'lock':
    case 'unlock': {
      const route = placed(args.action, args);
      if (!route.ok) return refused(route.words);
      return routed(
        LOCK.inputSchema,
        { ...route.args, action: args.action },
        (parsed) => handleHandlerLock(context, parsed),
      );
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
      return routed(ACTIVATE.inputSchema, activationArgs(args), (parsed) =>
        handleHandlerActivate(context, parsed),
      );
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

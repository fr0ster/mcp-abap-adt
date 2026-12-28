/**
 * A call of `HandlerWrite`'s create, update or delete through its entry, so
 * the group's contract parses it as a tool call is parsed, from the
 * arguments a test names the object with as its type's target reads them
 * (`class_name`, `function_module_name` + `function_group_name`, a class's
 * local include as its `LOCAL_*` type and its source by the include's
 * name): each placed back where the group takes it — `object_name`,
 * `parent_name`, `CLASS` with `include`, `source_code`.
 */

import {
  handleHandlerWrite,
  TOOL_DEFINITION,
} from '../../../compact-modify/src/handlers/handleHandlerWrite';
import {
  CLASS_INCLUDE_TYPES,
  placementOf,
} from '../../lib/compact/write/arguments';
import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
} from '../../lib/handlers/interfaces';
import type { ToolResultLike } from '../../lib/toolResult';
import { return_error } from '../../lib/utils';

/** The source a class's local include type names, written by HandlerWrite as `source_code`. */
const INCLUDE_SOURCES: Readonly<Record<string, string>> = {
  LOCAL_TEST_CLASS: 'test_class_code',
  LOCAL_TYPES: 'local_types_code',
  LOCAL_DEFINITIONS: 'definitions_code',
  LOCAL_MACROS: 'macros_code',
};

/** The object writes a test calls. */
export type ObjectWrite = 'create' | 'update' | 'delete';

const entry = defineTool(TOOL_DEFINITION, handleHandlerWrite);

/**
 * `args` of `action` as `HandlerWrite` takes them: the type's name field as
 * `object_name`, its holder's as `parent_name`, a class's local include
 * type as `CLASS` with `include`; every other field as given.
 */
export function writeArgsOf(action: ObjectWrite, args: ToolArgs): ToolArgs {
  const given = String(args.object_type);
  const include = Object.entries(CLASS_INCLUDE_TYPES).find(
    ([, type]) => type === given,
  )?.[0];
  const placement = placementOf(action, given);
  const source = INCLUDE_SOURCES[given];
  const placed: Record<string, ToolArgs[string]> = { action };
  for (const [name, value] of Object.entries(args)) {
    if (name === placement?.name) placed.object_name = value;
    else if (name === placement?.parent) placed.parent_name = value;
    else if (name === source) placed.source_code = value;
    else placed[name] = value;
  }
  if (include !== undefined) {
    placed.object_type = 'CLASS';
    placed.include = include;
  }
  return placed;
}

/**
 * `HandlerWrite` `action` called with `args` through its entry: a refusal
 * of its contract is answered as an error, as the server answers it.
 */
export async function callWrite(
  action: ObjectWrite,
  context: HandlerContext,
  args: ToolArgs,
): Promise<ToolResultLike> {
  try {
    return await entry.call(context, writeArgsOf(action, args));
  } catch (error) {
    if (error instanceof Error) return return_error(error);
    throw error;
  }
}

/** `name` of a function module as `GROUP|MODULE`: the module alone and its group, or `undefined`. */
function joinedModule(
  type: ToolArgs[string],
  name: ToolArgs[string],
): { readonly module: string; readonly group: string } | undefined {
  if (type !== 'FUNCTION_MODULE' || typeof name !== 'string') return undefined;
  const bar = name.indexOf('|');
  if (bar < 0) return undefined;
  return { group: name.slice(0, bar), module: name.slice(bar + 1) };
}

/**
 * A lock's or an unlock's arguments as `HandlerWrite` takes them, from the
 * ones a test names the object with as the lock target reads them: `action`
 * `lock` unless given, a function include's `function_group_name` as
 * `parent_name` (any other type's, and `super_package`, read by nothing, so
 * left out), a function module's `GROUP|MODULE` as the module in
 * `object_name` and its group in `parent_name`; every other field as given.
 */
export function lockArgsOf(args: ToolArgs): ToolArgs {
  const placed: Record<string, ToolArgs[string]> = { action: 'lock' };
  for (const [name, value] of Object.entries(args)) {
    if (name === 'super_package') continue;
    if (name !== 'function_group_name') placed[name] = value;
    else if (args.object_type === 'FUNCTION_INCLUDE')
      placed.parent_name = value;
  }
  const joined = joinedModule(args.object_type, args.object_name);
  if (joined !== undefined) {
    placed.object_name = joined.module;
    placed.parent_name = joined.group;
  }
  return placed;
}

/**
 * An activation's arguments as `HandlerWrite` takes them, from the ones a
 * test names the objects with as the activation reads them: a function
 * module's `function_group_name`, or any other object's `parentName`, as
 * `parent_name` (the other read by nothing, so left out), a function
 * module's `GROUP|MODULE` split as {@link lockArgsOf} splits it (left as
 * given beside a group of its own, which HandlerWrite refuses), each item
 * of `objects` as `object_name`, `object_adt_type`, `uri`, `parent_name`.
 */
export function activateArgsOf(args: ToolArgs): ToolArgs {
  const module = args.object_type === 'FUNCTION_MODULE';
  const placed: Record<string, ToolArgs[string]> = { action: 'activate' };
  for (const [name, value] of Object.entries(args)) {
    if (name === 'function_group_name') {
      if (module) placed.parent_name = value;
    } else if (name === 'parentName') {
      if (!module) placed.parent_name = value;
    } else if (name === 'objects' && Array.isArray(value)) {
      placed.objects = value.map((item: unknown) => {
        if (typeof item !== 'object' || item === null) return item;
        const moved: Record<string, unknown> = {};
        for (const [field, given] of Object.entries(item)) {
          if (field === 'name') moved.object_name = given;
          else if (field === 'type') moved.object_adt_type = given;
          else if (field === 'parentName') moved.parent_name = given;
          else moved[field] = given;
        }
        return moved;
      });
    } else placed[name] = value;
  }
  // A group named twice is left as given: HandlerWrite refuses the joined name.
  const joined = joinedModule(args.object_type, args.object_name);
  if (joined !== undefined && placed.parent_name === undefined) {
    placed.object_name = joined.module;
    placed.parent_name = joined.group;
  }
  return placed;
}

/**
 * `HandlerWrite` lock or unlock through its entry, from the lock target's
 * arguments ({@link lockArgsOf}): a refusal of its contract, or a throw of
 * the target, rejects, as the entry rejects.
 */
export function callLock(
  context: HandlerContext,
  args: ToolArgs,
): Promise<ToolResultLike> {
  return entry.call(context, lockArgsOf(args));
}

/**
 * `HandlerWrite` activate through its entry, from the activation's
 * arguments ({@link activateArgsOf}): a refusal of its contract, or a throw
 * of the target, rejects, as the entry rejects.
 */
export function callActivate(
  context: HandlerContext,
  args: ToolArgs,
): Promise<ToolResultLike> {
  return entry.call(context, activateArgsOf(args));
}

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

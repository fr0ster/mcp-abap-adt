/**
 * The fakes answer the class, corpus and version reads by the names they
 * were written for: `HandlerGet` with a type's own name, `HandlerGetPartial`,
 * `HandlerVersionHistory`. Compact reads them all through `HandlerRead` since
 * the regroup (T16); this turns a `HandlerRead` call into the one the fakes
 * know, so a fake answers it as it answered the old call. What the script
 * sent stays recorded as sent. Test data: no server reads it.
 */
import type { JsonValue } from '../../../../script-runs/src/runner/wire';

/** A call as a fake answers it. */
export interface FixtureCall {
  readonly name: string;
  readonly args: JsonValue;
}

/** The own name argument of each type the fakes read by `HandlerGet`. */
const OWN_NAME: Readonly<Record<string, string>> = {
  CLASS: 'class_name',
  INTERFACE: 'interface_name',
  PROGRAM: 'program_name',
  INCLUDE: 'include_name',
  PACKAGE: 'package_name',
  FUNCTION_GROUP: 'function_group_name',
  FUNCTION_MODULE: 'function_module_name',
  TRANSPORT: 'transport_number',
  ENHANCEMENT_IMPLEMENTATION: 'enhancement_name',
  ENHANCEMENT_SPOT: 'enhancement_spot',
  PROGRAM_TEXT_ELEMENTS: 'program_name',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'function_group_name',
  CLASS_TEXT_ELEMENTS: 'class_name',
  MESSAGE_CLASS: 'message_class_name',
};

/** A class include as the retired LOCAL_* type that read it. */
const LOCAL_OF: Readonly<Record<string, string>> = {
  definitions: 'LOCAL_DEFINITIONS',
  implementations: 'LOCAL_TYPES',
  macros: 'LOCAL_MACROS',
  testclasses: 'LOCAL_TEST_CLASS',
};

/** The history action of each version part. */
const HISTORY_OF: Readonly<Record<string, string>> = {
  versions: 'list',
  version_source: 'source',
  version_diff: 'diff',
};

/** The renamed fields of the outline and element parts, as HandlerGetPartial named them. */
const PARTIAL_NAMES: Readonly<Record<string, string>> = {
  outline_view: 'view',
  element_parent: 'parent',
  unit_name: 'name',
  program_include: 'include',
  parent_name: 'function_group_name',
};

/** `args` as an object of its members; none for anything else. */
function membersOf(args: JsonValue): Record<string, JsonValue> {
  return args !== null && typeof args === 'object' && !Array.isArray(args)
    ? { ...args }
    : {};
}

/** A text member of `members`. */
function textOf(
  members: Readonly<Record<string, JsonValue>>,
  key: string,
): string | undefined {
  const value = members[key];
  return typeof value === 'string' ? value : undefined;
}

/** The call a fake answers for `name` with `args`: a HandlerRead call as the old read, any other as it is. */
export function legacyRead(name: string, args: JsonValue): FixtureCall {
  if (name !== 'HandlerRead') return { name, args };
  const { part, ...rest } = membersOf(args);
  const type = textOf(rest, 'object_type') ?? '';
  const partName = typeof part === 'string' ? part : undefined;
  if (partName === 'outline' || partName === 'elements') {
    const renamed = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [
        PARTIAL_NAMES[key] ?? key,
        value,
      ]),
    );
    return { name: 'HandlerGetPartial', args: renamed };
  }
  const action = partName === undefined ? undefined : HISTORY_OF[partName];
  if (action !== undefined) {
    const { object_type: _type, parent_name: parent, ...kept } = rest;
    return {
      name: 'HandlerVersionHistory',
      args: {
        ...kept,
        action,
        object_type:
          type === 'ENHANCEMENT_IMPLEMENTATION'
            ? 'enhancement'
            : type.toLowerCase(),
        ...(parent === undefined ? {} : { function_group_name: parent }),
      },
    };
  }
  const { include, parent_name: parent, ...kept } = rest;
  const local =
    type === 'CLASS' && typeof include === 'string'
      ? LOCAL_OF[include]
      : undefined;
  const objectType = local ?? type;
  const own = OWN_NAME[type];
  const objectName = textOf(rest, 'object_name');
  return {
    name: 'HandlerGet',
    args: {
      ...kept,
      ...(local === undefined && include !== undefined ? { include } : {}),
      object_type: objectType,
      ...(partName === undefined ? {} : { part: partName }),
      ...(own === undefined || objectName === undefined
        ? {}
        : { [own]: objectName }),
      ...(parent === undefined
        ? {}
        : type === 'INCLUDE'
          ? { program: parent }
          : { function_group_name: parent }),
    },
  };
}

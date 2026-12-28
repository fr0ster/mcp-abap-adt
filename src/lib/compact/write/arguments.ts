import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
/**
 * `HandlerWrite`'s arguments as today's routes take them (spec §12, SC2–SC4):
 * one typed table says, per action and type, which field of the route
 * `object_name` and `parent_name` become, and the type a class's local
 * `include` writes as. Everything else the call gives goes to the route as
 * given: its own fields have the names the routes read, so a route refuses
 * what its type does not take in its own words.
 */

import type {
  COMPACT_CREATE,
  COMPACT_DELETE,
  COMPACT_UPDATE,
} from '../../adtProjections';
import type { ToolArgs } from '../../handlers/interfaces';
import type { ClassInclude } from './definitions';

type CreateType = (typeof COMPACT_CREATE.onprem)[number];
type UpdateType = (typeof COMPACT_UPDATE.onprem)[number];
type DeleteType = (typeof COMPACT_DELETE.onprem)[number];

/** Where a type's names go in its route: the name's field, and the holder's where it has one. */
export interface Placement {
  readonly name: string;
  readonly parent?: string;
}

const named = (name: string, parent?: string): Placement =>
  parent === undefined ? { name } : { name, parent };

/** create: the route's name field per type (`COMPACT_CREATE_TAKES`). */
const CREATE_NAMES: { readonly [T in CreateType]: Placement } = {
  PACKAGE: named('package_name'),
  DOMAIN: named('domain_name'),
  DATA_ELEMENT: named('data_element_name'),
  TABLE: named('table_name'),
  STRUCTURE: named('structure_name'),
  TABLE_TYPE: named('table_type_name'),
  DDL: named('ddl_name'),
  SERVICE_DEFINITION: named('service_definition_name'),
  SERVICE_BINDING: named('service_binding_name'),
  CLASS: named('class_name'),
  PROGRAM: named('program_name'),
  INCLUDE: named('include_name'),
  TYPE_GROUP: named('type_group_name'),
  ADOBE_FORM: named('adobe_form_name'),
  INTERFACE: named('interface_name'),
  FUNCTION_GROUP: named('function_group_name'),
  FUNCTION_MODULE: named('function_module_name', 'function_group_name'),
  BEHAVIOR_DEFINITION: named('name'),
  BEHAVIOR_IMPLEMENTATION: named('class_name'),
  METADATA_EXTENSION: named('name'),
  MESSAGE_CLASS: named('message_class_name'),
  MESSAGE_CLASS_MESSAGE: named('msgno', 'message_class_name'),
};

/** The type D5 drops from the writes: the unit tests are HandlerTest's (no route name). */
type DroppedType = 'UNIT_TEST';

/** update: the route's name field per type (`COMPACT_UPDATE_TAKES`). */
const UPDATE_NAMES: {
  readonly [T in Exclude<UpdateType, DroppedType>]: Placement;
} = {
  PACKAGE: named('package_name'),
  DOMAIN: named('domain_name'),
  DATA_ELEMENT: named('data_element_name'),
  TABLE_TYPE: named('table_type_name'),
  FUNCTION_GROUP: named('function_group_name'),
  TABLE: named('table_name'),
  STRUCTURE: named('structure_name'),
  DDL: named('ddl_name'),
  SERVICE_DEFINITION: named('service_definition_name'),
  CLASS: named('class_name'),
  LOCAL_TEST_CLASS: named('class_name'),
  LOCAL_TYPES: named('class_name'),
  LOCAL_DEFINITIONS: named('class_name'),
  LOCAL_MACROS: named('class_name'),
  CDS_UNIT_TEST: named('class_name'),
  PROGRAM: named('program_name'),
  INCLUDE: named('include_name'),
  TYPE_GROUP: named('type_group_name'),
  ADOBE_FORM: named('adobe_form_name'),
  INTERFACE: named('interface_name'),
  FUNCTION_MODULE: named('function_module_name', 'function_group_name'),
  BEHAVIOR_DEFINITION: named('name'),
  BEHAVIOR_IMPLEMENTATION: named('class_name'),
  METADATA_EXTENSION: named('name'),
  SERVICE_BINDING: named('service_binding_name'),
  TABLE_SETTINGS: named('table_name'),
  PROGRAM_TEXT_ELEMENTS: named('program_name'),
  FUNCTION_GROUP_TEXT_ELEMENTS: named('function_group_name'),
  CLASS_TEXT_ELEMENTS: named('class_name'),
  MESSAGE_CLASS: named('message_class_name'),
  MESSAGE_CLASS_MESSAGE: named('msgno', 'message_class_name'),
};

/** delete: the route's name field per type (`COMPACT_DELETE_TAKES`). */
const DELETE_NAMES: {
  readonly [T in Exclude<DeleteType, DroppedType>]: Placement;
} = {
  PACKAGE: named('package_name'),
  DOMAIN: named('domain_name'),
  DATA_ELEMENT: named('data_element_name'),
  TABLE: named('table_name'),
  STRUCTURE: named('structure_name'),
  TABLE_TYPE: named('table_type_name'),
  DDL: named('ddl_name'),
  SERVICE_DEFINITION: named('service_definition_name'),
  SERVICE_BINDING: named('service_binding_name'),
  CLASS: named('class_name'),
  CDS_UNIT_TEST: named('class_name'),
  PROGRAM: named('program_name'),
  INCLUDE: named('include_name'),
  TYPE_GROUP: named('type_group_name'),
  ADOBE_FORM: named('adobe_form_name'),
  INTERFACE: named('interface_name'),
  FUNCTION_GROUP: named('function_group_name'),
  FUNCTION_MODULE: named('function_module_name', 'function_group_name'),
  BEHAVIOR_DEFINITION: named('behavior_definition_name'),
  BEHAVIOR_IMPLEMENTATION: named('behavior_implementation_name'),
  METADATA_EXTENSION: named('metadata_extension_name'),
  LOCAL_TEST_CLASS: named('class_name'),
  LOCAL_TYPES: named('class_name'),
  LOCAL_DEFINITIONS: named('class_name'),
  LOCAL_MACROS: named('class_name'),
  MESSAGE_CLASS: named('message_class_name'),
  MESSAGE_CLASS_MESSAGE: named('msgno', 'message_class_name'),
};

/** The type a class's local include is written as by update and delete (D5: today's LOCAL_*). */
export const CLASS_INCLUDE_TYPES = {
  definitions: 'LOCAL_DEFINITIONS',
  implementations: 'LOCAL_TYPES',
  macros: 'LOCAL_MACROS',
  testclasses: 'LOCAL_TEST_CLASS',
} as const satisfies { readonly [I in ClassInclude]: UpdateType & DeleteType };

/** The holder slot that joins a function module's group to its name, as the routes read it. */
const MODULE_GROUP = '|';

/**
 * lock, unlock, delete_check and validate take `object_name` as it is; a
 * function include's group goes in the lock's `function_group_name`, a
 * function module's group into the route's own `GROUP|MODULE` name.
 */
const OBJECT_NAMED: Placement = named('object_name');
const INCLUDE_LOCKED: Placement = named('object_name', 'function_group_name');
const MODULE_NAMED: Placement = named('object_name', MODULE_GROUP);

/** The words a function module named with its group in `object_name` is refused in (SC2). */
export const MODULE_ALONE_WORDS =
  'object_name names the function module alone; its function group goes in parent_name';

/** A function module's ADT type code, as `objects` items name it. */
const FUNCTION_MODULE_CODE = 'FUGR/FF' satisfies AdtTypeCode;

/**
 * Whether `name` names a function module with its group (`GROUP|MODULE`):
 * every compact tool takes the module alone, its group in `parent_name`
 * (SC2), and refuses the joined name before anything is sent.
 */
export function namesModuleWithGroup(
  type: string | undefined,
  name: string | undefined,
): boolean {
  return (
    (type === 'FUNCTION_MODULE' || type === FUNCTION_MODULE_CODE) &&
    name !== undefined &&
    name.includes(MODULE_GROUP)
  );
}

/** The actions whose route is today's typed write. */
export type RoutedAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'delete_check'
  | 'lock'
  | 'unlock'
  | 'validate';

function lookup<T extends string>(
  table: { readonly [K in T]: Placement },
  type: string,
): Placement | undefined {
  const found = Object.entries<Placement>(table).find(([key]) => key === type);
  return found?.[1];
}

/** Where `type`'s names go in `action`'s route; undefined for a type the action does not take. */
export function placementOf(
  action: RoutedAction,
  type: string,
): Placement | undefined {
  switch (action) {
    case 'create':
      return lookup(CREATE_NAMES, type);
    case 'update':
      return lookup(UPDATE_NAMES, type);
    case 'delete':
      return lookup(DELETE_NAMES, type);
    case 'lock':
    case 'unlock':
      if (type === 'FUNCTION_INCLUDE') return INCLUDE_LOCKED;
      return type === 'FUNCTION_MODULE' ? MODULE_NAMED : OBJECT_NAMED;
    case 'delete_check':
    case 'validate':
      return type === 'FUNCTION_MODULE' ? MODULE_NAMED : OBJECT_NAMED;
  }
}

/**
 * The name delete_check's or validate's route reads for the object of
 * `args`: `object_name`, a function module's joined to its group in
 * `parent_name` (`GROUP|MODULE`), as {@link routeArgumentsOf} places it.
 */
export function routedObjectName(
  action: 'delete_check' | 'validate',
  args: {
    readonly object_type?: string | undefined;
    readonly object_name?: string | undefined;
    readonly parent_name?: string | undefined;
  },
): string | undefined {
  const {
    object_type: type,
    object_name: objectName,
    parent_name: parentName,
  } = args;
  if (type === undefined || objectName === undefined) return objectName;
  if (parentName === undefined) return objectName;
  return placementOf(action, type)?.parent === MODULE_GROUP
    ? `${parentName}${MODULE_GROUP}${objectName}`
    : objectName;
}

/** The fields that address the object: the contract's, never sent as they are. */
const ADDRESS_FIELDS = [
  'action',
  'object_type',
  'object_name',
  'parent_name',
  'include',
  'program_include',
] as const;

/** A call's arguments as a route takes them, or the words it is refused in. */
export type RouteArguments =
  | { readonly ok: true; readonly args: ToolArgs }
  | { readonly ok: false; readonly words: string };

/**
 * `args` of `action` as its route takes them: `object_name` in the type's
 * name field, `parent_name` in its holder's, the class include `include`
 * as the type it is written as; every other field as given. Refused where
 * the type has no holder and a `parent_name` is given, where a field the
 * call gives is the one `object_name` or `parent_name` fills, and where
 * `include` is given beside a type that is not a class.
 */
export function routeArgumentsOf(
  action: RoutedAction,
  args: ToolArgs,
): RouteArguments {
  const type = String(args.object_type);
  const include = args.include;
  const classInclude =
    include === undefined
      ? undefined
      : Object.entries(CLASS_INCLUDE_TYPES).find(
          ([key]) => key === include,
        )?.[1];
  if (include !== undefined) {
    if (
      (action !== 'update' && action !== 'delete') ||
      type !== 'CLASS' ||
      classInclude === undefined
    ) {
      return {
        ok: false,
        words: `include is taken by update and delete of CLASS alone (a class's local include); nothing was sent`,
      };
    }
  }
  if (args.program_include !== undefined) {
    return {
      ok: false,
      words: `program_include is taken by update with part edits alone; nothing was sent`,
    };
  }
  // One name: the function module alone; its function group goes in
  // parent_name (SC2), whatever the action.
  if (
    namesModuleWithGroup(
      type,
      typeof args.object_name === 'string' ? args.object_name : undefined,
    )
  ) {
    return { ok: false, words: `${MODULE_ALONE_WORDS}; nothing was sent` };
  }
  const placement = placementOf(action, type);
  if (placement === undefined) {
    return {
      ok: false,
      words: `object_type ${type} is not taken by action ${action}; nothing was sent`,
    };
  }
  if (args.parent_name !== undefined && placement.parent === undefined) {
    return {
      ok: false,
      words: `parent_name is not taken by ${action} of ${type}: the object has no holder there; nothing was sent`,
    };
  }
  const filled = [placement.name, placement.parent].filter(
    (field): field is string =>
      field !== undefined && field !== 'object_name' && field !== MODULE_GROUP,
  );
  const twice = filled.find((field) => args[field] !== undefined);
  if (twice !== undefined) {
    return {
      ok: false,
      words: `${twice} is not taken by ${action} of ${type}: object_name and parent_name name the object; nothing was sent`,
    };
  }
  const routed: Record<string, ToolArgs[string]> = {};
  for (const [name, value] of Object.entries(args)) {
    if (value === undefined) continue;
    if (ADDRESS_FIELDS.some((field) => field === name)) continue;
    routed[name] = value;
  }
  routed.object_type = classInclude ?? type;
  const objectName = args.object_name;
  const parentName = args.parent_name;
  if (placement.parent === MODULE_GROUP) {
    if (objectName !== undefined) {
      routed[placement.name] =
        parentName === undefined
          ? objectName
          : `${String(parentName)}${MODULE_GROUP}${String(objectName)}`;
    }
    return { ok: true, args: routed };
  }
  if (objectName !== undefined) routed[placement.name] = objectName;
  if (placement.parent !== undefined && parentName !== undefined) {
    routed[placement.parent] = parentName;
  }
  return { ok: true, args: routed };
}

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
import type { ClassInclude, HandlerWriteArgs } from './definitions';

type CreateType = (typeof COMPACT_CREATE.onprem)[number];
type UpdateType = (typeof COMPACT_UPDATE.onprem)[number];
type DeleteType = (typeof COMPACT_DELETE.onprem)[number];

/** A field create, update or delete names its object or its holder in. */
export type WriteNameField =
  | 'package_name'
  | 'domain_name'
  | 'data_element_name'
  | 'table_name'
  | 'structure_name'
  | 'table_type_name'
  | 'ddl_name'
  | 'service_definition_name'
  | 'service_binding_name'
  | 'class_name'
  | 'program_name'
  | 'include_name'
  | 'type_group_name'
  | 'adobe_form_name'
  | 'check_variant_name'
  | 'interface_name'
  | 'function_group_name'
  | 'function_module_name'
  | 'name'
  | 'message_class_name'
  | 'msgno'
  | 'behavior_definition_name'
  | 'behavior_implementation_name'
  | 'metadata_extension_name';

/** Where a create's, update's or delete's names go: the name's field, and the holder's where it has one. */
interface WritePlacement {
  readonly name: WriteNameField;
  readonly parent?: WriteNameField;
}

/** Where a type's names go in its route: the name's field, and the holder's where it has one. */
export type Placement =
  | WritePlacement
  | {
      readonly name: 'object_name';
      readonly parent?: 'function_group_name' | typeof MODULE_GROUP;
    };

const named = (
  name: WriteNameField,
  parent?: WriteNameField,
): WritePlacement => (parent === undefined ? { name } : { name, parent });

/** create: the route's name field per type (`COMPACT_CREATE_TAKES`). */
const CREATE_NAMES: { readonly [T in CreateType]: WritePlacement } = {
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
  CHECK_VARIANT: named('check_variant_name'),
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
  readonly [T in Exclude<UpdateType, DroppedType>]: WritePlacement;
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
  CHECK_VARIANT: named('check_variant_name'),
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
  readonly [T in Exclude<DeleteType, DroppedType>]: WritePlacement;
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
  CHECK_VARIANT: named('check_variant_name'),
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
const OBJECT_NAMED: Placement = { name: 'object_name' };
const INCLUDE_LOCKED: Placement = {
  name: 'object_name',
  parent: 'function_group_name',
};
const MODULE_NAMED: Placement = { name: 'object_name', parent: MODULE_GROUP };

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

/** The actions whose arguments are placed in their target's fields: the object writes. */
export type PlacedAction = 'create' | 'update' | 'delete';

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
  table: { readonly [K in T]: WritePlacement },
  type: string,
): WritePlacement | undefined {
  const found = Object.entries<WritePlacement>(table).find(
    ([key]) => key === type,
  );
  return found?.[1];
}

/** Where `type`'s names go in a create, update or delete; undefined for a type the action does not take. */
function writePlacementOf(
  action: PlacedAction,
  type: string,
): WritePlacement | undefined {
  switch (action) {
    case 'create':
      return lookup(CREATE_NAMES, type);
    case 'update':
      return lookup(UPDATE_NAMES, type);
    case 'delete':
      return lookup(DELETE_NAMES, type);
  }
}

/** Where `type`'s names go in `action`'s route; undefined for a type the action does not take. */
export function placementOf(
  action: RoutedAction,
  type: string,
): Placement | undefined {
  switch (action) {
    case 'create':
    case 'update':
    case 'delete':
      return writePlacementOf(action, type);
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
 * The words `args` of `action` are refused in before they are placed, or
 * `undefined`: refused where `include` is given beside a type that is not a
 * class, where `program_include` is given, where a function module is
 * named with its group, where the action does not take the type, where the
 * type has no holder and a `parent_name` is given, and where a field the
 * call gives is the one `object_name` or `parent_name` fills.
 */
function placementRefusalOf(
  action: RoutedAction,
  args: {
    readonly object_type?: unknown;
    readonly object_name?: unknown;
    readonly parent_name?: unknown;
    readonly include?: unknown;
    readonly program_include?: unknown;
    readonly [field: string]: unknown;
  },
):
  | { readonly ok: true; readonly placement: Placement; readonly type: string }
  | { readonly ok: false; readonly words: string } {
  const type = String(args.object_type);
  const include = args.include;
  if (include !== undefined) {
    if (
      (action !== 'update' && action !== 'delete') ||
      type !== 'CLASS' ||
      classIncludeOf(include) === undefined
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
    (field): field is WriteNameField | 'function_group_name' =>
      field !== undefined && field !== 'object_name' && field !== MODULE_GROUP,
  );
  const twice = filled.find((field) => args[field] !== undefined);
  if (twice !== undefined) {
    return {
      ok: false,
      words: `${twice} is not taken by ${action} of ${type}: object_name and parent_name name the object; nothing was sent`,
    };
  }
  return { ok: true, placement, type };
}

/** The type a class's local `include` is written as, or `undefined`. */
function classIncludeOf(include: unknown) {
  return Object.entries(CLASS_INCLUDE_TYPES).find(
    ([key]) => key === include,
  )?.[1];
}

/**
 * `args` of `action` as its route takes them: `object_name` in the type's
 * name field, `parent_name` in its holder's, the class include `include`
 * as the type it is written as; every other field as given. Refused as
 * {@link placementRefusalOf} refuses.
 */
export function routeArgumentsOf(
  action: RoutedAction,
  args: ToolArgs,
): RouteArguments {
  const checked = placementRefusalOf(action, args);
  if (!checked.ok) return checked;
  const { placement, type } = checked;
  const routed: Record<string, ToolArgs[string]> = {};
  for (const [name, value] of Object.entries(args)) {
    if (value === undefined) continue;
    if (ADDRESS_FIELDS.some((field) => field === name)) continue;
    routed[name] = value;
  }
  routed.object_type = classIncludeOf(args.include) ?? type;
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

/** A lock's or an unlock's object as its target takes it. */
export interface PlacedLock {
  readonly object_type: string;
  readonly object_name: string;
  /** A function include's group. */
  readonly function_group_name?: string | undefined;
}

/**
 * `args` of lock or unlock as its target takes them (spec §12, SC2): a
 * function module's name joined to its group (`GROUP|MODULE`), a function
 * include's group as `function_group_name`; refused as
 * {@link routeArgumentsOf} refuses, and where no `object_name` is given.
 */
export function placedLockArgs(
  action: 'lock' | 'unlock',
  args: HandlerWriteArgs,
):
  | { readonly ok: true; readonly args: PlacedLock }
  | { readonly ok: false; readonly words: string } {
  const checked = placementRefusalOf(action, args);
  if (!checked.ok) return checked;
  const { object_name: objectName, parent_name: parentName } = args;
  if (objectName === undefined) {
    return { ok: false, words: `object_name is required for ${action}` };
  }
  const { placement, type } = checked;
  if (placement.parent === MODULE_GROUP) {
    return {
      ok: true,
      args: {
        object_type: type,
        object_name:
          parentName === undefined
            ? objectName
            : `${parentName}${MODULE_GROUP}${objectName}`,
      },
    };
  }
  return {
    ok: true,
    args:
      placement.parent === undefined || parentName === undefined
        ? { object_type: type, object_name: objectName }
        : {
            object_type: type,
            object_name: objectName,
            function_group_name: parentName,
          },
  };
}

/** The address fields a write's call names its object with: none is sent as given. */
type AddressField = (typeof ADDRESS_FIELDS)[number];

/**
 * A create's, update's or delete's arguments as its target takes them: the
 * call's own fields, typed as the contract types them, without the address
 * fields; `object_type` the type written; the object's names in the fields
 * its type names it in.
 */
export type PlacedWriteArgs = {
  readonly [K in keyof HandlerWriteArgs as K extends AddressField
    ? never
    : K]: HandlerWriteArgs[K];
} & { readonly object_type: string } & {
  readonly [N in WriteNameField]?: string | undefined;
};

/** A write's arguments as its target takes them, or the words it is refused in. */
export type PlacedWrite =
  | { readonly ok: true; readonly args: PlacedWriteArgs }
  | { readonly ok: false; readonly words: string };

/**
 * `args` of the object write `action` as its target takes them (spec §12,
 * SC2–SC4): placed as {@link routeArgumentsOf} places them, refused in the
 * same words, typed as the contract types the call.
 */
export function placedWriteArgs(
  action: PlacedAction,
  args: HandlerWriteArgs,
): PlacedWrite {
  const checked = placementRefusalOf(action, args);
  if (!checked.ok) return checked;
  const {
    action: _action,
    object_type: _type,
    object_name: objectName,
    parent_name: parentName,
    include,
    program_include: _programInclude,
    ...own
  } = args;
  const placement = writePlacementOf(action, checked.type);
  const names: { [N in WriteNameField]?: string } = {};
  if (placement !== undefined && objectName !== undefined) {
    names[placement.name] = objectName;
  }
  if (placement?.parent !== undefined && parentName !== undefined) {
    names[placement.parent] = parentName;
  }
  return {
    ok: true,
    args: {
      ...own,
      ...names,
      object_type: classIncludeOf(include) ?? checked.type,
    },
  };
}

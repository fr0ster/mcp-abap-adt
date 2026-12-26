/**
 * The shared object table of the compact contract (spec §12, SC2–SC4): for
 * every object type a compact group names, what `object_name` is, which
 * object holds it (`parent_name`), which include field addresses a part of
 * its source (`include` / `program_include`), the qualifiers that stay
 * beside the name, and the ADT code it is addressed as where a code field
 * takes one. HandlerGet (T16) and HandlerObject (T21) import it; no group
 * re-decides a row.
 *
 * The listed exceptions of the shared fields (Feed's filters, AbapGit's
 * staging items and remote/local `version`, HandlerTransport's TADIR types,
 * Search's system object types) are {@link SHARED_EXCEPTIONS}, keyed by
 * field path (`objects[].object_type` an item's): a group may declare a
 * shared name its own way only at a path this list names (`contract.ts` and
 * `sharedObjects` type it).
 */
import { COMPACT_ACTIVATE_ROUTES } from '../adtProjections';
import {
  COMPACT_OBJECT_TYPES,
  type CompactObjectType,
} from './compactObjectTypes';

/**
 * The types HandlerGet gains in the regroup (spec SC15, C4): the
 * transaction (from HandlerRepository `transaction`), the transformation and
 * the access control (each serving only the history parts).
 */
export const NEW_GET_TYPES = [
  'TRANSACTION',
  'TRANSFORMATION',
  'ACCESS_CONTROL',
] as const;

/** One of {@link NEW_GET_TYPES}. */
export type NewGetType = (typeof NEW_GET_TYPES)[number];

/** The compact vocabulary of `object_type` (SC1): today's types and the new Get types. */
export type ContractObjectType = CompactObjectType | NewGetType;

/** Every {@link ContractObjectType}, today's first. */
export const CONTRACT_OBJECT_TYPES: readonly ContractObjectType[] = [
  ...COMPACT_OBJECT_TYPES,
  ...NEW_GET_TYPES,
];

/** Which include field a type's source part takes (SC4). */
export type IncludeField =
  /** `include`: a class's local include, by its enum. */
  | 'include'
  /** `program_include`: an include by its name inside a program or function group. */
  | 'program_include';

/** One row of the table. */
export interface ObjectRow {
  /** What `object_name` names for this type (SC2). */
  readonly object: string;
  /** The holder `parent_name` names, where the type has one (SC3). */
  readonly parent?: {
    readonly type: ContractObjectType;
    /** Whether a call must name it; else it is resolved as today. */
    readonly required: boolean;
  };
  /** The include field a part of its source takes (SC4). */
  readonly include?: IncludeField;
  /** The fields that stay beside `object_name`: qualifiers or filters, not names. */
  readonly qualifiers?: readonly string[];
  /** The ADT code it is addressed as in an `object_adt_type` field, where one is fixed. */
  readonly adtCode?: string;
  /**
   * Where the type leaves the compact groups (spec §8): what replaces it.
   * The row stays for the groups that still name it until their task.
   */
  readonly replacedBy?: string;
}

const FUNCTION_GROUP_HOLDS = {
  type: 'FUNCTION_GROUP',
  required: false,
} as const;

/** The table: one row per type, the compiler holding every type to a row. */
export const OBJECT_CONTRACT: {
  readonly [T in ContractObjectType]: ObjectRow;
} = {
  PACKAGE: { object: 'the package', adtCode: COMPACT_ACTIVATE_ROUTES.PACKAGE },
  DOMAIN: { object: 'the domain', adtCode: COMPACT_ACTIVATE_ROUTES.DOMAIN },
  DATA_ELEMENT: {
    object: 'the data element',
    adtCode: COMPACT_ACTIVATE_ROUTES.DATA_ELEMENT,
  },
  TRANSPORT: { object: 'the request number' },
  TABLE: { object: 'the table', adtCode: COMPACT_ACTIVATE_ROUTES.TABLE },
  STRUCTURE: {
    object: 'the structure',
    adtCode: COMPACT_ACTIVATE_ROUTES.STRUCTURE,
  },
  TABLE_TYPE: {
    object: 'the table type',
    adtCode: COMPACT_ACTIVATE_ROUTES.TABLE_TYPE,
  },
  DDL: { object: 'the DDL source', adtCode: COMPACT_ACTIVATE_ROUTES.DDL },
  SERVICE_DEFINITION: {
    object: 'the service definition',
    adtCode: COMPACT_ACTIVATE_ROUTES.SERVICE_DEFINITION,
  },
  SERVICE_BINDING: {
    object: 'the service binding',
    adtCode: COMPACT_ACTIVATE_ROUTES.SERVICE_BINDING,
  },
  CLASS: {
    object: 'the class',
    include: 'include',
    adtCode: COMPACT_ACTIVATE_ROUTES.CLASS,
  },
  UNIT_TEST: {
    object: 'the unit test run',
    replacedBy: 'HandlerTest unit_status / unit_result',
  },
  CDS_UNIT_TEST: {
    object: 'the CDS unit test class',
    replacedBy: 'HandlerTest cds_status / cds_result',
  },
  LOCAL_TEST_CLASS: { object: 'the class', replacedBy: 'CLASS + include' },
  LOCAL_TYPES: { object: 'the class', replacedBy: 'CLASS + include' },
  LOCAL_DEFINITIONS: { object: 'the class', replacedBy: 'CLASS + include' },
  LOCAL_MACROS: { object: 'the class', replacedBy: 'CLASS + include' },
  PROGRAM: {
    object: 'the program',
    include: 'program_include',
    adtCode: COMPACT_ACTIVATE_ROUTES.PROGRAM,
  },
  INCLUDE: {
    object: 'the include',
    parent: FUNCTION_GROUP_HOLDS,
    adtCode: COMPACT_ACTIVATE_ROUTES.INCLUDE,
  },
  TYPE_GROUP: {
    object: 'the type group',
    adtCode: COMPACT_ACTIVATE_ROUTES.TYPE_GROUP,
  },
  ADOBE_FORM: {
    object: 'the form',
    adtCode: COMPACT_ACTIVATE_ROUTES.ADOBE_FORM,
  },
  INTERFACE: {
    object: 'the interface',
    adtCode: COMPACT_ACTIVATE_ROUTES.INTERFACE,
  },
  FUNCTION_GROUP: {
    object: 'the function group',
    include: 'program_include',
    adtCode: COMPACT_ACTIVATE_ROUTES.FUNCTION_GROUP,
  },
  FUNCTION_MODULE: {
    object: 'the module',
    parent: FUNCTION_GROUP_HOLDS,
    adtCode: COMPACT_ACTIVATE_ROUTES.FUNCTION_MODULE,
  },
  FUNCTION_INCLUDE: {
    object: 'the include',
    parent: { type: 'FUNCTION_GROUP', required: true },
  },
  BEHAVIOR_DEFINITION: {
    object: 'the behavior definition',
    adtCode: COMPACT_ACTIVATE_ROUTES.BEHAVIOR_DEFINITION,
  },
  BEHAVIOR_IMPLEMENTATION: {
    object: 'the class',
    qualifiers: ['behavior_definition'],
    adtCode: COMPACT_ACTIVATE_ROUTES.BEHAVIOR_IMPLEMENTATION,
  },
  METADATA_EXTENSION: {
    object: 'the metadata extension',
    adtCode: COMPACT_ACTIVATE_ROUTES.METADATA_EXTENSION,
  },
  MESSAGE_CLASS: { object: 'the message class' },
  MESSAGE_CLASS_MESSAGE: {
    object: 'the message number',
    parent: { type: 'MESSAGE_CLASS', required: true },
    qualifiers: ['msgtext'],
  },
  RUNTIME_PROFILE: { object: 'the trace' },
  RUNTIME_DUMP: { object: 'the dump' },
  PROGRAM_TEXT_ELEMENTS: {
    object: 'the program',
    adtCode: COMPACT_ACTIVATE_ROUTES.PROGRAM_TEXT_ELEMENTS,
  },
  FUNCTION_GROUP_TEXT_ELEMENTS: {
    object: 'the function group',
    adtCode: COMPACT_ACTIVATE_ROUTES.FUNCTION_GROUP_TEXT_ELEMENTS,
  },
  CLASS_TEXT_ELEMENTS: {
    object: 'the class',
    adtCode: COMPACT_ACTIVATE_ROUTES.CLASS_TEXT_ELEMENTS,
  },
  TABLE_SETTINGS: { object: 'the table' },
  ENHANCEMENT_IMPLEMENTATION: { object: 'the implementation' },
  ENHANCEMENT_SPOT: { object: 'the spot' },
  FORM: { object: 'the form' },
  STYLE: { object: 'the style' },
  STANDARD_TEXT: {
    object: 'the text name',
    qualifiers: ['text_object', 'text_id', 'text_language'],
  },
  LONG_TEXT: {
    object: 'the text name',
    qualifiers: ['text_object', 'text_id', 'text_language'],
  },
  APPLICATION_LOG: {
    object: 'the log number, for one log',
    // A query, not a name: the filters when no number is given.
    qualifiers: [
      'log_object',
      'log_subobject',
      'log_external_id',
      'log_program',
      'log_transaction',
      'log_user',
      'log_date_from',
      'log_date_to',
      'log_language',
      'log_messages',
    ],
  },
  PROGRAM_VARIANT: {
    object: 'the variant',
    parent: { type: 'PROGRAM', required: true },
    qualifiers: ['variant_language', 'variant_values'],
  },
  TRANSACTION: { object: 'the transaction code' },
  TRANSFORMATION: { object: 'the transformation' },
  ACCESS_CONTROL: { object: 'the access control' },
};

/** A group a listed exception is of. */
export type ExceptionGroup =
  | 'HandlerFeed'
  | 'HandlerAbapGit'
  | 'HandlerTransport'
  | 'HandlerSearch'
  | 'HandlerDebug'
  | 'HandlerSession';

/**
 * The listed exceptions (spec §12.2, SC2, SC5, SC9, SC1): each group, the
 * shared names it declares its own way, and why. Nothing else may.
 */
export const SHARED_EXCEPTIONS = {
  // Every Feed field is a filter of the feed query: no Feed field names one object (SC2).
  HandlerFeed: {
    object_name: 'a substring filter of the feed query',
    package: 'a substring filter of the feed query',
  },
  // SAP's payload, copied as given, and the file side of a repository (SC5, SC9).
  HandlerAbapGit: {
    objects: "the staging answer's items, copied as given",
    version: 'the file side: local or remote',
  },
  // An entry may be a LIMU sub-object with no compact type (SC1, SC9).
  HandlerTransport: {
    object_type: 'the object-directory (TADIR) type',
    objects: 'TADIR entries',
  },
  // Search names object types in the system's vocabulary: a code set wider than the compact types (SC1, SC3, SC9).
  HandlerSearch: {
    object_type:
      'every Search action that takes it (where_used, object_list, describe): a system type name or an ADT code',
    'objects[].object_type':
      "an item of where_used, describe or object_list: the same vocabulary as the group's object_type",
  },
  // The data preview's SELECT: one meaning inside the group (SC13), not a search.
  HandlerDebug: {
    query: 'get_data_preview: a SELECT over the AMDP table variable',
  },
  // The long session's handle is the host's routing argument, in the host's words (SC10).
  HandlerSession: {
    state_handle:
      'open and close: the long session Streamable HTTP routes the call to',
  },
} as const satisfies {
  readonly [G in ExceptionGroup]: { readonly [field: string]: string };
};

/** The paths {@link SHARED_EXCEPTIONS} lists for `tool`. */
type ExceptionPathOf<Tool extends string> = Tool extends ExceptionGroup
  ? keyof (typeof SHARED_EXCEPTIONS)[Tool]
  : never;

/** The shared names `tool` declares its own way at its top level: none but where {@link SHARED_EXCEPTIONS} lists it. */
export type ExceptionFieldOf<Tool extends string> = Exclude<
  ExceptionPathOf<Tool>,
  `${string}[].${string}`
>;

/** The shared names `tool` declares its own way in an item of its list `List`: none but where {@link SHARED_EXCEPTIONS} lists `<List>[].<name>`. */
export type ItemExceptionFieldOf<Tool extends string, List extends string> =
  ExceptionPathOf<Tool> extends infer P
    ? P extends `${List}[].${infer Name}`
      ? Name
      : never
    : never;

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import type { ProjectionVariant } from '../adtProjections';
import type { WritableRow } from '../sourceParts/writableIncludes';
import type { CompactObjectType } from './compactObjectTypes';
import { FIELD_TEXTS } from './fieldTexts';

export const COMPACT_PARTIAL_TYPES = [
  'CLASS',
  'INTERFACE',
  'PROGRAM',
  'INCLUDE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
] as const;

/** ADT object types shared by both Compact source-parts routes. */
export const COMPACT_SOURCE_PART_ADT_TYPES = {
  CLASS: 'CLAS/OC',
  INTERFACE: 'INTF/OI',
  PROGRAM: 'PROG/P',
  INCLUDE: 'PROG/I',
  FUNCTION_GROUP: 'FUGR/F',
  FUNCTION_MODULE: 'FUGR/FF',
} as const satisfies Record<
  (typeof COMPACT_PARTIAL_TYPES)[number],
  AdtTypeCode
>;

export const COMPACT_SOURCE_PART_CODES: ReadonlyMap<
  CompactObjectType,
  AdtTypeCode
> = new Map(
  COMPACT_PARTIAL_TYPES.map((type) => [
    type,
    COMPACT_SOURCE_PART_ADT_TYPES[type],
  ]),
);

/**
 * The units `HandlerRead` `elements` reads by name (`read`, the granular reads):
 * the server builds the address. Each is of the types named, with `name`
 * the unit's (`required`), none (`none`: the object is the unit), or the
 * module's on a function group (`group`).
 */
export const PARTIAL_READS = {
  CLASS_DEFINITION: { types: ['CLASS'], name: 'none' },
  METHOD_DEFINITION: { types: ['CLASS'], name: 'required' },
  METHOD_BODY: { types: ['CLASS'], name: 'required' },
  MAIN_PROGRAM: { types: ['PROGRAM'], name: 'none' },
  EVENT_BODY: { types: ['PROGRAM', 'INCLUDE'], name: 'required' },
  FORM_BODY: { types: ['PROGRAM', 'INCLUDE'], name: 'required' },
  FUNCTION_MODULE_SIGNATURE: {
    types: ['FUNCTION_MODULE', 'FUNCTION_GROUP'],
    name: 'group',
  },
  FUNCTION_MODULE_BODY: {
    types: ['FUNCTION_MODULE', 'FUNCTION_GROUP'],
    name: 'group',
  },
} as const satisfies Record<
  string,
  {
    types: readonly (typeof COMPACT_PARTIAL_TYPES)[number][];
    name: 'required' | 'none' | 'group';
  }
>;
export type PartialRead = keyof typeof PARTIAL_READS;

/** The unit a read names, in the words of `name`. */
export const UNIT_OF = {
  CLASS_DEFINITION: 'method',
  METHOD_DEFINITION: 'method',
  METHOD_BODY: 'method',
  MAIN_PROGRAM: 'event',
  EVENT_BODY: 'event',
  FORM_BODY: 'form',
  FUNCTION_MODULE_SIGNATURE: 'module',
  FUNCTION_MODULE_BODY: 'module',
} as const satisfies Record<
  PartialRead,
  keyof typeof FIELD_TEXTS.HandlerGetPartial.name_units
>;

/** The units `HandlerRead` `elements` lists (`list`), with the types each is of: names with their include and lines. */
export const PARTIAL_LISTS = {
  METHODS: ['CLASS'],
  EVENTS: ['PROGRAM', 'INCLUDE'],
  FORMS: ['PROGRAM', 'INCLUDE'],
} as const satisfies Record<
  string,
  readonly (typeof COMPACT_PARTIAL_TYPES)[number][]
>;
export type PartialList = keyof typeof PARTIAL_LISTS;

/** The reads that take no range: a declaration is read whole. */
export const WHOLE_READS: readonly PartialRead[] = [
  'METHOD_DEFINITION',
  'FUNCTION_MODULE_SIGNATURE',
];

function _keysOf<K extends string>(record: Readonly<Record<K, unknown>>): K[] {
  const keys: K[] = [];
  for (const key in record) keys.push(key);
  return keys;
}

/** The view and filters an outline read gives, as `partialOutlineViewOf` reads them. */
interface PartialOutlineFields {
  readonly view?: 'index' | 'kinds' | 'parts' | undefined;
  readonly element_types?: readonly string[] | undefined;
  readonly element_name?: string | undefined;
  readonly parent?: string | undefined;
  readonly limit?: number | undefined;
}

function hasFilters(args: PartialOutlineFields): boolean {
  return (
    args.element_types !== undefined ||
    args.element_name !== undefined ||
    args.parent !== undefined
  );
}

export function partialOutlineViewOf(
  args: PartialOutlineFields,
): 'index' | 'kinds' | 'parts' {
  return (
    args.view ??
    (hasFilters(args) || args.limit !== undefined ? 'index' : 'kinds')
  );
}

/** `types` in words: an include and a module's group beside what holds them, else each by its type. */
function typeWords(types: readonly string[]): string {
  const T = FIELD_TEXTS.HandlerGetPartial;
  return types
    .map((type) => {
      if (type === 'INCLUDE' && types.includes('PROGRAM'))
        return T.read_of_include;
      if (type !== 'FUNCTION_GROUP') return type;
      return types.includes('FUNCTION_MODULE')
        ? T.read_of_group
        : `${type} ${T.read_group}`;
    })
    .join(' or ');
}

/** What a list is of, in words: those of its types `kept` names. */
export function listOf(list: PartialList, kept: readonly string[]): string {
  return typeWords(PARTIAL_LISTS[list].filter((type) => kept.includes(type)));
}

/** What a read is of, in words: its types, a function group's module named. */
export function readOf(read: PartialRead, kept: readonly string[]): string {
  return typeWords(
    PARTIAL_READS[read].types.filter((type) => kept.includes(type)),
  );
}

type PartialType = (typeof COMPACT_PARTIAL_TYPES)[number];

/**
 * The types `HandlerWrite` `update` with part edits writes in parts, per variant: on the cloud
 * no program and no include — a cloud system has no program of one's own to
 * write, and the program and include writes are on-premise only (spec §2).
 */
export const COMPACT_UPDATE_PARTIAL = {
  onprem: COMPACT_PARTIAL_TYPES,
  cloud: ['CLASS', 'INTERFACE', 'FUNCTION_GROUP', 'FUNCTION_MODULE'],
} as const satisfies Record<ProjectionVariant, readonly PartialType[]>;

/**
 * The rows of spec §3 each compact type writes: every object under its own
 * type, so a denial of `HandlerWrite` `update` for a type closes its partial write
 * too — `PROGRAM` its main source alone (a program's include is `INCLUDE`),
 * `FUNCTION_GROUP` its function includes alone (a module is
 * `FUNCTION_MODULE`). The full `UpdateSourcePart` writes every row; there a
 * denied `Update<Type>` closes the rows it writes (`partialUpdateRows`).
 */
export const COMPACT_PARTIAL_ROWS: {
  readonly [K in PartialType]: readonly WritableRow[];
} = {
  CLASS: [
    'class_main',
    'class_implementations',
    'class_definitions',
    'class_macros',
    'class_testclasses',
  ],
  INTERFACE: ['interface'],
  PROGRAM: ['program'],
  INCLUDE: ['program_include'],
  FUNCTION_GROUP: ['function_include'],
  FUNCTION_MODULE: ['function_module'],
};

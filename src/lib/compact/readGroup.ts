/**
 * HandlerRead (spec §7, §12; T16): the compact read group. One flat schema
 * over the object's type and the part asked — the whole object, a part of
 * it, its outline or chosen elements, its historical versions — named by
 * `object_type` + `object_name`, the holder in `parent_name` (SC2–SC4).
 *
 * What a type serves is one table per variant (`readPartsOn`): the parts of
 * today's reads, the outline and elements of a source object, and the
 * history parts of each version kind (SC5, C4). A deny list or a profile
 * narrows it as a pair of a type and a part (`HandlerRead.TYPE.part`,
 * `servesRead`), and the listed schema holds only the fields an open pair
 * takes (D4): {@link handlerReadDefinitionFor}.
 */
import * as z from 'zod';
import {
  COMPACT_READ,
  type ProjectionVariant,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
  VERSIONED_KINDS,
} from '../adtProjections';
import {
  longRunning,
  pairsPurpose,
  toolDescription,
} from '../description/index';
import { HANDLER_GET_DRAFT_TYPES } from '../draft/draftTypes';
import { listedValues } from '../handlers/listedValues';
import { targetField } from '../sourceParts/schema';
import {
  compactReadOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';
import type { CompactObjectType } from './compactObjectTypes';
import { COMPACT_MAIN_PROGRAMS } from './compactSchemas';
import {
  FIELD_TEXTS,
  OBJECT_TYPE_TEXTS,
  ROUTED_PURPOSE_TEXTS,
} from './fieldTexts';
import {
  COMPACT_ACTION_LOG_MEMBERS,
  COMPACT_FIELDS_MEMBERS,
  COMPACT_FORM_FILE_MEMBERS,
  COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  COMPACT_URL_MEMBERS,
  isEnhancementHost,
} from './readParts';
import {
  ADT_VERSIONS,
  backgroundText,
  fieldPrefix,
  type SharedField,
  type SharedFieldName,
  sharedCount,
  sharedEnum,
  sharedObjects,
  sharedString,
} from './sharedFields';
import { defaultReadPart, isSourceless } from './sourceless';
import {
  COMPACT_PARTIAL_TYPES,
  COMPACT_SOURCE_PART_ADT_TYPES,
  listOf,
  PARTIAL_LISTS,
  PARTIAL_READS,
  readOf,
  UNIT_OF,
} from './sourceParts';

/** The tool's name. */
export const HANDLER_READ = 'HandlerRead';

/**
 * Every part HandlerRead reads, in the enum's order. A package's members are
 * HandlerSearch's `package_tree` (with `flat`), not a part here.
 */
export const READ_PARTS = [
  'source',
  'metadata',
  'urls',
  'fields',
  'layout',
  'schema',
  'size',
  'enhancements',
  'action_log',
  'main_programs',
  'draft',
  'outline',
  'elements',
  'versions',
  'version_source',
  'version_diff',
  'traces',
  'hitlist',
  'statements',
  'db_accesses',
  'object_structure',
] as const;

/** A part of {@link READ_PARTS}. */
export type ReadPart = (typeof READ_PARTS)[number];

/**
 * The parts a type answers, the second axis of a grant: every part but
 * `object_structure`, which names its object by ADT code (`object_adt_type`).
 */
export const READ_TYPE_PARTS: readonly Exclude<ReadPart, 'object_structure'>[] =
  READ_PARTS.filter(
    (part): part is Exclude<ReadPart, 'object_structure'> =>
      part !== 'object_structure',
  );

/** Whether `value` is a part of {@link READ_PARTS}. */
export function isReadPart(value: string): value is ReadPart {
  return READ_PARTS.some((part) => part === value);
}

/** The history parts (SC5): they take no `version`. */
export const HISTORY_PARTS = [
  'versions',
  'version_source',
  'version_diff',
] as const satisfies readonly ReadPart[];

/** The views of a profiler trace, each a part of a RUNTIME_PROFILE named by its id or URI. */
export const TRACE_VIEWS = [
  'hitlist',
  'statements',
  'db_accesses',
] as const satisfies readonly ReadPart[];

/** The parts of a RUNTIME_PROFILE (T20b): the traces recorded, and each view of one. */
export const TRACE_PARTS = [
  'traces',
  ...TRACE_VIEWS,
] as const satisfies readonly ReadPart[];

/** Whether `part` is one of {@link TRACE_PARTS}. */
export function isTracePart(part: string): boolean {
  return TRACE_PARTS.some((each) => each === part);
}

/**
 * The read types §8 drops from HandlerRead: the run results (HandlerTest's)
 * and a class's local includes (CLASS + `include`, D5). They stay compact
 * types: the write group still routes them.
 */
const DROPPED_READ_TYPES: readonly CompactObjectType[] = [
  'UNIT_TEST',
  'CDS_UNIT_TEST',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
];

/**
 * The types HandlerRead gains (SC15, C4; T20b): a transaction code, the two
 * history-only kinds, and the profiler traces (a trace read as an object).
 */
const GAINED_READ_TYPES = [
  'TRANSACTION',
  'TRANSFORMATION',
  'ACCESS_CONTROL',
  'RUNTIME_PROFILE',
] as const satisfies readonly CompactObjectType[];

/** A type HandlerRead reads. */
export type ReadType =
  | Exclude<
      (typeof COMPACT_READ.onprem)[number],
      | 'UNIT_TEST'
      | 'CDS_UNIT_TEST'
      | 'LOCAL_TEST_CLASS'
      | 'LOCAL_TYPES'
      | 'LOCAL_DEFINITIONS'
      | 'LOCAL_MACROS'
    >
  | (typeof GAINED_READ_TYPES)[number];

/** The types of today's read table that stay HandlerRead types. */
type KeptRead = Exclude<ReadType, (typeof GAINED_READ_TYPES)[number]>;

/** Of today's read table `members`, those that stay HandlerRead types. */
function keptReads(members: readonly CompactObjectType[]): KeptRead[] {
  const kept: KeptRead[] = [];
  for (const member of members) {
    switch (member) {
      case 'UNIT_TEST':
      case 'CDS_UNIT_TEST':
      case 'LOCAL_TEST_CLASS':
      case 'LOCAL_TYPES':
      case 'LOCAL_DEFINITIONS':
      case 'LOCAL_MACROS':
      case 'TRANSACTION':
      case 'TRANSFORMATION':
      case 'ACCESS_CONTROL':
      case 'FUNCTION_INCLUDE':
      case 'RUNTIME_PROFILE':
      case 'RUNTIME_DUMP':
        break;
      default:
        kept.push(member);
    }
  }
  return kept;
}

/** HandlerRead's `object_type` on each variant. */
export const READ_TYPES: {
  readonly [V in ProjectionVariant]: readonly ReadType[];
} = {
  onprem: [...keptReads(COMPACT_READ.onprem), ...GAINED_READ_TYPES],
  cloud: [...keptReads(COMPACT_READ.cloud), ...GAINED_READ_TYPES],
};

/** A version kind as the version tools name it (`object_type` of GetObjectVersions). */
export type VersionKind = (typeof VERSIONED_KINDS.onprem)[number];

/** The version kind of `type` (C4): its name lower-cased, an enhancement implementation `enhancement`. */
export function versionKindOf(type: string): string {
  return type === 'ENHANCEMENT_IMPLEMENTATION'
    ? 'enhancement'
    : type.toLowerCase();
}

/** The types whose outline HandlerRead reads (a function module's is its group's). */
const OUTLINE_TYPES: readonly string[] = COMPACT_PARTIAL_TYPES.filter(
  (type) => type !== 'FUNCTION_MODULE',
);

/** Whether `type` is one of `members`. */
function among(type: string, members: readonly string[]): boolean {
  return members.includes(type);
}

/** Whether `type` is read on `variant` by today's read table. */
function isRead(variant: ProjectionVariant, type: string): boolean {
  return (
    among(type, COMPACT_READ[variant]) &&
    !DROPPED_READ_TYPES.some((dropped) => dropped === type)
  );
}

/** Whether `type` answers `part` on `variant`. */
export function servesRead(
  variant: ProjectionVariant,
  type: string,
  part: string,
): boolean {
  const member = asReadType(type);
  if (member === undefined) return false;
  // A trace answers its parts alone, and no other type answers them.
  if (member === 'RUNTIME_PROFILE') return isTracePart(part);
  const read = isRead(variant, member);
  switch (part) {
    case 'source':
      return read && !isSourceless(member);
    case 'metadata':
      return (
        (read && among(type, COMPACT_METADATA_MEMBERS)) ||
        type === 'TRANSACTION'
      );
    case 'urls':
      return read && among(type, COMPACT_URL_MEMBERS);
    case 'fields':
      return read && among(type, COMPACT_FIELDS_MEMBERS);
    case 'layout':
    case 'schema':
      return read && among(type, COMPACT_FORM_FILE_MEMBERS);
    case 'size':
      return read && among(type, COMPACT_SIZE_MEMBERS);
    case 'enhancements':
      return read && isEnhancementHost(member);
    case 'action_log':
      return read && among(type, COMPACT_ACTION_LOG_MEMBERS);
    case 'main_programs':
      return read && among(type, COMPACT_MAIN_PROGRAMS[variant]);
    case 'draft':
      return read && among(type, HANDLER_GET_DRAFT_TYPES[variant]);
    case 'outline':
      return among(type, OUTLINE_TYPES);
    case 'elements':
      return among(type, COMPACT_PARTIAL_TYPES);
    case 'versions':
      return among(versionKindOf(type), VERSIONED_KINDS[variant]);
    case 'version_source':
    case 'version_diff':
      return among(versionKindOf(type), [
        ...VERSION_SOURCE_KINDS[variant],
        ...VERSION_LIST_KINDS[variant],
      ]);
    default:
      return false;
  }
}

/** `type` as a HandlerRead type, where it is one on either variant. */
export function asReadType(type: string): ReadType | undefined {
  return (
    READ_TYPES.onprem.find((each) => each === type) ??
    READ_TYPES.cloud.find((each) => each === type)
  );
}

/** The keys of `record`, typed as its keys. */
function keysOf<K extends string>(record: Readonly<Record<K, unknown>>): K[] {
  const keys: K[] = [];
  for (const key in record) keys.push(key);
  return keys;
}

/** The parts `type` answers on `variant`, in the enum's order. */
export function readPartsOn(
  variant: ProjectionVariant,
  type: string,
): readonly ReadPart[] {
  return READ_TYPE_PARTS.filter((part) => servesRead(variant, type, part));
}

/** Which pairs of a type and a part a field is taken by: the parts, and the types where not all. */
/** The parts and types a field is read for; none listed: every one. */
export interface Takes {
  readonly parts?: readonly ReadPart[];
  readonly types?: readonly string[];
}

/** The parts that read a source or its document in an ADT state (SC5). */
const STATE_PARTS: readonly ReadPart[] = READ_TYPE_PARTS.filter(
  (part) =>
    !HISTORY_PARTS.some((history) => history === part) &&
    !isTracePart(part) &&
    part !== 'enhancements' &&
    part !== 'action_log',
);

const TEXT_TYPES = ['FORM', 'STYLE', 'STANDARD_TEXT', 'LONG_TEXT'] as const;

/** The holders `parent_name` names (SC2, SC3), by type. */
const PARENTED_TYPES = [
  'FUNCTION_MODULE',
  'INCLUDE',
  'MESSAGE_CLASS_MESSAGE',
  'PROGRAM_VARIANT',
] as const;

/** Who takes each field HandlerRead declares: none listed, every pair. */
const TAKES = {
  object_type: {},
  object_name: {},
  part: {},
  parent_name: { types: PARENTED_TYPES },
  include: { parts: ['source', 'size'], types: ['CLASS'] },
  version: { parts: STATE_PARTS },
  detail: {},
  background: {},
  object_adt_type: { parts: ['object_structure'] },
  objects: { parts: ['enhancements'] },
  include_nested: { parts: ['enhancements'] },
  max_includes: { parts: ['enhancements'] },
  detailed: { parts: ['enhancements'] },
  parts: {
    types: [
      'PROGRAM_TEXT_ELEMENTS',
      'FUNCTION_GROUP_TEXT_ELEMENTS',
      'CLASS_TEXT_ELEMENTS',
    ],
  },
  text_object: { types: ['LONG_TEXT'] },
  text_id: { types: TEXT_TYPES },
  text_language: { types: TEXT_TYPES },
  log_object: { types: ['APPLICATION_LOG'] },
  log_subobject: { types: ['APPLICATION_LOG'] },
  log_external_id: { types: ['APPLICATION_LOG'] },
  log_program: { types: ['APPLICATION_LOG'] },
  log_transaction: { types: ['APPLICATION_LOG'] },
  log_user: { types: ['APPLICATION_LOG'] },
  log_date_from: { types: ['APPLICATION_LOG'] },
  log_date_to: { types: ['APPLICATION_LOG'] },
  log_language: { types: ['APPLICATION_LOG'] },
  log_messages: { types: ['APPLICATION_LOG'] },
  variant_language: { types: ['PROGRAM_VARIANT'] },
  variant_values: { types: ['PROGRAM_VARIANT'] },
  response_format: { types: ['SERVICE_BINDING'] },
  start_line: { parts: ['source', 'elements'] },
  end_line: { parts: ['source', 'elements'] },
  outline_view: { parts: ['outline'] },
  element_types: { parts: ['outline'] },
  element_name: { parts: ['outline'] },
  element_parent: { parts: ['outline'] },
  source_of: { parts: ['outline'] },
  limit: { parts: ['outline', ...TRACE_VIEWS] },
  offset: { parts: ['outline', ...TRACE_VIEWS] },
  mode: { parts: TRACE_VIEWS },
  top: { parts: TRACE_VIEWS },
  with_system_events: { parts: TRACE_VIEWS },
  entry_id: { parts: TRACE_VIEWS },
  with_details: { parts: TRACE_VIEWS },
  auto_drill_down_threshold: { parts: TRACE_VIEWS },
  entry_name: { parts: TRACE_VIEWS },
  targets: { parts: ['elements'] },
  read: { parts: ['elements'] },
  unit_name: { parts: ['elements'] },
  occurrence: { parts: ['elements'] },
  program_include: { parts: ['elements'], types: ['PROGRAM', 'INCLUDE'] },
  local_class: { parts: ['elements'], types: ['CLASS'] },
  list: { parts: ['elements'] },
  version_id: { parts: ['version_source'] },
  version_id_from: { parts: ['version_diff'] },
  version_id_to: { parts: ['version_diff'] },
} as const satisfies Readonly<Record<string, Takes>>;

/** A field HandlerRead declares. */
export type ReadField = keyof typeof TAKES;

/** The parts and types each field of HandlerRead is read for (D4: a field none of whose parts and types is open drops). */
export const READ_FIELD_TAKES: Readonly<Record<ReadField, Takes>> = TAKES;

/**
 * What a part requires of the fields it takes (§12.3), the parts HandlerRead
 * reads itself: a field absent or blank is refused `<field> is required for
 * <subject>` — the part for a history part, the type for outline and elements.
 */
export const READ_PART_NEEDS = {
  outline: ['object_name'],
  elements: ['object_name'],
  versions: ['object_name'],
  version_source: ['object_name', 'version_id'],
  version_diff: ['object_name', 'version_id_from', 'version_id_to'],
} as const satisfies Readonly<Partial<Record<ReadPart, readonly ReadField[]>>>;

/** A `version` HandlerRead's enum admits, typed as one: its schema's type is the shared field's, a string. */
export function readVersionOf(
  value: string,
): (typeof ADT_VERSIONS)[number] | undefined {
  return ADT_VERSIONS.find((each) => each === value);
}

/** What outline and elements read where the call gives none: the active version, at terse. */
export const READ_PART_DEFAULTS = {
  outline: { version: 'active', detail: 'terse' },
  elements: { version: 'active', detail: 'terse' },
} as const satisfies Readonly<
  Partial<
    Record<
      ReadPart,
      { readonly version: 'active'; readonly detail: 'terse' | 'full' }
    >
  >
>;

/** What the object parts (source, metadata, …, object_structure) read where the call gives none: the active version. */
export const READ_GET_DEFAULTS = { version: 'active' } as const;

/** What is left of HandlerRead: its pairs of a type and a part, and whether objects named by ADT code are. */
export interface ReadLeft {
  readonly variant: ProjectionVariant;
  readonly types: readonly ReadType[];
  readonly parts: readonly ReadPart[];
  /** The ADT codes `object_structure` takes, where it is open. */
  readonly codes: readonly string[];
  /** Whether a pair is open. */
  allows(type: string, part: string): boolean;
}

/** The open pairs of `left`: each type with each part it answers and the deny list leaves. */
function openPairs(left: ReadLeft): readonly (readonly [string, ReadPart])[] {
  const pairs: (readonly [string, ReadPart])[] = [];
  for (const type of left.types) {
    for (const part of left.parts) {
      if (part === 'object_structure') continue;
      if (servesRead(left.variant, type, part) && left.allows(type, part)) {
        pairs.push([type, part]);
      }
    }
  }
  return pairs;
}

/** The parts of `left` that are open somewhere: a type's, or object_structure by code. */
function openPartsOf(left: ReadLeft): readonly ReadPart[] {
  const pairs = openPairs(left);
  return READ_PARTS.filter((part) =>
    part === 'object_structure'
      ? left.codes.length > 0 && left.parts.includes(part)
      : pairs.some(([, open]) => open === part),
  );
}

/** Whether a field taken by `takes` is open in `left`. */
function isOpen(left: ReadLeft, takes: Takes): boolean {
  const pairs = openPairs(left);
  const byCode =
    takes.parts?.includes('object_structure') === true &&
    openPartsOf(left).includes('object_structure');
  return (
    byCode ||
    pairs.some(
      ([type, part]) =>
        (takes.parts === undefined || takes.parts.includes(part)) &&
        (takes.types === undefined || takes.types.includes(type)),
    )
  );
}

/** The parts of `open` that take a field taken by `takes`. */
function takingParts(open: readonly ReadPart[], takes: Takes): string[] {
  return takes.parts === undefined
    ? [...open]
    : open.filter((part) => takes.parts?.includes(part) === true);
}

/** HandlerRead's `background` (SC8): the shared lead and the read's tail. */
const BACKGROUND_WORDS = backgroundText({ read: [HANDLER_READ] }, [
  HANDLER_READ,
]);

/** The words of a shared field, after the group's own where it has them. */
function sharedWords<K extends SharedFieldName>(
  field: SharedField<K>,
  own: string,
): string {
  const shared = field.textFor([]);
  return own === '' ? shared : `${own} ${shared}`;
}

/**
 * The sentence of each offered type whose read does something its verb does
 * not say (`OBJECT_TYPE_TEXTS`): a service binding answers no source code.
 */
function typeFactsOf(types: readonly string[]): string[] {
  const facts: Readonly<Record<string, string>> =
    OBJECT_TYPE_TEXTS.HandlerGet.facts;
  return types.flatMap((type) => {
    const fact = facts[type];
    return fact === undefined ? [] : [fact];
  });
}

/** The read and list values of the elements types left. */
function elementValues(types: readonly string[]) {
  const kept = COMPACT_PARTIAL_TYPES.filter((type) => types.includes(type));
  const reads = keysOf(PARTIAL_READS).filter(
    (read) => readOf(read, kept) !== '',
  );
  const lists = keysOf(PARTIAL_LISTS).filter(
    (list) => listOf(list, kept) !== '',
  );
  return { kept, reads, lists };
}

/**
 * Every field HandlerRead declares, typed, with its words for what `left`
 * leaves: the definition's schema is these, the listed one picks of them.
 */
export function readFieldsFor(left: ReadLeft) {
  const T = FIELD_TEXTS.HandlerRead;
  const P = FIELD_TEXTS.HandlerGetPartial;
  const G = FIELD_TEXTS.HandlerGet;
  const open = openPartsOf(left);
  const pairs = openPairs(left);
  const types = left.types.filter((type) =>
    pairs.some(([open]) => open === type),
  );
  const prefix = (field: ReadField) =>
    fieldPrefix(open, takingParts(open, TAKES[field]), []);
  const elementTypes = types.filter((type) =>
    pairs.some(([open, part]) => open === type && part === 'elements'),
  );
  const elements = elementValues(elementTypes);
  const hosts = types.filter(
    (type) =>
      pairs.some(([open, part]) => open === type && part === 'enhancements') &&
      isEnhancementHost(type),
  );
  const named = elements.reads.filter(
    (read) => PARTIAL_READS[read].name !== 'none',
  );
  const units = [...new Set(named.map((read) => P.name_units[UNIT_OF[read]]))];
  const objectType = sharedEnum('object_type', types);
  const objectName = sharedString('object_name');
  const parentName = sharedString('parent_name');
  const include = sharedEnum('include');
  const version = sharedEnum('version');
  const detail = sharedEnum('detail');
  const limit = sharedCount('limit');
  const offset = sharedCount('offset');
  const top = sharedCount('top');
  const programInclude = sharedString('program_include');
  const objects = sharedObjects(
    {
      tool: HANDLER_READ,
      shared: {
        object_type: sharedEnum('object_type', hosts),
        object_name: sharedString('object_name'),
      },
      own: {},
    },
    T.objects,
  );
  return {
    object_type: objectType.schema
      .optional()
      .describe([sharedWords(objectType, ''), ...typeFactsOf(types)].join(' ')),
    object_name: objectName.schema
      .optional()
      .describe(sharedWords(objectName, T.object_name)),
    part: z.enum(open).optional().describe(T.part),
    parent_name: parentName.schema
      .optional()
      .describe(sharedWords(parentName, '')),
    include: include.schema
      .optional()
      .describe(sharedWords(include, prefix('include').trim())),
    version: version.schema
      .optional()
      .describe(sharedWords(version, prefix('version').trim())),
    detail: detail.schema.optional().describe(sharedWords(detail, '')),
    background: z.boolean().optional().describe(BACKGROUND_WORDS),
    object_adt_type: listedValues(left.codes)
      .optional()
      .describe(`${prefix('object_adt_type')}${T.object_adt_type}`),
    objects: objects.schema
      .optional()
      .describe(sharedWords(objects, prefix('objects').trim())),
    include_nested: z
      .boolean()
      .optional()
      .describe(`${prefix('include_nested')}${T.include_nested}`),
    max_includes: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(`${prefix('max_includes')}${T.max_includes}`),
    detailed: z
      .boolean()
      .optional()
      .describe(`${prefix('detailed')}${T.detailed}`),
    parts: z
      .array(z.enum(['symbols', 'selections', 'headings']))
      .min(1)
      .optional()
      .describe(
        `${T.parts_lead}: symbols, selections, headings${when(types.includes('CLASS_TEXT_ELEMENTS'), G.text_parts_class)}${G.text_parts_default}${when(types.includes('PROGRAM_TEXT_ELEMENTS'), G.text_parts_language)}`,
      ),
    text_object: z.string().optional().describe(G.text_object),
    text_id: z.string().optional().describe(G.text_id),
    text_language: z.string().optional().describe(G.text_language),
    log_object: z.string().optional().describe(G.log_object),
    log_subobject: z.string().optional().describe(G.log_subobject),
    log_external_id: z.string().optional().describe(G.log_external_id),
    log_program: z.string().optional().describe(G.log_program),
    log_transaction: z.string().optional().describe(G.log_transaction),
    log_user: z.string().optional().describe(G.log_user),
    log_date_from: z.string().optional().describe(G.log_date_from),
    log_date_to: z.string().optional().describe(G.log_date_to),
    log_language: z.string().optional().describe(G.log_language),
    log_messages: z.boolean().optional().describe(G.log_messages),
    variant_language: z.string().optional().describe(G.variant_language),
    variant_values: z.boolean().optional().describe(G.variant_values),
    response_format: z
      .enum(['xml', 'json', 'plain'])
      .optional()
      .describe(G.response_format),
    start_line: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(`${prefix('start_line')}${T.start_line}`),
    end_line: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(`${prefix('end_line')}${T.end_line}`),
    outline_view: z
      .enum(['index', 'kinds', 'parts'])
      .optional()
      .describe(`${prefix('outline_view')}${T.outline_view}`),
    element_types: z
      .array(z.string())
      .optional()
      .describe(`${prefix('element_types')}${T.element_types}`),
    element_name: z
      .string()
      .optional()
      .describe(`${prefix('element_name')}${T.element_name}`),
    element_parent: z
      .string()
      .optional()
      .describe(`${prefix('element_parent')}${T.element_parent}`),
    source_of: z
      .array(z.string())
      .optional()
      .describe(`${prefix('source_of')}${T.source_of}`),
    limit: limit.schema
      .optional()
      .describe(
        sharedWords(
          limit,
          `${prefix('limit')}${pagedWords(open, T.limit_outline, T.limit_trace)}`,
        ),
      ),
    offset: offset.schema
      .optional()
      .describe(
        sharedWords(
          offset,
          `${prefix('offset')}${pagedWords(open, T.offset_outline, T.offset_trace)}`,
        ),
      ),
    mode: z
      .enum(['raw', 'analyze'])
      .optional()
      .describe(`${prefix('mode')}${T.mode}`),
    top: top.schema.optional().describe(sharedWords(top, prefix('top').trim())),
    with_system_events: z
      .boolean()
      .optional()
      .describe(`${prefix('with_system_events')}${T.with_system_events}`),
    entry_id: z
      .number()
      .optional()
      .describe(`${prefix('entry_id')}${T.entry_id}`),
    with_details: z
      .boolean()
      .optional()
      .describe(`${prefix('with_details')}${T.with_details}`),
    auto_drill_down_threshold: z
      .number()
      .optional()
      .describe(
        `${prefix('auto_drill_down_threshold')}${T.auto_drill_down_threshold}`,
      ),
    entry_name: z
      .string()
      .optional()
      .describe(`${prefix('entry_name')}${T.entry_name}`),
    targets: z
      .array(targetField(P))
      .min(1)
      .optional()
      .describe(`${prefix('targets')}${P.targets}`),
    read: z
      .enum(elements.reads)
      .optional()
      .describe(
        `${prefix('read')}${elements.reads.length === 0 ? P.read_none : `${P.read_lead} ${elements.reads.map((read) => `${read} of a ${readOf(read, elements.kept)}`).join('; ')}. ${P.read_lines}`}`,
      ),
    unit_name: z
      .string()
      .optional()
      .describe(
        `${prefix('unit_name')}${named.length === 0 ? T.unit_name_bare : `${T.unit_name_lead} (${units.join(', ')})${T.unit_name_tail}${when(elements.kept.some((type) => type === 'FUNCTION_MODULE') && named.some((read) => PARTIAL_READS[read].name === 'group'), T.unit_name_module)}.`}`,
      ),
    occurrence: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(`${prefix('occurrence')}${P.occurrence}`),
    program_include: programInclude.schema
      .optional()
      .describe(
        sharedWords(
          programInclude,
          `${prefix('program_include')}${T.program_include}`,
        ),
      ),
    local_class: z
      .string()
      .optional()
      .describe(`${prefix('local_class')}${P.local_class}`),
    list: z
      .enum(elements.lists)
      .optional()
      .describe(
        `${prefix('list')}${elements.lists.length === 0 ? P.list_none : `${P.list_lead} ${elements.lists.map((list) => `${list} of a ${listOf(list, elements.kept)}`).join('; ')}.`}`,
      ),
    version_id: z
      .string()
      .optional()
      .describe(`${prefix('version_id')}${T.version_id}`),
    version_id_from: z
      .string()
      .optional()
      .describe(`${prefix('version_id_from')}${T.version_id_from}`),
    version_id_to: z
      .string()
      .optional()
      .describe(`${prefix('version_id_to')}${T.version_id_to}`),
  } as const satisfies { readonly [K in ReadField]: z.ZodType };
}

/**
 * HandlerRead's listed schema for what `left` leaves: only the fields an
 * open pair takes (D4), each text prefixed by the parts that take it where
 * not all do. The rules are the tool's own (`withRulesOf`).
 */
export function handlerReadSchemaFor(left: ReadLeft): z.ZodObject {
  const fields: Readonly<Record<ReadField, z.ZodType>> = readFieldsFor(left);
  const pairs = openPairs(left);
  const types = left.types.filter((type) =>
    pairs.some(([open]) => open === type),
  );
  const hosts = types.filter(
    (type) =>
      pairs.some(([open, part]) => open === type && part === 'enhancements') &&
      isEnhancementHost(type),
  );
  const shape: Record<string, z.ZodType> = {};
  for (const field of keysOf(TAKES)) {
    const takes: Takes = TAKES[field];
    if (field === 'object_type' || field === 'object_name') {
      if (types.length === 0) continue;
    } else if (
      field !== 'part' &&
      field !== 'detail' &&
      field !== 'background'
    ) {
      if (!isOpen(left, takes)) continue;
    }
    if (field === 'objects' && hosts.length === 0) continue;
    shape[field] = fields[field];
  }
  return z.object(shape);
}

/**
 * The words of a paging field with `open`: the outline's index view, a
 * trace view's raw items, or both, each only where its part is open.
 */
function pagedWords(
  open: readonly ReadPart[],
  outline: string,
  trace: string,
): string {
  const outlined = open.includes('outline');
  const traced = TRACE_VIEWS.some((view) => open.includes(view));
  if (outlined && traced) return `${outline} ${trace}`;
  return traced ? trace : outline;
}

/** `words` where `cond`, else nothing. */
function when(cond: boolean, words: string): string {
  return cond ? words : '';
}

/** HandlerRead's description for what `left` leaves. */
export function handlerReadDescription(left: ReadLeft): string {
  return toolDescription(handlerReadDescriptionParts(left));
}

/** The parts of HandlerRead's description for what `left` leaves (`toolDescription`'s input). */
export function handlerReadDescriptionParts(left: ReadLeft) {
  const open = openPartsOf(left);
  const has = (part: ReadPart) => open.includes(part);
  const sourced = open.some(
    (part) =>
      part !== 'object_structure' &&
      part !== 'outline' &&
      part !== 'elements' &&
      !HISTORY_PARTS.some((history) => history === part) &&
      !isTracePart(part),
  );
  return {
    tag: 'read-only' as const,
    purpose: pairsPurpose([
      ...(sourced ? [ROUTED_PURPOSE_TEXTS.HandlerGet] : []),
      ...(has('enhancements') ? [ROUTED_PURPOSE_TEXTS.HandlerGetBindings] : []),
      ...(has('draft') ? [ROUTED_PURPOSE_TEXTS.HandlerGetDraft] : []),
      ...(has('outline') || has('elements')
        ? [ROUTED_PURPOSE_TEXTS.HandlerReadOutline]
        : []),
      ...(has('versions') || has('version_source') || has('version_diff')
        ? [ROUTED_PURPOSE_TEXTS.HandlerReadVersions]
        : []),
      ...(has('object_structure')
        ? [ROUTED_PURPOSE_TEXTS.HandlerGetStructure]
        : []),
      ...(has('traces') ? [ROUTED_PURPOSE_TEXTS.HandlerReadTraces] : []),
      ...(TRACE_VIEWS.some(has)
        ? [ROUTED_PURPOSE_TEXTS.HandlerReadTraceView]
        : []),
    ]),
    notes: [longRunning],
  };
}

/** Everything HandlerRead serves on `variant`, every code `object_structure` takes. */
export function fullReadLeft(
  variant: ProjectionVariant,
  codes: readonly string[],
): ReadLeft {
  return {
    variant,
    types: READ_TYPES[variant],
    parts: READ_PARTS,
    codes,
    allows: () => true,
  };
}

/** The open parts of `left`, as the listed `part` enum holds them. */
export function readPartsOf(left: ReadLeft): readonly ReadPart[] {
  return openPartsOf(left);
}

/** The types of `left` that have an open part. */
export function readTypesOf(left: ReadLeft): readonly ReadType[] {
  const pairs = openPairs(left);
  return left.types.filter((type) => pairs.some(([open]) => open === type));
}

/** HandlerRead's description, listed schema (no rules) and answer for what `left` leaves. */
export function handlerReadDefinitionFor(left: ReadLeft) {
  const pairs = openPairs(left);
  const typesOf = (part: ReadPart) =>
    left.types.filter((type) =>
      pairs.some(([open, at]) => open === type && at === part),
    );
  const read = readTypesOf(left).filter((type) =>
    pairs.some(
      ([open, part]) =>
        open === type &&
        part !== 'outline' &&
        part !== 'elements' &&
        !HISTORY_PARTS.some((history) => history === part) &&
        !isTracePart(part),
    ),
  );
  const partial = COMPACT_PARTIAL_TYPES.filter((type) =>
    pairs.some(
      ([open, part]) =>
        open === type && (part === 'outline' || part === 'elements'),
    ),
  );
  // A trace's answers have no structured form, as a history part's.
  const history = pairs.some(
    ([, part]) =>
      HISTORY_PARTS.some((each) => each === part) || isTracePart(part),
  );
  const open = openPartsOf(left);
  return {
    description: handlerReadDescription(left),
    inputSchema: handlerReadSchemaFor(left),
    ...outputSchemaField(
      compactReadOutputSchema(
        read,
        typesOf('main_programs'),
        typesOf('draft'),
        open.includes('object_structure') ? left.codes : [],
        partial.map((type) => COMPACT_SOURCE_PART_ADT_TYPES[type]),
        history,
      ),
    ),
    members: [...readTypesOf(left), ...open],
  };
}

/**
 * The part a read of `type` takes when the call names none: the object
 * itself — its source, or its metadata where it has no source — for a
 * kind read through its history alone, its versions, and for a trace the
 * traces recorded.
 */
export function readDefaultPart(type: string): ReadPart {
  if (type === 'RUNTIME_PROFILE') return 'traces';
  return type === 'TRANSFORMATION' || type === 'ACCESS_CONTROL'
    ? 'versions'
    : defaultReadPart(asReadType(type));
}

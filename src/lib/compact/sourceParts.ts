import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { ProjectionVariant } from '../adtProjections';
import {
  purpose,
  sourcePartUpdate,
  toolDescription,
  underLock,
} from '../description';
import { nonBlankText, requiredText } from '../handlers/argumentRules';
import { OUTLINE_VIEW_SHAPE } from '../sourceParts/outlineViews';
import {
  editField,
  SOURCE_PART_SHAPE,
  targetField,
} from '../sourceParts/schema';
import type { WritableRow } from '../sourceParts/writableIncludes';
import {
  compactPartialOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';
import type { CompactObjectType } from './compactObjectTypes';
import {
  FIELD_TEXTS,
  objectTypeText,
  ROUTED_PURPOSE_TEXTS,
} from './fieldTexts';
import { when } from './memberTexts';
import { PART_DETAIL_FIELD, VERSION_FIELD } from './ownFields';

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
 * The units `HandlerGetPartial` reads by name (`read`, the granular reads):
 * the server builds the address. Each is of the types named, with `name`
 * the unit's (`required`), none (`none`: the object is the unit), or the
 * module's on a function group (`group`).
 */
export const PARTIAL_READS = {
  CLASS_DEFINITION: { types: ['CLASS'], name: 'none' },
  METHOD_DEFINITION: { types: ['CLASS'], name: 'required' },
  METHOD_BODY: { types: ['CLASS'], name: 'required' },
  MAIN_PROGRAM: { types: ['PROGRAM'], name: 'none' },
  EVENT_BODY: { types: ['PROGRAM'], name: 'required' },
  FORM_BODY: { types: ['PROGRAM'], name: 'required' },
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

/** The units `HandlerGetPartial` lists (`list`): names with their include and lines. */
export const PARTIAL_LISTS = {
  METHODS: 'CLASS',
  EVENTS: 'PROGRAM',
  FORMS: 'PROGRAM',
} as const satisfies Record<string, (typeof COMPACT_PARTIAL_TYPES)[number]>;
export type PartialList = keyof typeof PARTIAL_LISTS;

/** The reads that take no range: a declaration is read whole. */
export const WHOLE_READS: readonly PartialRead[] = [
  'METHOD_DEFINITION',
  'FUNCTION_MODULE_SIGNATURE',
];

function keysOf<K extends string>(record: Readonly<Record<K, unknown>>): K[] {
  const keys: K[] = [];
  for (const key in record) keys.push(key);
  return keys;
}

const partialOutlineFields = {
  element_types: OUTLINE_VIEW_SHAPE.element_types.describe(
    FIELD_TEXTS.HandlerGetPartial.element_types,
  ),
  element_name: OUTLINE_VIEW_SHAPE.element_name.describe(
    FIELD_TEXTS.HandlerGetPartial.element_name,
  ),
  parent: OUTLINE_VIEW_SHAPE.parent.describe(
    FIELD_TEXTS.HandlerGetPartial.parent,
  ),
  source_of: z
    .array(z.string())
    .optional()
    .describe(FIELD_TEXTS.HandlerGetPartial.source_of),
  view: z
    .enum(['index', 'kinds', 'parts'])
    .optional()
    .describe(FIELD_TEXTS.HandlerGetPartial.view),
  limit: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(FIELD_TEXTS.HandlerGetPartial.limit),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(FIELD_TEXTS.HandlerGetPartial.offset),
};

type PartialOutlineFields = z.output<z.ZodObject<typeof partialOutlineFields>>;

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

/** What a read is of, in words: its types, a function group's module named. */
export function readOf(read: PartialRead, kept: readonly string[]): string {
  const types = PARTIAL_READS[read].types.filter((type) => kept.includes(type));
  const T = FIELD_TEXTS.HandlerGetPartial;
  return types
    .map((type) =>
      type !== 'FUNCTION_GROUP'
        ? type
        : types.some((other) => other === 'FUNCTION_MODULE')
          ? T.read_of_group
          : `${type} ${T.read_group}`,
    )
    .join(' or ');
}

/**
 * The granular fields of `HandlerGetPartial` for the types `kept`: a unit by
 * name (`read`), or a list of unit names (`list`), each offering only the
 * values of a kept type and naming only kept types (where none is left, its
 * enum is empty and its words say so).
 */
function granularFields(kept: readonly string[]) {
  const reads = keysOf(PARTIAL_READS).filter(
    (read) => readOf(read, kept) !== '',
  );
  const lists = keysOf(PARTIAL_LISTS).filter((list) =>
    kept.includes(PARTIAL_LISTS[list]),
  );
  const named = reads.filter((read) => PARTIAL_READS[read].name !== 'none');
  const T = FIELD_TEXTS.HandlerGetPartial;
  const units = [...new Set(named.map((read) => T.name_units[UNIT_OF[read]]))];
  return {
    read: z
      .enum(reads)
      .optional()
      .describe(
        reads.length === 0
          ? T.read_none
          : `${T.read_lead} ${reads.map((read) => `${read} of a ${readOf(read, kept)}`).join('; ')}. ${T.read_lines}`,
      ),
    name: nonBlankText('name must not be blank').describe(
      named.length === 0
        ? `${T.name_lead}${T.name_tail}.`
        : `${T.name_lead} (${units.join(', ')})${T.name_tail}${when(kept.includes('FUNCTION_MODULE') && named.some((read) => PARTIAL_READS[read].name === 'group'), T.name_module)}.`,
    ),
    occurrence: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(FIELD_TEXTS.HandlerGetPartial.occurrence),
    include: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerGetPartial.include),
    local_class: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerGetPartial.local_class),
    list: z
      .enum(lists)
      .optional()
      .describe(
        lists.length === 0
          ? T.list_none
          : `${T.list_lead} ${lists.map((list) => `${list} of a ${PARTIAL_LISTS[list]}`).join('; ')}.`,
      ),
  };
}

/** What a call of `HandlerGetPartial` with `read` or `list` must not combine, in words; nothing when it combines nothing it must not. */
function granularRefusals(args: {
  object_type: string;
  object_name: string;
  read?: PartialRead | undefined;
  list?: PartialList | undefined;
  name?: string | undefined;
  occurrence?: number | undefined;
  include?: string | undefined;
  local_class?: string | undefined;
  start_line?: number | undefined;
  end_line?: number | undefined;
}): [string, string][] {
  const refusals: [string, string][] = [];
  const { read, list } = args;
  if (read !== undefined && list !== undefined)
    refusals.push(['read and list cannot be used together', 'read']);
  if (list !== undefined) {
    if (args.object_type !== PARTIAL_LISTS[list])
      refusals.push([
        `list ${list} is of a ${PARTIAL_LISTS[list]}`,
        'object_type',
      ]);
    if (
      args.name !== undefined ||
      args.occurrence !== undefined ||
      args.include !== undefined ||
      args.local_class !== undefined ||
      args.start_line !== undefined ||
      args.end_line !== undefined
    )
      refusals.push([
        'list takes no name, occurrence, include, local_class or line range',
        'list',
      ]);
  }
  if (read !== undefined) {
    const row = PARTIAL_READS[read];
    const types: readonly string[] = row.types;
    if (!types.includes(args.object_type))
      refusals.push([
        `read ${read} is of a ${types.join(' or a ')}`,
        'object_type',
      ]);
    const named =
      row.name === 'required' ||
      (row.name === 'group' && args.object_type === 'FUNCTION_GROUP');
    // A function module read by itself is named by object_name; the same
    // name given again as name is the natural call (measured: models send
    // it), so it is taken — another name is refused.
    const moduleNamedTwice =
      row.name === 'group' &&
      args.object_type === 'FUNCTION_MODULE' &&
      args.name !== undefined &&
      args.name.trim().toUpperCase() === args.object_name.trim().toUpperCase();
    if (named && args.name === undefined)
      refusals.push([`read ${read} needs name`, 'name']);
    if (!named && args.name !== undefined && !moduleNamedTwice)
      refusals.push([
        row.name === 'group' && args.object_type === 'FUNCTION_MODULE'
          ? `read ${read} of a FUNCTION_MODULE reads object_name; name, when given, must be the same module`
          : `read ${read} takes no name`,
        'name',
      ]);
    if (args.occurrence !== undefined && read !== 'EVENT_BODY')
      refusals.push(['occurrence applies to read EVENT_BODY', 'occurrence']);
    if (args.include !== undefined && read !== 'EVENT_BODY')
      refusals.push(['include applies to read EVENT_BODY', 'include']);
    if (
      args.local_class !== undefined &&
      read !== 'METHOD_DEFINITION' &&
      read !== 'METHOD_BODY'
    )
      refusals.push([
        'local_class applies to read METHOD_DEFINITION and METHOD_BODY',
        'local_class',
      ]);
    if (
      WHOLE_READS.includes(read) &&
      (args.start_line !== undefined || args.end_line !== undefined)
    )
      refusals.push([`read ${read} takes no line range`, 'start_line']);
  }
  if (
    read === undefined &&
    (args.name !== undefined ||
      args.occurrence !== undefined ||
      args.include !== undefined ||
      args.local_class !== undefined)
  )
    refusals.push([
      'name, occurrence, include and local_class apply to read',
      'name',
    ]);
  return refusals;
}

export function handlerGetPartialDefinitionFor(
  values: readonly string[] = COMPACT_PARTIAL_TYPES,
) {
  const inputSchema = z
    .object({
      object_type: z
        .enum(COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)))
        .describe(
          objectTypeText(
            'HandlerGetPartial',
            COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)),
          ),
        ),
      object_name: requiredText('object_name is required').describe(
        FIELD_TEXTS.HandlerGetPartial.object_name,
      ),
      function_group_name: nonBlankText(
        'function_group_name must not be blank',
      ).describe(FIELD_TEXTS.HandlerGetPartial.function_group_name),
      version: VERSION_FIELD,
      targets: z
        .array(targetField(FIELD_TEXTS.HandlerGetPartial))
        .min(1)
        .optional()
        .describe(FIELD_TEXTS.HandlerGetPartial.targets),
      start_line: SOURCE_PART_SHAPE.start_line.describe(
        FIELD_TEXTS.HandlerGetPartial.start_line,
      ),
      end_line: SOURCE_PART_SHAPE.end_line.describe(
        FIELD_TEXTS.HandlerGetPartial.end_line,
      ),
      detail: PART_DETAIL_FIELD,
      ...partialOutlineFields,
      ...granularFields(
        COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)),
      ),
    })
    .superRefine((args, ctx) => {
      const refuse = (message: string, field: string) =>
        ctx.addIssue({ code: 'custom', message, path: [field] });
      const { read, list } = args;
      for (const [message, field] of granularRefusals(args))
        refuse(message, field);
      if (read !== undefined || list !== undefined) {
        if (
          args.targets !== undefined ||
          args.view !== undefined ||
          hasFilters(args) ||
          args.source_of !== undefined ||
          args.limit !== undefined ||
          args.offset !== undefined
        )
          refuse(
            'read and list take no targets, view, filters or pagination',
            read === undefined ? 'list' : 'read',
          );
        return;
      }
      if (args.targets !== undefined) {
        if (
          args.view !== undefined ||
          hasFilters(args) ||
          args.source_of !== undefined ||
          args.limit !== undefined ||
          args.offset !== undefined
        ) {
          refuse('outline arguments cannot be used with targets', 'targets');
        }
        if (
          (args.start_line !== undefined || args.end_line !== undefined) &&
          args.targets.length !== 1
        ) {
          refuse('a line range requires exactly one target', 'targets');
        }
        return;
      }
      if (args.object_type === 'FUNCTION_MODULE') {
        refuse(
          'for a function module outline, browse its function group',
          'object_type',
        );
      }
      if (args.start_line !== undefined || args.end_line !== undefined) {
        refuse('a line range requires a target', 'targets');
      }
      const view = partialOutlineViewOf(args);
      if (view === 'kinds' && hasFilters(args)) {
        refuse('filters apply to the index or parts view', 'view');
      }
      if (args.source_of !== undefined && view !== 'parts') {
        refuse('source_of applies to the parts view', 'view');
      }
      if (
        (args.limit !== undefined || args.offset !== undefined) &&
        view !== 'index'
      ) {
        refuse('pagination applies to the index view', 'view');
      }
      if (args.offset !== undefined && args.limit === undefined) {
        refuse('offset requires limit', 'limit');
      }
    });
  return {
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(ROUTED_PURPOSE_TEXTS.HandlerGetPartial),
    }),
    inputSchema,
    ...outputSchemaField(
      compactPartialOutputSchema(
        COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)).map(
          (type) => COMPACT_SOURCE_PART_ADT_TYPES[type],
        ),
      ),
    ),
  };
}

type PartialType = (typeof COMPACT_PARTIAL_TYPES)[number];

/**
 * The types `HandlerUpdatePartial` writes in parts, per variant: on the cloud
 * no program and no include — a cloud system has no program of one's own to
 * write, and the program and include writes are on-premise only (spec §2).
 */
export const COMPACT_UPDATE_PARTIAL = {
  onprem: COMPACT_PARTIAL_TYPES,
  cloud: ['CLASS', 'INTERFACE', 'FUNCTION_GROUP', 'FUNCTION_MODULE'],
} as const satisfies Record<ProjectionVariant, readonly PartialType[]>;

/**
 * The rows of spec §3 each compact type writes: every object under its own
 * type, so a denial of `HandlerUpdate` for a type closes its partial write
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

/**
 * `HandlerUpdatePartial`'s definition for `values` (spec §8): the object as
 * the part was read, the include and `source_hash` the read gave, the base
 * version, the edits, the handle of the lock the caller holds, the transport
 * request; no activation.
 */
export function handlerUpdatePartialDefinitionFor(
  values: readonly string[] = COMPACT_PARTIAL_TYPES,
) {
  const members = COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type));
  const inputSchema = z.object({
    object_type: z
      .enum(members)
      .describe(
        `${objectTypeText('HandlerUpdatePartial', members)} As the part was read.`,
      ),
    object_name: requiredText('object_name is required').describe(
      FIELD_TEXTS.HandlerUpdatePartial.object_name,
    ),
    function_group_name: nonBlankText(
      'function_group_name must not be blank',
    ).describe(FIELD_TEXTS.HandlerUpdatePartial.function_group_name),
    include: z.string().describe(FIELD_TEXTS.HandlerUpdatePartial.include),
    source_hash: z
      .string()
      .describe(FIELD_TEXTS.HandlerUpdatePartial.source_hash),
    version: z
      .enum(['active', 'inactive'])
      .default('active')
      .optional()
      .describe(FIELD_TEXTS.HandlerUpdatePartial.version),
    edits: z
      .array(editField(FIELD_TEXTS.HandlerUpdatePartial))
      .describe(FIELD_TEXTS.HandlerUpdatePartial.edits),
    lock_handle: requiredText(
      'lock_handle is required: lock the object first and pass the handle the lock gave.',
    ).describe(FIELD_TEXTS.HandlerUpdatePartial.lock_handle),
    transport_request: z
      .string()
      .optional()
      .describe(FIELD_TEXTS.HandlerUpdatePartial.transport_request),
  });
  return {
    description: toolDescription({
      purpose: purpose(ROUTED_PURPOSE_TEXTS.HandlerUpdatePartial),
      notes: [sourcePartUpdate, underLock],
    }),
    inputSchema,
    members,
  };
}

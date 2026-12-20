import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { ProjectionVariant } from '../adtProjections';
import {
  pairsPurpose,
  sourcePartUpdate,
  toolDescription,
  underLock,
} from '../description';
import { nonBlankText, requiredText } from '../handlers/argumentRules';
import { ELEMENT_TYPES } from '../sourceParts/elementTypes';
import { OUTLINE_VIEW_SHAPE } from '../sourceParts/outlineViews';
import {
  editField,
  PART_DETAIL_SHAPE,
  SOURCE_PART_SHAPE,
} from '../sourceParts/schema';
import type { WritableRow } from '../sourceParts/writableIncludes';
import {
  compactPartialOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';
import type { CompactObjectType } from './compactObjectTypes';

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

/** The units `HandlerGetPartial` lists (`list`): names with their include and lines. */
export const PARTIAL_LISTS = {
  METHODS: 'CLASS',
  EVENTS: 'PROGRAM',
  FORMS: 'PROGRAM',
} as const satisfies Record<string, (typeof COMPACT_PARTIAL_TYPES)[number]>;
export type PartialList = keyof typeof PARTIAL_LISTS;

/** The reads that take no range: a declaration is read whole. */
const WHOLE_READS: readonly PartialRead[] = [
  'METHOD_DEFINITION',
  'FUNCTION_MODULE_SIGNATURE',
];

function keysOf<K extends string>(record: Readonly<Record<K, unknown>>): K[] {
  const keys: K[] = [];
  for (const key in record) keys.push(key);
  return keys;
}

/** Each type's reads as action and object pairs (owner): its outline, then its elements. */
const PARTIAL_PAIRS: {
  readonly [K in (typeof COMPACT_PARTIAL_TYPES)[number]]: readonly string[];
} = {
  CLASS: [
    'reads the structure of a class: its interfaces, attributes, methods, events, types, macros and local classes',
    'reads chosen methods and other elements of a class',
    'lists the methods of a class and reads its definition or one method by name',
  ],
  INTERFACE: [
    'reads the structure of an interface: its types, attributes, methods and events',
    'reads chosen elements of an interface',
  ],
  PROGRAM: [
    'reads the structure of a program: its includes, data, types, forms, events, local classes, macros and screens',
    'reads chosen forms and other elements of a program',
    'lists the events or forms of a program and reads its main source or one event or form by name',
  ],
  INCLUDE: [
    'reads the structure of the program or function group an include belongs to',
    'reads chosen elements of an include',
  ],
  FUNCTION_GROUP: [
    'reads the structure of a function group: its function modules, includes, data, forms, dialog modules and screens',
    'reads chosen elements of a function group',
  ],
  FUNCTION_MODULE: [
    'reads the source code of a function module or a chosen range of it',
    'reads the parameters of a function module',
  ],
};

const partialOutlineFields = {
  element_types: OUTLINE_VIEW_SHAPE.element_types.describe(
    'Index or parts view: keep these ADT element types.',
  ),
  element_name: OUTLINE_VIEW_SHAPE.element_name.describe(
    'Index or parts view: exact element name or a * mask, case ignored.',
  ),
  parent: OUTLINE_VIEW_SHAPE.parent.describe(
    'Index or parts view: keep children of this enclosing element name, case ignored.',
  ),
  source_of: OUTLINE_VIEW_SHAPE.source_of,
  view: z
    .enum(['index', 'kinds', 'parts'])
    .optional()
    .describe(
      'Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.',
    ),
  limit: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Maximum number of elements in an index page.'),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(
      'Zero-based index offset. Requires limit. Use next_offset from the previous page with the same filters.',
    ),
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
function readOf(read: PartialRead, kept: readonly string[]): string {
  const types = PARTIAL_READS[read].types.filter((type) => kept.includes(type));
  return types
    .map((type) =>
      type === 'FUNCTION_GROUP' ? `${type} with name the module` : type,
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
  return {
    read: z
      .enum(reads)
      .optional()
      .describe(
        reads.length === 0
          ? 'One unit by name; the types served have none.'
          : `One unit by name instead of targets: ${reads.map((read) => `${read} of a ${readOf(read, kept)}`).join('; ')}. With it start_line and end_line are include lines, as list gives them.`,
      ),
    name: nonBlankText('name must not be blank').describe(
      named.length === 0
        ? "With read: the unit's name."
        : `With read ${named.join(', ')}: the unit's name${kept.includes('FUNCTION_MODULE') && named.some((read) => PARTIAL_READS[read].name === 'group') ? ' (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here)' : ''}.`,
    ),
    occurrence: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'With an event read: which block of a repeated event name in its include, from 1, as list gives it.',
      ),
    include: z
      .string()
      .optional()
      .describe(
        'With an event read: the include list names the event under, for a name found in several includes.',
      ),
    local_class: z
      .string()
      .optional()
      .describe(
        "With a method read: the local or test class the method belongs to, as list names it; omit for the class's own methods.",
      ),
    list: z
      .enum(lists)
      .optional()
      .describe(
        lists.length === 0
          ? 'Unit names; the types served have none.'
          : `Unit names with their include and first and last line: ${lists.map((list) => `${list} of a ${PARTIAL_LISTS[list]}`).join('; ')}.`,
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
          'ABAP object type. For a function module outline, browse its function group.',
        ),
      object_name: requiredText('object_name is required').describe(
        'ABAP object name.',
      ),
      function_group_name: nonBlankText(
        'function_group_name must not be blank',
      ).describe(
        'Enclosing function group of a function module; without it, the group the repository search names.',
      ),
      version: SOURCE_PART_SHAPE.version,
      targets: SOURCE_PART_SHAPE.targets
        .min(1)
        .optional()
        .describe(
          `Element addresses, each the element's type and name (a form ${ELEMENT_TYPES.programForm}, a method ${ELEMENT_TYPES.classMethod}, a function module FUGR/FF, …), or outline refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.`,
        ),
      start_line: SOURCE_PART_SHAPE.start_line.describe(
        "First line to read: with targets counted from the element (1 its first line); with read the include line, as list and the answer's first_line give it.",
      ),
      end_line: SOURCE_PART_SHAPE.end_line.describe(
        'Inclusive last line to read, in the numbering start_line uses.',
      ),
      detail: PART_DETAIL_SHAPE.detail,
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
      purpose: pairsPurpose(
        COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)).flatMap(
          (type) => PARTIAL_PAIRS[type],
        ),
      ),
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
 * Each type's write as its action and object pair, naming the object whose
 * lock the write runs under (spec §3, §8): a class's local includes under the
 * class's lock; a function group's include under its own, locked as
 * `FUNCTION_INCLUDE`; every other object under itself. Each object is written
 * under its own compact type: a program's include as `INCLUDE`, a function
 * module as `FUNCTION_MODULE` (`COMPACT_PARTIAL_ROWS`).
 */
const UPDATE_PARTIAL_PAIRS: { readonly [K in PartialType]: string } = {
  CLASS:
    'updates part of a class or of its local includes under the lock of the class',
  INTERFACE: 'updates part of an interface under the lock of the interface',
  PROGRAM: 'updates part of the main source of a program under its lock',
  INCLUDE: 'updates part of an include under the lock of the include',
  FUNCTION_GROUP:
    'updates part of an include of a function group under the lock of that include, locked as FUNCTION_INCLUDE',
  FUNCTION_MODULE:
    'updates part of a function module under the lock of the function module',
};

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
      .describe('ABAP object type, as the part was read.'),
    object_name: requiredText('object_name is required').describe(
      'ABAP object name, as the part was read.',
    ),
    function_group_name: nonBlankText(
      'function_group_name must not be blank',
    ).describe(
      'Enclosing function group of a function module; without it, the group the repository search names.',
    ),
    include: z
      .string()
      .describe(
        "The include HandlerGetPartial gave the part in (its include): of a class its main source or a local include; of an interface, a program or a function module its own source; of an include the include; of a function group one of its includes. A program's include and a function module are written under their own type.",
      ),
    source_hash: z
      .string()
      .describe(
        'The source_hash of the version the diff rests on: as HandlerGetPartial gave it, or as this tool gave it after a change not yet activated.',
      ),
    version: z
      .enum(['active', 'inactive'])
      .default('active')
      .optional()
      .describe(
        "The version the diff rests on: active (default), or inactive for one's own unactivated change.",
      ),
    edits: z
      .array(editField())
      .describe('The edits to apply, at least one, each to its own place.'),
    lock_handle: requiredText(
      'lock_handle is required: lock the object first and pass the handle the lock gave.',
    ).describe(
      "The handle of the lock held on the include's object: the class for any of its includes; the program, interface, include or function module for its own source; for an include of a function group the include, locked as FUNCTION_INCLUDE with its function_group_name.",
    ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
  });
  return {
    description: toolDescription({
      purpose: pairsPurpose(
        members.map((type) => UPDATE_PARTIAL_PAIRS[type]),
        ', by a unified diff of the part or of its include.',
      ),
      notes: [sourcePartUpdate, underLock],
    }),
    inputSchema,
    members,
  };
}

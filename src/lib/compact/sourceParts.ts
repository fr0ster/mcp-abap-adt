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
import { OUTLINE_VIEW_SHAPE } from '../sourceParts/outlineViews';
import { editField, SOURCE_PART_SHAPE } from '../sourceParts/schema';
import type { WritableRow } from '../sourceParts/writableIncludes';
import { compactPartialOutputSchema } from '../structuredAnswers/compact';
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

/** Each type's reads as action and object pairs (owner): its outline, then its elements. */
const PARTIAL_PAIRS: {
  readonly [K in (typeof COMPACT_PARTIAL_TYPES)[number]]: readonly string[];
} = {
  CLASS: [
    'reads the structure of a class: its interfaces, attributes, methods, events, types, macros and local classes',
    'reads chosen methods and other elements of a class',
  ],
  INTERFACE: [
    'reads the structure of an interface: its types, attributes, methods and events',
    'reads chosen elements of an interface',
  ],
  PROGRAM: [
    'reads the structure of a program: its includes, data, types, forms, events, local classes, macros and screens',
    'reads chosen forms and other elements of a program',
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
      ).describe('Enclosing function group. Required for a function module.'),
      version: SOURCE_PART_SHAPE.version,
      targets: SOURCE_PART_SHAPE.targets
        .min(1)
        .optional()
        .describe(
          'Outline addresses or refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.',
        ),
      start_line: SOURCE_PART_SHAPE.start_line,
      end_line: SOURCE_PART_SHAPE.end_line,
      ...partialOutlineFields,
    })
    .superRefine((args, ctx) => {
      const refuse = (message: string, field: string) =>
        ctx.addIssue({ code: 'custom', message, path: [field] });
      if (args.targets !== undefined) {
        if (
          args.view !== undefined ||
          hasFilters(args) ||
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
        if (
          args.object_type === 'FUNCTION_MODULE' &&
          args.function_group_name === undefined
        ) {
          refuse(
            'function_group_name is required for a function module',
            'function_group_name',
          );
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
    outputSchema: compactPartialOutputSchema(
      COMPACT_PARTIAL_TYPES.filter((type) => values.includes(type)).map(
        (type) => COMPACT_SOURCE_PART_ADT_TYPES[type],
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
  const inputSchema = z
    .object({
      object_type: z
        .enum(members)
        .describe('ABAP object type, as the part was read.'),
      object_name: requiredText('object_name is required').describe(
        'ABAP object name, as the part was read.',
      ),
      function_group_name: nonBlankText(
        'function_group_name must not be blank',
      ).describe('Enclosing function group. Required for a function module.'),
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
    })
    .superRefine((args, ctx) => {
      if (
        args.object_type === 'FUNCTION_MODULE' &&
        args.function_group_name === undefined
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'function_group_name is required for a function module',
          path: ['function_group_name'],
        });
      }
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

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { pairsPurpose, toolDescription } from '../description';
import { nonBlankText, requiredText } from '../handlers/argumentRules';
import { OUTLINE_VIEW_SHAPE } from '../sourceParts/outlineViews';
import { SOURCE_PART_SHAPE } from '../sourceParts/schema';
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
          'Selected elements by address or ref from the outline. Copy refs verbatim. Omit targets to browse the outline. With targets, omit view, filters, limit and offset.',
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
  };
}

/**
 * `HandlerSearch` (compact regroup, spec §7): the system-wide searches and
 * the repository reads in one compact tool, chosen by `action` — today's
 * `HandlerSystem` reads (its ATC run goes to `HandlerTest`), today's
 * `HandlerRepository` reads (its transaction goes to the read group), and
 * `browse`, the virtual folders.
 *
 * Each action calls exactly one full tool's entry (the handler,
 * `compact-readonly-entries`), so that tool's own schema checks what the
 * action hands it ({@link searchTargetRule}): a refusal is made before
 * anything is sent. The listed schema is the group's contract (spec §12,
 * {@link SEARCH_CONTRACT}): flat, one name per meaning, each field scoped
 * by the actions that take it. The compact names map to the full tool's
 * at the call ({@link searchTargetArgs}): `query` is search_object's mask,
 * `max_results` its count, `parent_type` / `parent_name` where-used's
 * holder (SC2, SC3), `object_type` / `object_name` the object whose list
 * object_list reads, and `objects[]` items `{object_type, object_name}`
 * (SC9).
 */
import * as z from 'zod';
import { type ProjectionVariant, TYPE_NAMES } from '../adtProjections';
import { notATableType, tableTypeOf } from '../adtTypeCode';
import {
  codedPairsPurpose,
  type DescriptionParts,
  longRunning,
  searchSourceCost,
  toolDescription,
} from '../description/index';
import { routedListing } from '../detail/toolListing';
import { stated, withInCallSchema } from '../handlers/argumentRules';
import type { ToolArgs, ToolDefinition } from '../handlers/interfaces';
import { READ_DEFINITIONS } from '../handlers/readDefinitions';
import { ANSWER_LEVELS } from '../search-source/answerLevel';
import {
  SCAN_CODES,
  SCAN_MAIN_TYPES_OF_ONE,
  SCAN_OBJECT_TYPES,
} from '../search-source/packageEnumerator';
import {
  compactSearchOutputSchema,
  outputSchemaField,
} from '../structuredAnswers/compact';
import { byVariant } from '../variantDefinition';
import { FACTS } from './actionFacts';
import {
  contractSchema,
  groupContract,
  type OwnArgs,
  type SharedArgs,
} from './contract';
import { FIELD_TEXTS } from './fieldTexts';
import {
  type ObjectItemArgs,
  PARENT_TYPES,
  sharedBackground,
  sharedCount,
  sharedEnum,
  sharedObjects,
  sharedString,
} from './sharedFields';

export const HANDLER_SEARCH = 'HandlerSearch';

/** `HandlerSearch`'s actions, in the order of the action facts. */
export const SEARCH_ACTIONS = [
  'search_source',
  'search_object',
  'where_used',
  'package_tree',
  'transports',
  'keyword_documentation',
  'inactive_objects',
  'adt_types',
  'describe',
  'structures',
  'type_info',
  'object_list',
  'browse',
] as const;

/** One of {@link SEARCH_ACTIONS}. */
export type SearchAction = (typeof SEARCH_ACTIONS)[number];

/** Whether `value` is one of {@link SEARCH_ACTIONS}. */
export function isSearchAction(value: string): value is SearchAction {
  return SEARCH_ACTIONS.some((action) => action === value);
}

/** The full tool each action calls, by its read definition. */
export const SEARCH_ACTION_TOOLS = {
  search_source: 'SearchSource',
  search_object: 'SearchObject',
  where_used: 'GetWhereUsed',
  package_tree: 'GetPackageTree',
  transports: 'ListTransports',
  keyword_documentation: 'GetAbapKeywordDocumentation',
  inactive_objects: 'GetInactiveObjects',
  adt_types: 'GetAdtTypes',
  describe: 'DescribeByList',
  structures: 'GetStructuresList',
  type_info: 'GetTypeInfo',
  object_list: 'GetObjectsList',
  browse: 'GetVirtualFoldersLow',
} as const satisfies Readonly<
  Record<SearchAction, keyof typeof READ_DEFINITIONS>
>;

/**
 * The actions that read in the background on request (SC8): those whose
 * full tool is a long read, and `browse`, which read in the background
 * as the HandlerGet part it was.
 */
export const LONG_SEARCH_ACTIONS = [
  'search_source',
  'search_object',
  'where_used',
  'package_tree',
  'transports',
  'keyword_documentation',
  'describe',
  'structures',
  'object_list',
  'browse',
] as const satisfies readonly SearchAction[];

const isLong = (action: SearchAction): boolean =>
  LONG_SEARCH_ACTIONS.some((each) => each === action);

const TEXTS = FIELD_TEXTS.HandlerSearch;
const SHARED = FIELD_TEXTS.common.contract;

/** A string field of the group's own, with its words for one action where it has any. */
const own = <T extends z.ZodType>(
  text: string,
  schema: T,
  facts?: Readonly<Record<string, string>>,
) => ({
  schema,
  text,
  ...(facts === undefined ? {} : { facts }),
});

/** The group's own fields, each with its type and words. */
const SEARCH_OWN = {
  // The system's vocabulary: a code set wider than the compact types (SC1, the shared table).
  object_type: own(TEXTS.object_type, z.string(), TEXTS.facts.object_type),
  query2: own(TEXTS.query2, z.string()),
  exclude: own(TEXTS.exclude, z.array(z.string())),
  packages: own(TEXTS.packages, z.array(z.string().min(1)).min(1)),
  // ADT codes under a name of their own (SC1): the scan's types.
  source_objects: own(
    TEXTS.source_objects,
    z
      .array(
        z.object({
          object_adt_type: z
            .enum([...SCAN_CODES, ...SCAN_MAIN_TYPES_OF_ONE])
            .describe(TEXTS.source_object_adt_type),
          object_name: z.string().min(1).describe(SHARED.object_name),
        }),
      )
      .min(1),
  ),
  include_subpackages: own(
    TEXTS.include_subpackages,
    z.boolean(),
    TEXTS.facts.include_subpackages,
  ),
  object_filter: own(TEXTS.object_filter, z.string()),
  object_types: own(TEXTS.object_types, z.array(z.enum(SCAN_OBJECT_TYPES))),
  search_object_types: own(
    TEXTS.search_object_types,
    z.array(z.string().trim().min(1)).min(1),
  ),
  exclude_comments: own(TEXTS.exclude_comments, z.boolean()),
  max_hits_per_object: own(TEXTS.max_hits_per_object, z.number().int().min(1)),
  max_hits: own(TEXTS.max_hits, z.number().int().min(1)),
  answer: own(TEXTS.answer, z.enum(ANSWER_LEVELS)),
  enable_all_types: own(TEXTS.enable_all_types, z.boolean()),
  enable_only_types: own(TEXTS.enable_only_types, z.array(z.string())),
  disable_types: own(TEXTS.disable_types, z.array(z.string())),
  in_object: own(
    TEXTS.in_object,
    z.object({
      object_type: z.string().trim().min(1).describe(TEXTS.in_object_type),
      object_name: z.string().trim().min(1).describe(TEXTS.in_object_name),
    }),
  ),
  object_identifiers: own(
    TEXTS.object_identifiers,
    z.array(z.string().min(1)).min(1),
  ),
  package_name: own(TEXTS.package_name, z.string()),
  package_names: own(TEXTS.package_names, z.array(z.string())),
  max_depth: own(TEXTS.max_depth, z.number().int()),
  include_descriptions: own(TEXTS.include_descriptions, z.boolean()),
  debug: own(TEXTS.debug, z.boolean()),
  flat: own(TEXTS.flat, z.boolean()),
  user: own(TEXTS.user, z.string()),
  modifiable_only: own(TEXTS.modifiable_only, z.boolean()),
  topic: own(TEXTS.topic, z.string()),
  topic_version: own(TEXTS.topic_version, z.string()),
  language: own(TEXTS.language, z.string()),
  max_item_count: own(TEXTS.max_item_count, z.number().int()),
  with_short_descriptions: own(TEXTS.with_short_descriptions, z.boolean()),
  structure_name: own(TEXTS.structure_name, z.string()),
  structure_names: own(TEXTS.structure_names, z.array(z.string())),
  include_extensions: own(TEXTS.include_extensions, z.boolean()),
  type_name: own(TEXTS.type_name, z.string()),
  include_structure_fallback: own(
    TEXTS.include_structure_fallback,
    z.boolean(),
  ),
  object_search_pattern: own(TEXTS.object_search_pattern, z.string()),
  preselection: own(
    TEXTS.preselection,
    z.array(
      z.object({
        facet: z.string().describe(TEXTS.facet),
        values: z.array(z.string()).describe(TEXTS.values),
      }),
    ),
  ),
  facet_order: own(TEXTS.facet_order, z.array(z.string())),
  with_versions: own(TEXTS.with_versions, z.boolean()),
  ignore_short_descriptions: own(TEXTS.ignore_short_descriptions, z.boolean()),
};

/** An `objects` item (SC9): one shape for where_used, describe and object_list. */
const SEARCH_OBJECT_ITEM = {
  tool: HANDLER_SEARCH,
  shared: {
    object_name: sharedString('object_name'),
    parent_type: sharedEnum('parent_type'),
    parent_name: sharedString('parent_name'),
  },
  optional: ['parent_type', 'parent_name'] as const,
  own: {
    // Optional: describe names an object of unknown type by its name alone.
    object_type: {
      schema: z.string().optional(),
      text: TEXTS.item_object_type,
    },
  },
} as const;

/** One `objects` item, as its declaration types it. */
type SearchObjectItem = ObjectItemArgs<typeof SEARCH_OBJECT_ITEM>;

const SEARCH_OBJECTS = sharedObjects(
  SEARCH_OBJECT_ITEM,
  TEXTS.objects,
  TEXTS.facts.objects,
);

/** The shared fields but `background`. */
const SEARCH_SHARED = {
  query: sharedString('query'),
  object_name: sharedString('object_name'),
  parent_type: sharedEnum('parent_type'),
  parent_name: sharedString('parent_name'),
  version: sharedEnum('version'),
  max_results: sharedCount('max_results'),
  detail: sharedEnum('detail'),
  objects: SEARCH_OBJECTS,
};

/**
 * `HandlerSearch`'s arguments as its contract's declarations type them,
 * each given or absent: `action` one of its actions, `objects` its items.
 */
export type HandlerSearchArgs = { readonly action: SearchAction } & OwnArgs<
  typeof SEARCH_OWN
> &
  SharedArgs<Omit<typeof SEARCH_SHARED, 'objects'>> & {
    readonly objects?: readonly SearchObjectItem[] | undefined;
    readonly background?: boolean | undefined;
  };

/** What each action takes but `background` (each its full tool's arguments, by the compact names). */
const SEARCH_TAKES = {
  search_source: [
    'query',
    'query2',
    'exclude',
    'packages',
    'source_objects',
    'include_subpackages',
    'object_filter',
    'object_types',
    'exclude_comments',
    'max_hits_per_object',
    'max_hits',
    'answer',
    'version',
    'detail',
  ],
  search_object: [
    'query',
    'object_type',
    'search_object_types',
    'max_results',
    'detail',
  ],
  where_used: [
    'object_type',
    'object_name',
    'parent_type',
    'parent_name',
    'objects',
    'enable_all_types',
    'enable_only_types',
    'disable_types',
    'in_object',
    'object_identifiers',
    'detail',
  ],
  package_tree: [
    'package_name',
    'package_names',
    'include_subpackages',
    'max_depth',
    'include_descriptions',
    'debug',
    'flat',
    'detail',
  ],
  transports: ['user', 'modifiable_only', 'detail'],
  keyword_documentation: [
    'query',
    'topic',
    'topic_version',
    'language',
    'detail',
  ],
  inactive_objects: ['detail'],
  adt_types: ['max_item_count', 'detail'],
  describe: ['objects', 'detail'],
  structures: [
    'structure_name',
    'structure_names',
    'version',
    'include_extensions',
    'detail',
  ],
  type_info: ['type_name', 'include_structure_fallback'],
  object_list: [
    'object_type',
    'object_name',
    'objects',
    'with_short_descriptions',
    'detail',
  ],
  browse: [
    'object_search_pattern',
    'preselection',
    'facet_order',
    'with_versions',
    'ignore_short_descriptions',
    'detail',
  ],
} as const satisfies Readonly<
  Record<
    SearchAction,
    readonly (keyof typeof SEARCH_OWN | keyof typeof SEARCH_SHARED)[]
  >
>;

/** What each action requires (SC12): checked at run time, named in its words. */
const SEARCH_NEEDS = {
  search_source: ['query'],
  search_object: ['query'],
  where_used: [],
  package_tree: [],
  transports: [],
  keyword_documentation: [],
  inactive_objects: [],
  adt_types: [],
  describe: ['objects'],
  structures: [],
  type_info: ['type_name'],
  object_list: [],
  browse: [],
} as const satisfies {
  readonly [A in SearchAction]: readonly (typeof SEARCH_TAKES)[A][number][];
};

/** `action`'s arguments: the names a tool card shows beside it. */
export function searchArgumentsOf(action: SearchAction): readonly string[] {
  return [...SEARCH_TAKES[action], ...(isLong(action) ? ['background'] : [])];
}

/** `HandlerSearch`'s `action` words with `open` served. */
const searchActionText = (open: readonly SearchAction[]) =>
  `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join(', ')}.`;

/** The facts of every action: each a read (spec §7). */
const SEARCH_FACTS = {
  search_source: FACTS.read,
  search_object: FACTS.read,
  where_used: FACTS.read,
  package_tree: FACTS.read,
  transports: FACTS.read,
  keyword_documentation: FACTS.read,
  inactive_objects: FACTS.read,
  adt_types: FACTS.read,
  describe: FACTS.read,
  structures: FACTS.read,
  type_info: FACTS.read,
  object_list: FACTS.read,
  browse: FACTS.read,
};

/** Whether each action may go in HandlerBatch: as the batch table records it. */
const SEARCH_BATCH = {
  search_source: false,
  search_object: true,
  where_used: true,
  package_tree: false,
  transports: false,
  keyword_documentation: false,
  inactive_objects: true,
  adt_types: true,
  describe: false,
  structures: false,
  type_info: false,
  object_list: false,
  browse: true,
};

/** Each action's fields: its takes, and `extra` where it reads in the background. */
function fieldsOf<const X extends readonly 'background'[]>(extra: X) {
  const fields = (action: SearchAction) => ({
    takes: [...SEARCH_TAKES[action], ...(isLong(action) ? extra : [])],
    needs: SEARCH_NEEDS[action],
  });
  return {
    search_source: fields('search_source'),
    search_object: fields('search_object'),
    where_used: fields('where_used'),
    package_tree: fields('package_tree'),
    transports: fields('transports'),
    keyword_documentation: fields('keyword_documentation'),
    inactive_objects: fields('inactive_objects'),
    adt_types: fields('adt_types'),
    describe: fields('describe'),
    structures: fields('structures'),
    type_info: fields('type_info'),
    object_list: fields('object_list'),
    browse: fields('browse'),
  };
}

/** The full tool `target`'s listing. */
function listingOf(target: keyof typeof READ_DEFINITIONS) {
  const definition: ToolDefinition = READ_DEFINITIONS[target];
  return definition.listing;
}

/**
 * `HandlerSearch`'s contract (spec §12): thirteen reads, the shared
 * fields the shared module's declarations; `object_type` and the items'
 * `object_type` the listed exception (SC1: the system's vocabulary).
 */
export const SEARCH_CONTRACT = groupContract({
  tool: HANDLER_SEARCH,
  actions: SEARCH_ACTIONS,
  readGroup: true,
  facts: SEARCH_FACTS,
  batch: SEARCH_BATCH,
  own: SEARCH_OWN,
  shared: {
    ...SEARCH_SHARED,
    background: sharedBackground({ read: LONG_SEARCH_ACTIONS }),
  },
  fields: fieldsOf(['background']),
  actionText: searchActionText,
});

/** The contract as a background run calls it: the same, `background` the wrapper's. */
const SEARCH_IN_CALL_CONTRACT = groupContract({
  ...SEARCH_CONTRACT,
  shared: SEARCH_SHARED,
  fields: fieldsOf([]),
});

// ------------------------------------------------------- the full tools' --

/** A where-used holder type (SC3). */
type ParentType = (typeof PARENT_TYPES)[number];

/** The full tool's `container` of a where-used holder type (SC3). */
const CONTAINER_OF: Readonly<Record<ParentType, 'program' | 'function_group'>> =
  {
    PROG: 'program',
    FUGR: 'function_group',
  };

/** The call's `parent_type` as a holder type, or none. */
function holderOf(value: string | undefined): ParentType | undefined {
  return PARENT_TYPES.find((each) => each === value);
}

/** The full tool's `container` for a call's `parent_type`, or nothing. */
function containerOf(value: string | undefined) {
  const holder = holderOf(value);
  return holder === undefined ? {} : { container: CONTAINER_OF[holder] };
}

/** A where-used name with its holder: the full tool's `HOLDER|NAME` (SC2). */
function heldName(name: string, parent: string | undefined): string {
  return stated(parent) ? `${parent}|${name}` : name;
}

/** A where-used `objects` item in the full tool's form. */
function whereUsedItem(item: SearchObjectItem) {
  return {
    object_type: item.object_type,
    object_name: heldName(item.object_name, item.parent_name),
    ...containerOf(item.parent_type),
  };
}

/** The call's arguments `action` takes, `background` left to the wrapper. */
function takenOf(action: SearchAction, args: HandlerSearchArgs): ToolArgs {
  const taken: readonly string[] = SEARCH_TAKES[action];
  return Object.fromEntries(
    Object.entries(args).filter(
      ([name, value]) => value !== undefined && taken.includes(name),
    ),
  );
}

/** What `action`'s full tool reads, from the call's arguments: the compact names mapped to its (SC2, SC3, SC7, SC9). */
export function searchTargetArgs(
  action: SearchAction,
  args: HandlerSearchArgs,
): ToolArgs {
  const given = takenOf(action, args);
  switch (action) {
    case 'search_source': {
      const { source_objects: _items, ...rest } = given;
      const items = args.source_objects;
      return items === undefined
        ? rest
        : {
            ...rest,
            objects: items.map(({ object_adt_type, object_name }) => ({
              object_type: object_adt_type,
              object_name,
            })),
          };
    }
    case 'search_object': {
      const { query, max_results, search_object_types, ...rest } = given;
      return {
        ...rest,
        object_name: query,
        ...(max_results === undefined ? {} : { maxResults: max_results }),
        ...(search_object_types === undefined
          ? {}
          : { object_types: search_object_types }),
      };
    }
    case 'where_used': {
      const {
        object_name: _name,
        parent_name: _parent,
        parent_type: _holder,
        objects: _items,
        ...rest
      } = given;
      const { object_name, parent_name, parent_type, objects } = args;
      return {
        ...rest,
        ...(object_name === undefined
          ? {}
          : { object_name: heldName(object_name, parent_name) }),
        ...containerOf(parent_type),
        ...(objects === undefined
          ? {}
          : { objects: objects.map(whereUsedItem) }),
      };
    }
    case 'package_tree': {
      const { flat, ...rest } = given;
      // The flat list reads as PACKAGE contents did: descriptions left out unless asked.
      return flat === true && rest.include_descriptions === undefined
        ? { ...rest, include_descriptions: false }
        : rest;
    }
    case 'describe': {
      const items = args.objects;
      return {
        ...given,
        ...(items === undefined
          ? {}
          : {
              objects: items.map(({ object_type, object_name }) => ({
                name: object_name,
                ...(object_type === undefined ? {} : { type: object_type }),
              })),
            }),
      };
    }
    case 'object_list': {
      const {
        object_type: _type,
        object_name: _name,
        objects: _items,
        ...rest
      } = given;
      const { object_type, object_name, objects: items } = args;
      return {
        ...rest,
        ...(object_type === undefined ? {} : { parent_type: object_type }),
        ...(object_name === undefined
          ? {}
          : { parent_name: object_name, parent_tech_name: object_name }),
        ...(items === undefined
          ? {}
          : {
              objects: items.map((item) => ({
                parent_type: item.object_type,
                parent_name: item.object_name,
              })),
            }),
      };
    }
    default:
      return given;
  }
}

/** A full tool an action calls: its action's, or GetPackageContents for package_tree's flat list. */
export type SearchTargetTool =
  | (typeof SEARCH_ACTION_TOOLS)[SearchAction]
  | 'GetPackageContents';

/** Whether a call of `package_tree` asks for its flat list (GetPackageContents). */
export function isFlatTree(args: HandlerSearchArgs): boolean {
  return args.action === 'package_tree' && args.flat === true;
}

/** The full tool `args` call: package_tree's flat list is GetPackageContents' answer. */
export function searchTargetOf(
  action: SearchAction,
  args: HandlerSearchArgs,
): SearchTargetTool {
  return action === 'package_tree' && args.flat === true
    ? 'GetPackageContents'
    : SEARCH_ACTION_TOOLS[action];
}

/** The compact path of a full tool's argument path, per action. */
function compactPath(
  action: SearchAction,
  path: readonly PropertyKey[],
): PropertyKey[] {
  const [head, ...rest] = path;
  const [index, field, ...deeper] = rest;
  const item = (names: Readonly<Record<string, string>>) =>
    typeof field === 'string' && names[field] !== undefined
      ? [index, names[field], ...deeper]
      : rest;
  switch (action) {
    case 'search_source':
      return head === 'objects'
        ? ['source_objects', ...item({ object_type: 'object_adt_type' })]
        : [...path];
    case 'search_object':
      if (head === 'object_name') return ['query', ...rest];
      if (head === 'maxResults') return ['max_results', ...rest];
      if (head === 'object_types') return ['search_object_types', ...rest];
      return [...path];
    case 'where_used':
      if (head === 'container') return ['parent_type', ...rest];
      return head === 'objects'
        ? ['objects', ...item({ container: 'parent_type' })]
        : [...path];
    case 'describe':
      return head === 'objects'
        ? ['objects', ...item({ name: 'object_name', type: 'object_type' })]
        : [...path];
    case 'object_list':
      if (head === 'parent_type') return ['object_type', ...rest];
      if (head === 'parent_name' || head === 'parent_tech_name') {
        return ['object_name', ...rest];
      }
      return head === 'objects'
        ? [
            'objects',
            ...item({ parent_type: 'object_type', parent_name: 'object_name' }),
          ]
        : [...path];
    default:
      return [...path];
  }
}

/** The refusal of a where-used name joined to its holder (SC2). */
const HELD_NAME_WORDS =
  'object_name names the object alone; its holder goes in parent_name';

/** The group's own rules of one action, beyond its full tool's (SC9, the old names' meaning). */
function ownRules(
  variant: ProjectionVariant | undefined,
  action: SearchAction,
  args: HandlerSearchArgs,
  ctx: z.RefinementCtx,
): void {
  const refuse = (message: string, path: PropertyKey[]) =>
    ctx.addIssue({ code: 'custom', message, path });
  const items = args.objects ?? [];
  if (action === 'where_used') {
    // One name: the object alone; its holder goes in parent_name (SC2).
    const joined = (name: string | undefined) => name?.includes('|') === true;
    if (joined(args.object_name)) {
      refuse(HELD_NAME_WORDS, ['object_name']);
    }
    items.forEach((item, index) => {
      if (joined(item.object_name)) {
        refuse(HELD_NAME_WORDS, ['objects', index, 'object_name']);
      }
    });
  }
  if (action === 'describe' || action === 'object_list') {
    items.forEach((item, index) => {
      for (const name of ['parent_type', 'parent_name'] as const) {
        if (item[name] !== undefined) {
          refuse(`${name} is not an argument of action ${action}`, [
            'objects',
            index,
            name,
          ]);
        }
      }
    });
  }
  if (action === 'object_list') {
    const isPackage = (value: string | undefined) =>
      value !== undefined &&
      tableTypeOf(value, variant ?? 'onprem') === TYPE_NAMES.package;
    if (isPackage(args.object_type)) {
      refuse(
        'object_list takes a repository object other than a package: package_tree reads a package.',
        ['object_type'],
      );
    }
    items.forEach((item, index) => {
      if (isPackage(item.object_type)) {
        refuse(
          'object_list takes a repository object other than a package: package_tree reads a package.',
          ['objects', index, 'object_type'],
        );
      }
      if (
        variant !== undefined &&
        item.object_type !== undefined &&
        tableTypeOf(item.object_type, variant) === undefined
      ) {
        refuse(
          notATableType('objects[].object_type', item.object_type, variant),
          ['objects', index, 'object_type'],
        );
      }
    });
    if (
      variant !== undefined &&
      args.object_type !== undefined &&
      tableTypeOf(args.object_type, variant) === undefined
    ) {
      refuse(notATableType('object_type', args.object_type, variant), [
        'object_type',
      ]);
    }
  }
  if (action === 'package_tree' && args.flat === true && args.debug === true) {
    refuse('debug is not taken with flat: the flat list has no tree', [
      'debug',
    ]);
  }
}

/**
 * Each action's arguments, checked by its full tool's own schema on
 * `variant` (none: its own, the variant's type lists unread), after the
 * group's own rules: a refusal names the tool and says its words, at the
 * compact argument.
 */
function searchTargetRule(variant: ProjectionVariant | undefined) {
  return (args: ToolArgs, ctx: z.RefinementCtx): void => {
    const action = SEARCH_ACTIONS.find((each) => each === args.action);
    if (action === undefined) return;
    // The contract's schema parsed every field by its declaration.
    const called: HandlerSearchArgs = { ...args, action };
    const before = ctx.issues?.length ?? 0;
    ownRules(variant, action, called, ctx);
    if ((ctx.issues?.length ?? 0) > before) return;
    const definition: ToolDefinition =
      READ_DEFINITIONS[searchTargetOf(action, called)];
    const schema =
      variant === undefined
        ? definition.inputSchema
        : (definition.variants?.[variant].inputSchema ??
          definition.inputSchema);
    const parsed = schema.safeParse(searchTargetArgs(action, called));
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
      const path = compactPath(action, issue.path);
      const [field] = path;
      // An issue on a field the call left out (or blank) is the action
      // requiring it: §12.3's form, not the full tool's words.
      const given = typeof field === 'string' ? args[field] : undefined;
      const absent =
        path.length === 1 &&
        typeof field === 'string' &&
        (given === undefined ||
          (typeof given === 'string' && given.trim() === ''));
      ctx.addIssue({
        code: 'custom',
        message: absent
          ? `${field} is required for ${action}`
          : `${definition.name}: ${issue.message}`,
        path,
      });
    }
  };
}

/** `HandlerSearch`'s schema with `actions`: built by its contract, `background` listed, the in-call one recorded beside it. */
function searchSchemaFor(
  actions: readonly SearchAction[],
  variant: ProjectionVariant | undefined,
) {
  const rule = searchTargetRule(variant);
  return withInCallSchema(
    contractSchema(SEARCH_CONTRACT, actions).superRefine(rule),
    contractSchema(SEARCH_IN_CALL_CONTRACT, actions).superRefine(rule),
  );
}

/** What each action does, in the purpose's words. */
const SEARCH_PAIRS: Readonly<Record<SearchAction, string>> = TEXTS.pairs;

/** `HandlerSearch`'s parts with `actions`: what its actions find and read. */
export function handlerSearchParts(
  actions: readonly SearchAction[],
): DescriptionParts {
  return {
    tag: 'read-only',
    purpose: codedPairsPurpose(actions.map((action) => SEARCH_PAIRS[action])),
    notes: [
      ...(actions.some(isLong) ? [longRunning] : []),
      ...(actions.includes('search_source') ? [searchSourceCost] : []),
    ],
  };
}

/** `HandlerSearch`'s description, schema, output schema and members on `variant` with `actions`. */
export function handlerSearchDefinitionFor(
  variant: ProjectionVariant | undefined,
  actions: readonly SearchAction[],
) {
  return {
    description: toolDescription(handlerSearchParts(actions)),
    ...outputSchemaField(compactSearchOutputSchema(actions)),
    inputSchema: searchSchemaFor(actions, variant),
    members: actions,
  };
}

/** `HandlerSearch`'s description and schema, per variant, every action. */
export function handlerSearchDefinition() {
  return {
    ...byVariant((variant) =>
      handlerSearchDefinitionFor(variant, SEARCH_ACTIONS),
    ),
    // No variant stated: the targets' own schemas, their type lists unread.
    inputSchema: searchSchemaFor(SEARCH_ACTIONS, undefined),
    // Each action's listing is its full tool's, selected by `action`.
    listing: routedListing(
      'action',
      Object.fromEntries(
        SEARCH_ACTIONS.map((action) => [
          action,
          listingOf(SEARCH_ACTION_TOOLS[action]),
        ]),
      ),
    ),
  };
}

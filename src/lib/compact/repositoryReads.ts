import * as z from 'zod';
import {
  type ProjectionVariant,
  TYPE_NAMES,
  VERSION_LIST_KINDS,
  VERSION_SOURCE_KINDS,
  VERSIONED_KINDS,
} from '../adtProjections';
import { tableTypeOf } from '../adtTypeCode';
import { longRunning, purpose, toolDescription } from '../description';
import { routedListing } from '../detail/toolListing';
import { withInCallSchema } from '../handlers/argumentRules';
import { schemaOn, type ToolDefinition } from '../handlers/interfaces';
import { listedValues } from '../handlers/listedValues';
import { READ_DEFINITIONS as D } from '../handlers/readDefinitions';
import { isStrictJsonObject } from '../json';
import { COMPACT_LONG_BACKGROUND_FIELD, isLongTool } from '../longTools';
import { DETAIL_SHAPE } from '../strategies/detail';
import { byVariant } from '../variantDefinition';

type ReadTarget = {
  readonly definition: ToolDefinition<z.ZodObject<Record<string, z.ZodType>>>;
  readonly purpose: string;
  readonly requires?: string;
};

const REPOSITORY_TARGETS = {
  inactive_objects: {
    definition: D.GetInactiveObjects,
    purpose: 'List the system’s inactive repository objects.',
  },
  transaction: {
    definition: D.GetTransaction,
    purpose: 'Read the properties of a transaction code (TCODE).',
    requires: 'Give transaction_name.',
  },
  adt_types: {
    definition: D.GetAdtTypes,
    purpose: 'Discover ADT repository type codes.',
  },
  describe: {
    definition: D.DescribeByList,
    purpose: 'Describe repository objects by their known names.',
    requires: 'Give objects, each with name and optional type.',
  },
  object_list: {
    definition: D.GetObjectsList,
    purpose: 'List every object inside a program, class or function group.',
    requires: 'Give parent_type and parent_name, or objects with those fields.',
  },
  include_tree: {
    definition: D.GetIncludesList,
    purpose: 'Walk the nested source includes of repository objects.',
    requires: 'Give object_type and object_name, or objects with those fields.',
  },
  structures: {
    definition: D.GetStructuresList,
    purpose: 'Find which DDIC structures are nested or appended.',
    requires: 'Give structure_name or structure_names.',
  },
  type_info: {
    definition: D.GetTypeInfo,
    purpose: 'Look up a type when the DDIC kind is unknown.',
    requires: 'Give type_name.',
  },
} satisfies Readonly<Record<string, ReadTarget>>;

export type RepositoryAction = keyof typeof REPOSITORY_TARGETS;

const VERSION_TARGETS = {
  list: {
    definition: D.GetObjectVersions,
    purpose: 'List an object’s historical versions.',
    requires: 'Give object_type and object_name.',
  },
  source: {
    definition: D.GetObjectVersionSource,
    purpose: 'Read one historical version by its content URI.',
    requires: 'Give object_type and content_uri.',
  },
  diff: {
    definition: D.GetObjectVersionDiff,
    purpose: 'Compare two historical versions by their content URIs.',
    requires: 'Give object_type, content_uri_from and content_uri_to.',
  },
} satisfies Readonly<Record<string, ReadTarget>>;

export type VersionAction = keyof typeof VERSION_TARGETS;

const REPOSITORY_ACTIONS = [
  'inactive_objects',
  'transaction',
  'adt_types',
  'describe',
  'object_list',
  'include_tree',
  'structures',
  'type_info',
] as const satisfies readonly RepositoryAction[];

export const VERSION_HISTORY_ACTIONS = [
  'list',
  'source',
  'diff',
] as const satisfies readonly VersionAction[];

const OBJECT_ITEM_FIELDS: Partial<
  Readonly<Record<RepositoryAction, readonly string[]>>
> = {
  describe: ['name', 'type'],
  object_list: ['parent_type', 'parent_name'],
  include_tree: ['object_type', 'object_name'],
};

/** The selected core schema supplies defaults, after arguments are routed. */
function inputOf(field: z.core.$ZodType): z.core.$ZodType {
  if (field instanceof z.ZodOptional) return inputOf(field.unwrap());
  if (field instanceof z.ZodDefault) return inputOf(field.removeDefault());
  return field;
}

function withoutDefault(field: z.ZodType): z.ZodType {
  const input = inputOf(field);
  return input === field ? field : z.pipe(input, z.unknown());
}

type Rule = (
  args: Readonly<Record<string, unknown>>,
  ctx: z.RefinementCtx,
) => void;

export function repositoryCoreArguments(
  action: RepositoryAction,
  given: Readonly<Record<string, unknown>>,
) {
  return action === 'object_list'
    ? { ...given, parent_tech_name: given.parent_name }
    : given;
}

function rejectUnused(
  args: Readonly<Record<string, unknown>>,
  takes: (key: string) => boolean,
  ctx: z.RefinementCtx,
  path: readonly (string | number)[] = [],
) {
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === false || takes(key)) continue;
    ctx.addIssue({
      code: 'custom',
      message: `Argument ${key} does not apply to this action.`,
      path: [...path, key],
    });
  }
}

function agree(
  first: string,
  second: unknown,
  argument: string,
  ctx: z.RefinementCtx,
) {
  if (
    typeof second !== 'string' ||
    first.toUpperCase() === second.toUpperCase()
  )
    return;
  ctx.addIssue({
    code: 'custom',
    message: `${argument} must match ${first}.`,
    path: [argument],
  });
}

function readSchema<A extends string>(
  variant: ProjectionVariant,
  actions: readonly A[],
  targets: Readonly<Record<A, ReadTarget>>,
  options: {
    readonly fields?: Readonly<Record<string, z.ZodType>>;
    readonly descriptions?: Readonly<Record<string, string>>;
    readonly takes?: (action: A, key: string) => boolean;
    readonly rules?: (action: A) => Rule;
    readonly coreArguments?: (
      action: A,
      args: Readonly<Record<string, unknown>>,
    ) => Readonly<Record<string, unknown>>;
  } = {},
) {
  const takes = (action: A, key: string) =>
    options.takes?.(action, key) !== false;
  const schemas = new Map(
    actions.map((action) => [
      action,
      schemaOn(targets[action].definition, variant),
    ]),
  );
  const fields = new Map<string, z.ZodType[]>();
  for (const [action, schema] of schemas) {
    for (const [key, field] of Object.entries(schema.shape)) {
      if (key === 'background' || !takes(action, key)) continue;
      const choices = fields.get(key) ?? [];
      if (!choices.includes(field)) choices.push(field);
      fields.set(key, choices);
    }
  }
  const properties: Record<string, z.ZodType> = {};
  for (const [key, [first, ...rest]] of fields) {
    if (first === undefined) continue;
    const shape =
      (key === 'detail'
        ? withoutDefault(DETAIL_SHAPE.detail)
        : options.fields?.[key]) ??
      (rest.length === 0
        ? withoutDefault(first)
        : z.union([withoutDefault(first), ...rest.map(withoutDefault)]));
    const required = [...schemas].every(
      ([action, schema]) =>
        takes(action, key) &&
        Object.hasOwn(schema.shape, key) &&
        schema.shape[key]?.isOptional() === false,
    );
    const field = required ? shape : shape.optional();
    const words =
      options.descriptions?.[key] ?? shape.description ?? first.description;
    const users = actions.filter((action) => {
      const schema = schemas.get(action);
      return (
        schema !== undefined &&
        takes(action, key) &&
        Object.hasOwn(schema.shape, key)
      );
    });
    properties[key] =
      words === undefined
        ? field
        : field.describe(
            // Taken by every action: the words alone, no action named.
            key === 'objects' || users.length === actions.length
              ? words
              : `${users.join(', ')}: ${words}`,
          );
  }
  const action = listedValues(actions).describe(
    actions
      .map((action) => {
        const { purpose, requires } = targets[action];
        return `${action}: ${purpose}${requires === undefined ? '' : ` ${requires}`}`;
      })
      .join(' '),
  );
  const check =
    (background: boolean) =>
    (
      { action, ...args }: { action: A } & Readonly<Record<string, unknown>>,
      ctx: z.RefinementCtx,
    ) => {
      const schema = schemas.get(action);
      if (schema === undefined) return;
      const acceptsDetail = Object.hasOwn(schema.shape, 'detail');
      rejectUnused(
        args,
        (key) => {
          // Streamable HTTP consumes this routing argument before dispatch.
          if (key === 'state_handle') return true;
          if (key === 'detail' && !acceptsDetail) return true;
          if (key === 'background')
            return background && Object.hasOwn(schema.shape, key);
          return Object.hasOwn(schema.shape, key) && takes(action, key);
        },
        ctx,
      );
      if (
        !acceptsDetail &&
        args.detail !== undefined &&
        args.detail !== false &&
        args.detail !== 'terse'
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'detail must be terse for this action.',
          path: ['detail'],
        });
      }
      options.rules?.(action)(args, ctx);
      const given = Object.fromEntries(
        Object.entries(args).filter(
          ([key]) => key !== 'background' && takes(action, key),
        ),
      );
      const parsed = schema.safeParse(
        options.coreArguments?.(action, given) ?? given,
      );
      if (parsed.success) return;
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: 'custom',
          message: issue.message,
          path: issue.path,
        });
      }
    };
  // Keep unlisted arguments through validation, including after narrowing.
  // This also retains nested keys until the selected action checks them.
  const inCall = z
    .looseObject({ action, ...properties })
    .superRefine(check(false));
  return actions.some((action) => isLongTool(targets[action].definition.name))
    ? withInCallSchema(
        z
          .looseObject({
            action,
            ...properties,
            background: COMPACT_LONG_BACKGROUND_FIELD.describe(
              COMPACT_LONG_BACKGROUND_FIELD.description +
                ' Applies only to ' +
                actions
                  .filter((action) =>
                    isLongTool(targets[action].definition.name),
                  )
                  .join(', ') +
                '.',
            ),
          })
          .superRefine(check(true)),
        inCall,
      )
    : inCall;
}

function readStatement<A extends string>(
  actions: readonly A[],
  targets: Readonly<Record<A, ReadTarget>>,
  words: string,
) {
  return {
    members: actions,
    description: toolDescription({
      tag: 'read-only',
      purpose: purpose(
        actions.length === 0 || actions.length === Object.keys(targets).length
          ? words
          : actions.map((action) => targets[action].purpose).join(' '),
      ),
      ...(actions.some((action) => isLongTool(targets[action].definition.name))
        ? { notes: [longRunning] }
        : {}),
    }),
  };
}

export function repositoryActionsOn() {
  return REPOSITORY_ACTIONS;
}

function repositoryTakes(key: string): boolean {
  return (
    key !== 'detailed' && key !== 'validate_type' && key !== 'parent_tech_name'
  );
}

function repositoryRule(
  variant: ProjectionVariant,
  action: RepositoryAction,
): Rule {
  return (args, ctx) => {
    const checkParent = (
      parent: unknown,
      path: readonly (string | number)[],
    ) => {
      if (
        typeof parent === 'string' &&
        tableTypeOf(parent, variant) === TYPE_NAMES.package
      ) {
        ctx.addIssue({
          code: 'custom',
          message:
            'object_list takes a repository object other than a package.',
          path: [...path, 'parent_type'],
        });
      }
    };
    if (action === 'object_list') checkParent(args.parent_type, []);
    const fields = OBJECT_ITEM_FIELDS[action];
    if (fields !== undefined && Array.isArray(args.objects)) {
      args.objects.forEach((item: unknown, index: number) => {
        if (isStrictJsonObject(item)) {
          rejectUnused(item, (key) => fields.includes(key), ctx, [
            'objects',
            index,
          ]);
          if (action === 'object_list')
            checkParent(item.parent_type, ['objects', index]);
        }
      });
      if (action === 'object_list' && args.objects.length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'Give a non-empty list of parents.',
          path: ['objects'],
        });
      }
    }
  };
}

export function repositoryDefinitionFor(
  variant: ProjectionVariant,
  kept: readonly string[],
) {
  const actions = REPOSITORY_ACTIONS.filter((action) => kept.includes(action));
  const objectFields = actions.flatMap(
    (action) => OBJECT_ITEM_FIELDS[action] ?? [],
  );
  const objects = z
    .array(
      z.looseObject(
        Object.fromEntries(
          objectFields.map((key) => [key, z.string().optional()]),
        ),
      ),
    )
    .describe(
      actions
        .flatMap((action) => {
          const fields = OBJECT_ITEM_FIELDS[action];
          return fields === undefined
            ? []
            : [`${action}: entries with ${fields.join(', ')}.`];
        })
        .join(' '),
    );
  return {
    ...readStatement(
      actions,
      REPOSITORY_TARGETS,
      'Reads the system’s inactive objects, transaction code properties, ADT types, known repository objects, nested includes and DDIC types.',
    ),
    inputSchema: readSchema(variant, actions, REPOSITORY_TARGETS, {
      fields: { objects },
      descriptions: {
        parent_name:
          'Parent object name. Give with parent_type, or use objects.',
      },
      takes: (_action, key) => repositoryTakes(key),
      rules: (action) => repositoryRule(variant, action),
      coreArguments: repositoryCoreArguments,
    }),
  };
}

/** Source and diff also take kinds whose content core refuses in words. */
export function versionHistoryKindOn(
  variant: ProjectionVariant,
  kind: string,
  action: string,
) {
  const kinds: readonly string[] =
    action === 'list'
      ? VERSIONED_KINDS[variant]
      : [...VERSION_SOURCE_KINDS[variant], ...VERSION_LIST_KINDS[variant]];
  return kinds.includes(kind);
}

export function versionHistoryDefinitionFor(
  variant: ProjectionVariant,
  keptKinds: readonly string[],
  keptActions: readonly string[],
  allowsPair: (kind: string, action: string) => boolean = () => true,
) {
  const actions = VERSION_HISTORY_ACTIONS.filter((action) =>
    keptActions.includes(action),
  );
  const listsEnhancements =
    actions.includes('list') &&
    keptKinds.includes('enhancement') &&
    allowsPair('enhancement', 'list');
  const readsIncludes =
    keptKinds.includes('include') &&
    actions.some(
      (action) => action !== 'list' && allowsPair('include', action),
    );
  const kindWords = ['Repository kind.'];
  if (listsEnhancements) {
    kindWords.push('The list reads an enhancement as a source code plug-in.');
    if (readsIncludes) {
      kindWords.push(
        keptKinds.includes('class')
          ? 'Read the versions of class-enhancement includes as include.'
          : 'Read enhancement versions listed by include as include.',
      );
    }
  }
  if (actions.some((action) => action !== 'list')) {
    kindWords.push('For content reads, use the kind named in the list.');
  }
  return {
    ...readStatement(
      actions,
      VERSION_TARGETS,
      'Lists an object’s historical versions, reads one version or compares two versions.',
    ),
    inputSchema: readSchema(variant, actions, VERSION_TARGETS, {
      fields: {
        object_type: z.enum(keptKinds).describe(kindWords.join(' ')),
      },
      descriptions: {
        function_group_name:
          'Owning group of a function module. GROUP|MODULE in object_name also identifies it.',
      },
      takes: (action, key) =>
        key !== 'function_group_name' ||
        (allowsPair('function_module', action) &&
          keptKinds.includes('function_module')),
      rules: (action) => (args, ctx) => {
        if (
          typeof args.object_type === 'string' &&
          versionHistoryKindOn(variant, args.object_type, action) &&
          !allowsPair(args.object_type, action)
        ) {
          ctx.addIssue({
            code: 'custom',
            message: 'This action is not allowed for the object type.',
            path: ['object_type'],
          });
        }
        if (action !== 'list' || args.function_group_name === undefined) return;
        if (args.object_type !== 'function_module') {
          rejectUnused(args, (key) => key !== 'function_group_name', ctx);
        } else if (
          typeof args.object_name === 'string' &&
          args.object_name.includes('|')
        ) {
          agree(
            args.object_name.slice(0, args.object_name.indexOf('|')),
            args.function_group_name,
            'function_group_name',
            ctx,
          );
        }
      },
    }),
  };
}

function readListing<A extends string>(
  actions: readonly A[],
  targets: Readonly<Record<A, ReadTarget>>,
) {
  return routedListing(
    'action',
    Object.fromEntries(
      actions.map((action) => [action, targets[action].definition.listing]),
    ),
  );
}

export function repositoryDefinition() {
  return {
    ...byVariant((variant) =>
      repositoryDefinitionFor(variant, REPOSITORY_ACTIONS),
    ),
    listing: readListing(REPOSITORY_ACTIONS, REPOSITORY_TARGETS),
  };
}

export function versionHistoryDefinition() {
  return {
    ...byVariant((variant) =>
      versionHistoryDefinitionFor(
        variant,
        VERSIONED_KINDS[variant],
        VERSION_HISTORY_ACTIONS,
      ),
    ),
    listing: readListing(VERSION_HISTORY_ACTIONS, VERSION_TARGETS),
  };
}

/** Arguments shown beside a read action in its tool-search card. */
export function readArgumentsForAction(
  tool: string,
  action: string,
  variant: ProjectionVariant | undefined,
): string[] {
  const repository = REPOSITORY_ACTIONS.find((value) => value === action);
  if (tool === 'HandlerRepository' && repository !== undefined) {
    return Object.keys(
      schemaOn<z.ZodObject>(REPOSITORY_TARGETS[repository].definition, variant)
        .shape,
    ).filter(repositoryTakes);
  }
  const version = VERSION_HISTORY_ACTIONS.find((value) => value === action);
  return tool === 'HandlerVersionHistory' && version !== undefined
    ? Object.keys(
        schemaOn<z.ZodObject>(VERSION_TARGETS[version].definition, variant)
          .shape,
      )
    : [];
}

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
import { isLongTool } from '../longTools';
import { byVariant } from '../variantDefinition';
import { FIELD_TEXTS } from './fieldTexts';
import { COMPACT_DETAIL_SHAPE, LONG_BACKGROUND_FIELD } from './ownFields';

type ReadTarget = {
  readonly definition: ToolDefinition<z.ZodObject<Record<string, z.ZodType>>>;
  readonly purpose: string;
  readonly requires?: string;
};

const REPOSITORY_TARGETS = {
  inactive_objects: {
    definition: D.GetInactiveObjects,
    purpose:
      FIELD_TEXTS.HandlerRepositoryActions.targets.inactive_objects.purpose,
  },
  transaction: {
    definition: D.GetTransaction,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.transaction.purpose,
    requires: FIELD_TEXTS.HandlerRepositoryActions.targets.transaction.requires,
  },
  adt_types: {
    definition: D.GetAdtTypes,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.adt_types.purpose,
  },
  describe: {
    definition: D.DescribeByList,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.describe.purpose,
    requires: FIELD_TEXTS.HandlerRepositoryActions.targets.describe.requires,
  },
  object_list: {
    definition: D.GetObjectsList,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.object_list.purpose,
    requires: FIELD_TEXTS.HandlerRepositoryActions.targets.object_list.requires,
  },
  structures: {
    definition: D.GetStructuresList,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.structures.purpose,
    requires: FIELD_TEXTS.HandlerRepositoryActions.targets.structures.requires,
  },
  type_info: {
    definition: D.GetTypeInfo,
    purpose: FIELD_TEXTS.HandlerRepositoryActions.targets.type_info.purpose,
    requires: FIELD_TEXTS.HandlerRepositoryActions.targets.type_info.requires,
  },
} satisfies Readonly<Record<string, ReadTarget>>;

export type RepositoryAction = keyof typeof REPOSITORY_TARGETS;

const VERSION_TARGETS = {
  list: {
    definition: D.GetObjectVersions,
    purpose: FIELD_TEXTS.HandlerVersionHistoryActions.targets.list.purpose,
    requires: FIELD_TEXTS.HandlerVersionHistoryActions.targets.list.requires,
  },
  source: {
    definition: D.GetObjectVersionSource,
    purpose: FIELD_TEXTS.HandlerVersionHistoryActions.targets.source.purpose,
    requires: FIELD_TEXTS.HandlerVersionHistoryActions.targets.source.requires,
  },
  diff: {
    definition: D.GetObjectVersionDiff,
    purpose: FIELD_TEXTS.HandlerVersionHistoryActions.targets.diff.purpose,
    requires: FIELD_TEXTS.HandlerVersionHistoryActions.targets.diff.requires,
  },
} satisfies Readonly<Record<string, ReadTarget>>;

export type VersionAction = keyof typeof VERSION_TARGETS;

const REPOSITORY_ACTIONS = [
  'inactive_objects',
  'transaction',
  'adt_types',
  'describe',
  'object_list',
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
    /** Each field's words, compact's own (`fieldTexts.ts`); `detail` takes the shared level words. */
    readonly texts: Readonly<Record<string, string>>;
    readonly takes?: (action: A, key: string) => boolean;
    readonly rules?: (action: A) => Rule;
    readonly coreArguments?: (
      action: A,
      args: Readonly<Record<string, unknown>>,
    ) => Readonly<Record<string, unknown>>;
  },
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
        ? withoutDefault(COMPACT_DETAIL_SHAPE.detail)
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
      key === 'detail' ? FIELD_TEXTS.common.detail : options.texts[key];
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
            background: LONG_BACKGROUND_FIELD.describe(
              FIELD_TEXTS.common.long_background +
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
            : [
                `${action}: ${FIELD_TEXTS.HandlerRepositoryActions.entries_with} ${fields.join(', ')}.`,
              ];
        })
        .join(' '),
    );
  return {
    ...readStatement(
      actions,
      REPOSITORY_TARGETS,
      FIELD_TEXTS.HandlerRepositoryActions.statement,
    ),
    inputSchema: readSchema(variant, actions, REPOSITORY_TARGETS, {
      fields: { objects },
      texts: FIELD_TEXTS.HandlerRepository,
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
  const V = FIELD_TEXTS.HandlerVersionHistoryActions;
  const kindWords = [V.kind];
  if (listsEnhancements) {
    kindWords.push(V.kind_enhancement);
    if (readsIncludes) {
      kindWords.push(
        keptKinds.includes('class') ? V.kind_class_includes : V.kind_includes,
      );
    }
  }
  if (actions.some((action) => action !== 'list')) {
    kindWords.push(V.kind_content);
  }
  return {
    ...readStatement(
      actions,
      VERSION_TARGETS,
      FIELD_TEXTS.HandlerVersionHistoryActions.statement,
    ),
    inputSchema: readSchema(variant, actions, VERSION_TARGETS, {
      fields: {
        object_type: z.enum(keptKinds).describe(kindWords.join(' ')),
      },
      texts: FIELD_TEXTS.HandlerVersionHistory,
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

import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import type {
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import * as z from 'zod';
import {
  answer,
  answerPayload,
  answerThrown,
  failedPayloadOf,
  isCredentialPayload,
  type ListedAnswer,
  listedAnswer,
  type McpResult,
} from '../../../lib/answer';
import { failureOf } from '../../../lib/auth/failures';
import {
  type PhaseResult,
  runPhase,
  withSequentialFallback,
} from '../../../lib/batch/phases';
import { withSystemKindOf } from '../../../lib/connectionFactory';
import {
  type DescriptionParts,
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import {
  about,
  asJsonResult,
  asTextResult,
  byListing,
  type DetailLevel,
  declared,
  type Head,
  headLines,
  headShape,
  type LabelOf,
  type ListAnswerTable,
  type Listing,
  listAnswerAt,
  listingModes,
  partsByKind,
  partsOf,
  type RowSchemas,
  rows,
  type TerseListing,
  type TextResult,
  terseListing,
  values,
  type Written,
  wireAnswer,
  within,
  writeJsonList,
  writeListing,
  writeWhole,
} from '../../../lib/detail';
import {
  DUMP_FILTERS,
  dumpFiltersRefusal,
  isOperand,
  serviceFilterRefusal,
  unrecordedObjectNote,
} from '../../../lib/dumpFilters';
import { withInCallSchema } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonValue } from '../../../lib/json';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import { afterLast } from '../../../lib/plainText';
import type {
  IFeedDescriptor,
  IFeedEntry,
  IGatewayErrorEntry,
  ISystemMessageEntry,
} from '../../../lib/readings';
import {
  analyseException,
  feedEntries,
  feedGatewayErrors,
  feedSystemMessages,
} from '../../../lib/readings';
import {
  ASSEMBLED_DETAIL_SHAPE,
  detailOf,
  levelOf,
} from '../../../lib/strategies/detail';
import {
  FEED_PAGE_MAX,
  type FeedPage,
  feedPage,
  feedPages,
} from '../../../lib/strategies/feedPages';
import {
  type FeedVariants,
  feedVariantsOf,
} from '../../../lib/strategies/feedVariants';
import { ourFeeds } from '../../../lib/strategies/resultSets';
import { atStep } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';
import {
  type GatewayRoute,
  gatewayQueryOf,
  gatewayWindowRefusal,
  type RoutedGatewayErrors,
  routeGatewayErrors,
} from './gatewayErrorRoute';

/** A page of a feed as answered, in this order. */
type FeedPageAnswer<T> = {
  success: true;
  feed_type: string;
  /** Said first where the page may not hold every entry asked for. */
  partial?: string;
  /** Where the entries were read: adt (the feed) or sql (the Gateway error log's tables). */
  route?: GatewayRoute;
  count: number;
  entries: T[];
  next_to?: string;
  incomplete_second?: string;
};

/** RuntimeListFeeds's arguments but `background`. */
const FIELDS = {
  feed_type: z
    .enum([
      'descriptors',
      'variants',
      'dumps',
      'system_messages',
      'gateway_errors',
    ])
    .optional()
    .describe(
      'Feed to read. "descriptors" lists available feeds, "variants" lists feed variants, others read that specific feed. Default: descriptors.',
    ),
  feed_types: z
    .array(
      z.enum([
        'descriptors',
        'variants',
        'dumps',
        'system_messages',
        'gateway_errors',
      ]),
    )
    .optional()
    .describe(
      'Several feeds, read together with the same filters (give this or feed_type).',
    ),
  user: z
    .string()
    .optional()
    .describe('Entries of this SAP user (exact match).'),
  runtime_error: z
    .string()
    .optional()
    .describe('Dumps whose runtime error contains this text, in any case.'),
  exception: z
    .string()
    .optional()
    .describe('Dumps whose exception class contains this text, in any case.'),
  object_name: z
    .string()
    .optional()
    .describe(
      'Dumps whose terminated object name contains this text, in any case.',
    ),
  package: z
    .string()
    .optional()
    .describe('Dumps whose object package contains this text, in any case.'),
  component: z
    .string()
    .optional()
    .describe(
      'Dumps whose application component contains this text, in any case.',
    ),
  service: z
    .string()
    .optional()
    .describe(
      'Gateway errors of this service (its technical name), exact match. Gateway errors only.',
    ),
  max_results: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      `Most entries to return, a whole number of at least 1; absent, every entry of the range. SAP answers at most ${FEED_PAGE_MAX} per request and the pages are read in turn. An answer holds whole seconds, so it may hold a few entries fewer, or a crowded second more, than asked.`,
    ),
  from: z
    .string()
    .optional()
    .describe(
      'Start of time range in YYYYMMDDHHMMSS format (UTC). The gateway_errors feed ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (# route sql), else the answer says first it is partial (# partial).',
    ),
  to: z
    .string()
    .optional()
    .describe(
      'End of time range in YYYYMMDDHHMMSS format, inclusive; pass a previous next_to here to read on.',
    ),
  ...ASSEMBLED_DETAIL_SHAPE,
};

/**
 * One feed (`feed_type`, by default the descriptors) or a non-empty
 * `feed_types` alone; for one feed, the dumps filters only on the dumps
 * feed, each a single operand.
 */
function oneFeedForm(
  args: {
    feed_type?: string | undefined;
    feed_types?: readonly string[] | undefined;
    user?: string | undefined;
    runtime_error?: string | undefined;
    exception?: string | undefined;
    object_name?: string | undefined;
    package?: string | undefined;
    component?: string | undefined;
    service?: string | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  const refuse = (message: string, path: string) =>
    ctx.addIssue({ code: 'custom', message, path: [path] });
  if (args.feed_types !== undefined) {
    if (args.feed_type !== undefined || args.feed_types.length === 0) {
      refuse(
        'Give exactly one of feed_type or feed_types (a non-empty list of feed types).',
        'feed_types',
      );
    }
    return;
  }
  const feedType = args.feed_type ?? 'descriptors';
  const refused =
    dumpFiltersRefusal(feedType, args) ??
    serviceFilterRefusal(feedType, args.service);
  if (refused !== undefined) refuse(refused.words, refused.path);
}

type RuntimeListFeedsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The dumps feed's `$query` for the filters given — `and ( … )` of one
 * condition per filter — or nothing when none is.
 */
export function dumpQueryOf(args: RuntimeListFeedsArgs): string | undefined {
  const conditions: string[] = [];
  for (const [param, attribute, operator] of DUMP_FILTERS) {
    const value = args[param]?.trim();
    if (!value) continue;
    if (!isOperand(value)) {
      throw new Error(
        `${param} must not contain blanks, commas or parentheses: "${value}"`,
      );
    }
    conditions.push(`${operator} ( ${attribute} , ${value} )`);
  }
  return conditions.length > 0
    ? `and ( ${conditions.join(' , ')} )`
    : undefined;
}

/**
 * The id `RuntimeGetDumpById` takes: the last segment of the entry's URI
 * (`/sap/bc/adt/vit/runtime/dumps/<id>`), as it stands in that URI.
 */
export function dumpIdOf(uri: string): string {
  return afterLast(uri, '/runtime/dumps/');
}

/**
 * The feeds client with each entries reading wrapped to keep SAP's next page
 * link — `ourFeeds` otherwise, so every other slot reads as it did.
 */
function pagedFeeds(
  connection: HandlerContext['connection'],
  logger: HandlerContext['logger'],
) {
  return new AdtRuntimeClient(connection, logger).getFeeds({
    ...ourFeeds,
    entries: feedPage(feedEntries),
    systemMessages: feedPage(feedSystemMessages),
    gatewayErrors: feedPage(feedGatewayErrors),
  });
}

/** What a feed read answered, by feed: the payload each level formats. */
export type FeedShown =
  | {
      readonly feed: 'descriptors';
      readonly answered: { count: number; entries: readonly IFeedDescriptor[] };
    }
  | {
      readonly feed: 'variants';
      readonly answered: { count: number; entries: readonly FeedVariants[] };
    }
  | {
      readonly feed: 'dumps';
      readonly answered: FeedPageAnswer<DumpEntry>;
    }
  | {
      readonly feed: 'system_messages';
      readonly answered: FeedPageAnswer<ISystemMessageEntry>;
    }
  | {
      readonly feed: 'gateway_errors';
      readonly answered: FeedPageAnswer<IGatewayErrorEntry>;
    };

/** One variant of a feed. */
type FeedVariant = FeedVariants['variants'][number];

/** One row of the variants feed: a feed with one of its variants, or with none. */
interface VariantRow {
  readonly feed: string;
  readonly variant: FeedVariant | undefined;
}

/** The variants feed as its rows: every variant of every feed, a feed without any once. */
interface VariantRows {
  readonly rows: readonly VariantRow[];
}

/** Every variant of every feed; a feed without variants is one row with none. */
function variantRows(feeds: readonly FeedVariants[]): VariantRow[] {
  return feeds.flatMap((feed): VariantRow[] =>
    feed.variants.length === 0
      ? [{ feed: feed.feed, variant: undefined }]
      : feed.variants.map((variant) => ({ feed: feed.feed, variant })),
  );
}

/** A feed's answer, by its feed. */
type FeedAnswer<F extends FeedShown['feed']> = Extract<
  FeedShown,
  { readonly feed: F }
>['answered'];

/** A feed's answer as its terse listing reads it: under the member its feed names. */
export interface FeedTerse {
  readonly heads: readonly Head<LabelOf<typeof FEED_HEADS>>[];
  readonly descriptors?: FeedAnswer<'descriptors'> | undefined;
  readonly variants?: VariantRows | undefined;
  readonly dumps?: FeedAnswer<'dumps'> | undefined;
  readonly system_messages?: FeedAnswer<'system_messages'> | undefined;
  readonly gateway_errors?: FeedAnswer<'gateway_errors'> | undefined;
}

/** The heads a feed's listing opens with. */
export const FEED_HEADS = [
  headShape(
    'partial',
    'said first where the page may not hold every entry asked for: what ADT served, and how to read the rest',
  ),
  headShape('feed', 'the feed read'),
  headShape(
    'route',
    'where the entries were read: adt (the feed) or sql (the Gateway error log tables)',
  ),
  headShape('count', 'how many items it holds'),
  headShape('next_to', 'where the next read starts when more remain'),
  headShape(
    'incomplete_second',
    'the second holding more items than one read gives',
  ),
];

/** Each feed's entries: one row per entry — a feed without variants one row with none. */
export const FEED_SCHEMAS: RowSchemas<FeedTerse> = {
  // The feed, its count and SAP's paging, before its entries.
  heads: headLines('heads', FEED_HEADS),
  descriptors: within<FeedAnswer<'descriptors'>, 'descriptors'>('descriptors', {
    entries: about(
      'for each feed there is',
      rows('entries', {
        header: 'always',
        columns: [
          { name: 'id', means: 'its ID', cell: (e: IFeedDescriptor) => e.id },
          {
            name: 'title',
            means: 'its title',
            cell: (e: IFeedDescriptor) => e.title,
          },
          {
            name: 'category',
            means: 'its category',
            cell: (e: IFeedDescriptor) => e.category ?? '',
          },
        ],
      }),
    ),
  }),
  variants: within<VariantRows, 'variants'>('variants', {
    // Every variant of every feed; a feed without variants a row with none.
    rows: about(
      'for each variant of a feed',
      rows('rows', {
        columns: [
          {
            name: 'feed',
            means: 'its feed',
            cell: (row: VariantRow) => row.feed,
          },
          {
            name: 'title',
            means: 'its title',
            cell: (row: VariantRow) => row.variant?.title ?? '',
          },
          {
            name: 'query',
            means: 'its query',
            cell: (row: VariantRow) => row.variant?.query ?? '',
          },
          {
            name: 'is_default',
            means: 'whether it is the default',
            cell: (row: VariantRow) =>
              row.variant === undefined ? '' : String(row.variant.is_default),
          },
        ],
        header: 'always',
      }),
    ),
  }),
  dumps: within<FeedAnswer<'dumps'>, 'dumps'>('dumps', {
    entries: about(
      'for each short dump, newest first',
      rows('entries', {
        header: 'always',
        columns: [
          {
            name: 'dump_id',
            means: 'its dump ID',
            cell: (e: DumpEntry) => e.dump_id,
          },
          {
            name: 'updated',
            means: 'when it happened',
            cell: (e: DumpEntry) => e.updated,
          },
          {
            name: 'runtime_error',
            means: 'its runtime error',
            cell: (e: DumpEntry) => e.runtime_error ?? '',
          },
          {
            name: 'program',
            means: 'the terminated ABAP program',
            cell: (e: DumpEntry) => e.program ?? '',
          },
          {
            name: 'user',
            means: 'the user it happened to',
            cell: (e: DumpEntry) => e.user ?? '',
          },
          {
            name: 'title',
            means: 'its title',
            cell: (e: DumpEntry) => e.title,
          },
        ],
      }),
    ),
  }),
  system_messages: within<FeedAnswer<'system_messages'>, 'system_messages'>(
    'system_messages',
    {
      entries: about(
        'for each system message',
        rows('entries', {
          header: 'always',
          columns: [
            {
              name: 'id',
              means: 'its ID',
              cell: (e: ISystemMessageEntry) => e.id ?? e.messageId ?? '',
            },
            {
              name: 'createdOn',
              means: 'when it was created',
              cell: (e: ISystemMessageEntry) => e.createdOn ?? '',
            },
            {
              name: 'author',
              means: 'its author',
              cell: (e: ISystemMessageEntry) => e.author ?? e.createdBy ?? '',
            },
            {
              name: 'title',
              means: 'its title',
              cell: (e: ISystemMessageEntry) => e.title ?? '',
            },
          ],
        }),
      ),
    },
  ),
  gateway_errors: within<FeedAnswer<'gateway_errors'>, 'gateway_errors'>(
    'gateway_errors',
    {
      entries: about(
        'for each SAP Gateway error',
        rows('entries', {
          header: 'always',
          columns: [
            {
              name: 'dateTime',
              means: 'when it happened',
              cell: (e: IGatewayErrorEntry) => e.dateTime ?? '',
            },
            {
              name: 'username',
              means: 'the user it happened to',
              cell: (e: IGatewayErrorEntry) => e.username ?? '',
            },
            {
              name: 'type',
              means: 'its type',
              cell: (e: IGatewayErrorEntry) => e.type ?? '',
            },
            {
              name: 'httpStatus',
              means: 'its HTTP status code as SAP wrote it, empty when absent',
              cell: (e: IGatewayErrorEntry) => e.httpStatus ?? '',
            },
            {
              name: 'messageCode',
              means:
                'its message class and number as SAP wrote them, empty when absent',
              cell: (e: IGatewayErrorEntry) => e.messageCode ?? '',
            },
            {
              name: 'shortText',
              means: 'its short text',
              cell: (e: IGatewayErrorEntry) => e.shortText ?? '',
            },
            {
              name: 'service',
              means:
                'its service name, where it was read from the log table (route sql); empty from ADT',
              cell: (e: IGatewayErrorEntry) => e.serviceName ?? '',
            },
            {
              name: 'program',
              means:
                'the program it was raised in, where it was read from the log table (route sql); empty from ADT',
              cell: (e: IGatewayErrorEntry) => e.sourceProgram ?? '',
            },
            {
              name: 'link',
              means: 'its detailUri: the link its detail is read by',
              cell: (e: IGatewayErrorEntry) => e.detailUri ?? '',
            },
          ],
        }),
      ),
    },
  ),
};

/** The feeds a call reads one of, by `feed_type`. */
const FEEDS = [
  'descriptors',
  'variants',
  'dumps',
  'system_messages',
  'gateway_errors',
] as const satisfies readonly FeedShown['feed'][];

/** A feed's reading holding that feed's answer alone, beside its heads. */
type FeedTerseOf<F extends FeedShown['feed']> = Pick<FeedTerse, 'heads' | F>;

/**
 * Each feed's listing — its tool's mode and its writer's declaration: its
 * head lines, then its entries, by the writer's own schemas
 * (`FEED_SCHEMAS`) of the heads and of that feed, the only member its
 * reading holds.
 */
const FEED_DECLARATIONS = {
  descriptors: {
    heads: [],
    lists: {
      heads: FEED_SCHEMAS.heads,
      descriptors: FEED_SCHEMAS.descriptors,
    } satisfies RowSchemas<FeedTerseOf<'descriptors'>>,
  },
  variants: {
    heads: [],
    lists: {
      heads: FEED_SCHEMAS.heads,
      variants: FEED_SCHEMAS.variants,
    } satisfies RowSchemas<FeedTerseOf<'variants'>>,
  },
  dumps: {
    heads: [],
    lists: {
      heads: FEED_SCHEMAS.heads,
      dumps: FEED_SCHEMAS.dumps,
    } satisfies RowSchemas<FeedTerseOf<'dumps'>>,
  },
  system_messages: {
    heads: [],
    lists: {
      heads: FEED_SCHEMAS.heads,
      system_messages: FEED_SCHEMAS.system_messages,
    } satisfies RowSchemas<FeedTerseOf<'system_messages'>>,
  },
  gateway_errors: {
    heads: [],
    lists: {
      heads: FEED_SCHEMAS.heads,
      gateway_errors: FEED_SCHEMAS.gateway_errors,
    } satisfies RowSchemas<FeedTerseOf<'gateway_errors'>>,
  },
} as const;

/** Each feed's terse listing. */
export const FEED_LISTINGS: Readonly<Record<FeedShown['feed'], TerseListing>> =
  {
    descriptors: terseListing(FEED_DECLARATIONS.descriptors),
    variants: terseListing(FEED_DECLARATIONS.variants),
    dumps: terseListing(FEED_DECLARATIONS.dumps),
    system_messages: terseListing(FEED_DECLARATIONS.system_messages),
    gateway_errors: terseListing(FEED_DECLARATIONS.gateway_errors),
  };

/**
 * One page of one feed of entries, as the compact `HandlerFeed` lists it:
 * the dumps, the system messages or the Gateway errors, under the feed's
 * heads — the feeds' own schemas, the descriptors and variants unread.
 */
export const FEED_PAGE_PARTS: DescriptionParts = {
  tag: 'read-only',
  purpose: purpose(
    'Lists one page of the short dumps, system messages or SAP Gateway errors of an ABAP system, newest first, by user, object and time.',
  ),
  notes: [longRunning],
};

/** A list call's part heads: a failed feed under its `# feed` line and its `# error`. */
const FEED_PART_HEADS = [
  headShape('feed', 'the feed asked, when its read failed'),
  headShape('error', 'what SAP answered when its read failed'),
];

/** A failed feed's heads: its name and what SAP answered. */
const failedFeedHeads = ({ feed, answer, read }: AnsweredFeed) =>
  read === undefined
    ? [
        { head: 'feed' as const, value: feed },
        { head: 'error' as const, value: JSON.stringify(answer) },
      ]
    : [];

/**
 * A list call's lists: each feed asked a part of its feed's kind — its
 * failure, or its own listing, by that feed's declaration.
 */
const FEEDS_LIST_CALL_LISTS = {
  answered: partsByKind<AnsweredFeed, 'answered', 'feed'>(
    'answered',
    'feed',
    (kind) => ({
      descriptors: kind(
        'descriptors',
        failedFeedHeads,
        'read',
        byListing(FEED_DECLARATIONS.descriptors, () => []),
        FEED_PART_HEADS,
      ),
      variants: kind(
        'variants',
        failedFeedHeads,
        'read',
        byListing(FEED_DECLARATIONS.variants, () => []),
        FEED_PART_HEADS,
      ),
      dumps: kind(
        'dumps',
        failedFeedHeads,
        'read',
        byListing(FEED_DECLARATIONS.dumps, () => []),
        FEED_PART_HEADS,
      ),
      system_messages: kind(
        'system_messages',
        failedFeedHeads,
        'read',
        byListing(FEED_DECLARATIONS.system_messages, () => []),
        FEED_PART_HEADS,
      ),
      gateway_errors: kind(
        'gateway_errors',
        failedFeedHeads,
        'read',
        byListing(FEED_DECLARATIONS.gateway_errors, () => []),
        FEED_PART_HEADS,
      ),
    }),
    'feed',
  ),
};

/** A list call's listing: no heads of its own, a part per feed. */
const FEEDS_LIST_CALL_DECLARATION = { heads: [], lists: FEEDS_LIST_CALL_LISTS };

export const TOOL_DEFINITION = {
  name: 'RuntimeListFeeds',
  listing: listingModes({
    descriptors: {
      when: [
        { argument: 'feed_types', stated: false },
        {
          argument: 'feed_type',
          equals: 'descriptors',
          default: 'descriptors',
        },
      ],
      declaration: FEED_DECLARATIONS.descriptors,
    },
    variants: {
      when: [
        { argument: 'feed_types', stated: false },
        { argument: 'feed_type', equals: 'variants', default: 'descriptors' },
      ],
      declaration: FEED_DECLARATIONS.variants,
    },
    dumps: {
      when: [
        { argument: 'feed_types', stated: false },
        { argument: 'feed_type', equals: 'dumps', default: 'descriptors' },
      ],
      declaration: FEED_DECLARATIONS.dumps,
    },
    system_messages: {
      when: [
        { argument: 'feed_types', stated: false },
        {
          argument: 'feed_type',
          equals: 'system_messages',
          default: 'descriptors',
        },
      ],
      declaration: FEED_DECLARATIONS.system_messages,
    },
    gateway_errors: {
      when: [
        { argument: 'feed_types', stated: false },
        {
          argument: 'feed_type',
          equals: 'gateway_errors',
          default: 'descriptors',
        },
      ],
      declaration: FEED_DECLARATIONS.gateway_errors,
    },
    listCall: {
      when: [{ argument: 'feed_types', stated: true }],
      declaration: FEEDS_LIST_CALL_DECLARATION,
    },
  }),
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Lists the short dumps, system messages or SAP Gateway errors of an ABAP system by user and time, or the runtime feeds there are and their variants.',
    ),
    notes: [longRunning],
  }),
  inputSchema: withInCallSchema(
    z
      .object({ background: LONG_BACKGROUND_FIELD, ...FIELDS })
      .superRefine(oneFeedForm),
    z.object(FIELDS).superRefine(oneFeedForm),
  ),
} as const;

/**
 * A dump entry as the dumps feed answers it: the entry, its id, and what its
 * categories and author name — the runtime error, the terminated program
 * (`IFeedEntry.terms`, in SAP's order) and the user. The entry's `author`
 * and `category` are those values again, and its `id` and `link` the address
 * its `dump_id` ends, so each is answered once, by these names; its `content`
 * is empty in the feed and answered only where it is not.
 */
interface DumpEntry extends Pick<IFeedEntry, 'title' | 'updated'> {
  readonly dump_id: string;
  readonly content?: string | undefined;
  readonly runtime_error?: string | undefined;
  readonly program?: string | undefined;
  readonly user?: string | undefined;
}

/** A dumps feed entry as answered: its id, runtime error, terminated program and user beside it. */
function dumpEntryOf(entry: IFeedEntry): DumpEntry {
  const [runtimeError, program] = entry.terms ?? [];
  return {
    dump_id: dumpIdOf(entry.id),
    ...(runtimeError === undefined ? {} : { runtime_error: runtimeError }),
    ...(program === undefined ? {} : { program }),
    ...(entry.author === undefined ? {} : { user: entry.author }),
    title: entry.title,
    updated: entry.updated,
    ...(entry.content === '' ? {} : { content: entry.content }),
  };
}

/** A feed's heads: the feed, its count, and SAP's paging where it has more. */
function feedHeads(shown: FeedShown): Head<LabelOf<typeof FEED_HEADS>>[] {
  const paged =
    shown.feed === 'descriptors' || shown.feed === 'variants'
      ? {
          next_to: undefined,
          incomplete_second: undefined,
          partial: undefined,
          route: undefined,
        }
      : shown.answered;
  return [
    ...(paged.partial
      ? [{ head: 'partial' as const, value: paged.partial }]
      : []),
    { head: 'feed' as const, value: shown.feed },
    ...(paged.route ? [{ head: 'route' as const, value: paged.route }] : []),
    { head: 'count' as const, value: String(shown.answered.count) },
    ...(paged.next_to
      ? [{ head: 'next_to' as const, value: paged.next_to }]
      : []),
    ...(paged.incomplete_second
      ? [{ head: 'incomplete_second' as const, value: paged.incomplete_second }]
      : []),
  ];
}

/** A feed's terse text: TSV under its `# feed` and `# count` lines, every entry a row. */
export function terseFeedText(shown: FeedShown): Written<string> {
  const heads = feedHeads(shown);
  switch (shown.feed) {
    case 'descriptors':
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].descriptors,
        heads: [],
        reading: { heads, descriptors: shown.answered },
      });
    case 'variants':
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].variants,
        heads: [],
        reading: {
          heads,
          variants: { rows: variantRows(shown.answered.entries) },
        },
      });
    case 'dumps':
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].dumps,
        heads: [],
        reading: { heads, dumps: shown.answered },
      });
    case 'system_messages':
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].system_messages,
        heads: [],
        reading: { heads, system_messages: shown.answered },
      });
    case 'gateway_errors':
      return writeListing({
        declaration: TOOL_DEFINITION.listing[declared].gateway_errors,
        heads: [],
        reading: { heads, gateway_errors: shown.answered },
      });
  }
}

/**
 * What `RuntimeListFeeds` answers at each `detail`, selected by the handler
 * before the reads (`src/lib/detail`): terse a feed's rows as TSV, medium,
 * full and raw the former JSON, every field.
 */
const FEED_ANSWERS: ListAnswerTable<FeedShown, string | object> = {
  terse: terseFeedText,
  // The feed's answer whole, as it is: complete by construction — the
  // Gateway errors and the dumps one line each, as at terse; full holds every
  // field read.
  medium: (shown) =>
    shown.feed === 'gateway_errors' || shown.feed === 'dumps'
      ? terseFeedText(shown)
      : writeWhole(shown.answered),
  full: (shown) => shown.answered,
  raw: (shown) => shown.answered,
};

/**
 * Each answered feed's read, by the answer it became: a list call writes
 * every feed's terse text from these by the listing writer, never by splicing
 * the single answers' texts.
 */
const readsOf = new WeakMap<McpResult, FeedShown>();

/** One feed's answer at its level, its read kept for a list call. */
async function feedsOf(
  context: HandlerContext,
  args: RuntimeListFeedsArgs,
  shown: (feed: FeedShown) => string | object,
): Promise<McpResult> {
  const seen: { read?: FeedShown } = {};
  const result = await feedOf(context, args, (feed) => {
    seen.read = feed;
    return shown(feed);
  });
  if (seen.read !== undefined && !result.isError) {
    readsOf.set(result, seen.read);
  }
  return result;
}

async function feedOf(
  context: HandlerContext,
  args: RuntimeListFeedsArgs,
  shown: (feed: FeedShown) => string | object,
): Promise<McpResult> {
  const { connection, logger } = context;
  const feeds = new AdtRuntimeClient(connection, logger).getFeeds(ourFeeds);
  const feedType = args?.feed_type ?? 'descriptors';

  // A feed of a `feed_types` list answers the refusal as its own entry.
  const refused =
    dumpFiltersRefusal(feedType, args) ??
    serviceFilterRefusal(feedType, args?.service);
  if (refused !== undefined) return return_error(new Error(refused.words));

  let query: string | undefined;
  try {
    query = feedType === 'dumps' ? dumpQueryOf(args ?? {}) : undefined;
  } catch (thrown) {
    return return_error(thrown);
  }

  // The request's own filters, the same on every page; `feedPages` supplies
  // `$top` and `to` per page.
  const base = {
    user: args?.user,
    query,
    from: args?.from,
  };
  const paging = { maxResults: args?.max_results, to: args?.to };
  const pageOf = <T>(page: FeedPage<T>) => {
    const answered: FeedPageAnswer<T> = {
      success: true,
      feed_type: feedType,
      count: page.entries.length,
      entries: page.entries,
    };
    if (page.next_to) answered.next_to = page.next_to;
    if (page.incomplete_second) {
      answered.incomplete_second = page.incomplete_second;
    }
    return answered;
  };

  // Five separate `answer()` calls, not one `call()` with a branch per
  // `feed_type`: `feeds.list()`/`variants()`/`dumps()`/`systemMessages()`/
  // `gatewayErrors()` each answer a different `T`
  // (`IFeedDescriptor[]`/`IFeedVariant[]`/`IFeedEntry[]`/
  // `ISystemMessageEntry[]`/`IGatewayErrorEntry[]`), none of them exported by
  // name from `@mcp-abap-adt/adt-clients` to write a union with — same
  // reason as the profiler handlers (see `handleRuntimeGetProfilerTraceData.
  // ts`'s header). The projection is identical across all five, so it is
  // shared; only the call differs.
  const project = <E>(entries: readonly E[]) => ({
    success: true,
    feed_type: feedType,
    count: entries.length,
    entries,
  });

  switch (feedType) {
    case 'descriptors':
      return answer(
        { tool: 'RuntimeListFeeds', detail: detailOf(args) },
        () => feeds.list({ analyse: analyseException }),
        (entries) => shown({ feed: 'descriptors', answered: project(entries) }),
      );
    case 'variants':
      // On premise each feed's query variants come inside the feed list —
      // `feed:queryVariants` in every `atom:entry` of `GET /sap/bc/adt/feeds`
      // — while `GET /sap/bc/adt/feeds/variants?category=…` answered 200 with
      // an empty body for every feed id the system lists (2026-09-26). So the
      // variants are a reading of the answer `list()` already fetches: the
      // same request, with this repository's reading in the `feeds` slot
      // (feedVariantsOf) in place of the library's, which keeps the feeds and
      // drops their variants. No category is needed, and none is invented.
      return answer(
        { tool: 'RuntimeListFeeds', detail: detailOf(args) },
        () =>
          new AdtRuntimeClient(connection, logger)
            .getFeeds({ ...ourFeeds, feeds: feedVariantsOf })
            .list({ analyse: analyseException }),
        (entries) => shown({ feed: 'variants', answered: project(entries) }),
      );
    case 'dumps': {
      // Each page read by the entries reading with its next link kept.
      const dumps = pagedFeeds(connection, logger);
      return answer(
        { tool: 'RuntimeListFeeds', detail: detailOf(args) },
        () =>
          feedPages<IFeedEntry>(
            (page) =>
              dumps.dumps({
                ...base,
                ...page,
                analyse: analyseException,
              }),
            paging,
            { keyOf: (entry) => entry.id, stampOf: (entry) => entry.updated },
          ),
        (page) =>
          shown({
            feed: 'dumps',
            answered: notedFirst(
              unrecordedObjectNote(args),
              pageOf({ ...page, entries: page.entries.map(dumpEntryOf) }),
            ),
          }),
      );
    }
    case 'system_messages': {
      const messages = pagedFeeds(connection, logger);
      return answer(
        { tool: 'RuntimeListFeeds', detail: detailOf(args) },
        () =>
          feedPages<ISystemMessageEntry>(
            (page) =>
              messages.systemMessages({
                ...base,
                ...page,
                analyse: analyseException,
              }),
            paging,
            // A message is identified by its entry id, and the feed is
            // ordered by its `atom:updated` (adt-strategies 0.28.0: SAP
            // writes no validity; `validFrom` read the creation time).
            {
              keyOf: (entry) => entry.id ?? entry.messageId ?? '',
              stampOf: (entry) => entry.updated,
            },
          ),
        (page) => shown({ feed: 'system_messages', answered: pageOf(page) }),
      );
    }
    case 'gateway_errors': {
      const window = gatewayWindowOf(args);
      const unsendable = gatewayWindowRefusal(window);
      if (unsendable !== undefined) return return_error(new Error(unsendable));
      const errors = pagedFeeds(connection, logger);
      let routed: RoutedGatewayErrors | undefined;
      return answer(
        { tool: 'RuntimeListFeeds', detail: detailOf(args) },
        async () => {
          const read = await feedPages<IGatewayErrorEntry>(
            (page) =>
              errors.gatewayErrors({
                ...base,
                // `user` and `service` in ADT's `$query`.
                query: gatewayQueryOf(window),
                ...page,
                analyse: analyseException,
              }),
            paging,
            // An error is identified by its entry id (adt-strategies 0.28.0:
            // `transactionId` is the summary's cell now, the `atom:id` is
            // `id`), and the feed is ordered by its date and time.
            {
              keyOf: (entry) =>
                entry.id ??
                `${entry.transactionId ?? ''}|${entry.dateTime ?? ''}`,
              stampOf: (entry) => entry.dateTime,
            },
          );
          if (!read.ok) return read;
          routed = await routeGatewayErrors(
            context,
            window,
            read.getResult().value.entries,
          );
          return read;
        },
        (page) =>
          shown({
            feed: 'gateway_errors',
            answered: routedPage(pageOf(page), routed),
          }),
      );
    }
    default: {
      const exhaustive: never = feedType;
      return return_error(
        new Error(`Unknown feed_type: ${String(exhaustive)}`),
      );
    }
  }
}

/** The most entries SAP answers in one request (measured). */
export const FEED_PAGE_CAP = FEED_PAGE_MAX;

const PAGE_FEEDS = {
  dumps: 'read dumps',
  system_messages: 'read system messages',
  gateway_errors: 'read gateway errors',
} as const;

/**
 * Compact: one page of a runtime feed — one request, answered as SAP gave it.
 * `top` is the request's `$top` (at most {@link FEED_PAGE_CAP}), `to` its
 * upper bound, and `next_to` the `to` of SAP's next link as it came; the
 * next link's page starts at the boundary second, inclusive.
 */
export async function handleRuntimeListFeedPage(
  context: HandlerContext,
  args: FeedPageArgs,
  tool = 'HandlerFeed',
) {
  // One page is one read: at `raw` its document, as SAP sent it.
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      { connection: context.connection, tool: tool, shape: 'one' },
      () => answeredFeedPage(context, { ...args, detail: 'full' }, tool),
    );
  }
  return answeredFeedPage(context, args, tool);
}

/** What one page of a feed is asked with. */
type FeedPageArgs = Omit<RuntimeListFeedsArgs, 'feed_type'> & {
  feed_type?: keyof typeof PAGE_FEEDS | undefined;
  top?: number | undefined;
};

async function answeredFeedPage(
  context: HandlerContext,
  args: FeedPageArgs,
  tool: string,
) {
  const { connection, logger } = context;
  const feedType = args?.feed_type ?? 'dumps';
  const step = PAGE_FEEDS[feedType];
  // `HandlerFeed`'s schema holds the rules: `top` one page at most, the
  // dumps filters on the dumps feed alone, each one operand.
  const top = args?.top;
  let query: string | undefined;
  try {
    query = feedType === 'dumps' ? dumpQueryOf(args ?? {}) : undefined;
  } catch (thrown) {
    return return_error(thrown);
  }
  const base = { user: args?.user, query, from: args?.from };
  const page = { maxResults: top, to: args?.to };
  const feeds = pagedFeeds(connection, logger);
  // The page at the level asked, as RuntimeListFeeds answers a feed (compact
  // parity): terse its rows, medium and full the JSON.
  const atLevel = listAnswerAt(FEED_ANSWERS, levelOf(args));
  const shown = <T>(read: FeedPage<T>) => {
    const answered: FeedPageAnswer<T> = {
      success: true,
      feed_type: feedType,
      count: read.entries.length,
      entries: read.entries,
    };
    if (read.next_to) answered.next_to = read.next_to;
    return answered;
  };
  switch (feedType) {
    case 'dumps':
      return answer(
        { tool, detail: detailOf(args) },
        () =>
          atStep(step, () =>
            feeds.dumps({ ...base, ...page, analyse: analyseException }),
          )(),
        (read: FeedPage<IFeedEntry>) =>
          atLevel({
            feed: 'dumps',
            answered: notedFirst(
              unrecordedObjectNote(args),
              shown({ ...read, entries: read.entries.map(dumpEntryOf) }),
            ),
          }),
      );
    case 'system_messages':
      return answer(
        { tool, detail: detailOf(args) },
        () =>
          atStep(step, () =>
            feeds.systemMessages({
              ...base,
              ...page,
              analyse: analyseException,
            }),
          )(),
        (read: FeedPage<ISystemMessageEntry>) =>
          atLevel({ feed: 'system_messages', answered: shown(read) }),
      );
    default: {
      const window = gatewayWindowOf(args);
      const unsendable = gatewayWindowRefusal(window);
      if (unsendable !== undefined) return return_error(new Error(unsendable));
      let routed: RoutedGatewayErrors | undefined;
      return answer(
        { tool, detail: detailOf(args) },
        async () => {
          const read = await atStep(step, () =>
            feeds.gatewayErrors({
              ...base,
              // `user` and `service` in ADT's `$query`.
              query: gatewayQueryOf(window),
              ...page,
              analyse: analyseException,
            }),
          )();
          if (!read.ok) return read;
          routed = await routeGatewayErrors(
            context,
            window,
            read.getResult().value.entries,
          );
          return read;
        },
        (read: FeedPage<IGatewayErrorEntry>) =>
          atLevel({
            feed: 'gateway_errors',
            answered: routedPage(shown(read), routed),
          }),
      );
    }
  }
}

/** A page that says first what it cannot hold, where there is something to say. */
function notedFirst<T>(
  partial: string | undefined,
  page: FeedPageAnswer<T>,
): FeedPageAnswer<T> {
  return partial === undefined ? page : { partial, ...page };
}

/** A Gateway errors call's window: its time range and its filters. */
function gatewayWindowOf(args: {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly user?: string | undefined;
  readonly service?: string | undefined;
}) {
  return {
    from: args.from,
    to: args.to,
    user: args.user,
    service: args.service,
  };
}

/**
 * A Gateway errors page after its route: the routed errors in place of ADT's,
 * its partial note and route first; SAP's paging only where the route is ADT.
 */
function routedPage(
  page: FeedPageAnswer<IGatewayErrorEntry>,
  routed: RoutedGatewayErrors | undefined,
): FeedPageAnswer<IGatewayErrorEntry> {
  if (routed === undefined) return page;
  const { next_to, incomplete_second } = page;
  return {
    success: true,
    feed_type: page.feed_type,
    ...(routed.partial === undefined ? {} : { partial: routed.partial }),
    route: routed.route,
    count: routed.errors.length,
    entries: [...routed.errors],
    ...(routed.route === 'adt' && next_to !== undefined ? { next_to } : {}),
    ...(routed.route === 'adt' && incomplete_second !== undefined
      ? { incomplete_second }
      : {}),
  };
}

/** A request a feed's read made, waiting for its round. */
interface Asked {
  request: IAbapRequestOptions;
  resolve: (response: IAdtWireResponse) => void;
  reject: (error: unknown) => void;
}

/** One feed's read in the rounds: its request waiting, and the signal it was made. */
interface RoundState {
  asked: Promise<void>;
  signal: () => void;
  pending: Asked | undefined;
}

/** The fixed words of a request made once the rounds have ended. */
const ROUNDS_ENDED_WORDS =
  'the feeds read in envelopes have ended: no further request is sent';

/**
 * A connection for one feed's read whose requests wait for their round:
 * `ask` holds each one until the round sends it, and settles it with the
 * part's answer. It has `connection`'s system kind, as every view over a
 * connection has (`withSystemKindOf`).
 */
export function roundConnection(
  connection: HandlerContext['connection'],
  ask: (request: IAbapRequestOptions) => Promise<IAdtWireResponse>,
): HandlerContext['connection'] {
  // `getSessionType`, optional in the contract: this view states its session.
  const view: HandlerContext['connection'] & {
    getSessionType(): 'stateful' | 'stateless';
  } = {
    connect: () => connection.connect(),
    getBaseUrl: () => connection.getBaseUrl(),
    getSessionId: () => connection.getSessionId(),
    // A feed's requests go in the round's envelope, a stateless read: the
    // feed sets no session type of its own.
    setSessionType: (_type: 'stateful' | 'stateless') => undefined,
    getSessionType: (): 'stateful' | 'stateless' => 'stateless',
    makeAdtRequest(request: IAbapRequestOptions): Promise<IAdtWireResponse> {
      return ask(request);
    },
  };
  return withSystemKindOf(view, connection);
}

/** What the rounds answer: every feed's answer, or the one that ends the call. */
type RoundsOutcome = { answers: McpResult[] } | { ended: McpResult };

/**
 * Every feed's read (`read(i, connection)`, the sequential version's call)
 * on a connection of its own, its requests sent in rounds (spec §11): each
 * round is one envelope (`runPhase`) holding the one request every feed
 * still reading has made — the first GET of every feed, then the next page
 * of every feed still paging, which needs its own feed's previous answer.
 * A round is sent once every feed has made its request or answered. A
 * credential failure ends the call: SAP's `401` to any feed, the first in
 * the order of the feeds, is the call's answer and no further round is
 * sent; a refusal the connection throws is thrown, as `runPhase` throws it.
 */
async function feedsInRounds(
  context: HandlerContext,
  count: number,
  read: (
    i: number,
    connection: HandlerContext['connection'],
  ) => Promise<McpResult>,
): Promise<RoundsOutcome> {
  let ended = false;
  const states = Array.from({ length: count }, (): RoundState => {
    // Replaced by the promise's resolver, which its executor hands over at once.
    let signal: () => void = () => {};
    const asked = new Promise<void>((resolve) => {
      signal = resolve;
    });
    return { asked, signal, pending: undefined };
  });
  const settled = states.map((state, i) =>
    (async () =>
      read(
        i,
        roundConnection(
          context.connection,
          (request) =>
            new Promise<IAdtWireResponse>((resolve, reject) => {
              if (ended) {
                reject(new Error(ROUNDS_ENDED_WORDS));
                return;
              }
              state.pending = { request, resolve, reject };
              state.signal();
            }),
        ),
      ))().then(
      (value): PhaseResult<McpResult> => ({ ok: true, value }),
      (error: unknown): PhaseResult<McpResult> => ({ ok: false, error }),
    ),
  );
  /** Ends the rounds: every request waiting is refused, every read settles. */
  const end = async (error: unknown) => {
    ended = true;
    for (const state of states) {
      state.pending?.reject(error);
      state.pending = undefined;
    }
    await Promise.all(settled);
  };

  for (;;) {
    // Every feed has made its request or answered.
    await Promise.all(
      states.map((state, i) => Promise.race([state.asked, settled[i]])),
    );
    for (const [i, state] of states.entries()) {
      if (state.pending !== undefined) continue;
      const result = await settled[i];
      if (result?.ok && endsList(result.value)) {
        await end(new Error(ROUNDS_ENDED_WORDS));
        return { ended: result.value };
      }
    }
    const round: Asked[] = [];
    for (const state of states) {
      const asked = state.pending;
      if (asked === undefined) continue;
      state.pending = undefined;
      state.asked = new Promise<void>((resolve) => {
        state.signal = resolve;
      });
      round.push(asked);
    }
    if (round.length === 0) break;
    let answers: PhaseResult<IAdtWireResponse>[];
    try {
      answers = await runPhase(context, round, (asked, batch) =>
        batch.makeAdtRequest(asked.request),
      );
    } catch (error) {
      round.forEach((asked) => {
        asked.reject(error);
      });
      await end(error);
      throw error;
    }
    round.forEach((asked, k) => {
      const answer = answers[k];
      if (answer?.ok) asked.resolve(answer.value);
      else asked.reject(answer?.error);
    });
  }

  const answers: McpResult[] = [];
  for (const result of await Promise.all(settled)) {
    if (!result.ok) throw result.error;
    answers.push(result.value);
  }
  return { answers };
}

/** Whether an answer is a credential failure: it ends a call for several feeds. */
function endsList(result: McpResult): boolean {
  const failed = failedPayloadOf(result, 'read feed');
  return failed !== undefined && isCredentialPayload(failed);
}

/** What a list call answers from: the entries asked, and each one's answer. */
interface ListOf {
  readonly feedTypes: readonly FeedShown['feed'][];
  readonly results: readonly McpResult[];
}

/**
 * A list call's answer at each `detail`, selected through the table like
 * every other answer: terse one text written by the listing writer, the other
 * levels a JSON array of the entries.
 */
const LIST_ANSWERS: ListAnswerTable<ListOf, McpResult> = {
  terse: terseList,
  medium: jsonList,
  full: (list) => jsonList(list).answer,
  raw: (list) => jsonList(list).answer,
};

/** A list call's answer: one entry per asked, in the order asked, at the level asked. */
function listAnswer(
  feedTypes: readonly FeedShown['feed'][],
  results: readonly McpResult[],
  level: DetailLevel,
): McpResult {
  return listAnswerAt(LIST_ANSWERS, level)({ feedTypes, results });
}

/** A list call's terse text. */
function terseList({ feedTypes, results }: ListOf): Written<TextResult> {
  // Every feed's text written by the listing writer: a failure under its
  // escaped `# feed` line and one `# error` line; an answered one as its
  // own terse listing.
  const text = writeListing({
    declaration: TOOL_DEFINITION.listing[declared].listCall,
    heads: [],
    reading: {
      answered: results.flatMap((result, i): AnsweredFeed[] => {
        const feed = feedTypes[i];
        if (feed === undefined) return [];
        const shown = result.isError ? undefined : readsOf.get(result);
        return [answeredFeedOf(feed, answerPayload(result), shown)];
      }),
    },
  });
  return asTextResult(text);
}

/** One feed of a list call: its type, its answer, and its read when answered. */
export interface AnsweredFeedOf<F extends FeedShown['feed']> {
  readonly feed: F;
  readonly answer: JsonValue;
  readonly read: FeedTerseOf<F> | undefined;
}

/** One feed of a list call, of whichever feed. */
type AnsweredFeed = {
  readonly [F in FeedShown['feed']]: AnsweredFeedOf<F>;
}[FeedShown['feed']];

/** A list call's part of `feed`: its read, of that feed alone, where answered. */
function answeredFeedOf(
  feed: FeedShown['feed'],
  answer: JsonValue,
  shown: FeedShown | undefined,
): AnsweredFeed {
  const heads = shown === undefined ? [] : feedHeads(shown);
  switch (shown?.feed) {
    case 'descriptors':
      return {
        feed: 'descriptors',
        answer,
        read: { heads, descriptors: shown.answered },
      };
    case 'variants':
      return {
        feed: 'variants',
        answer,
        read: {
          heads,
          variants: { rows: variantRows(shown.answered.entries) },
        },
      };
    case 'dumps':
      return { feed: 'dumps', answer, read: { heads, dumps: shown.answered } };
    case 'system_messages':
      return {
        feed: 'system_messages',
        answer,
        read: { heads, system_messages: shown.answered },
      };
    case 'gateway_errors':
      return {
        feed: 'gateway_errors',
        answer,
        read: { heads, gateway_errors: shown.answered },
      };
    case undefined:
      return { feed, answer, read: undefined };
  }
}

/** A list call's entries as a JSON array. */
function jsonList({ feedTypes, results }: ListOf): Written<TextResult> {
  // Every answer one entry, written by the listing writer.
  return asJsonResult(
    writeJsonList(
      { answered: results.map(listedAnswer) },
      values('answered', ({ isError, answer, i }: ListedAnswer) =>
        ((isError, answer, i) =>
          isError ? { feed_type: feedTypes[i], error: answer } : answer)(
          isError,
          answer,
          i,
        ),
      ),
    ),
  );
}

/** The feeds read page by page: more than one request a call. */
const PAGED_FEEDS = new Set(['dumps', 'system_messages', 'gateway_errors']);

/**
 * The runtime feeds, one or several: the paged feeds' requests in ADT batch
 * envelopes, one round at a time; the sequential reads where the
 * destination has no communication batch. One feed of one request (the
 * descriptors or the variants) is sent as itself.
 *
 * At `raw` what ADT sent: the documents the call's reads answered, read
 * with the tool at full (`wireAnswer`, `src/lib/detail/wire.ts`).
 */
export async function handleRuntimeListFeeds(
  context: HandlerContext,
  args: RuntimeListFeedsArgs,
) {
  if (levelOf(args) === 'raw') {
    return wireAnswer(
      {
        connection: context.connection,
        tool: 'RuntimeListFeeds',
        shape: 'assembled',
      },
      () => answeredRuntimeListFeeds(context, { ...args, detail: 'full' }),
    );
  }
  return answeredRuntimeListFeeds(context, args);
}

async function answeredRuntimeListFeeds(
  context: HandlerContext,
  args: RuntimeListFeedsArgs,
) {
  const ctx = { tool: 'RuntimeListFeeds', detail: detailOf(args) };
  const shown = listAnswerAt(FEED_ANSWERS, levelOf(args));
  const listed = args?.feed_types;
  if (listed === undefined) {
    // The Gateway errors are one request — SAP sends them no next link
    // (measured on premise, 2026-12-25) — and their route may read the log
    // tables after it: sent as itself, never in a batch round.
    if (
      !PAGED_FEEDS.has(String(args?.feed_type)) ||
      args?.feed_type === 'gateway_errors'
    ) {
      return feedsOf(context, args, shown);
    }
    return withSequentialFallback<McpResult>(
      context,
      async () => {
        try {
          const outcome = await feedsInRounds(context, 1, (_i, connection) =>
            feedsOf({ ...context, connection }, args, shown),
          );
          return 'ended' in outcome ? outcome.ended : outcome.answers[0];
        } catch (error) {
          // A refusal the connection threw: as `answer()` renders a throw of
          // the sequential version's call.
          if (failureOf(error) === undefined) throw error;
          return answerThrown(error, ctx);
        }
      },
      () => feedsOf(context, args, shown),
    );
  }
  // The schema holds the rule: one feed, or a non-empty `feed_types`.
  const { feed_types: _list, ...rest } = args;
  const single = (
    feedType: RuntimeListFeedsArgs['feed_type'],
  ): RuntimeListFeedsArgs => ({
    ...rest,
    feed_type: feedType,
  });
  return withSequentialFallback<McpResult>(
    context,
    async () => {
      try {
        const outcome = await feedsInRounds(
          context,
          listed.length,
          (i, connection) =>
            feedsOf({ ...context, connection }, single(listed[i]), shown),
        );
        return 'ended' in outcome
          ? outcome.ended
          : listAnswer(listed, outcome.answers, levelOf(args));
      } catch (error) {
        if (failureOf(error) === undefined) throw error;
        return answerThrown(error, ctx);
      }
    },
    async () => {
      // One feed after another, each as the single call reads it; a
      // credential failure ends the call, and nothing after it is read.
      const results: McpResult[] = [];
      for (const feedType of listed) {
        const result = await feedsOf(context, single(feedType), shown);
        if (endsList(result)) return result;
        results.push(result);
      }
      return listAnswer(listed, results, levelOf(args));
    },
  );
}

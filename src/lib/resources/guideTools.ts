/**
 * FindGuide, ReadGuide and FindTool (owner, 2026-12-13): the guidance a
 * server's providers offer, made visible in `tools/list`. A provider
 * describes its pages (`guidePages`) and the tools it can tell about
 * (`toolCards`) from the server's view; the server registers these three
 * tools once its other tools are registered and the view is built, so
 * each schema lists only what this server serves (the kinds, the pages,
 * the facets). FindGuide and ReadGuide answer through
 * the resource port, as ListResources and ReadResource do on the same
 * pages.
 */
import * as z from 'zod';
import { ServerRefusal } from '../auth/serverRefusal.js';
import { purpose, toolDescription } from '../description/index.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../handlers/interfaces.js';
import type { JsonObject } from '../json.js';
import { matchesQuery } from './providers.js';

export const FIND_GUIDE = 'FindGuide';
export const READ_GUIDE = 'ReadGuide';
export const FIND_TOOL = 'FindTool';

/** The names of the guide tools. */
export const GUIDE_TOOL_NAMES: readonly string[] = [
  FIND_GUIDE,
  READ_GUIDE,
  FIND_TOOL,
];

/** Where a tool's schema page lives (`kind` `tool`). */
export const TOOL_PAGE_PREFIX = 'mcp-abap://guide/tool/';

/** What a guide page is about. */
export const GUIDE_KINDS = [
  'tools',
  'workaround',
  'library',
  'scripts',
  'tool',
] as const;

export type GuideKind = (typeof GUIDE_KINDS)[number];

/** What each kind holds, as FindGuide's schema says it. */
const KIND_WORDS: Readonly<Record<GuideKind, string>> = {
  tools:
    'a tool hint for one object class: its method, what each tool answers and how large, its pitfalls',
  workaround: 'what no tool does, and how a script does it',
  library:
    'a catalog of ready scripts, each with its args and what it returns, run by its URI',
  scripts: 'how to work here: the index, the tool search, scripts first',
  tool: 'the arguments and the result of a tool only scripts call',
};

/** One page a provider offers as guidance. */
export interface GuidePage {
  /** The page's resource URI: ReadGuide and ReadResource read it. */
  readonly uri: string;
  readonly kind: GuideKind;
  /** The page's group: a hint's object class, a library catalog's name. */
  readonly group?: string | undefined;
  readonly title: string;
  /** Its listing description, as ListResources lists it. */
  readonly description: string;
}

/** One tool as FindTool finds it. */
interface ToolHint {
  readonly group: string;
  readonly advice?: string | undefined;
  readonly hint_uri?: string | undefined;
}

interface ToolRoute {
  readonly field: string;
  readonly value: string;
  readonly object_type?: string | undefined;
  readonly arguments?: readonly string[] | undefined;
  readonly group?: string | undefined;
  readonly script_only?: boolean | undefined;
}

/** A task a tool is called for, as far as the tool is served for it. */
export interface ToolTask {
  readonly title: string;
  /** The task in its own words. */
  readonly words: string;
  /** The values the task calls the tool with, those served; none where it dispatches on none. */
  readonly values: readonly string[];
}

export interface ToolCard {
  readonly name: string;
  /** The tool hint group it is listed in first. */
  readonly group: string;
  /** What it does: read, search, create, update, debug, … */
  readonly actions: readonly string[];
  /** What it works on: class, program, table, … */
  readonly objects: readonly string[];
  /** The tasks it is called for: a search no tool's own words answer finds it by one of them. */
  readonly tasks: readonly ToolTask[];
  /** Its purpose: the first sentence of its description. */
  readonly purpose: string;
  /** What its schema and description do not say: when another tool or a library script serves better, its pitfalls. */
  readonly advice?: string | undefined;
  /** Its search keywords. */
  readonly keywords: readonly string[];
  /** The selectors of its registered schema and the hints they belong to. */
  readonly routes?: readonly ToolRoute[] | undefined;
  readonly hints?: readonly ToolHint[] | undefined;
  /** The tool hint that lists it, where served. */
  readonly hint_uri?: string | undefined;
  /** Its call from a script, where only a script reaches it. */
  readonly call?: string | undefined;
  /** Its schema page, where only a script reaches it. */
  readonly schema_uri?: string | undefined;
}

/** The distinct values `of` gives over `items`, in first-seen order. */
function distinct<T>(
  items: readonly T[],
  of: (item: T) => readonly string[],
): string[] {
  const seen: string[] = [];
  for (const item of items) {
    for (const value of of(item)) if (!seen.includes(value)) seen.push(value);
  }
  return seen;
}

/** A zod enum of `values`, where there is at least one. */
function enumOf(
  values: readonly string[],
): z.ZodEnum<Record<string, string>> | undefined {
  const [first, ...rest] = values;
  return first === undefined ? undefined : z.enum([first, ...rest]);
}

function port(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

/** A JSON answer, in the content and, for an output schema, structured. */
function jsonAnswer(json: JsonObject) {
  return {
    content: [{ type: 'json' as const, json }],
    structuredContent: json,
  };
}

const PAGE_SHAPE = {
  uri: z.string().describe('The page; read it with ReadGuide.'),
  kind: z
    .string()
    .describe(
      'What the page is about: tools, workaround, library, scripts or tool.',
    ),
  group: z
    .string()
    .optional()
    .describe(
      "The page's group: a tool hint's object class, a library catalog's name.",
    ),
  title: z.string().describe("The page's title."),
  description: z
    .string()
    .describe('What the page holds, as ListResources lists it.'),
};

const CARD_SHAPE = {
  name: z.string().describe("The tool's name."),
  group: z.string().describe('The tool hint group it is listed in.'),
  actions: z.array(z.string()).describe('What it does.'),
  objects: z.array(z.string()).describe('What it works on.'),
  purpose: z.string().describe('What it is for.'),
  task: z
    .object({ title: z.string(), values: z.array(z.string()).optional() })
    .optional()
    .describe(
      'Where the words are of a task: the task it serves, and the values it is called with for it.',
    ),
  route: z
    .object({
      field: z.string(),
      value: z.string(),
      object_type: z.string().optional(),
      script_only: z.boolean().optional(),
    })
    .optional()
    .describe('The matching mode and its object type, if required.'),
  advice: z
    .string()
    .optional()
    .describe(
      'What its description does not say: when another tool or a library script serves better, its pitfalls.',
    ),
  hint_uri: z
    .string()
    .optional()
    .describe('The tool hint that lists it; read it with ReadGuide.'),
  call: z
    .string()
    .optional()
    .describe('Its call from a script, where only a script reaches it.'),
  schema_uri: z
    .string()
    .optional()
    .describe(
      'Its arguments and result, where only a script reaches it; read it with ReadGuide.',
    ),
};

/** FindGuide over `pages`. */
function findGuide(pages: readonly GuidePage[]): HandlerEntry {
  const kinds = GUIDE_KINDS.filter((kind) =>
    pages.some((page) => page.kind === kind),
  );
  const kindEnum = enumOf(kinds);
  const queryWords = [
    'Words from the task, each matched in a page’s URI or description; every word must occur, case does not matter.',
    'Examples: "impact", "class", "job log", "dump".',
  ].join(' ');
  const kindWords = `What to find: ${kinds.map((kind) => `${kind} (${KIND_WORDS[kind]})`).join('; ')}.`;
  const inputSchema = z.object({
    query: z.string().optional().describe(queryWords),
    ...(kindEnum === undefined
      ? {}
      : { kind: kindEnum.optional().describe(kindWords) }),
  });
  return defineTool(
    {
      name: FIND_GUIDE,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          'Finds the guidance for a multi-step task — tool hints, workarounds and ready library scripts this server offers — from words of the task.',
        ),
      }),
      inputSchema,
      outputSchema: z.object({
        matches: z
          .array(z.object(PAGE_SHAPE))
          .describe('The pages found, in listing order.'),
      }),
    },
    async (context, args) => {
      // Through the port, as ListResources lists: a page it no longer
      // lists is not found.
      const listed = await port(context).list(args.query);
      const kind: unknown = Reflect.get(args, 'kind');
      const matches = pages.filter(
        (page) =>
          (typeof kind !== 'string' || page.kind === kind) &&
          listed.some((entry) => entry.uri === page.uri) &&
          matchesQuery(page, args.query),
      );
      return jsonAnswer({
        matches: matches.map((page) => ({
          uri: page.uri,
          kind: page.kind,
          ...(page.group === undefined ? {} : { group: page.group }),
          title: page.title,
          description:
            listed.find((entry) => entry.uri === page.uri)?.description ??
            page.description,
        })),
      });
    },
  );
}

/** ReadGuide over `pages`. */
function readGuide(pages: readonly GuidePage[]): HandlerEntry | undefined {
  // The guide and catalog pages in the enum; the tool schema pages, which
  // FindTool hands out in `schema_uri`, read by URI without growing the
  // listing (owner, 2026-12-13).
  const listedPages = pages.filter((page) => page.kind !== 'tool');
  const uris = enumOf(listedPages.map((page) => page.uri));
  if (uris === undefined) return undefined;
  const toolPages = pages.some((page) => page.kind === 'tool');
  const uriSchema = toolPages
    ? z
        .union([uris, z.string().startsWith(TOOL_PAGE_PREFIX)])
        .describe(
          `The page to read: a guide or a library catalog this server serves, or a tool's schema page (${TOOL_PAGE_PREFIX}<name>) that FindTool answers in schema_uri.`,
        )
    : uris.describe(
        'The page to read: a guide or a library catalog this server serves.',
      );
  return defineTool(
    {
      name: READ_GUIDE,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          "Reads one guide page this server offers: a tool hint, a workaround, a library catalog or a script-only tool's schema.",
        ),
      }),
      inputSchema: z.object({ uri: uriSchema }),
      outputSchema: z.object({
        uri: z.string().describe('The page read.'),
        kind: z
          .string()
          .describe(
            'What it is about: tools, workaround, library, scripts or tool.',
          ),
        text: z.string().describe("The page's text, Markdown."),
      }),
    },
    async (context, { uri }) => {
      const page = pages.find((each) => each.uri === uri);
      if (page === undefined) throw new ServerRefusal('resource_not_available');
      // Through the port, as ReadResource reads: a page gone since the
      // schema was built answers `resource_not_available` as it does.
      const record = await port(context).read(uri);
      return jsonAnswer({ uri, kind: page.kind, text: record.text });
    },
  );
}

/** Treat SDK spellings such as FORM_BODY and natural-language queries alike. */
function routeWords(value: string) {
  return value.replaceAll('_', ' ').replaceAll('-', ' ').toLowerCase();
}

function routeOf(card: ToolCard, action?: string, query?: string) {
  const phrase = query?.trim();
  if (phrase) {
    const wanted = routeWords(phrase);
    const exact = card.routes?.find(
      (route) =>
        routeWords(route.value) === wanted ||
        route.arguments?.some((name) => routeWords(name) === wanted),
    );
    if (exact !== undefined) return exact;
  }
  return action === undefined
    ? undefined
    : card.routes?.find(
        (route) =>
          route.field === 'action' &&
          routeWords(route.value) === routeWords(action),
      );
}

/** FindTool over `cards`. */
function findTool(cards: readonly ToolCard[]): HandlerEntry | undefined {
  if (cards.length === 0) return undefined;
  const actions = enumOf(distinct(cards, (card) => card.actions));
  const objects = enumOf(distinct(cards, (card) => card.objects));
  const inputSchema = z
    .object({
      ...(actions === undefined
        ? {}
        : {
            action: actions
              .optional()
              .describe(
                'What the tool does, e.g. read, search, where-used, update, debug.',
              ),
          }),
      ...(objects === undefined
        ? {}
        : {
            object: objects
              .optional()
              .describe(
                'What the tool works on, e.g. class, program, table, package.',
              ),
          }),
      query: z
        .string()
        .optional()
        .describe(
          'Words matched in a tool’s name, keywords, purpose, advice or available modes, e.g. "where used", "FORM_BODY"; where no tool has them all, in the tasks the tools are for, e.g. "why dump", "business rule".',
        ),
    })
    .refine(
      (args) => Object.values(args).some((value) => value !== undefined),
      { message: 'Give at least one of action, object, query' },
    );
  return defineTool(
    {
      name: FIND_TOOL,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          "Finds the tools this server serves by action, object or a few words of the task, with each tool's purpose and tool hint, and a script-only tool's call.",
        ),
      }),
      inputSchema,
      outputSchema: z.object({
        matches: z.array(z.object(CARD_SHAPE)).describe('The tools found.'),
      }),
    },
    async (_context, args) => {
      const facet = (key: string): string | undefined => {
        const value: unknown = Reflect.get(args, key);
        return typeof value === 'string' ? value : undefined;
      };
      const action = facet('action');
      const object = facet('object');
      const query = facet('query');
      const offered = cards.filter(
        (card) =>
          (action === undefined || card.actions.includes(action)) &&
          (object === undefined || card.objects.includes(object)),
      );
      /** `card` as it is answered; none where `words` are not its own. */
      const answered = (
        card: ToolCard,
        words: string | undefined,
        task?: ToolTask,
      ) => {
        const route = routeOf(card, action, words);
        const hints = card.hints ?? [card];
        const routeHint = hints.find((hint) => hint.group === route?.group);
        const queryHint =
          words === undefined
            ? undefined
            : hints.find(
                (hint) =>
                  hint.advice !== undefined &&
                  matchesQuery({ uri: '', description: hint.advice }, words),
              );
        if (
          words !== undefined &&
          routeOf(card, undefined, words) === undefined &&
          queryHint === undefined &&
          !matchesQuery(
            {
              uri: `${card.name} ${card.keywords.join(' ')}`,
              description: card.purpose,
            },
            words,
          )
        )
          return [];

        const hint = routeHint ?? queryHint ?? card;
        return [
          {
            name: card.name,
            group: hint.group,
            actions: [...card.actions],
            objects: [...card.objects],
            purpose: card.purpose,
            ...(task === undefined
              ? {}
              : {
                  task: {
                    title: task.title,
                    ...(task.values.length === 0
                      ? {}
                      : { values: [...task.values] }),
                  },
                }),
            ...(route === undefined
              ? {}
              : {
                  route: {
                    field: route.field,
                    value: route.value,
                    ...(route.object_type === undefined
                      ? {}
                      : { object_type: route.object_type }),
                    ...(route.script_only === true
                      ? { script_only: true }
                      : {}),
                  },
                }),
            ...(hint.advice === undefined ? {} : { advice: hint.advice }),
            ...(hint.hint_uri === undefined ? {} : { hint_uri: hint.hint_uri }),
            ...(card.call === undefined ? {} : { call: card.call }),
            ...(card.schema_uri === undefined
              ? {}
              : { schema_uri: card.schema_uri }),
          },
        ];
      };
      const own = offered.flatMap((card) => answered(card, query));
      // No tool has the words: those called for a task that does.
      const matches =
        own.length > 0 || query === undefined
          ? own
          : offered.flatMap((card) => {
              const task = card.tasks.find(({ words }) =>
                matchesQuery({ uri: '', description: words }, query),
              );
              return task === undefined ? [] : answered(card, undefined, task);
            });
      return jsonAnswer({ matches });
    },
  );
}

/** The guide tools over the providers' pages and cards. */
class GuideHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'GuideHandlers';
  constructor(
    context: HandlerContext,
    private readonly entries: readonly HandlerEntry[],
  ) {
    super(context);
  }
  getHandlers(): HandlerEntry[] {
    // No SAP connection: they read the providers through the resource port.
    return this.entries.map((entry) => ({ ...entry, connectionless: true }));
  }
}

/**
 * The guide tools a server serves beside its providers: FindGuide and
 * ReadGuide where a provider offers pages, FindTool where one offers tool
 * cards; `undefined` where none does.
 */
export function guideToolsGroup(
  context: HandlerContext,
  pages: readonly GuidePage[],
  cards: readonly ToolCard[],
): BaseHandlerGroup | undefined {
  const read = readGuide(pages);
  const find = findTool(cards);
  const entries: HandlerEntry[] = [
    ...(pages.length === 0 ? [] : [findGuide(pages)]),
    ...(read === undefined ? [] : [read]),
    ...(find === undefined ? [] : [find]),
  ];
  return entries.length === 0
    ? undefined
    : new GuideHandlersGroup(context, entries);
}

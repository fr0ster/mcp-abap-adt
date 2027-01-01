/**
 * FindGuide, ReadGuide and FindTool (owner, 2026-12-13), and FindScript
 * beside them (`scriptTools.ts`): the guidance a
 * server's providers offer, made visible in `tools/list`. A provider
 * describes its pages (`guidePages`) and the tools it can tell about
 * (`toolCards`) from the server's view; the server registers these three
 * tools once its other tools are registered and the view is built, so
 * each schema lists only what this server serves (the facets). FindGuide
 * and ReadGuide answer through the resource port, as ListResources and
 * ReadResource do on the same pages.
 *
 * Beside the providers' pages stand the user's own guides, kept as
 * resources of kind `guide`: the store is asked at each call, under the
 * call's session key, and nothing of it is kept.
 */
import * as z from 'zod';
import {
  type COMPACT_GUIDE_NOT_AVAILABLE_WORDS,
  ServerRefusal,
  serverRefusalOf,
} from '../auth/serverRefusal.js';
import { purpose, toolDescription } from '../description/index.js';
import type { LibraryScriptInterface } from '../description/librarySection.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../handlers/interfaces.js';
import type { JsonObject } from '../json.js';
import { readFrontmatter } from './frontmatter.js';
import {
  type ListedResource,
  PROVIDER_SCOPE,
  type ReadResourceRecord,
  type ResourceTools,
} from './port.js';
import { matchesQuery } from './providers.js';
import type { ProviderView } from './providerView.js';
import {
  FIND_SCRIPT,
  findScript,
  scriptsMatching,
  scriptsNearest,
} from './scriptTools.js';

export const FIND_GUIDE = 'FindGuide';
export { FIND_SCRIPT };
export const READ_GUIDE = 'ReadGuide';
export const FIND_TOOL = 'FindTool';

/** The names of the guide tools. */
export const GUIDE_TOOL_NAMES: readonly string[] = [
  FIND_GUIDE,
  READ_GUIDE,
  FIND_TOOL,
  FIND_SCRIPT,
];

/** What a guide page is about. */
export const GUIDE_KINDS = [
  'tools',
  'workaround',
  'library',
  'scripts',
  'tool',
] as const;

export type GuideKind = (typeof GUIDE_KINDS)[number];

/** The kind an own guide is answered with. */
const OWN_KIND = 'own';

/** What `FindGuide` says beside the shipped pages where the store could not be read. */
export const OWN_GUIDES_UNREAD_WORDS =
  "The user's own guides could not be read: resource storage is unavailable. The matches are the shipped pages alone.";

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

/** What `cards` do and work on, each in first-seen order: the values FindTool's facets list. */
export function cardFacets(cards: readonly ToolCard[]): {
  readonly actions: readonly string[];
  readonly objects: readonly string[];
} {
  return {
    actions: distinct(cards, (card) => card.actions),
    objects: distinct(cards, (card) => card.objects),
  };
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
      "What the page is about: tools, workaround, library, scripts or tool; own: the user's own guide.",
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

/**
 * What the port reads at `uri`; `undefined` where nothing is available
 * there. Its other refusals pass.
 */
async function readAt(
  resources: ResourceTools,
  uri: string,
): Promise<ReadResourceRecord | undefined> {
  try {
    return await resources.read(uri);
  } catch (error) {
    if (serverRefusalOf(error)?.code === 'resource_not_available') {
      return undefined;
    }
    throw error;
  }
}

/** An own guide as `FindGuide` shows it. */
interface OwnGuide {
  readonly uri: string;
  readonly name: string;
  readonly description: string;
}

/**
 * The own guides the caller reaches, by the name and the description of
 * their frontmatter. One kept without them is left out, as is one discarded
 * since it was listed.
 */
async function ownGuides(
  resources: ResourceTools,
  listed: readonly ListedResource[],
): Promise<readonly OwnGuide[]> {
  const guides: OwnGuide[] = [];
  for (const { uri, kind, scope } of listed) {
    if (kind !== 'guide' || scope === PROVIDER_SCOPE) continue;
    const record = await readAt(resources, uri);
    const read =
      record === undefined ? undefined : readFrontmatter(record.text);
    if (read === undefined || 'faults' in read) continue;
    const { name, description } = read.keys;
    if (typeof name !== 'string' || typeof description !== 'string') continue;
    guides.push({ uri, name, description });
  }
  return guides;
}

/**
 * What `ask` answers; `undefined` where the store could not be read. Its
 * other refusals pass.
 */
async function unlessUnread<T>(ask: () => Promise<T>): Promise<T | undefined> {
  try {
    return await ask();
  } catch (error) {
    if (serverRefusalOf(error)?.code === 'resource_store_unavailable') {
      return undefined;
    }
    throw error;
  }
}

/**
 * FindGuide over `pages`, and over the own guides where `own`. A store that
 * cannot be read takes nothing from the pages: the answer's `note` says so.
 */
export function findGuide(
  pages: readonly GuidePage[],
  own: boolean,
): HandlerEntry {
  const queryWords = [
    `Words from the task, each matched in a page’s URI or description${own ? ', or in the name or description of an own guide' : ''}; every word must occur, case does not matter.`,
    'Examples: "impact", "class", "job log", "dump".',
  ].join(' ');
  const inputSchema = z.object({
    query: z.string().optional().describe(queryWords),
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
          .describe('The pages found, in listing order, own guides last.'),
        ...(own
          ? {
              note: z
                .string()
                .optional()
                .describe(
                  "Only where the user's own guides could not be read.",
                ),
            }
          : {}),
      }),
    },
    async (context, args) => {
      // Through the port, as ListResources lists: a page it no longer
      // lists is not found.
      const resources = port(context);
      const all = await unlessUnread(() => resources.list());
      const listed = all ?? resources.listProvided();
      const matches = pages.filter(
        (page) =>
          listed.some(
            (entry) =>
              entry.uri === page.uri && matchesQuery(entry, args.query),
          ) && matchesQuery(page, args.query),
      );
      const guides = own
        ? all && (await unlessUnread(() => ownGuides(resources, all)))
        : [];
      return jsonAnswer({
        matches: [
          ...matches.map((page) => ({
            uri: page.uri,
            kind: page.kind,
            ...(page.group === undefined ? {} : { group: page.group }),
            title: page.title,
            description:
              listed.find((entry) => entry.uri === page.uri)?.description ??
              page.description,
          })),
          ...(guides ?? [])
            .filter(({ name, description }) =>
              matchesQuery({ uri: name, description }, args.query),
            )
            .map(({ uri, name, description }) => ({
              uri,
              kind: OWN_KIND,
              title: name,
              description,
            })),
        ],
        ...(guides === undefined ? { note: OWN_GUIDES_UNREAD_WORDS } : {}),
      });
    },
  );
}

/**
 * ReadGuide over `pages` and the own guides the caller reaches. `uri` is any
 * text: an own guide is read as soon as it is kept, and one that names
 * nothing is answered in words — on compact (`refusalWords`) naming its
 * finder, HandlerHelp's `find_guide`.
 */
export function readGuide(
  pages: readonly GuidePage[],
  refusalWords?: typeof COMPACT_GUIDE_NOT_AVAILABLE_WORDS | undefined,
): HandlerEntry | undefined {
  if (pages.every((page) => page.kind === 'tool')) return undefined;
  const toolPages = pages.some((page) => page.kind === 'tool');
  return defineTool(
    {
      name: READ_GUIDE,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          "Reads one guide page this server offers: a tool hint, a workaround, a library catalog, a script-only tool's schema or the user's own guide.",
        ),
      }),
      inputSchema: z.object({
        uri: z
          .string()
          .describe(
            `The page to read: a uri FindGuide answers${toolPages ? ', or a schema_uri FindTool answers' : ''}.`,
          ),
      }),
      outputSchema: z.object({
        uri: z.string().describe('The page read.'),
        kind: z
          .string()
          .describe(
            "What it is about: tools, workaround, library, scripts or tool; own: the user's own guide.",
          ),
        text: z.string().describe("The page's text, Markdown."),
      }),
    },
    async (context, { uri }) => {
      // Through the port, as ReadResource reads: a page gone since the tool
      // was built, another session's guide and an unknown URI answer alike.
      const record = await readAt(port(context), uri);
      const kind =
        pages.find((each) => each.uri === uri)?.kind ??
        (record?.kind === 'guide' && record.scope !== PROVIDER_SCOPE
          ? OWN_KIND
          : undefined);
      if (record === undefined || kind === undefined) {
        throw refusalWords === undefined
          ? new ServerRefusal('guide_not_available')
          : new ServerRefusal('guide_not_available', refusalWords);
      }
      return jsonAnswer({ uri, kind, text: record.text });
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
export function findTool(
  cards: readonly ToolCard[],
  scripts: readonly LibraryScriptInterface[],
): HandlerEntry | undefined {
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
        ...(scripts.length === 0
          ? {}
          : {
              scripts: z
                .array(
                  z.object({
                    uri: z
                      .string()
                      .describe('The script: give it as script_uri.'),
                    does: z.string().describe('What it does.'),
                  }),
                )
                .optional()
                .describe(
                  'Ready scripts with the words asked, each doing the whole work; FindScript gives their args.',
                ),
            }),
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
      const named =
        query === undefined || query.trim() === ''
          ? []
          : scriptsMatching(scripts, query);
      // No tool has the words and no script has them all: the nearest scripts.
      const found =
        named.length === 0 && own.length === 0 && query !== undefined
          ? scriptsNearest(scripts, query)
          : named;
      const ready = found.map(({ uri, header }) => ({
        uri,
        does: header.description,
      }));
      return jsonAnswer({
        ...(ready.length === 0 ? {} : { scripts: ready }),
        matches,
      });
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

/** What a server's providers offer in its view, and which own documents its store keeps. */
export interface GuideToolsOf {
  readonly pages: readonly GuidePage[];
  readonly cards: readonly ToolCard[];
  readonly scripts: readonly LibraryScriptInterface[];
  readonly view: ProviderView;
  /** Own guides are looked for by FindGuide, own scripts by FindScript. */
  readonly own: { readonly guides: boolean; readonly scripts: boolean };
}

/**
 * The guide tools a server serves beside its providers: FindGuide and
 * ReadGuide where a provider offers pages, FindTool where one offers tool
 * cards, FindScript where one serves scripts; `undefined` where none does.
 */
export function guideToolsGroup(
  context: HandlerContext,
  { pages, cards, scripts, view, own }: GuideToolsOf,
): BaseHandlerGroup | undefined {
  const read = readGuide(pages);
  const find = findTool(cards, scripts);
  const script = findScript(scripts, view, own.scripts);
  const entries: HandlerEntry[] = [
    ...(pages.length === 0 ? [] : [findGuide(pages, own.guides)]),
    ...(read === undefined ? [] : [read]),
    ...(find === undefined ? [] : [find]),
    ...(script === undefined ? [] : [script]),
  ];
  return entries.length === 0
    ? undefined
    : new GuideHandlersGroup(context, entries);
}

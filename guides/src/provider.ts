/**
 * The guides' provider (spec §7). Everything is grouped, in layers:
 *
 * - `mcp-abap://guide/index`, which lists every layer's served entries;
 *   `scripts` (the script hint), `tool-search` and `clients/<name>`;
 * - the tool hints, `tools/<group>`, by object class, the same groups on
 *   every server kind;
 * - the workaround guides, `workaround/<name>`.
 *
 * The words are finished pieces (`guidePieces.ts`, generated at build):
 * the provider selects those the view serves. It follows the access
 * decision the dispatcher enforces, so a denied tool is neither listed nor
 * described, and a guide with nothing left is neither listed nor read. A
 * listing names its guides and puts no page together; a page is put
 * together when it is read. A page names a library script only where the script
 * library the host registers beside the guides serves it.
 */
import {
  isSearchAction,
  PARTIAL_LISTS,
  PARTIAL_READS,
  readArgumentsForAction,
  searchArgumentsOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  GUIDE_TOOL_NAMES,
  type GuidePage,
  offersValue,
  type ProvidedResource,
  type ProviderEntry,
  type ProviderView,
  providedWhenRead,
  type ResourceProvider,
  type ToolCard,
  type ToolTask,
  toolFields,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import { CLIENT_PIECES, GUIDE_PIECES } from './guidePieces.js';
import { scriptsGuide, scriptsGuideServed } from './hint.js';
import { GUIDE_PREFIX } from './needs.js';
import type {
  GuidePieces,
  HintEntry,
  HintPiece,
  ListedPage,
  ToolPiece,
} from './pieces.js';
import { providedPrompts } from './prompts.js';
import {
  adviceOf,
  compactEntry,
  coreEntry,
  entryValues,
  firstSentence,
  scriptCall,
} from './render.js';
import {
  allServed,
  type Links,
  pageServed,
  pageText,
  toolServed,
} from './select.js';
import { modelScriptFinder } from './storeTools.js';
import { actionsOf, objectsOf } from './toolFacets.js';
import { toolPage } from './toolPage.js';

const MIME_TYPE = 'text/markdown';

/** What `guidesProvider` is given. */
export interface GuidesOptions {
  /**
   * The script library the host registers beside the guides (the same
   * provider): a page names a library script, and the index a catalog,
   * only where it serves them. Absent, no library is named.
   */
  readonly library?: ResourceProvider | undefined;
}

/** The layer a guide belongs to, as the index heads it. */
type Layer = 'start' | 'tools' | 'workaround';

/** One guide: how it is listed, whether a view serves it and its text there. */
interface Guide {
  readonly name: string;
  readonly layer: Layer;
  /** Its title, as FindGuide answers it. */
  readonly title: string;
  /** Its group as FindGuide answers it: a hint's object class. */
  readonly group?: string | undefined;
  readonly description: string;
  /** The size of its text, where it is the same in every view. */
  readonly bytes?: number;
  readonly served: (links: Links) => boolean;
  /** Its text where it is served. */
  readonly text: (links: Links) => string;
}

/** The pieces of `view`'s set. */
function piecesOf(view: ProviderView): GuidePieces {
  return GUIDE_PIECES[view.setKind];
}

/** What the guides know of `name`; of a tool no hint lists (an embedder's own), what its name says. */
function toolPieceOf(view: ProviderView, name: string): ToolPiece {
  const { tools } = piecesOf(view);
  const known = Object.hasOwn(tools, name) ? tools[name] : undefined;
  return (
    known ?? {
      groups: [],
      actions: actionsOf(name),
      objects: objectsOf(name, view.setKind, []),
    }
  );
}

/** The closing line of a hint: the tools with nothing to say, by name. */
function alsoLine(names: readonly string[]): string[] {
  return names.length === 0
    ? []
    : [
        '',
        `Also in this group: ${names.map((name) => `\`${name}\``).join(', ')}.`,
      ];
}

/** The tools of `hint` on core and tiny. */
function coreHint(
  view: ProviderView,
  { group, entries }: HintPiece,
  library: ResourceProvider | undefined,
): string {
  const lines: string[] = [];
  const names: string[] = [];
  for (const { tool } of entries) {
    const piece = toolPieceOf(view, tool);
    const entry = coreEntry(view, group, tool, piece, toolPageUri, library);
    if (entry === undefined) continue;
    if ('line' in entry) lines.push(entry.line);
    else names.push(entry.name);
  }
  return [
    '## Tools',
    ...(lines.length === 0 ? [] : ['', ...lines]),
    ...alsoLine(names),
  ].join('\n');
}

/**
 * `entries` with the entries of one tool restricting the same field joined
 * into the first, their values in order: a tool is listed once per hint.
 */
function mergedEntries(entries: readonly HintEntry[]): HintEntry[] {
  const merged: HintEntry[] = [];
  for (const entry of entries) {
    const at = merged.findIndex(
      (held) =>
        entry.field !== undefined &&
        held.tool === entry.tool &&
        held.field === entry.field,
    );
    const held = merged[at];
    if (held === undefined) {
      merged.push(entry);
      continue;
    }
    const values = held.values ?? [];
    merged[at] = {
      ...held,
      values: [
        ...values,
        ...(entry.values ?? []).filter((value) => !values.includes(value)),
      ],
      joined: [...(held.joined ?? [values]), entry.values ?? []],
    };
  }
  return merged;
}

/** The tools of `hint` on compact. */
function compactHint(
  view: ProviderView,
  { group, entries }: HintPiece,
  library: ResourceProvider | undefined,
): string {
  const blocks: string[] = [];
  const names: string[] = [];
  for (const entry of mergedEntries(entries)) {
    const left = entryValues(view, entry);
    if (left === undefined) continue;
    const { tool } = entry;
    const piece = toolPieceOf(view, tool);
    const block = compactEntry(
      view,
      group,
      tool,
      piece,
      left,
      library,
      entry.field === undefined || entry.joined === undefined
        ? undefined
        : { field: entry.field, joined: entry.joined },
    );
    if (block !== undefined) blocks.push(block);
    else if (!names.includes(tool)) names.push(tool);
  }
  return [
    '## Tools',
    ...(blocks.length === 0 ? [] : ['', blocks.join('\n\n')]),
    ...alsoLine(names),
  ].join('\n');
}

/** Whether `view` serves `hint`: a tool it lists is left, with a value of the field its entry restricts. */
function hintServed(view: ProviderView, hint: HintPiece): boolean {
  return hint.entries.some((entry) => entryValues(view, entry) !== undefined);
}

/** The text of `hint` under `links`, where it is served. */
function hintText(links: Links, hint: HintPiece): string {
  const { view, library } = links;
  return [
    hint.head,
    ...hint.extras.flatMap((extra) =>
      allServed(links, extra.needs) ? [extra.text, ''] : [],
    ),
    view.setKind === 'compact'
      ? compactHint(view, hint, library)
      : coreHint(view, hint, library),
    '',
  ].join('\n');
}

/** Whether a tool `view` allows has search texts. */
function toolSearchServed(view: ProviderView): boolean {
  return [view.modelTools, view.scriptTools].some((tools) =>
    [...tools.values()].some((tool) => tool.search !== undefined),
  );
}

/** The tool-search index of the tools `view` allows, the model's first. */
function toolSearchText(view: ProviderView): string {
  const blocks: string[] = [];
  const seen = new Set<string>();
  for (const tools of [view.modelTools, view.scriptTools]) {
    for (const [name, tool] of tools) {
      if (seen.has(name) || tool.search === undefined) continue;
      seen.add(name);
      blocks.push(
        [
          `### ${name}`,
          `Keywords: ${tool.search.keywords.join(', ')}`,
          `Semantic: ${tool.search.semantic}`,
        ].join('\n'),
      );
    }
  }
  return [
    '# Tool search',
    '',
    'The search texts of the tools this server allows: keywords for a lexical search, a sentence for a semantic one.',
    '',
    blocks.join('\n\n'),
    '',
  ].join('\n');
}

/** Where the pages of `view` look up what they link to. */
export function linksOf(
  view: ProviderView,
  library: ResourceProvider | undefined,
): Links {
  const { hints, pages } = piecesOf(view);
  const known = new Map<ToolGroup, boolean>();
  const workarounds = new Map<string, boolean>();
  const links: Links = {
    view,
    hint: (group) => {
      let served = known.get(group);
      if (served === undefined) {
        const hint = hints.find((each) => each.group === group);
        served = hint !== undefined && hintServed(view, hint);
        known.set(group, served);
      }
      return served;
    },
    workaround: (name) => {
      const decided = workarounds.get(name);
      if (decided !== undefined) return decided;
      // Not served while it is being decided: a cycle of workarounds
      // linking each other serves none of the links that close it.
      workarounds.set(name, false);
      const page = pages.find((each) => each.name === `workaround/${name}`);
      const served = page !== undefined && pageServed(links, page);
      workarounds.set(name, served);
      return served;
    },
    scriptsGuide: () => scriptsGuideServed(view),
    library,
  };
  return links;
}

/** A page of steps as a guide. */
function pageGuide(page: ListedPage): Guide {
  return {
    name: page.name,
    layer: page.name.startsWith('workaround/') ? 'workaround' : 'start',
    title: page.title,
    description: page.description,
    served: (links) => pageServed(links, page),
    text: (links) => pageText(links, page) ?? '',
  };
}

/** Every guide of a set but the index, in listing order. */
function contentGuides({ hints, pages }: GuidePieces): Guide[] {
  const guides = pages.map(pageGuide);
  return [
    {
      name: 'scripts',
      layer: 'start',
      title: 'Working with scripts',
      description:
        'Guide: how to work here, scripts first, one per step, data through resources.',
      served: ({ view }) => scriptsGuideServed(view),
      text: ({ view, library }) => scriptsGuide(view, library) ?? '',
    },
    ...guides.filter(({ layer }) => layer === 'start'),
    {
      name: 'tool-search',
      layer: 'start',
      title: 'Tool search',
      description:
        'Guide: tool search, the keywords and semantic text of every tool this server allows.',
      served: ({ view }) => toolSearchServed(view),
      text: ({ view }) => toolSearchText(view),
    },
    ...CLIENT_PIECES.map(
      ({ text, ...listed }): Guide => ({
        ...listed,
        layer: 'start',
        served: () => true,
        text: () => text,
      }),
    ),
    ...hints.map(
      (hint): Guide => ({
        name: hint.name,
        layer: 'tools',
        title: hint.title,
        group: hint.group,
        description: hint.description,
        served: (links) => links.hint(hint.group),
        text: (links) => hintText(links, hint),
      }),
    ),
    ...guides.filter(({ layer }) => layer === 'workaround'),
  ];
}

/** The guide `name` as it is listed, its text put together when read. */
function resourceOf(
  name: string,
  description: string,
  text: () => string,
): ProvidedResource {
  return providedWhenRead(
    {
      uri: `${GUIDE_PREFIX}${name}`,
      kind: 'catalog',
      description,
      mime_type: MIME_TYPE,
    },
    text,
  );
}

/** `guide` under `links`, where it is served. */
function guideResource(links: Links, guide: Guide): ProvidedResource {
  const made = resourceOf(guide.name, guide.description, () =>
    guide.text(links),
  );
  const { bytes } = guide;
  // A text that is one whole piece has its size beside it.
  return bytes === undefined
    ? made
    : {
        entry: {
          uri: made.entry.uri,
          kind: made.entry.kind,
          description: made.entry.description,
          bytes,
          mime_type: made.entry.mime_type,
        },
        text: guide.text(links),
      };
}

/** The layers in the index's order. */
const LAYERS: readonly Layer[] = ['start', 'tools', 'workaround'];

/** The index's heading of each layer. */
const LAYER_HEADINGS: Readonly<Record<Layer, string>> = {
  start: 'Start here',
  tools: 'Tool hints: how to work with the tools of one object class',
  workaround: 'Workarounds: what no tool does, and how a script does it',
};

/** `- `uri` — description`: one line of the index. */
function indexLine(entry: {
  readonly uri: string;
  readonly description?: string | undefined;
}): string {
  return `- \`${entry.uri}\` — ${entry.description ?? ''}`;
}

/**
 * The index's "How to find what you need" (owner, 2026-12-13): how to get
 * from a task to its guidance. Each item names a tool, a page or a `query`
 * word only where this server serves it; none where nothing is left.
 */
function findingLines(
  view: ProviderView,
  guides: readonly Guide[],
  catalogs: readonly ProviderEntry[],
): string[] {
  const shown = (name: string) => guides.some((each) => each.name === name);
  const pages = guides.some((each) => each.layer !== 'start');
  // Compact's guide pages are HandlerHelp's alone: HandlerResource lists none.
  const list = view.modelTools.has('ListResources');
  // The guide tools, where the model has them, before the listing:
  // compact's are HandlerHelp's actions (spec §7).
  const help = view.modelTools.get('HandlerHelp');
  const helps = (action: string) =>
    help !== undefined && offersValue(help, action);
  const findGuide = view.modelTools.has('FindGuide') || helps('find_guide');
  const findTool = view.modelTools.has('FindTool') || helps('find_tool');
  const readGuide = view.modelTools.has('ReadGuide') || helps('read_guide');
  const named =
    help === undefined
      ? { find: '`FindGuide`', read: '`ReadGuide`', tool: '`FindTool`' }
      : {
          find: '`HandlerHelp` `find_guide`',
          read: '`HandlerHelp` `read_guide`',
          tool: '`HandlerHelp` `find_tool`',
        };
  const facet = help === undefined ? 'action' : 'task';
  const items: string[] = [];
  if (pages && (findGuide || list)) {
    items.push(
      findGuide
        ? `To find a tool hint, a workaround or a script catalog, ask ${named.find} with words from the task, and read it with ${readGuide ? named.read : 'its URI'}.`
        : 'To find a tool hint or a workaround, ask `ListResources` with `query` words from the task: the words are matched in the URI and the description.',
    );
  }
  if (findTool) {
    items.push(
      `To pick a tool for a step, ask ${named.tool} by ${facet}, object or a few words of the task: it answers each tool with what it is for and the hint that lists it.`,
    );
  } else if (shown('tool-search')) {
    items.push(
      `To pick a tool for a step, search \`${GUIDE_PREFIX}tool-search\` (each tool's keywords and purpose)${
        list ? ', or `ListResources` with `query`' : ''
      }.`,
    );
  }
  const finder = modelScriptFinder(view);
  if (catalogs.length > 0) {
    items.push(
      finder !== undefined
        ? `\`${finder}\` finds the ready scripts by the words of the task, each with its args: see there before you write one.`
        : 'The library catalog (`mcp-abap://library/<group>`) lists the ready scripts, each with its URI.',
    );
  }
  if (scriptOnlyTools(view).length > 0) {
    items.push(
      `Each tool only scripts call has a schema page, \`${GUIDE_PREFIX}tool/<name>\`: its arguments and its result.`,
    );
  }
  return items.length === 0
    ? []
    : [
        '',
        '## How to find what you need',
        '',
        ...items.map((item) => `- ${item}`),
      ];
}

/** Whether compact's HandlerHelp reads the guide pages. */
function readsGuides(view: ProviderView): boolean {
  const help = view.modelTools.get('HandlerHelp');
  return help !== undefined && offersValue(help, 'read_guide');
}

/** The index of `guides` and the library's catalogs, each layer under its heading. */
function indexText(
  view: ProviderView,
  guides: readonly Guide[],
  catalogs: readonly ProviderEntry[],
): string {
  // Each sentence only where what it points to is listed here, and a tool
  // only where the model has it.
  const has = (layer: Layer, name?: string) =>
    guides.some(
      (each) =>
        each.layer === layer && (name === undefined || each.name === name),
    );
  const intro = [
    ...(has('start', 'scripts') ? ['Start with the scripts guide.'] : []),
    ...(has('tools')
      ? ['A tool hint says how one object class is built, read and changed.']
      : []),
    ...(view.modelTools.has('ReadResource')
      ? ['Read each with ReadResource.']
      : readsGuides(view)
        ? ['Read each with HandlerHelp read_guide.']
        : []),
  ];
  const lines: string[] = [
    '# Guides',
    ...(intro.length === 0 ? [] : ['', intro.join(' ')]),
    ...findingLines(view, guides, catalogs),
  ];
  for (const layer of LAYERS) {
    const own = guides.filter((each) => each.layer === layer);
    if (own.length === 0) continue;
    lines.push('', `## ${LAYER_HEADINGS[layer]}`, '');
    lines.push(
      ...own.map((guide) =>
        indexLine({
          uri: `${GUIDE_PREFIX}${guide.name}`,
          description: guide.description,
        }),
      ),
    );
  }
  if (catalogs.length > 0) {
    lines.push(
      '',
      '## Script library: ready scripts, run by their URI',
      '',
      ...catalogs.map(indexLine),
    );
  }
  lines.push('');
  return lines.join('\n');
}

/** The schema page of a tool only scripts call. */
function toolPageUri(name: string): string {
  return `${GUIDE_PREFIX}tool/${name}`;
}

/** The tools of `view` only a script reaches: each has a schema page. */
function scriptOnlyTools(view: ProviderView): string[] {
  return [...view.scriptTools.keys()].filter(
    (name) => !view.modelTools.has(name),
  );
}

/** The schema page of `tool`, one only scripts call. */
function toolPageText(
  view: ProviderView,
  tool: ViewTool,
  library: ResourceProvider | undefined,
): string {
  const piece = toolPieceOf(view, tool.name);
  const group = piece.groups[0];
  return toolPage(
    tool,
    group === undefined
      ? undefined
      : adviceOf(view, group, tool.name, piece, library),
    piece.call,
  );
}

/** The schema page of `name` in `view`; `undefined` where it has none. */
function toolPageResource(
  view: ProviderView,
  name: string,
  library: ResourceProvider | undefined,
): ProvidedResource | undefined {
  const tool = view.scriptTools.get(name);
  return tool === undefined || view.modelTools.has(name)
    ? undefined
    : resourceOf(`tool/${name}`, toolPageDescription(name), () =>
        toolPageText(view, tool, library),
      );
}

/** A schema page's listing description. */
function toolPageDescription(name: string): string {
  return `Tool ${name}: its arguments and result, for a call from a script.`;
}

/** Whether the hint of `group` lists `name` by an entry that passes `accepts`. */
function listedIn(
  hints: readonly HintPiece[],
  group: ToolGroup,
  accepts: (entry: HintPiece['entries'][number]) => boolean,
): boolean {
  return hints.some(
    (hint) => hint.group === group && hint.entries.some(accepts),
  );
}

/** The group whose entry covers a concrete compact mode. */
function groupOfRoute(
  hints: readonly HintPiece[],
  groups: readonly ToolGroup[],
  name: string,
  field: string,
  value: string,
): ToolGroup | undefined {
  return groups.find((group) =>
    listedIn(
      hints,
      group,
      (entry) =>
        entry.tool === name &&
        entry.field === field &&
        (entry.values ?? []).includes(value),
    ),
  );
}

type Route = NonNullable<ToolCard['routes']>[number];

const partialReads = new Map<string, { readonly types: readonly string[] }>(
  Object.entries(PARTIAL_READS),
);
const partialLists = new Map<string, string>(Object.entries(PARTIAL_LISTS));

function partialTypes(field: string, value: string): readonly string[] {
  if (field === 'read') return partialReads.get(value)?.types ?? [];
  const type = field === 'list' ? partialLists.get(value) : undefined;
  return type === undefined ? [] : [type];
}

/** Use each caller's final schema so a route always advertises a callable mode. */
function compactRoutes(
  view: ProviderView,
  name: string,
  groups: readonly ToolGroup[],
): Route[] {
  if (view.setKind !== 'compact') return [];
  const fields =
    name === 'HandlerSearch'
      ? ['action']
      : name === 'HandlerRead'
        ? ['part', 'read', 'list']
        : [];
  const { hints } = piecesOf(view);
  const routes: Route[] = [];
  const add = (tool: ViewTool | undefined, scriptOnly: boolean) => {
    if (tool === undefined) return;
    const offered = toolFields(tool);
    for (const field of fields) {
      for (const value of offered.values(field)) {
        const types =
          name === 'HandlerRead' && field !== 'part'
            ? partialTypes(field, value).filter((type) =>
                offered.values('object_type').includes(type),
              )
            : [undefined];
        for (const type of types) {
          if (
            routes.some(
              (route) =>
                route.field === field &&
                route.value === value &&
                route.object_type === type,
            )
          )
            continue;
          const group =
            type === undefined
              ? groupOfRoute(hints, groups, name, field, value)
              : groupOfRoute(hints, groups, name, 'object_type', type);
          const keys =
            field === 'action'
              ? name === 'HandlerSearch'
                ? isSearchAction(value)
                  ? searchArgumentsOf(value)
                  : []
                : readArgumentsForAction(name, value, view.systemKind)
              : [];
          routes.push({
            field,
            value,
            object_type: type,
            group,
            script_only: scriptOnly,
            arguments: keys.filter((key) => offered.has(key)),
          });
        }
      }
    }
  };
  add(view.modelTools.get(name), false);
  add(view.scriptTools.get(name), true);
  return routes;
}

/** What each value `name`'s schemas offer in `field` means, the model's first: the meanings `of` has, each once. */
function meant(
  view: ProviderView,
  name: string,
  field: string,
  of: Readonly<Record<string, string>>,
): string[] {
  const meanings = new Set<string>();
  for (const tools of [view.modelTools, view.scriptTools]) {
    const tool = tools.get(name);
    if (tool === undefined) continue;
    for (const value of toolFields(tool).values(field)) {
      const meaning = Object.hasOwn(of, value) ? of[value] : undefined;
      if (meaning !== undefined) meanings.add(meaning);
    }
  }
  return [...meanings];
}

/** `make`'s value, made when first asked for. */
function once<T>(make: () => T): () => T {
  let made: { readonly value: T } | undefined;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

/** The use cases with a call of `name` that is served, by the model or a script, each with the values so called. */
function tasksOf(view: ProviderView, name: string): ToolTask[] {
  return piecesOf(view).useCases.flatMap(({ title, task, calls }) => {
    const made = calls.filter(
      (call) => call.tool === name && toolServed(view, call),
    );
    return made.length === 0
      ? []
      : [
          {
            title,
            words: `${title}. ${task}`,
            values: made.flatMap(({ value }) => value ?? []),
          },
        ];
  });
}

/**
 * `tool` as FindTool finds it. Its facets — what it does and what it works
 * on — are in the tool's listing; the rest is looked up when a call asks
 * for it.
 */
function cardOf(links: Links, tool: ViewTool): ToolCard {
  const { view, library } = links;
  const { name } = tool;
  const piece = toolPieceOf(view, name);
  const { hints } = piecesOf(view);
  /** The hints that list it in this view. */
  const active = once(() =>
    piece.groups.filter((group) =>
      listedIn(
        hints,
        group,
        (entry) =>
          entry.tool === name && entryValues(view, entry) !== undefined,
      ),
    ),
  );
  const first = () => active()[0] ?? 'scripts-resources';
  const advice = (group: ToolGroup) =>
    adviceOf(view, group, name, piece, library);
  const hintUri = (group: ToolGroup) =>
    links.hint(group) ? `${GUIDE_PREFIX}tools/${group}` : undefined;
  const typed =
    piece.objectsByType === undefined
      ? []
      : meant(view, name, 'object_type', piece.objectsByType);
  return {
    name,
    get group() {
      return first();
    },
    actions:
      piece.actionsByValue === undefined
        ? piece.actions
        : meant(view, name, 'action', piece.actionsByValue),
    objects: typed.length > 0 ? typed : piece.objects,
    get tasks() {
      return tasksOf(view, name);
    },
    get purpose() {
      const { description } = tool;
      return firstSentence(
        description.startsWith('[')
          ? description.slice(description.indexOf(']') + 1).trim()
          : description,
      );
    },
    get advice() {
      return advice(first());
    },
    keywords: tool.search?.keywords ?? [],
    get routes() {
      return compactRoutes(view, name, active());
    },
    get hints() {
      return active().map((group) => ({
        group,
        advice: advice(group),
        hint_uri: hintUri(group),
      }));
    },
    get hint_uri() {
      return hintUri(first());
    },
    ...(view.modelTools.has(name)
      ? {}
      : {
          schema_uri: toolPageUri(name),
        }),
    get call() {
      return view.modelTools.has(name)
        ? undefined
        : scriptCall(tool, piece.call);
    },
  };
}

/**
 * The tools FindTool finds in `view`: every tool the model or a script may
 * call but the guide tools, each with its facets, the use cases that call
 * it, in their words, and what a call answers of it ({@link cardOf}).
 */
function toolCardsOf(
  view: ProviderView,
  library: ResourceProvider | undefined,
): ToolCard[] {
  const links = linksOf(view, library);
  const cards: ToolCard[] = [];
  const seen = new Set<string>();
  for (const tools of [view.modelTools, view.scriptTools]) {
    for (const [name, tool] of tools) {
      if (
        seen.has(name) ||
        GUIDE_TOOL_NAMES.includes(name) ||
        name === 'HandlerHelp'
      )
        continue;
      seen.add(name);
      cards.push(cardOf(links, tool));
    }
  }
  return cards;
}

/** The guides of each set. */
const GUIDES: Readonly<Record<ProviderView['setKind'], readonly Guide[]>> = {
  core: contentGuides(GUIDE_PIECES.core),
  compact: contentGuides(GUIDE_PIECES.compact),
};

const FAMILIES = ['core', 'compact'] as const;

/**
 * Whether `uri` is a page of the guides of the set kind `family`, without
 * it of both; what one launch serves of them aside.
 */
export function isGuidePage(
  uri: string,
  family: ProviderView['setKind'] | undefined,
): boolean {
  if (!uri.startsWith(GUIDE_PREFIX)) return false;
  const name = uri.slice(GUIDE_PREFIX.length);
  if (name === 'index') return true;
  const tool = name.startsWith('tool/')
    ? name.slice('tool/'.length)
    : undefined;
  return (family === undefined ? FAMILIES : [family]).every((each) =>
    tool === undefined
      ? GUIDES[each].some((guide) => guide.name === name)
      : Object.hasOwn(GUIDE_PIECES[each].tools, tool),
  );
}

/** The guides' provider: a `ResourceProvider` of `@mcp-abap-adt/lib`. */
export function guidesProvider(options: GuidesOptions = {}): ResourceProvider {
  const { library } = options;

  /** The guides `links`' view may see, in listing order, without the index. */
  const servedIn = (links: Links): Guide[] =>
    GUIDES[links.view.setKind].filter((guide) => guide.served(links));

  /** The index of `shown`, the view's guides. */
  const index = (
    view: ProviderView,
    shown: readonly Guide[],
  ): ProvidedResource =>
    resourceOf(
      'index',
      'Guides index: the guides of this server by layer — tool hints, workarounds — and the script library.',
      () =>
        indexText(
          view,
          shown,
          (library?.list(view) ?? []).filter(
            (entry) => entry.kind === 'catalog',
          ),
        ),
    );

  /** The entries of every guide `view` may see, the index first; none where nothing is left. */
  const list = (view: ProviderView): ProviderEntry[] => {
    const links = linksOf(view, library);
    const shown = servedIn(links);
    if (shown.length === 0) return [];
    return [
      index(view, shown).entry,
      ...shown.map((guide) => guideResource(links, guide).entry),
      ...scriptOnlyTools(view).flatMap(
        (name) => toolPageResource(view, name, library)?.entry ?? [],
      ),
    ];
  };

  /** The pages FindGuide and ReadGuide offer in `view`: every served guide and catalog. */
  const guidePages = (view: ProviderView): GuidePage[] => {
    const shown = servedIn(linksOf(view, library));
    if (shown.length === 0) return [];
    const { uri, description } = index(view, shown).entry;
    return [
      { uri, kind: 'scripts', title: 'Guides', description },
      ...shown.map(
        (guide): GuidePage => ({
          uri: `${GUIDE_PREFIX}${guide.name}`,
          kind: guide.layer === 'start' ? 'scripts' : guide.layer,
          ...(guide.group === undefined ? {} : { group: guide.group }),
          title: guide.title,
          description: guide.description,
        }),
      ),
      ...scriptOnlyTools(view).map(
        (name): GuidePage => ({
          uri: toolPageUri(name),
          kind: 'tool',
          title: name,
          description: toolPageDescription(name),
        }),
      ),
      ...(library?.list(view) ?? []).flatMap((catalog): GuidePage[] => {
        if (catalog.kind !== 'catalog') return [];
        const group = catalog.uri.slice(catalog.uri.lastIndexOf('/') + 1);
        return [
          {
            uri: catalog.uri,
            kind: 'library',
            group,
            title: `Script library: ${group}`,
            description: catalog.description,
          },
        ];
      }),
    ];
  };

  return {
    prefix: GUIDE_PREFIX,
    list,
    guidePages,
    toolCards: (view) => toolCardsOf(view, library),
    // The prompt catalog, after lib's operation prompts.
    prompts: (kit) => providedPrompts(linksOf(kit.view, library), kit),
    read: (uri, view) => {
      if (!uri.startsWith(GUIDE_PREFIX)) return undefined;
      const name = uri.slice(GUIDE_PREFIX.length);
      if (name.startsWith('tool/')) {
        return toolPageResource(view, name.slice('tool/'.length), library);
      }
      const links = linksOf(view, library);
      if (name === 'index') {
        const shown = servedIn(links);
        return shown.length === 0 ? undefined : index(view, shown);
      }
      const guide = GUIDES[view.setKind].find((each) => each.name === name);
      return guide === undefined || !guide.served(links)
        ? undefined
        : guideResource(links, guide);
    },
    entryUri: `${GUIDE_PREFIX}index`,
    instructionLines: (setKind, scope) => {
      const run = setKind === 'compact' ? 'HandlerScript run' : 'RunScript';
      // Fixed at construction, before any access view: generic where a
      // tool may be denied ("where served"), naming pages that always
      // exist beside the guides; no script, run or library where the
      // model is served no run (owner, 2026-12-16).
      const scripts = scope.scriptRuns && library !== undefined;
      return [
        ...(scripts
          ? [
              `See first whether a ready script does the task: ${setKind === 'compact' ? 'HandlerScript find' : 'FindScript'}, where served, finds them by the words of the task, else mcp-abap://library/<group>. Where one does it, run it and answer from its result: no guide is needed for it.`,
            ]
          : []),
        "Know an object's structure before you read it; read whole what you must understand, a single unit where the question is about that unit.",
        `Guides: ${GUIDE_PREFIX}index lists them by layer — tool hints by object class, workarounds for what no tool does.`,
        ...(scope.scriptRuns
          ? [
              `Before you write a script of your own, read ${GUIDE_PREFIX}scripts: it names the way to work here, scripts (${run}) before direct tool calls.`,
            ]
          : []),
        `Read the hint for your MCP client. ${CLIENT_PIECES.map(({ name }) => `${GUIDE_PREFIX}${name}`).join(', ')}.`,
        setKind === 'compact'
          ? `To find guidance, ask HandlerHelp find_guide with words of the task, where served, and read a page with HandlerHelp read_guide: a tool hint says how one object class is built, read and changed; find a tool by task, object or words of the task with HandlerHelp find_tool, where served, or with ${GUIDE_PREFIX}tool-search.`
          : `To find guidance, ask FindGuide with words of the task, where served, else ListResources with query: a tool hint says how one object class is built, read and changed; find a tool by action, object or words of the task with FindTool, where served, or with ${GUIDE_PREFIX}tool-search.`,
        ...(scripts
          ? [
              'Run a chain of library scripts as one script of your own, where scripts may run scripts: it runs them in order by their URI, passes each URI on, and returns only a short summary and the URIs.',
            ]
          : []),
      ];
    },
  };
}

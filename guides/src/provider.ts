/**
 * The guides' provider (spec §7). Everything is grouped, in layers:
 *
 * - `mcp-abap://guide/index`, which lists every layer's served entries;
 *   `scripts` (the script hint), `tool-search` and `clients/<name>`;
 * - the tool hints, `tools/<group>`, by object class, the same groups on
 *   every server kind;
 * - the use cases, `usecase/<group>/<name>`, grouped like the script
 *   library;
 * - the workaround guides, `workaround/<name>`.
 *
 * Every guide is computed at read time from the view: it follows the
 * access decision the dispatcher enforces, so a denied tool is neither
 * listed nor described, and a guide with nothing left is neither listed
 * nor read. A use case names a library script only where the script
 * library the host registers beside the guides serves it.
 */
import {
  COMPACT_SYSTEM_TAKES,
  PARTIAL_LISTS,
  PARTIAL_READS,
  readArgumentsForAction,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  GUIDE_TOOL_NAMES,
  type GuidePage,
  type ProviderEntry,
  type ProviderView,
  type ResourceProvider,
  type ToolCard,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import { COMPACT_GROUP_TOOLS } from './compactGroups.js';
import { CORE_GROUP_TOOLS } from './coreGroups.js';
import { TOOL_GROUPS, TOOL_HINTS, type ToolGroup } from './groups.js';
import { scriptsGuide } from './hint.js';
import {
  type Links,
  renderPage,
  servedTool,
  setText,
  toolsNamed,
} from './pages.js';
import { providedPrompts } from './prompts.js';
import {
  adviceOf,
  compactEntry,
  coreEntry,
  entryValues,
  enumOf,
  firstSentence,
  hasProperty,
  scriptCall,
  scriptServed,
} from './render.js';
import { actionsOf, objectsOf } from './toolFacets.js';
import { toolPage } from './toolPage.js';
import { USE_CASE_GROUPS, USE_CASES } from './useCases.js';
import { WORKAROUNDS } from './workarounds.js';

/** Every guide's URI starts with it. */
export const GUIDE_PREFIX = 'mcp-abap://guide/';

const MIME_TYPE = 'text/markdown';

/** What `guidesProvider` is given. */
export interface GuidesOptions {
  /**
   * The script library the host registers beside the guides (the same
   * provider): a use case names a library script, and the index a catalog,
   * only where it serves them. Absent, no library is named.
   */
  readonly library?: ResourceProvider | undefined;
}

/** The layer a guide belongs to, as the index heads it. */
type Layer = 'start' | 'tools' | 'usecase' | 'workaround';

/** One guide: its name under the prefix, its line in the listing and its text in a view. */
interface Guide {
  readonly name: string;
  readonly layer: Layer;
  /** A use case's group, under which the index lists it. */
  readonly group?: string;
  /** Its title, as FindGuide answers it. */
  readonly title: string;
  /** Its group as FindGuide answers it: a use case's, a hint's object class. */
  readonly pageGroup?: string;
  readonly description: string;
  readonly render: (view: ProviderView) => string | undefined;
}

/** Client hints are available to every view. The reader chooses its own page. */
const CLIENT_HINTS = [
  {
    name: 'codex',
    title: 'Codex',
    description:
      'Command wait time, MCP tool timeout, profile switches and source reads.',
    paragraphs: [
      'For long commands, use `yield_time_ms: 60000` in Codex command tools that offer the parameter.',
      'For slow MCP calls, set `tool_timeout_sec` in the server’s `[mcp_servers.<name>]` table in `config.toml`. The value is in seconds.',
      'In the stdio test with Codex 0.177.4, `features.mcp_tool_list_changed = true` in `config.toml` and `--protocol legacy` on the server let Codex refresh its tool list after a profile switch. The feature flag is under development and off by default. On Streamable HTTP, start the server with `--profile <name>` to set the tool list Codex sees.',
      'Before each source read, say in one line why you read the whole object or only a unit. In the benchmark of 2026-12-17 (one case, two runs), whole-object reads fell from 48 to 18 a run when Codex was asked for that line.',
    ],
  },
  {
    name: 'claude-code',
    title: 'Claude Code',
    description: 'Structured content and keeping answers in context.',
    paragraphs: [
      'Claude Code uses `structuredContent` when the server sends it. In the benchmark, large answers were dropped from the model’s context and replaced by file references the model could not open in that setup.',
      'By default, Claude Code drops successful foreground text answers longer than 50,000 characters from the conversation and replaces them with a file reference. Prefer `detail: "terse"` where supported and read one source unit or a small line range at a time. [Claude Code MCP output limits](https://code.claude.com/docs/en/mcp#mcp-output-limits-and-warnings).',
    ],
  },
  {
    name: 'antigravity',
    title: 'Antigravity',
    description: 'Large results and bounded source reads.',
    paragraphs: [
      'In the benchmark, Antigravity spilled large tool answers to files and read them back in pages. Prefer `detail: "terse"` where supported and read one source unit or a small line range at a time.',
    ],
  },
];

/** The closing line of a hint: the tools with nothing to say, by name. */
function alsoLine(names: readonly string[]): string[] {
  return names.length === 0
    ? []
    : [
        '',
        `Also in this group: ${names.map((name) => `\`${name}\``).join(', ')}.`,
      ];
}

/** The tool hint of `group` on core and tiny; `undefined` where none of its tools is left. */
function coreHint(
  view: ProviderView,
  group: ToolGroup,
  library: ResourceProvider | undefined,
): string | undefined {
  const lines: string[] = [];
  const names: string[] = [];
  for (const tool of CORE_GROUP_TOOLS[group]) {
    const entry = coreEntry(view, group, tool, toolPageUri, library);
    if (entry === undefined) continue;
    if ('line' in entry) lines.push(entry.line);
    else names.push(entry.name);
  }
  if (lines.length === 0 && names.length === 0) return undefined;
  return [
    '## Tools',
    ...(lines.length === 0 ? [] : ['', ...lines]),
    ...alsoLine(names),
  ].join('\n');
}

/** The tool hint of `group` on compact; `undefined` where none of its entries is left. */
function compactHint(
  view: ProviderView,
  group: ToolGroup,
  library: ResourceProvider | undefined,
): string | undefined {
  const blocks: string[] = [];
  const names: string[] = [];
  for (const entry of COMPACT_GROUP_TOOLS[group]) {
    const left = entryValues(view, entry);
    if (left === undefined) continue;
    const block = compactEntry(view, group, entry.tool, left, library);
    if (block !== undefined) blocks.push(block);
    else if (!names.includes(entry.tool)) names.push(entry.tool);
  }
  if (blocks.length === 0 && names.length === 0) return undefined;
  return [
    '## Tools',
    ...(blocks.length === 0 ? [] : ['', blocks.join('\n\n')]),
    ...alsoLine(names),
  ].join('\n');
}

/** The tool hint of `group` under `view`. */
function hintGuide(
  view: ProviderView,
  group: ToolGroup,
  library: ResourceProvider | undefined,
): string | undefined {
  const tools =
    view.setKind === 'compact'
      ? compactHint(view, group, library)
      : coreHint(view, group, library);
  if (tools === undefined) return undefined;
  const text = TOOL_HINTS[group];
  const extras = (text.extras ?? []).flatMap((extra) =>
    extra.needs.every((names) => servedTool(view, names) !== undefined) &&
    (extra.scripts ?? []).every((path) => scriptServed(view, library, path))
      ? [setText(extra.text, view.setKind), '']
      : [],
  );
  return [
    `# ${text.title}`,
    '',
    view.setKind === 'compact' ? text.compact : text.core,
    ...extras,
    tools,
    '',
  ].join('\n');
}

/** The tool-search index of the tools `view` allows, the model's first. */
function toolSearchGuide(view: ProviderView): string | undefined {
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
  if (blocks.length === 0) return undefined;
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
  const hints = new Map<ToolGroup, boolean>();
  const workarounds = new Map<string, boolean>();
  const links: Links = {
    view,
    guidePrefix: GUIDE_PREFIX,
    hint: (group) => {
      let served = hints.get(group);
      if (served === undefined) {
        served = hintGuide(view, group, library) !== undefined;
        hints.set(group, served);
      }
      return served;
    },
    workaround: (name) => {
      const known = workarounds.get(name);
      if (known !== undefined) return known;
      // Not served while it is being decided: a cycle of workarounds
      // linking each other serves none of the links that close it.
      workarounds.set(name, false);
      const page = WORKAROUNDS.find((each) => each.name === name);
      const served =
        page !== undefined && renderPage(links, page) !== undefined;
      workarounds.set(name, served);
      return served;
    },
    scriptsGuide: () => scriptsGuide(view, library) !== undefined,
    library,
  };
  return links;
}

/** Every guide but the index, in listing order. */
function contentGuides(library: ResourceProvider | undefined): Guide[] {
  const page =
    (each: (typeof USE_CASES)[number] | (typeof WORKAROUNDS)[number]) =>
    (view: ProviderView) =>
      renderPage(linksOf(view, library), each);
  return [
    {
      name: 'scripts',
      layer: 'start',
      title: 'Working with scripts',
      description:
        'Guide: how to work here, scripts first, one per step, data through resources.',
      render: (view) => scriptsGuide(view, library),
    },
    {
      name: 'tool-search',
      layer: 'start',
      title: 'Tool search',
      description:
        'Guide: tool search, the keywords and semantic text of every tool this server allows.',
      render: toolSearchGuide,
    },
    ...CLIENT_HINTS.map(
      ({ name, title, description, paragraphs }): Guide => ({
        name: `clients/${name}`,
        layer: 'start',
        title,
        description: `Client hint for ${title}. ${description}`,
        render: () => [`# ${title}`, ...paragraphs, ''].join('\n\n'),
      }),
    ),
    ...TOOL_GROUPS.map(
      (group): Guide => ({
        name: `tools/${group}`,
        layer: 'tools',
        title: TOOL_HINTS[group].title,
        pageGroup: group,
        description: `Tool hint: ${TOOL_HINTS[group].summary}`,
        render: (view) => hintGuide(view, group, library),
      }),
    ),
    ...USE_CASE_GROUPS.flatMap((group) =>
      USE_CASES.filter((each) => each.group === group).map(
        (each): Guide => ({
          name: `usecase/${group}/${each.name}`,
          layer: 'usecase',
          group,
          title: each.title,
          pageGroup: group,
          description: `Use case (${group}): ${each.summary}`,
          render: page(each),
        }),
      ),
    ),
    ...WORKAROUNDS.map(
      (each): Guide => ({
        name: `workaround/${each.name}`,
        layer: 'workaround',
        title: each.title,
        description: `Workaround: ${each.summary}`,
        render: page(each),
      }),
    ),
  ];
}

interface Rendered {
  readonly entry: ProviderEntry;
  readonly text: string;
}

function renderedOf(name: string, description: string, text: string): Rendered {
  return {
    entry: {
      uri: `${GUIDE_PREFIX}${name}`,
      kind: 'catalog',
      description,
      bytes: Buffer.byteLength(text, 'utf8'),
      mime_type: MIME_TYPE,
    },
    text,
  };
}

/** The layers in the index's order. */
const LAYERS: readonly Layer[] = ['start', 'tools', 'usecase', 'workaround'];

/** The index's heading of each layer. */
const LAYER_HEADINGS: Readonly<Record<Layer, string>> = {
  start: 'Start here',
  tools: 'Tool hints: how to work with the tools of one object class',
  usecase: 'Use cases: ready advice for a typical task',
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
  guides: readonly { readonly guide: Guide }[],
  catalogs: readonly ProviderEntry[],
): string[] {
  const shown = (name: string) =>
    guides.some((each) => each.guide.name === name);
  const useCases = guides.some((each) => each.guide.layer === 'usecase');
  const hints = guides.some((each) => each.guide.layer === 'tools');
  const list = view.modelTools.has('ListResources');
  // The guide tools, where the model has them, before the listing.
  const findGuide = view.modelTools.has('FindGuide');
  const findTool = view.modelTools.has('FindTool');
  // A `query` word only where a page it finds is served.
  const words = [
    ...(shown('usecase/analytics/change-impact') ? ['impact'] : []),
    ...(shown('usecase/support/debug') ? ['debug'] : []),
  ];
  const items: string[] = [];
  if (useCases) {
    const search = findGuide
      ? ` Find it with \`FindGuide\` and \`query\` words from the task${
          words.length === 0
            ? ''
            : ` (${words.map((word) => `\`query: "${word}"\``).join(', ')})`
        }, and read it with ${view.modelTools.has('ReadGuide') ? '`ReadGuide`' : 'its URI'}.`
      : list
        ? ` Find it with \`ListResources\` and \`query\` words from the task${
            words.length === 0
              ? ''
              : ` (${words.map((word) => `\`query: "${word}"\``).join(', ')})`
          }: the words are matched in the URI and the description.`
        : '';
    items.push(
      `Start from the task: read the use case nearest to it (\`${GUIDE_PREFIX}usecase/<group>/<name>\`).${search}`,
    );
    if (hints) {
      items.push(
        'A use case names the tools of its steps; the tool hints it links say how each object class is built, read and changed.',
      );
    }
  }
  if (findTool) {
    items.push(
      'To pick a tool for a step, ask `FindTool` by action, object, use case or a few words: it answers each tool with what it is for and the hint that lists it.',
    );
  } else if (shown('tool-search')) {
    items.push(
      `To pick a tool for a step, search \`${GUIDE_PREFIX}tool-search\` (each tool's keywords and purpose)${
        list ? ', or `ListResources` with `query`' : ''
      }.`,
    );
  }
  if (catalogs.length > 0) {
    items.push(
      'The library catalog (`mcp-abap://library/<group>`) lists the ready scripts, each with its URI.',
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

/** The index of `guides` and the library's catalogs, each layer under its heading. */
function indexText(
  view: ProviderView,
  guides: readonly { readonly guide: Guide; readonly rendered: Rendered }[],
  catalogs: readonly ProviderEntry[],
): string {
  // Each sentence only where what it points to is listed here, and a tool
  // only where the model has it.
  const has = (layer: Layer, name?: string) =>
    guides.some(
      (each) =>
        each.guide.layer === layer &&
        (name === undefined || each.guide.name === name),
    );
  const intro = [
    ...(has('start', 'scripts') ? ['Start with the scripts guide.'] : []),
    ...(has('usecase')
      ? [
          catalogs.length > 0
            ? 'Pick the use case nearest your task: it says which library script to start with, names the tools of its steps and links the tool hints and workarounds it builds on.'
            : 'Pick the use case nearest your task: it names the tools of its steps and links the tool hints and workarounds it builds on.',
        ]
      : []),
    ...(view.modelTools.has('ReadResource')
      ? ['Read each with ReadResource.']
      : []),
  ];
  const lines: string[] = [
    '# Guides',
    ...(intro.length === 0 ? [] : ['', intro.join(' ')]),
    ...findingLines(view, guides, catalogs),
  ];
  for (const layer of LAYERS) {
    const own = guides.filter((each) => each.guide.layer === layer);
    if (own.length === 0) continue;
    lines.push('', `## ${LAYER_HEADINGS[layer]}`, '');
    let group: string | undefined;
    for (const { guide, rendered } of own) {
      if (guide.group !== undefined && guide.group !== group) {
        if (group !== undefined) lines.push('');
        lines.push(`### ${guide.group}`, '');
        group = guide.group;
      }
      lines.push(indexLine(rendered.entry));
    }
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

/** The schema page of `name` in `view`; `undefined` where it has none. */
function toolPageText(
  view: ProviderView,
  name: string,
  library: ResourceProvider | undefined,
): string | undefined {
  const tool = view.scriptTools.get(name);
  if (tool === undefined || view.modelTools.has(name)) return undefined;
  const group = groupsOf(view, name).groups[0];
  return toolPage(
    tool,
    group === undefined ? undefined : adviceOf(view, group, name, library),
  );
}

/** A schema page's listing description. */
function toolPageDescription(name: string): string {
  return `Tool ${name}: its arguments and result, for a call from a script.`;
}

/** The groups that list `name` in `view`'s set, and the compact entries' restrictions. */
function groupsOf(
  view: ProviderView,
  name: string,
): { readonly groups: ToolGroup[]; readonly restricted?: string[] } {
  if (view.setKind !== 'compact') {
    return {
      groups: TOOL_GROUPS.filter((group) =>
        CORE_GROUP_TOOLS[group].includes(name),
      ),
    };
  }
  const groups: ToolGroup[] = [];
  const restricted: string[] = [];
  let whole = false;
  for (const group of TOOL_GROUPS) {
    for (const entry of COMPACT_GROUP_TOOLS[group]) {
      if (entry.tool !== name) continue;
      if (!groups.includes(group)) groups.push(group);
      if ('field' in entry && entry.field === 'object_type') {
        restricted.push(...entry.values);
      } else {
        whole = true;
      }
    }
  }
  return whole || restricted.length === 0 ? { groups } : { groups, restricted };
}

/** The group whose entry covers a concrete compact mode. */
function groupOfRoute(
  groups: readonly ToolGroup[],
  name: string,
  field: string,
  value: string,
): ToolGroup | undefined {
  return groups.find((group) =>
    COMPACT_GROUP_TOOLS[group].some(
      (entry) =>
        entry.tool === name &&
        'field' in entry &&
        entry.field === field &&
        entry.values.includes(value),
    ),
  );
}

type Route = NonNullable<ToolCard['routes']>[number];

const partialReads = new Map<string, { readonly types: readonly string[] }>(
  Object.entries(PARTIAL_READS),
);
const partialLists = new Map<string, string>(Object.entries(PARTIAL_LISTS));
const systemArguments = new Map<string, readonly string[]>(
  Object.entries(COMPACT_SYSTEM_TAKES.members),
);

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
    name === 'HandlerSystem' ||
    name === 'HandlerRepository' ||
    name === 'HandlerVersionHistory'
      ? ['action']
      : name === 'HandlerGet'
        ? ['part']
        : name === 'HandlerGetPartial'
          ? ['read', 'list']
          : [];
  const routes: Route[] = [];
  const add = (tool: ViewTool | undefined, scriptOnly: boolean) => {
    if (tool === undefined) return;
    for (const field of fields) {
      for (const value of enumOf(tool.inputSchema, field)) {
        const types =
          name === 'HandlerGetPartial'
            ? partialTypes(field, value).filter((type) =>
                enumOf(tool.inputSchema, 'object_type').includes(type),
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
              ? groupOfRoute(groups, name, field, value)
              : groupOfRoute(groups, name, 'object_type', type);
          const keys =
            field === 'action'
              ? name === 'HandlerSystem'
                ? (systemArguments.get(value) ?? [])
                : readArgumentsForAction(name, value, view.systemKind)
              : [];
          routes.push({
            field,
            value,
            object_type: type,
            group,
            script_only: scriptOnly,
            arguments: keys.filter((key) => hasProperty(tool.inputSchema, key)),
          });
        }
      }
    }
  };
  add(view.modelTools.get(name), false);
  add(view.scriptTools.get(name), true);
  return routes;
}

/**
 * The tools FindTool finds in `view`: every tool the model or a script may
 * call but the guide tools, each with its first group, its actions and
 * objects (`toolFacets.ts`), the use cases that name it, its purpose, its
 * advice line where its first group has one (`adviceOf`), its keywords,
 * the hint that lists it and, where only a script reaches it, its call
 * from a script.
 */
function toolCardsOf(
  view: ProviderView,
  library: ResourceProvider | undefined,
): ToolCard[] {
  const links = linksOf(view, library);
  const named = new Map<string, string[]>();
  for (const group of USE_CASE_GROUPS) {
    for (const useCase of USE_CASES.filter((each) => each.group === group)) {
      if (renderPage(links, useCase) === undefined) continue;
      for (const name of toolsNamed(links, useCase)) {
        named.set(name, [
          ...(named.get(name) ?? []),
          `${group}/${useCase.name}`,
        ]);
      }
    }
  }
  const cards: ToolCard[] = [];
  const seen = new Set<string>();
  for (const tools of [view.modelTools, view.scriptTools]) {
    for (const [name, tool] of tools) {
      if (seen.has(name) || GUIDE_TOOL_NAMES.includes(name)) continue;
      seen.add(name);
      const { groups, restricted } = groupsOf(view, name);
      const active =
        view.setKind === 'compact'
          ? groups.filter((group) =>
              COMPACT_GROUP_TOOLS[group].some(
                (entry) =>
                  entry.tool === name && entryValues(view, entry) !== undefined,
              ),
            )
          : groups;
      const first = active[0] ?? 'scripts-resources';
      const description = tool.description.startsWith('[')
        ? tool.description.slice(tool.description.indexOf(']') + 1).trim()
        : tool.description;
      const advice = adviceOf(view, first, name, library);
      cards.push({
        name,
        group: first,
        actions: actionsOf(view, name),
        objects: objectsOf(view, name, groups, restricted),
        usecases: named.get(name) ?? [],
        purpose: firstSentence(description),
        ...(advice === undefined ? {} : { advice }),
        keywords: tool.search?.keywords ?? [],
        routes: compactRoutes(view, name, active),
        hints: active.map((group) => ({
          group,
          advice: adviceOf(view, group, name, library),
          hint_uri: links.hint(group)
            ? `${GUIDE_PREFIX}tools/${group}`
            : undefined,
        })),
        ...(links.hint(first)
          ? { hint_uri: `${GUIDE_PREFIX}tools/${first}` }
          : {}),
        ...(view.modelTools.has(name)
          ? {}
          : { call: scriptCall(tool), schema_uri: toolPageUri(name) }),
      });
    }
  }
  return cards;
}

/** The guides' provider: a `ResourceProvider` of `@mcp-abap-adt/lib`. */
export function guidesProvider(options: GuidesOptions = {}): ResourceProvider {
  const { library } = options;
  const guides = contentGuides(library);

  /** Every guide `view` may see, the index first; none where nothing is left. */
  const served = (view: ProviderView): Rendered[] => {
    const shown = guides.flatMap((guide) => {
      const text = guide.render(view);
      return text === undefined
        ? []
        : [
            {
              guide,
              rendered: renderedOf(guide.name, guide.description, text),
            },
          ];
    });
    if (shown.length === 0) return [];
    const catalogs = (library?.list(view) ?? []).filter(
      (entry) => entry.kind === 'catalog',
    );
    return [
      renderedOf(
        'index',
        'Guides index: the guides of this server by layer — tool hints, use cases, workarounds — and the script library.',
        indexText(view, shown, catalogs),
      ),
      ...shown.map((each) => each.rendered),
      ...scriptOnlyTools(view).flatMap((name) => {
        const text = toolPageText(view, name, library);
        return text === undefined
          ? []
          : [renderedOf(`tool/${name}`, toolPageDescription(name), text)];
      }),
    ];
  };

  /** The pages FindGuide and ReadGuide offer in `view`: every served guide and catalog. */
  const guidePages = (view: ProviderView): GuidePage[] => {
    const pages: GuidePage[] = [];
    const entries = served(view);
    const index = entries[0];
    if (index === undefined) return pages;
    pages.push({
      uri: index.entry.uri,
      kind: 'scripts',
      title: 'Guides',
      description: index.entry.description,
    });
    for (const guide of guides) {
      const entry = entries.find(
        (each) => each.entry.uri === `${GUIDE_PREFIX}${guide.name}`,
      );
      if (entry === undefined) continue;
      pages.push({
        uri: entry.entry.uri,
        kind:
          guide.layer === 'start'
            ? 'scripts'
            : guide.layer === 'tools'
              ? 'tools'
              : guide.layer,
        ...(guide.pageGroup === undefined ? {} : { group: guide.pageGroup }),
        title: guide.title,
        description: entry.entry.description,
      });
    }
    for (const name of scriptOnlyTools(view)) {
      const uri = toolPageUri(name);
      const entry = entries.find((each) => each.entry.uri === uri);
      if (entry === undefined) continue;
      pages.push({
        uri,
        kind: 'tool',
        title: name,
        description: entry.entry.description,
      });
    }
    for (const catalog of library?.list(view) ?? []) {
      if (catalog.kind !== 'catalog') continue;
      const group = catalog.uri.slice(catalog.uri.lastIndexOf('/') + 1);
      pages.push({
        uri: catalog.uri,
        kind: 'library',
        group,
        title: `Script library: ${group}`,
        description: catalog.description,
      });
    }
    return pages;
  };

  return {
    prefix: GUIDE_PREFIX,
    list: (view) => served(view).map((guide) => guide.entry),
    guidePages,
    toolCards: (view) => toolCardsOf(view, library),
    // The prompt catalog: a prompt per use case and subgroup, from these
    // pages, after lib's operation prompts.
    prompts: (kit) => providedPrompts(linksOf(kit.view, library), kit),
    read: (uri, view) => {
      if (!uri.startsWith(GUIDE_PREFIX)) return undefined;
      const name = uri.slice(GUIDE_PREFIX.length);
      if (name === 'index') return served(view)[0];
      if (name.startsWith('tool/')) {
        const tool = name.slice('tool/'.length);
        const text = toolPageText(view, tool, library);
        return text === undefined
          ? undefined
          : renderedOf(name, toolPageDescription(tool), text);
      }
      // One guide: rendered alone, the others need not be.
      const guide = guides.find((each) => each.name === name);
      const text = guide?.render(view);
      return guide === undefined || text === undefined
        ? undefined
        : renderedOf(guide.name, guide.description, text);
    },
    entryUri: `${GUIDE_PREFIX}index`,
    instructionLines: (setKind, scope) => {
      const run = setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      // Fixed at construction, before any access view: generic where a
      // tool may be denied ("where served"), naming pages that always
      // exist beside the guides; no script, run or library where the
      // model is served no run (owner, 2026-12-16), and under a profile
      // its own page.
      const scripts = scope.scriptRuns && library !== undefined;
      const start =
        scope.startPage === undefined
          ? `read the use case of the task with ReadResource — ${GUIDE_PREFIX}usecase/analytics/understand-development (understanding an object or documenting a package or transport), ${GUIDE_PREFIX}usecase/analytics/change-impact (the impact of a change), the others in ${GUIDE_PREFIX}index —,`
          : `read ${scope.startPage} with ReadResource — the page this server's tools were chosen for —,`;
      return [
        `Start here, before any other tool call: ${start} even where you can call every tool yourself${
          scripts
            ? ', and for an analysis the catalog of ready scripts, mcp-abap://library/analytics'
            : ''
        }; then follow ${scope.startPage === undefined ? "the use case's" : "the page's"} steps, which name the tools each one takes. Know an object's structure before you read it; read whole what you must understand, a single unit where the question is about that unit.`,
        `Guides: ${GUIDE_PREFIX}index lists them by layer — use cases for typical tasks, tool hints by object class, workarounds for what no tool does.`,
        ...(scope.scriptRuns
          ? [
              `Read ${GUIDE_PREFIX}scripts next: it names the way to work here, scripts (${run}) before direct tool calls.`,
            ]
          : []),
        `Read the hint for your MCP client. ${CLIENT_HINTS.map(({ name }) => `${GUIDE_PREFIX}clients/${name}`).join(', ')}.`,
        `To find guidance: start from the use case nearest the task (FindGuide finds it from words of the task, where served; else ListResources with query); it names the tools of its steps, and the tool hints it links say how each object class is built, read and changed; find a tool by action, object or use case with FindTool, where served, or with ${GUIDE_PREFIX}tool-search${
          scripts
            ? '; the ready scripts are in the library catalogs, mcp-abap://library/<group>'
            : ''
        }.`,
        ...(scripts
          ? [
              'Run a chain of library scripts as one script of your own, where scripts may run scripts: it runs them in order by their URI, passes each URI on, and returns only a short summary and the URIs.',
            ]
          : []),
      ];
    },
  };
}

/**
 * The guides' provider (spec §7). Everything is grouped, in layers:
 *
 * - `mcp-abap://guide/index`, which lists every layer's served entries;
 *   `scripts` (the script hint) and `tool-search`;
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
import type {
  ProviderEntry,
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { COMPACT_GROUP_TOOLS } from './compactGroups.js';
import { CORE_GROUP_TOOLS } from './coreGroups.js';
import { TOOL_GROUPS, TOOL_HINTS, type ToolGroup } from './groups.js';
import { scriptsGuide } from './hint.js';
import { type Links, renderPage, servedTool, setText } from './pages.js';
import { compactEntry, coreEntry, entryValues } from './render.js';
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
  readonly description: string;
  readonly render: (view: ProviderView) => string | undefined;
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

/** The tool hint of `group` on core and tiny; `undefined` where none of its tools is left. */
function coreHint(view: ProviderView, group: ToolGroup): string | undefined {
  const lines: string[] = [];
  const names: string[] = [];
  for (const tool of CORE_GROUP_TOOLS[group]) {
    const entry = coreEntry(view, group, tool);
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
function compactHint(view: ProviderView, group: ToolGroup): string | undefined {
  const blocks: string[] = [];
  const names: string[] = [];
  for (const entry of COMPACT_GROUP_TOOLS[group]) {
    const left = entryValues(view, entry);
    if (left === undefined) continue;
    const block = compactEntry(view, group, entry.tool, left);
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
function hintGuide(view: ProviderView, group: ToolGroup): string | undefined {
  const tools =
    view.setKind === 'compact'
      ? compactHint(view, group)
      : coreHint(view, group);
  if (tools === undefined) return undefined;
  const text = TOOL_HINTS[group];
  const extras = (text.extras ?? []).flatMap((extra) =>
    extra.needs.every((names) => servedTool(view, names) !== undefined)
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
function linksOf(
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
        served = hintGuide(view, group) !== undefined;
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
      description:
        'Guide: how to work here, scripts first, one per step, data through resources.',
      render: (view) => scriptsGuide(view, library),
    },
    {
      name: 'tool-search',
      layer: 'start',
      description:
        'Guide: tool search, the keywords and semantic text of every tool this server allows.',
      render: toolSearchGuide,
    },
    ...TOOL_GROUPS.map(
      (group): Guide => ({
        name: `tools/${group}`,
        layer: 'tools',
        description: `Tool hint: ${TOOL_HINTS[group].summary}`,
        render: (view) => hintGuide(view, group),
      }),
    ),
    ...USE_CASE_GROUPS.flatMap((group) =>
      USE_CASES.filter((each) => each.group === group).map(
        (each): Guide => ({
          name: `usecase/${group}/${each.name}`,
          layer: 'usecase',
          group,
          description: `Use case (${group}): ${each.summary}`,
          render: page(each),
        }),
      ),
    ),
    ...WORKAROUNDS.map(
      (each): Guide => ({
        name: `workaround/${each.name}`,
        layer: 'workaround',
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
  // A `query` word only where a page it finds is served.
  const words = [
    ...(shown('usecase/analytics/change-impact') ? ['impact'] : []),
    ...(shown('usecase/support/debug') ? ['debug'] : []),
  ];
  const items: string[] = [];
  if (useCases) {
    const search = list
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
        'From the use case, open only the tool hints of the groups it names, not every group.',
      );
    }
  }
  if (shown('tool-search')) {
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
            ? 'Pick the use case nearest your task: it says which library script to start with and links the tool hints and workarounds it needs.'
            : 'Pick the use case nearest your task: it links the tool hints and workarounds it needs.',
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
    ];
  };

  return {
    prefix: GUIDE_PREFIX,
    list: (view) => served(view).map((guide) => guide.entry),
    read: (uri, view) => {
      if (!uri.startsWith(GUIDE_PREFIX)) return undefined;
      const name = uri.slice(GUIDE_PREFIX.length);
      if (name === 'index') return served(view)[0];
      // One guide: rendered alone, the others need not be.
      const guide = guides.find((each) => each.name === name);
      const text = guide?.render(view);
      return guide === undefined || text === undefined
        ? undefined
        : renderedOf(guide.name, guide.description, text);
    },
    entryUri: `${GUIDE_PREFIX}index`,
    instructionLines: (setKind) => {
      const run = setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      // Fixed at construction, before any access view: generic where a
      // tool may be denied ("where served"), naming pages that always
      // exist beside the guides.
      return [
        `Guides: ${GUIDE_PREFIX}index lists them by layer — use cases for typical tasks, tool hints by object class, workarounds for what no tool does.`,
        `Read ${GUIDE_PREFIX}scripts first: it names the way to work here, scripts (${run}) before direct tool calls.`,
        `For an analysis or any other multi-step task, first read its use case with ReadResource — ${GUIDE_PREFIX}usecase/analytics/explain-report (what a program does) or ${GUIDE_PREFIX}usecase/analytics/change-impact (the impact of a change) —, even where you can call every tool yourself; the others are in ${GUIDE_PREFIX}index.`,
        `To find guidance: start from the use case nearest the task (ListResources with query words from the task finds it, where served); open only the tool hints that use case names; pick a tool with ${GUIDE_PREFIX}tool-search${
          library === undefined
            ? ''
            : '; the ready scripts are in the library catalogs, mcp-abap://library/<group>'
        }.`,
        ...(library === undefined
          ? []
          : [
              'Run a chain of library scripts as one script of your own, where scripts may run scripts: it runs them in order by their URI, passes each URI on, and returns only a short summary and the URIs.',
            ]),
      ];
    },
  };
}

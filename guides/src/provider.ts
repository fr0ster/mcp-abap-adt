/**
 * The guides' provider (spec §3): `mcp-abap://guide/index`, `scripts`,
 * `tool-search`, and one guide per object class on core and tiny or per
 * operation on compact. Every guide is computed at read time from the
 * view: it follows the access decision the dispatcher enforces, so a
 * denied tool is neither listed nor described, and a guide with nothing
 * left is neither listed nor read.
 */
import type {
  ProviderEntry,
  ProviderSetKind,
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import {
  COMPACT_OPERATION_TEXTS,
  COMPACT_OPERATIONS,
  COMPACT_PARTICULARS,
} from './compactOperations.js';
import {
  CORE_CLASS_TEXTS,
  CORE_CLASSES,
  type GuideText,
} from './coreClasses.js';
import { scriptsGuide } from './hint.js';
import {
  compactEntry,
  coreEntry,
  entryValues,
  particularsTable,
} from './render.js';

/** Every guide's URI starts with it. */
export const GUIDE_PREFIX = 'mcp-abap://guide/';

const MIME_TYPE = 'text/markdown';

/** One guide: its name under the prefix, its line in the listing and its text in a view. */
interface Guide {
  readonly name: string;
  readonly description: string;
  readonly render: (view: ProviderView) => string | undefined;
}

/** A guide's text: its title and handwritten text, then the generated part. */
function page(text: GuideText, generated: readonly string[]): string {
  return [`# ${text.title}`, '', text.text, ...generated, ''].join('\n');
}

/** The core guide of one object class; `undefined` where none of its tools is left. */
function coreGuide(view: ProviderView, name: string): string | undefined {
  const text = CORE_CLASS_TEXTS[name];
  const tools = CORE_CLASSES[name];
  if (text === undefined || tools === undefined) return undefined;
  const entries = tools.flatMap((tool) => coreEntry(view, tool) ?? []);
  if (entries.length === 0) return undefined;
  return page(text, ['## Tools', '', ...entries]);
}

/** The compact guide of one operation; `undefined` where none of its entries is left. */
function compactGuide(view: ProviderView, name: string): string | undefined {
  const text = COMPACT_OPERATION_TEXTS[name];
  const entries = COMPACT_OPERATIONS[name];
  if (text === undefined || entries === undefined) return undefined;
  const blocks: string[] = [];
  const types = new Set<string>();
  for (const entry of entries) {
    const left = entryValues(view, entry);
    if (left === undefined) continue;
    blocks.push(compactEntry(view, entry.tool, left));
    for (const values of [left.modelValues, left.scriptValues]) {
      for (const value of values.get('object_type') ?? []) types.add(value);
    }
  }
  if (blocks.length === 0) return undefined;
  const table = particularsTable(COMPACT_PARTICULARS[name] ?? [], types);
  return page(text, [
    '## Tools',
    '',
    blocks.join('\n\n'),
    ...(table === undefined
      ? []
      : ['', '## What is particular to an object type', '', table]),
  ]);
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

/** The guides of one object class or operation, by the view's set. */
function workGuides(setKind: ProviderSetKind): Guide[] {
  if (setKind === 'compact') {
    return Object.entries(COMPACT_OPERATION_TEXTS).map(([name, text]) => ({
      name,
      description: `Guide: ${text.summary}`,
      render: (view) => compactGuide(view, name),
    }));
  }
  return Object.entries(CORE_CLASS_TEXTS).map(([name, text]) => ({
    name,
    description: `Guide: ${text.summary}`,
    render: (view) => coreGuide(view, name),
  }));
}

/** Every guide but the index, in listing order. */
function contentGuides(setKind: ProviderSetKind): Guide[] {
  return [
    {
      name: 'scripts',
      description:
        'Guide: how to work here, scripts first, one per step, data through resources.',
      render: scriptsGuide,
    },
    {
      name: 'tool-search',
      description:
        'Guide: tool search, the keywords and semantic text of every tool this server allows.',
      render: toolSearchGuide,
    },
    ...workGuides(setKind),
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

/** Every guide `view` may see, the index first; none where nothing is left. */
function served(view: ProviderView): Rendered[] {
  const guides: Rendered[] = [];
  for (const guide of contentGuides(view.setKind)) {
    const text = guide.render(view);
    if (text !== undefined) {
      guides.push(renderedOf(guide.name, guide.description, text));
    }
  }
  if (guides.length === 0) return [];
  const work = view.setKind === 'compact' ? 'operation' : 'object class';
  const index = [
    '# Guides',
    '',
    `The guides of this server: one per ${work}, each the order of steps, the pitfalls and the tools this server allows for it.${
      // A tool is named only where the model has it.
      view.modelTools.has('ReadResource') ? ' Read one with ReadResource.' : ''
    }`,
    '',
    ...guides.map(
      (guide) => `- \`${guide.entry.uri}\` — ${guide.entry.description}`,
    ),
    '',
  ].join('\n');
  return [
    renderedOf(
      'index',
      `Guides index: what to read for each ${work}, and how to work with scripts.`,
      index,
    ),
    ...guides,
  ];
}

/** The guides' provider: a `ResourceProvider` of `@mcp-abap-adt/lib`. */
export function guidesProvider(): ResourceProvider {
  return {
    prefix: GUIDE_PREFIX,
    list: (view) => served(view).map((guide) => guide.entry),
    read: (uri, view) => {
      if (!uri.startsWith(GUIDE_PREFIX)) return undefined;
      const name = uri.slice(GUIDE_PREFIX.length);
      if (name === 'index') return served(view)[0];
      // One guide: rendered alone, the others need not be.
      const guide = contentGuides(view.setKind).find(
        (each) => each.name === name,
      );
      const text = guide?.render(view);
      return guide === undefined || text === undefined
        ? undefined
        : renderedOf(guide.name, guide.description, text);
    },
    instructionLines: (setKind) => {
      const work = setKind === 'compact' ? 'operation' : 'object class';
      const run = setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
      return [
        `Guides: ${GUIDE_PREFIX}index lists the guides of this server — for each ${work}, the order of steps, the pitfalls and the tools this server allows.`,
        `Read ${GUIDE_PREFIX}scripts first: it names the way to work here, scripts (${run}) before direct tool calls.`,
      ];
    },
  };
}

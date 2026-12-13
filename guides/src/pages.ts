/**
 * The use cases and the workaround guides (spec §7): pages of steps, each
 * linking to what it builds on — tool hints, workarounds, library scripts
 * and tools — instead of repeating it. Everything a page names is decided
 * from the view when it is read: a link is named only where this server
 * serves it, a step that needs what is not served is left out, and a page
 * whose requirements are not served, or with no step left, is neither
 * listed nor read. The guides check no value of their own: a tool or a
 * value counts as served where the caller's map has the tool and its
 * registered schema offers the value.
 */
import type {
  ProviderSetKind,
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import { DISPATCH_FIELDS, enumOf } from './render.js';

/** Words, the same on every set or one text per set's names. */
export type SetText =
  | string
  | { readonly core: string; readonly compact: string };

/**
 * A tool by its name on each set; a set without one has none. On compact,
 * with `compactValue`, only where the tool's registered schema offers that
 * value of one of its dispatch fields (`HandlerCreate` with `CLASS`).
 */
export interface ToolNames {
  readonly core?: string;
  readonly compact?: string;
  readonly compactValue?: string;
}

/** What a page links to. */
export type Link =
  | { readonly hint: ToolGroup }
  | { readonly workaround: string }
  /** A library script by `<group>/<name>`: `mcp-abap://library/<group>/<name>.js`. */
  | { readonly script: string }
  | { readonly tool: ToolNames };

/** One step of a page. */
export interface Step {
  readonly text: SetText;
  /** Each must be served, else the step is left out; each is named after the text. */
  readonly needs?: readonly Link[];
  /** The step is left out where every one of these is served: a fallback. */
  readonly unless?: readonly Link[];
  /** Named after the text where served; the step stays where none is. */
  readonly see?: readonly Link[];
}

/** A use case or a workaround. */
export interface Page {
  readonly name: string;
  readonly title: string;
  /** Its line in the index. */
  readonly summary: string;
  /** Each must be served, else the page is neither listed nor read. */
  readonly requires: readonly Link[];
  readonly steps: readonly Step[];
  /** How to shape the answer: a use case's last section. */
  readonly answer?: SetText;
}

/** Where a page looks up what it links to. */
export interface Links {
  readonly view: ProviderView;
  readonly guidePrefix: string;
  /** Whether the tool hint of `group` is served. */
  readonly hint: (group: ToolGroup) => boolean;
  /** Whether the workaround `name` is served. */
  readonly workaround: (name: string) => boolean;
  /** The script library beside the guides, when the host registers one. */
  readonly library: ResourceProvider | undefined;
}

const LIBRARY_PREFIX = 'mcp-abap://library/';

/** The words of `text` on `setKind`. */
export function setText(text: SetText, setKind: ProviderSetKind): string {
  if (typeof text === 'string') return text;
  return setKind === 'compact' ? text.compact : text.core;
}

/** The library group of a script link `<group>/<name>`. */
function scriptGroup(path: string): string {
  const slash = path.indexOf('/');
  return slash === -1 ? path : path.slice(0, slash);
}

/**
 * The tool `names` stands for on this view's set, as a page names it —
 * with its value on compact (`HandlerSystem` `where_used`) —, where served.
 */
function servedTool(links: Links, names: ToolNames): string | undefined {
  const { view } = links;
  const compact = view.setKind === 'compact';
  const name = compact ? names.compact : names.core;
  if (name === undefined) return undefined;
  const value = compact ? names.compactValue : undefined;
  const tools = [view.modelTools.get(name), view.scriptTools.get(name)];
  const offered = tools.some(
    (tool) =>
      tool !== undefined &&
      (value === undefined ||
        DISPATCH_FIELDS.some((field) =>
          enumOf(tool.inputSchema, field).includes(value),
        )),
  );
  if (!offered) return undefined;
  return value === undefined ? `\`${name}\`` : `\`${name}\` \`${value}\``;
}

/** How `link` is named on this server; `undefined` where it is not served. */
function named(links: Links, link: Link): string | undefined {
  if ('hint' in link) {
    return links.hint(link.hint)
      ? `\`${links.guidePrefix}tools/${link.hint}\``
      : undefined;
  }
  if ('workaround' in link) {
    return links.workaround(link.workaround)
      ? `\`${links.guidePrefix}workaround/${link.workaround}\``
      : undefined;
  }
  if ('script' in link) {
    const uri = `${LIBRARY_PREFIX}${link.script}.js`;
    return links.library?.read(uri, links.view) === undefined
      ? undefined
      : `\`${uri}\``;
  }
  return servedTool(links, link.tool);
}

/** Whether every one of `list` is served. */
function allServed(links: Links, list: readonly Link[]): boolean {
  return list.every((link) => named(links, link) !== undefined);
}

/** A step as the page shows it; `undefined` where it is left out. */
function stepLine(links: Links, step: Step): string | undefined {
  const needs = step.needs ?? [];
  if (!allServed(links, needs)) return undefined;
  const unless = step.unless ?? [];
  if (unless.length > 0 && allServed(links, unless)) return undefined;
  // Each named once: two links may name one tool (a run of a class and
  // of a report are one compact tool).
  const names = [
    ...new Set(
      [...needs, ...(step.see ?? [])].flatMap(
        (link) => named(links, link) ?? [],
      ),
    ),
  ];
  const text = setText(step.text, links.view.setKind);
  return names.length === 0 ? text : `${text} — ${names.join(', ')}`;
}

/** The library catalogs of the scripts a page names, where served. */
function catalogsOf(links: Links, page: Page): string[] {
  const groups = new Set<string>();
  for (const step of page.steps) {
    for (const link of [...(step.needs ?? []), ...(step.see ?? [])]) {
      if ('script' in link && named(links, link) !== undefined) {
        groups.add(scriptGroup(link.script));
      }
    }
  }
  return [...groups].flatMap((group) => {
    const uri = `${LIBRARY_PREFIX}${group}`;
    return links.library?.read(uri, links.view) === undefined
      ? []
      : [`\`${uri}\``];
  });
}

/** The text of `page` under `links`; `undefined` where it is not served. */
export function renderPage(links: Links, page: Page): string | undefined {
  if (!allServed(links, page.requires)) return undefined;
  const lines = page.steps.flatMap((step) => stepLine(links, step) ?? []);
  if (lines.length === 0) return undefined;
  const catalogs = catalogsOf(links, page);
  return [
    `# ${page.title}`,
    '',
    ...lines.map((line, at) => `${at + 1}. ${line}`),
    ...(catalogs.length === 0
      ? []
      : [
          '',
          `The library scripts' args, results and example runs: ${catalogs.join(', ')}.`,
        ]),
    ...(page.answer === undefined
      ? []
      : ['', '## The answer', '', setText(page.answer, links.view.setKind)]),
    '',
  ].join('\n');
}

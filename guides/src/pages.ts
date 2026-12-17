/**
 * The use cases and the workaround guides (spec §7): pages of steps, each
 * linking to what it builds on — tool hints, workarounds, library scripts
 * and tools — instead of repeating it. Everything a page names is decided
 * from the view when it is read: a link is named only where this server
 * serves it, a step that needs what is not served is left out, and a page
 * whose requirements are not served, or with no step left, is neither
 * listed nor read. The guides check no value of their own: a tool or a
 * value counts as served where the caller's map has the tool and its
 * registered schema offers the value (lib's `offersValue`).
 */
import {
  type AbapSystemKind,
  type Caller,
  offersValue,
  type ProviderSetKind,
  type ProviderView,
  type ResourceProvider,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import { enumOf, hasProperty } from './render.js';

/** Words, the same on every set or one text per set's names. */
export type SetText =
  | string
  | { readonly core: string; readonly compact: string };

/**
 * A tool by its name on each set; a set without one has none. On compact,
 * with `compactValue`, only where the tool's registered schema offers that
 * value of one of its dispatch fields (`HandlerCreate` with `CLASS`); with
 * `compactProperty`, only where its schema has that argument
 * (`HandlerGetData`'s `sql_query`, gone where `sql` is denied); with
 * `compactPart`, only where its schema's `part` enum lists that part
 * (`HandlerGet` `PACKAGE` with `contents`) — or, with `compactField`, that
 * field's enum (`HandlerGetPartial` `PROGRAM` with `list` `EVENTS`).
 */
export interface ToolNames {
  readonly core?: string;
  readonly compact?: string;
  readonly compactValue?: string;
  readonly compactProperty?: string;
  readonly compactPart?: string;
  /** The field whose enum lists `compactPart`; absent, `part`. */
  readonly compactField?: string;
}

/** What a page links to. */
export type Link =
  | { readonly hint: ToolGroup }
  | { readonly workaround: string }
  /** A library script by `<group>/<name>`: `mcp-abap://library/<group>/<name>.js`. */
  | { readonly script: string }
  | { readonly tool: ToolNames }
  /** The scripts guide, `mcp-abap://guide/scripts`. */
  | { readonly scriptsGuide: true }
  /** Served where any one of them is; never named. */
  | { readonly anyOf: readonly Link[] }
  /** Served where a script may run a script by its URI, a level below itself; never named. */
  | { readonly nestedRuns: true }
  /** Served where a script run has at least this many session keys; never named. */
  | { readonly sessionKeys: number }
  /** On the set `on`, served where `link` is; on the other, always; never named. */
  | { readonly on: ProviderSetKind; readonly link: Link }
  /** Served where the server states this system kind; nowhere where it states none; never named. */
  | { readonly kind: AbapSystemKind }
  /** Served where `link` is, its tools checked for `caller` alone; never named. */
  | { readonly caller: Caller; readonly link: Link }
  /** Served where code runs on the system (`view.codeRuns`: not on legacy); never named. */
  | { readonly codeRuns: true }
  /** Served where the script library beside the guides lists a catalog in this view; never named. */
  | { readonly library: true };

/** One step of a page. */
export interface Step {
  readonly text: SetText;
  /** A step that organizes evidence already collected for the answer. */
  readonly output?: true;
  /** A step that states facts and needs no tool call. */
  readonly facts?: true;
  /** Shown on this set only. */
  readonly only?: ProviderSetKind;
  /** Each must be served, else the step is left out; each is named after the text. */
  readonly needs?: readonly Link[];
  /** The step is left out where every one of these is served: a fallback. */
  readonly unless?: readonly Link[];
  /** Named after the text where served; the step stays where none is. */
  readonly see?: readonly Link[];
  /**
   * Worded as work inside a script of the model's own ("in one script"):
   * left out of a tools prompt, whose model calls each tool itself and
   * hears of no script (owner, 2026-12-15); a guide page shows it.
   */
  readonly inScript?: true;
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
  /** Whether the scripts guide is served. */
  readonly scriptsGuide: () => boolean;
  /** The script library beside the guides, when the host registers one. */
  readonly library: ResourceProvider | undefined;
  /**
   * Whose tools a tool link is checked against: the model's or a script's.
   * Absent, either (a guide page: the model calls the tool, or a script
   * does).
   */
  readonly caller?: Caller;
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
 * with its value on compact (`HandlerSystem` `where_used`) —, where served:
 * in `caller`'s tools (the model's or a script's; absent, either), its
 * registered schema offering the value, the argument and the part asked
 * for; a part is named after the value with its field (`HandlerGet`
 * `PACKAGE` part `contents`, `HandlerGetPartial` `PROGRAM` list `EVENTS`).
 */
export function servedTool(
  view: ProviderView,
  names: ToolNames,
  caller?: Caller,
): string | undefined {
  const compact = view.setKind === 'compact';
  const name = compact ? names.compact : names.core;
  if (name === undefined) return undefined;
  const value = compact ? names.compactValue : undefined;
  const property = compact ? names.compactProperty : undefined;
  const part = compact ? names.compactPart : undefined;
  const field = names.compactField ?? 'part';
  const tools = [
    caller === 'script' ? undefined : view.modelTools.get(name),
    caller === 'model' ? undefined : view.scriptTools.get(name),
  ];
  const offered = tools.some(
    (tool) =>
      tool !== undefined &&
      (value === undefined || offersValue(tool, value)) &&
      (property === undefined || hasProperty(tool.inputSchema, property)) &&
      (part === undefined || enumOf(tool.inputSchema, field).includes(part)),
  );
  if (!offered) return undefined;
  const named =
    value === undefined ? `\`${name}\`` : `\`${name}\` \`${value}\``;
  return part === undefined ? named : `${named} ${field} \`${part}\``;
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
  if ('scriptsGuide' in link) {
    return links.scriptsGuide() ? `\`${links.guidePrefix}scripts\`` : undefined;
  }
  if ('anyOf' in link) {
    // Served where one is; a requirement, never named.
    return link.anyOf.some((each) => named(links, each) !== undefined)
      ? ''
      : undefined;
  }
  if ('nestedRuns' in link) {
    const { view } = links;
    return uriRunnable(view, 'script') &&
      view.nestingDepth !== undefined &&
      view.nestingDepth >= 1
      ? ''
      : undefined;
  }
  if ('sessionKeys' in link) {
    const keys = links.view.sessionKeys;
    return keys !== undefined && keys >= link.sessionKeys ? '' : undefined;
  }
  if ('on' in link) {
    return link.on !== links.view.setKind ||
      named(links, link.link) !== undefined
      ? ''
      : undefined;
  }
  if ('kind' in link) {
    return links.view.systemKind === link.kind ? '' : undefined;
  }
  if ('codeRuns' in link) {
    return links.view.codeRuns ? '' : undefined;
  }
  if ('library' in link) {
    return (links.library?.list(links.view) ?? []).some(
      (entry) => entry.kind === 'catalog',
    )
      ? ''
      : undefined;
  }
  if ('caller' in link) {
    return named({ ...links, caller: link.caller }, link.link) === undefined
      ? undefined
      : '';
  }
  return servedTool(links.view, link.tool, links.caller);
}

/** Whether every one of `list` is served. */
export function allServed(links: Links, list: readonly Link[]): boolean {
  return list.every((link) => named(links, link) !== undefined);
}

/** How a step is worded as calls inside a script of the model's own: tiny's model holds no ABAP tool, its scripts do. */
export const SCRIPT_CALL = 'In a script of your own, with mcp.call: ';

/** Whether `link` stands for a tool (an `anyOf`'s, an `on`'s, a `caller`'s included). */
export function namesTool(link: Link): boolean {
  if ('tool' in link) return true;
  if ('anyOf' in link) return link.anyOf.some(namesTool);
  if ('on' in link || 'caller' in link) return namesTool(link.link);
  return false;
}

/** Whether `link` is a library script's or a script run's: what the run itself takes. */
export function runsScript(link: Link): boolean {
  return 'script' in link || 'nestedRuns' in link || 'scriptsGuide' in link;
}

/**
 * Whether a page (no caller stated) tells the model to call a tool it
 * lacks: the step's tools are served to a script and not to the model
 * (owner, 2026-12-15). Such a step is worded as calls inside a script of
 * the model's own; one a script cannot call either is left out as before.
 */
function asScriptCall(links: Links, step: Step): boolean {
  if (links.caller !== undefined || step.inScript === true) return false;
  const needs = step.needs ?? [];
  if (needs.some(runsScript)) return false;
  const tools = [...needs, ...(step.see ?? [])].filter(onlyTools);
  const served = (caller: Caller, link: Link): boolean =>
    named({ ...links, caller }, link) !== undefined;
  // Optional links for an unavailable route do not name a tool.
  return (
    tools.some((link) => served('script', link)) &&
    !tools.some((link) => served('model', link))
  );
}

/** Whether `link` stands for tools alone: a tool, or an `anyOf`'s, an `on`'s, a `caller`'s of tools alone. */
function onlyTools(link: Link): boolean {
  if ('tool' in link) return true;
  if ('anyOf' in link) return link.anyOf.every(onlyTools);
  if ('on' in link || 'caller' in link) return onlyTools(link.link);
  return false;
}

/** A step as the page shows it, its served links named after its text; `undefined` where it is left out. */
export function stepLine(links: Links, step: Step): string | undefined {
  if (step.only !== undefined && step.only !== links.view.setKind) {
    return undefined;
  }
  const needs = step.needs ?? [];
  if (!allServed(links, needs)) return undefined;
  const unless = step.unless ?? [];
  if (unless.length > 0 && allServed(links, unless)) return undefined;
  const inScript = asScriptCall(links, step);
  // Each named once: two links may name one tool (a run of a class and
  // of a report are one compact tool).
  const names = [
    ...new Set(
      [
        ...needs,
        ...(step.see ?? []),
        ...(inScript ? [{ scriptsGuide: true } as const] : []),
      ].flatMap((link) => named(links, link) ?? []),
    ),
  ].filter((name) => name !== '');
  const text = setText(step.text, links.view.setKind);
  const worded = inScript ? `${SCRIPT_CALL}${text}` : text;
  return names.length === 0 ? worded : `${worded} — ${names.join(', ')}`;
}

/** The library catalogs of the scripts `steps` name, where served. */
function catalogsOf(links: Links, steps: readonly Step[]): string[] {
  const groups = new Set<string>();
  for (const step of steps) {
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
  const shown = page.steps.flatMap((step) => {
    const line = stepLine(links, step);
    return line === undefined ? [] : [{ step, line }];
  });
  if (shown.length === 0) return undefined;
  const lines = shown.map((each) => each.line);
  const catalogs = catalogsOf(
    links,
    shown.map((each) => each.step),
  );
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

/** The tool `link` names, served for `caller`, by its name alone; an `anyOf`'s, an `on`'s and a `caller`'s included. */
function visitTools(
  links: Links,
  link: Link,
  caller: Caller | undefined,
  names: string[],
): void {
  if ('anyOf' in link) {
    for (const each of link.anyOf) visitTools(links, each, caller, names);
  } else if ('on' in link) {
    visitTools(links, link.link, caller, names);
  } else if ('caller' in link) {
    visitTools(links, link.link, link.caller, names);
  } else if ('tool' in link) {
    const { view } = links;
    const name =
      view.setKind === 'compact' ? link.tool.compact : link.tool.core;
    if (
      name !== undefined &&
      servedTool(view, link.tool, caller) !== undefined &&
      !names.includes(name)
    ) {
      names.push(name);
    }
  }
}

/**
 * The tools `page` names in `links`' view, served (FindTool's use-case
 * facet): its requirements' and its steps' tool links, an `anyOf`'s and
 * an `on`'s included; each by its name alone.
 */
export function toolsNamed(links: Links, page: Page): string[] {
  const names: string[] = [];
  for (const link of page.requires) {
    visitTools(links, link, links.caller, names);
  }
  for (const step of page.steps) {
    for (const link of [
      ...(step.needs ?? []),
      ...(step.unless ?? []),
      ...(step.see ?? []),
    ]) {
      visitTools(links, link, links.caller, names);
    }
  }
  return names;
}

/** Whether `link`, served, gives a caller something to take: a tool, a tool hint or a workaround (an `anyOf`'s, an `on`'s, a `caller`'s included). */
function takeable(links: Links, link: Link): boolean {
  if ('anyOf' in link) return link.anyOf.some((each) => takeable(links, each));
  if ('on' in link) return takeable(links, link.link);
  if ('caller' in link) {
    return takeable({ ...links, caller: link.caller }, link.link);
  }
  if ('tool' in link) {
    return servedTool(links.view, link.tool, links.caller) !== undefined;
  }
  if ('hint' in link) return links.hint(link.hint);
  if ('workaround' in link) return links.workaround(link.workaround);
  return false;
}

/**
 * Whether a step `page` shows in `links`' view can be taken: its `needs`
 * or `see` name a served tool (for `links.caller`), tool hint or
 * workaround. A page of words alone is no process to start. `false` where
 * the page is not served.
 */
export function stepsTakeable(links: Links, page: Page): boolean {
  if (!allServed(links, page.requires)) return false;
  return page.steps.some(
    (step) =>
      stepLine(links, step) !== undefined &&
      [...(step.needs ?? []), ...(step.see ?? [])].some((link) =>
        takeable(links, link),
      ),
  );
}

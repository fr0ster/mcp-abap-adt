/**
 * The choice of the guides' pieces: which of them a view serves, and the
 * page of those it does, in order. Everything is looked up in what the view
 * already holds — its tools by name, the fields of a registered schema
 * (lib's `toolFields`), the library beside the guides —; no word is
 * written here but the steps' numbers.
 */
import {
  type Caller,
  canRunScripts,
  offersValue,
  type ProviderView,
  type ResourceProvider,
  servesPairOn,
  toolFields,
  uriRunnable,
  type ViewTool,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import { SCRIPTS_GUIDE } from './needs.js';
import type { Need, PagePiece, StepPiece, ToolNeed } from './pieces.js';

/** Where a choice looks up what a piece needs. */
export interface Links {
  readonly view: ProviderView;
  /** Whether the tool hint of `group` is served. */
  readonly hint: (group: ToolGroup) => boolean;
  /** Whether the workaround `name` is served. */
  readonly workaround: (name: string) => boolean;
  /** Whether the scripts guide is served. */
  readonly scriptsGuide: () => boolean;
  /** The script library beside the guides, when the host registers one. */
  readonly library: ResourceProvider | undefined;
  /**
   * Whose tools a tool is looked up in: the model's or a script's. Absent,
   * either (a guide page: the model calls the tool, or a script does).
   */
  readonly caller?: Caller;
}

/**
 * Whether `tool` offers `value` to `who`: the value itself, or a pair
 * `<action>.<type>` (compact HandlerWrite) whose action and type are both
 * offered, which the tool's pair rule serves on the system's kind and the
 * access decision allows — another action may offer the type.
 */
function valueOffered(
  view: ProviderView,
  who: Caller,
  tool: ViewTool,
  value: string,
): boolean {
  if (offersValue(tool, value)) return true;
  const dot = value.indexOf('.');
  if (dot === -1) return false;
  const action = value.slice(0, dot);
  const type = value.slice(dot + 1);
  const kinds =
    view.systemKind === undefined
      ? (['onprem', 'cloud'] as const)
      : ([view.systemKind === 'cloud' ? 'cloud' : 'onprem'] as const);
  return (
    offersValue(tool, action) &&
    offersValue(tool, type) &&
    kinds.some((kind) => servesPairOn(tool.name, kind, type, action)) &&
    view.may(who, tool.name, `${type}.${action}`)
  );
}

/** Whether `caller` has the tool `need` asks for, its registered schema offering what the need asks of it. */
export function toolServed(
  view: ProviderView,
  need: Omit<ToolNeed, 'kind' | 'name'>,
  caller?: Caller,
): boolean {
  const { value, property, part } = need;
  return (
    [
      [
        'model',
        caller === 'script' ? undefined : view.modelTools.get(need.tool),
      ],
      [
        'script',
        caller === 'model' ? undefined : view.scriptTools.get(need.tool),
      ],
    ] as const
  ).some(([who, tool]) => {
    if (tool === undefined) return false;
    if (value !== undefined && !valueOffered(view, who, tool, value)) {
      return false;
    }
    if (property === undefined && part === undefined) return true;
    const fields = toolFields(tool);
    return (
      (property === undefined || fields.has(property)) &&
      (part === undefined || fields.values(part.field).includes(part.value))
    );
  });
}

/** Whether `library` lists a catalog in `view`. */
export function libraryServed(
  library: ResourceProvider | undefined,
  view: ProviderView,
): boolean {
  return (library?.list(view) ?? []).some((entry) => entry.kind === 'catalog');
}

/**
 * Whether `need` is served. A tool only a script has counts where the model
 * can start a script: else a guide names a route nobody takes.
 */
export function served(links: Links, need: Need): boolean {
  const { view, library, caller } = links;
  switch (need.kind) {
    case 'tool':
      return canRunScripts(view.modelTools)
        ? toolServed(view, need, caller)
        : caller !== 'script' && toolServed(view, need, 'model');
    case 'hint':
      return links.hint(need.group);
    case 'workaround':
      return links.workaround(need.page);
    case 'script':
      return library?.read(need.uri, view) !== undefined;
    case 'scriptsGuide':
      return links.scriptsGuide();
    case 'anyOf':
      return need.of.some((each) => served(links, each));
    case 'caller':
      return served({ ...links, caller: need.caller }, need.of);
    case 'nestedRuns':
      return (
        uriRunnable(view, 'script') &&
        view.nestingDepth !== undefined &&
        view.nestingDepth >= 1
      );
    case 'sessionKeys':
      return view.sessionKeys !== undefined && view.sessionKeys >= need.keys;
    case 'system':
      return view.systemKind === need.system;
    case 'codeRuns':
      return view.codeRuns;
    case 'library':
      return libraryServed(library, view);
  }
}

/** Whether every one of `needs` is served. */
export function allServed(links: Links, needs: readonly Need[]): boolean {
  return needs.every((need) => served(links, need));
}

/** Whether `step` is shown. */
function stepShown(links: Links, step: StepPiece): boolean {
  return (
    allServed(links, step.needs ?? []) &&
    (step.unless === undefined || !allServed(links, step.unless))
  );
}

/** Whether a page is served: its requirements, and a step of it. */
export function pageServed(links: Links, page: PagePiece): boolean {
  return (
    allServed(links, page.requires) &&
    page.steps.some((step) => stepShown(links, step))
  );
}

/** How a step is worded as calls inside a script of the model's own: tiny's model holds no ABAP tool, its scripts do. */
export const SCRIPT_CALL = 'In a script of your own, with mcp.call: ';

/** Whether `need` stands for tools alone: a tool, or an `anyOf`'s, a `caller`'s of tools alone. */
function onlyTools(need: Need): boolean {
  if (need.kind === 'anyOf') return need.of.every(onlyTools);
  if (need.kind === 'caller') return onlyTools(need.of);
  return need.kind === 'tool';
}

/**
 * Whether a page (no caller stated) tells the model to call a tool it
 * lacks: the step's tools are served to a script and not to the model
 * (owner, 2026-12-15). Such a step is worded as calls inside a script of
 * the model's own; one a script cannot call either is left out as before.
 */
function asScriptCall(links: Links, step: StepPiece): boolean {
  if (links.caller !== undefined || step.callable !== true) return false;
  const tools = [...(step.needs ?? []), ...(step.see ?? [])].filter(onlyTools);
  const has = (caller: Caller) =>
    tools.some((need) => served({ ...links, caller }, need));
  // Optional links for an unavailable route do not name a tool.
  return has('script') && !has('model');
}

/** A step as the page shows it, its served links named after its text; `undefined` where it is left out. */
export function stepLine(links: Links, step: StepPiece): string | undefined {
  if (!stepShown(links, step)) return undefined;
  const inScript = asScriptCall(links, step);
  // Each named once: two links may name one tool (a run of a class and
  // of a report are one compact tool).
  const names = new Set<string>();
  for (const need of [
    ...(step.needs ?? []),
    ...(step.see ?? []),
    ...(inScript ? [SCRIPTS_GUIDE] : []),
  ]) {
    if ('name' in need && served(links, need)) names.add(need.name);
  }
  const worded = inScript ? `${SCRIPT_CALL}${step.text}` : step.text;
  return names.size === 0 ? worded : `${worded} — ${[...names].join(', ')}`;
}

/** The library catalogs of the scripts `steps` name, where served. */
function catalogsOf(links: Links, steps: readonly StepPiece[]): string[] {
  const catalogs = new Set<string>();
  for (const step of steps) {
    for (const need of [...(step.needs ?? []), ...(step.see ?? [])]) {
      if (need.kind === 'script' && served(links, need)) {
        catalogs.add(need.catalog);
      }
    }
  }
  return [...catalogs]
    .filter((uri) => links.library?.read(uri, links.view) !== undefined)
    .map((uri) => `\`${uri}\``);
}

/** The text of `page`; `undefined` where it is not served. */
export function pageText(links: Links, page: PagePiece): string | undefined {
  if (!allServed(links, page.requires)) return undefined;
  const shown = page.steps.flatMap((step) => {
    const line = stepLine(links, step);
    return line === undefined ? [] : [{ step, line }];
  });
  if (shown.length === 0) return undefined;
  const catalogs = catalogsOf(
    links,
    shown.map((each) => each.step),
  );
  return [
    `# ${page.title}`,
    '',
    ...shown.map((each, at) => `${at + 1}. ${each.line}`),
    ...(catalogs.length === 0
      ? []
      : [
          '',
          `The library scripts' args, results and example runs: ${catalogs.join(', ')}.`,
        ]),
    ...(page.answer === undefined
      ? []
      : ['', '## The answer', '', page.answer]),
    '',
  ].join('\n');
}

/** Whether `need`, served, gives a caller something to take: a tool, a tool hint or a workaround (an `anyOf`'s, a `caller`'s included). */
function takeable(links: Links, need: Need): boolean {
  if (need.kind === 'anyOf')
    return need.of.some((each) => takeable(links, each));
  if (need.kind === 'caller') {
    return takeable({ ...links, caller: need.caller }, need.of);
  }
  return (
    (need.kind === 'tool' ||
      need.kind === 'hint' ||
      need.kind === 'workaround') &&
    served(links, need)
  );
}

/**
 * Whether a step `page` shows can be taken: its needs or links name a
 * served tool (for `links.caller`), tool hint or workaround. A page of
 * words alone is no process to start. `false` where the page is not served.
 */
export function stepsTakeable(links: Links, page: PagePiece): boolean {
  return (
    allServed(links, page.requires) &&
    page.steps.some(
      (step) =>
        stepShown(links, step) &&
        [...(step.needs ?? []), ...(step.see ?? [])].some((need) =>
          takeable(links, need),
        ),
    )
  );
}

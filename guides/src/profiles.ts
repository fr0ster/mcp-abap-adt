/**
 * The shipped tool profiles (named tool profiles design, 2026-12-16): one
 * per use-case page and per workaround page, named `<group>/<page>`
 * (`analytics/explain-report`, `workaround/class-enhancement`), on every
 * set — core, compact, tiny. A profile is the restriction lists' grammar
 * (`allow-actions`, `script-only-actions`) that a server serves within its
 * set, so a start carries only the tools one use case needs. Never
 * hand-listed: each is derived here from the page's links in the set's
 * view —
 *
 * - the tools the page names on the set: its tool links (on compact the
 *   tool with the link's value, `HandlerGet.PROGRAM`, the whole tool only
 *   where the link carries none) and the tools of each tool hint it links
 *   to (on compact each entry's values) — never another page's: a linked
 *   workaround or use case is not followed (owner, 2026-12-16: a profile
 *   carries its primary use case alone). A hint's group is granted whole
 *   on a development, support or workaround page; on an analytics page
 *   only its reads, the tools whose description carries `[read-only]`
 *   (lib's `isReadTool`; owner, 2026-12-16);
 * - the guide tools (`FindGuide`, `ReadGuide`, `FindTool`) and the
 *   resource tools (`ListResources`, `ReadResource`);
 * - the set's own tools no use case names, where it serves them: the long
 *   session (`SessionOpen`, `SessionClose`, compact `HandlerSession`) and
 *   the resource and script store (`WriteResource`, `WriteScript`,
 *   `DiscardResource`), so a tiny model ceiling and a Streamable HTTP
 *   session keep working under a profile;
 * - where the page has a scripts route on the set (a library script or the
 *   scripts guide among its links, or a scripts prompt of it): the
 *   script-run tools, and what its library scripts call (`@calls`, through
 *   every script they run, `@runs`) as script-only, so a run of them is
 *   served;
 * - on tiny, whose model calls no ABAP tool: the script-run tools, the
 *   page's tools script-only.
 *
 * A page the set serves none of its own tools and none of its scripts'
 * calls of has no profile on that set: a page whose route is its library
 * script alone (`workaround/class-enhancement`) gets the guide and run
 * tools, its script's calls script-only.
 */
import {
  isReadTool,
  offersValue,
  type ProviderView,
  type ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { COMPACT_GROUP_TOOLS } from './compactGroups.js';
import { CORE_GROUP_TOOLS } from './coreGroups.js';
import type { ToolGroup } from './groups.js';
import { type Link, type Page, servedTool, type ToolNames } from './pages.js';
import { PROMPT_ROWS, type PromptRow, promptName } from './prompts.js';
import { GUIDE_PREFIX } from './provider.js';
import { USE_CASES, type UseCaseGroup } from './useCases.js';
import { WORKAROUNDS } from './workarounds.js';

/** A profile's lists, in the grammar of `allow-actions` and `script-only-actions`. */
export interface ProfileGrants {
  /** What the model may call: `Tool`, or `Tool.value` on compact. */
  readonly allow: readonly string[];
  /** Hidden from the model, callable from scripts. */
  readonly scriptOnly: readonly string[];
}

/** One shipped profile's page: its name and the page it is derived from. */
interface ProfilePage {
  readonly name: string;
  readonly page: Page;
  /** Its prompt rows' group (a use case's group, `workaround`). */
  readonly group: string;
  /** Whether its hints grant their reads alone: an analytics page. */
  readonly readsOnly: boolean;
}

/** The use-case groups whose pages write nothing: their hints grant reads alone. */
const READING_GROUPS: ReadonlySet<UseCaseGroup> = new Set(['analytics']);

/** Every page a profile is shipped for, in the guides' order: the use cases, then the workarounds. */
const PROFILE_PAGES: readonly ProfilePage[] = [
  ...USE_CASES.map((page) => ({
    name: `${page.group}/${page.name}`,
    page,
    group: page.group,
    readsOnly: READING_GROUPS.has(page.group),
  })),
  ...WORKAROUNDS.map((page) => ({
    name: `workaround/${page.name}`,
    page,
    group: 'workaround',
    readsOnly: false,
  })),
];

/** The names of every shipped profile, whatever the set: a custom profile may not take one. */
export const SHIPPED_PROFILE_NAMES: readonly string[] = PROFILE_PAGES.map(
  (each) => each.name,
);

/** The guide and resource tools every profile grants: the same names on every set. */
const GUIDE_TOOLS: readonly string[] = [
  'FindGuide',
  'ReadGuide',
  'FindTool',
  'ListResources',
  'ReadResource',
];

/**
 * The set's own tools no use case names, granted where the set serves them:
 * the long session and the resource and script store (the same names on
 * every set but compact's `HandlerSession`).
 */
const HOUSE_TOOLS: readonly string[] = [
  'SessionOpen',
  'SessionClose',
  'HandlerSession',
  'WriteResource',
  'WriteScript',
  'DiscardResource',
];

/** The script-run tools a profile with a scripts route grants, per family. */
const SCRIPT_TOOLS: Readonly<Record<'core' | 'compact', readonly string[]>> = {
  core: ['RunScript', 'GetScriptRun', 'StopScript'],
  compact: ['HandlerScriptRun', 'HandlerScriptGet', 'HandlerScriptStop'],
};

/** Every tool that starts, reads or stops a run: never a script-only entry. */
const RUN_TOOLS: ReadonlySet<string> = new Set([
  ...SCRIPT_TOOLS.core,
  ...SCRIPT_TOOLS.compact,
  'RunScripts',
  'HandlerScriptRuns',
]);

const LIBRARY_PREFIX = 'mcp-abap://library/';

/** The tool `name` as `view` serves it, to the model or a script. */
function viewTool(view: ProviderView, name: string) {
  return view.modelTools.get(name) ?? view.scriptTools.get(name);
}

/** The grant of `name` with `value`, where `view` serves the tool and offers the value. */
function valueGrant(
  view: ProviderView,
  name: string,
  value: string | undefined,
): string | undefined {
  const tool = viewTool(view, name);
  if (tool === undefined) return undefined;
  if (value === undefined) return name;
  return offersValue(tool, value) ? `${name}.${value}` : undefined;
}

/** The grant a tool link stands for on `view`'s set, where served. */
function toolGrant(view: ProviderView, names: ToolNames): string | undefined {
  if (servedTool(view, names) === undefined) return undefined;
  if (view.setKind !== 'compact') return names.core;
  const name = names.compact;
  if (name === undefined) return undefined;
  // A value of a dispatch field, or the object type a part is read of
  // (`HandlerGet` `PACKAGE` `contents`); an argument alone grants the tool.
  return names.compactValue === undefined
    ? name
    : `${name}.${names.compactValue}`;
}

/** Whether `view` serves `name`, and, with `readsOnly`, as a read. */
function grantable(
  view: ProviderView,
  name: string,
  readsOnly: boolean,
): boolean {
  const tool = viewTool(view, name);
  return tool !== undefined && (!readsOnly || isReadTool(tool));
}

/**
 * The grants of the tool hint `group` on `view`'s set: its tools, on
 * compact each entry's values; with `readsOnly`, its reads alone.
 */
function hintGrants(
  view: ProviderView,
  group: ToolGroup,
  readsOnly: boolean,
): string[] {
  if (view.setKind !== 'compact') {
    return CORE_GROUP_TOOLS[group].filter((name) =>
      grantable(view, name, readsOnly),
    );
  }
  return COMPACT_GROUP_TOOLS[group]
    .filter((entry) => grantable(view, entry.tool, readsOnly))
    .flatMap((entry) =>
      'field' in entry
        ? entry.values.flatMap(
            (value) => valueGrant(view, entry.tool, value) ?? [],
          )
        : (valueGrant(view, entry.tool, undefined) ?? []),
    );
}

/** What a walk over a page's links finds. */
interface Found {
  /** Whether a hint grants its reads alone. */
  readonly readsOnly: boolean;
  readonly tools: string[];
  /** The library scripts named, `<group>/<name>`. */
  readonly scripts: string[];
  /** Whether a script route is named: a library script or the scripts guide. */
  scriptRoute: boolean;
}

function add(list: string[], item: string): void {
  if (!list.includes(item)) list.push(item);
}

/** `link`'s tools and scripts on `view`'s set, a hint's followed; a linked page is not. */
function walkLink(view: ProviderView, link: Link, found: Found): void {
  if ('tool' in link) {
    const grant = toolGrant(view, link.tool);
    if (grant !== undefined) add(found.tools, grant);
  } else if ('hint' in link) {
    for (const grant of hintGrants(view, link.hint, found.readsOnly)) {
      add(found.tools, grant);
    }
  } else if ('script' in link) {
    found.scriptRoute = true;
    add(found.scripts, link.script);
  } else if ('scriptsGuide' in link) {
    found.scriptRoute = true;
  } else if ('anyOf' in link) {
    for (const each of link.anyOf) walkLink(view, each, found);
  } else if ('on' in link) {
    if (link.on === view.setKind) walkLink(view, link.link, found);
  } else if ('caller' in link) {
    walkLink(view, link.link, found);
  }
}

/** Every link of `page`'s requirements and of its steps shown on `view`'s family. */
function walkPage(view: ProviderView, page: Page, found: Found): void {
  for (const link of page.requires) walkLink(view, link, found);
  for (const step of page.steps) {
    if (step.only !== undefined && step.only !== view.setKind) continue;
    for (const link of [
      ...(step.needs ?? []),
      ...(step.unless ?? []),
      ...(step.see ?? []),
    ]) {
      walkLink(view, link, found);
    }
  }
}

/** The prompt rows of the profile page `each`. */
function rowsOf(each: ProfilePage): PromptRow[] {
  return PROMPT_ROWS.filter(
    (row) => row.group === each.group && row.page === each.page.name,
  );
}

/** One `@calls` text (`Tool`, `Tool VALUE`, `[Tool]`) as a grant on `view`'s set, where served. */
function callGrant(view: ProviderView, text: string): string | undefined {
  const optional = text.startsWith('[') && text.endsWith(']');
  const call = optional ? text.slice(1, -1) : text;
  const space = call.indexOf(' ');
  return space === -1
    ? valueGrant(view, call, undefined)
    : valueGrant(view, call.slice(0, space), call.slice(space + 1));
}

/**
 * What the library scripts `scripts` call on `view`'s set (`@calls`),
 * through every library script they run (`@runs`), as the library serves
 * them in `view`.
 */
function libraryCalls(
  view: ProviderView,
  library: ResourceProvider | undefined,
  scripts: readonly string[],
): string[] {
  const headers = new Map(
    (library?.scriptInterfaces?.(view) ?? []).map((each) => [
      each.uri,
      each.header,
    ]),
  );
  const calls: string[] = [];
  const seen = new Set<string>();
  const pending = [...scripts];
  for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
    if (seen.has(path)) continue;
    seen.add(path);
    const header = headers.get(`${LIBRARY_PREFIX}${path}.js`);
    for (const tag of header?.tags ?? []) {
      if (tag.name === 'runs') pending.push(tag.text);
      if (tag.name !== 'calls') continue;
      const grant = callGrant(view, tag.text);
      if (grant !== undefined) add(calls, grant);
    }
  }
  return calls;
}

/** Whether `grant` is already given by one of `grants`: the same entry, or its whole tool. */
function covered(grants: readonly string[], grant: string): boolean {
  const dot = grant.indexOf('.');
  return (
    grants.includes(grant) ||
    (dot !== -1 && grants.includes(grant.slice(0, dot)))
  );
}

/** `grants` without an entry its whole tool among them already gives. */
function withoutCovered(grants: readonly string[]): string[] {
  return grants.filter(
    (grant) =>
      !grant.includes('.') ||
      !grants.includes(grant.slice(0, grant.indexOf('.'))),
  );
}

/** The profile of `each` on `view`'s set; `undefined` where the set serves none of its own tools or its scripts' calls. */
function profileOf(
  view: ProviderView,
  library: ResourceProvider | undefined,
  each: ProfilePage,
): ProfileGrants | undefined {
  const found: Found = {
    readsOnly: each.readsOnly,
    tools: [],
    scripts: [],
    scriptRoute: false,
  };
  walkPage(view, each.page, found);
  const rows = rowsOf(each);
  for (const row of rows) {
    if (row.script !== undefined && row.sets.includes(setOf(view))) {
      found.scriptRoute = true;
      add(found.scripts, row.script);
    }
    for (const step of row.after ?? []) {
      for (const link of [...(step.needs ?? []), ...(step.see ?? [])]) {
        walkLink(view, link, found);
      }
    }
  }
  const pageTools = withoutCovered(found.tools);
  const tiny = view.ceiling;
  const family = view.setKind === 'compact' ? 'compact' : 'core';
  const runTools =
    tiny || found.scriptRoute
      ? SCRIPT_TOOLS[family].filter(
          (name) => viewTool(view, name) !== undefined,
        )
      : [];
  const calls =
    runTools.length === 0 ? [] : libraryCalls(view, library, found.scripts);
  // Nothing of its own served: no tool beyond the guide and resource reads
  // every profile has, no script call.
  if (
    pageTools.every((grant) => GUIDE_TOOLS.includes(grant)) &&
    calls.length === 0
  ) {
    return undefined;
  }
  const house = HOUSE_TOOLS.filter(
    (name) => viewTool(view, name) !== undefined,
  );
  const granted = [...GUIDE_TOOLS, ...house, ...runTools];
  // A page tool the guide, house or run tools already grant (a page about
  // scripts names them: support/script-generation) is granted once, and on
  // tiny stays the model's.
  const own = pageTools.filter((grant) => !covered(granted, grant));
  const allow = [...granted, ...(tiny ? [] : own)];
  const scriptOnly = [
    ...(tiny ? own : []),
    ...calls.filter(
      (grant) =>
        !RUN_TOOLS.has(grant) &&
        !covered(allow, grant) &&
        !(tiny && covered(pageTools, grant)),
    ),
  ];
  return { allow, scriptOnly: withoutCovered(scriptOnly) };
}

/** The set `view` serves: tiny is the core family under a model ceiling. */
function setOf(view: ProviderView): 'core' | 'compact' | 'tiny' {
  if (view.setKind === 'compact') return 'compact';
  return view.ceiling ? 'tiny' : 'core';
}

/**
 * The shipped profiles on `view`'s set, by name: one per use-case and
 * workaround page the set serves a tool of. `view` is the set's view
 * before any restriction or profile (lib's `setProviderView`, or a
 * server's view of its whole set); `library`, the script library the host
 * serves, whose scripts' calls a scripts route grants.
 */
export function shippedProfiles(
  view: ProviderView,
  library?: ResourceProvider,
): ReadonlyMap<string, ProfileGrants> {
  const profiles = new Map<string, ProfileGrants>();
  for (const each of PROFILE_PAGES) {
    const profile = profileOf(view, library, each);
    if (profile !== undefined) profiles.set(each.name, profile);
  }
  return profiles;
}

/**
 * The guide page of the shipped profile `name`: `mcp-abap://guide/usecase/<group>/<page>`,
 * `mcp-abap://guide/workaround/<page>`; `undefined` for any other name.
 */
export function profilePageUri(name: string): string | undefined {
  const each = PROFILE_PAGES.find((page) => page.name === name);
  if (each === undefined) return undefined;
  return each.group === 'workaround'
    ? `${GUIDE_PREFIX}workaround/${each.page.name}`
    : `${GUIDE_PREFIX}usecase/${each.name}`;
}

/**
 * The one-line purpose of the shipped profile `name` (the
 * `choose-profile` prompt): its page's title and index line, as the page
 * states them. `undefined` for any other name.
 */
export function profilePurpose(name: string): string | undefined {
  const each = PROFILE_PAGES.find((page) => page.name === name);
  if (each === undefined) return undefined;
  return `${each.page.title}: ${each.page.summary}`;
}

/**
 * The prompts of the shipped profile `name`: its page's prompt rows, both
 * subgroups (the set lists those it serves). Empty for any other name.
 */
export function profilePromptNames(name: string): readonly string[] {
  const each = PROFILE_PAGES.find((page) => page.name === name);
  return each === undefined ? [] : rowsOf(each).map(promptName);
}

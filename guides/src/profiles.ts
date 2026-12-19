/**
 * Shipped profiles derive from use-case steps in the set's view. A step
 * can name a tool, link a workaround's steps or open a scripts route.
 * Guide and resource tools support those routes. Analytics filters page
 * and house tools to [read-only]. `tiny` and `full` are no page's: the
 * launcher serves them.
 */
import {
  isReadTool,
  type ProviderView,
  type ResourceProvider,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';
import { GUIDE_PREFIX, libraryUri, needsOf, toolNeed } from './needs.js';
import type { Link, Page, ToolNames } from './pages.js';
import { PROMPT_ROWS, type PromptRow, promptName } from './promptRows.js';
import { linksOf } from './provider.js';
import { allServed, type Links, toolServed } from './select.js';
import { USE_CASES, type UseCase } from './useCases.js';
import { WORKAROUNDS } from './workarounds.js';

/** A profile's allow list in the grammar of `allow-actions`. */
export interface ProfileGrants {
  readonly allow: readonly string[];
}

const PROFILE_PAGES = new Map(
  USE_CASES.filter((page) => page.profile !== false).map((page) => [
    `${page.group}/${page.name}`,
    page,
  ]),
);

/** The names of every shipped profile, whatever the set. */
export const SHIPPED_PROFILE_NAMES: readonly string[] = [
  ...PROFILE_PAGES.keys(),
];

/**
 * Whether the task `name` changes development objects, so only the set `rw` can carry it out (`UseCase.writes`).
 */
export function profileWrites(name: string): boolean {
  return PROFILE_PAGES.get(name)?.writes === true;
}

// The launcher builds its set view before the guide provider adds these reads.
const GUIDE_TOOLS: readonly string[] = ['FindGuide', 'ReadGuide', 'FindTool'];
const RESOURCE_READS: readonly string[] = ['ListResources', 'ReadResource'];
const HOUSE_TOOLS: readonly string[] = [
  ...RESOURCE_READS,
  'SessionOpen',
  'SessionClose',
  'HandlerSession',
  'WriteResource',
  'WriteScript',
  'DiscardResource',
];

const SCRIPT_TOOLS: Readonly<Record<'core' | 'compact', readonly string[]>> = {
  core: ['RunScript', 'GetScriptRun', 'StopScript'],
  compact: ['HandlerScriptRun', 'HandlerScriptGet', 'HandlerScriptStop'],
};

const BACKGROUND_RESULT_TOOLS = {
  core: ['GetBackgroundRun', 'ListBackgroundRuns', 'DiscardBackgroundRun'],
  compact: [
    'HandlerBackgroundRunGet',
    'HandlerBackgroundRunList',
    'HandlerBackgroundRunDiscard',
  ],
};

/** What a walk over the use case and its linked workarounds finds. */
interface StepGrants {
  readonly tools: Set<string>;
  readonly workarounds: Set<string>;
  scriptRoute: boolean;
}

/** The action a step links, where the model's set serves it. */
function toolGrant(view: ProviderView, names: ToolNames): string | undefined {
  const need = toolNeed(names, view.setKind);
  if (need === undefined || !toolServed(view, need, 'model')) return undefined;
  if (view.setKind !== 'compact') return names.core;
  const name = names.compact;
  if (name === undefined) return undefined;
  return names.compactValue === undefined
    ? name
    : `${name}.${names.compactValue}`;
}

function scriptServed(
  view: ProviderView,
  library: ResourceProvider | undefined,
  path: string,
): boolean {
  return library?.read(libraryUri(path), view) !== undefined;
}

/** Walk step links on the current set, following each workaround once. */
function walkLink(links: Links, link: Link, found: StepGrants): void {
  const { view, library } = links;
  if ('tool' in link) {
    const grant = toolGrant(view, link.tool);
    if (grant !== undefined) found.tools.add(grant);
  } else if ('workaround' in link) {
    if (found.workarounds.has(link.workaround)) return;
    found.workarounds.add(link.workaround);
    const page = WORKAROUNDS.find((each) => each.name === link.workaround);
    if (page !== undefined) walkSteps(links, page, found);
  } else if ('script' in link) {
    found.scriptRoute ||= scriptServed(view, library, link.script);
  } else if ('scriptsGuide' in link) {
    found.scriptRoute = true;
  } else if ('anyOf' in link) {
    for (const each of link.anyOf) walkLink(links, each, found);
  } else if ('on' in link) {
    if (link.on === view.setKind) walkLink(links, link.link, found);
  } else if ('caller' in link) {
    walkLink(links, link.link, found);
  }
}

/** Include fallbacks that restrictions can make visible. */
function walkSteps(links: Links, page: Page, found: StepGrants): void {
  for (const step of page.steps) {
    if (step.only !== undefined && step.only !== links.view.setKind) continue;
    const needs = needsOf(step.needs ?? [], links.view.setKind);
    if (needs === undefined || !allServed(links, needs)) continue;
    found.scriptRoute ||= step.inScript === true;
    for (const link of [...(step.needs ?? []), ...(step.see ?? [])]) {
      walkLink(links, link, found);
    }
  }
}

function rowsOf(page: UseCase): PromptRow[] {
  return PROMPT_ROWS.filter(
    (row) => row.group === page.group && row.page === page.name,
  );
}

function toolName(grant: string): string {
  const dot = grant.indexOf('.');
  return dot === -1 ? grant : grant.slice(0, dot);
}

/** The profile of a use case in one set's unrestricted view. */
export function profileOf(
  view: ProviderView,
  page: UseCase,
  library?: ResourceProvider,
): ProfileGrants | undefined {
  const found: StepGrants = {
    tools: new Set(),
    workarounds: new Set(),
    scriptRoute: false,
  };
  walkSteps(linksOf(view, library), page, found);
  const family = view.setKind === 'compact' ? 'compact' : 'core';
  const scriptRoute =
    found.scriptRoute ||
    rowsOf(page).some(
      (row) =>
        row.script !== undefined &&
        row.sets.includes(family) &&
        scriptServed(view, library, row.script),
    );
  const grantable = (grant: string): boolean => {
    const tool = view.modelTools.get(toolName(grant));
    return (
      tool !== undefined && (page.group !== 'analytics' || isReadTool(tool))
    );
  };
  const pageTools = [...found.tools].filter(grantable);
  // Scripts run with the launch's access restrictions.
  const runTools = scriptRoute
    ? SCRIPT_TOOLS[family].filter((name) => view.modelTools.has(name))
    : [];
  if (
    pageTools.every(
      (grant) => RESOURCE_READS.includes(grant) || GUIDE_TOOLS.includes(grant),
    ) &&
    runTools.length === 0
  ) {
    return undefined;
  }
  const allow = new Set([
    ...GUIDE_TOOLS,
    ...HOUSE_TOOLS.filter(grantable),
    ...runTools,
    ...pageTools,
  ]);
  // Both long reads and code runs advertise the parameter that returns a
  // background run_handle. An instance without a store serves no result tools.
  // Compact dispatch values of each tool with `background` all accept it today.
  const resultTools = BACKGROUND_RESULT_TOOLS[family].filter(grantable);
  if (
    resultTools.length > 0 &&
    [...allow].some((grant) => {
      const tool = view.modelTools.get(toolName(grant));
      return tool !== undefined && toolFields(tool).has('background');
    })
  ) {
    for (const name of resultTools) allow.add(name);
  }
  // A whole tool grant already includes its values.
  return {
    allow: [...allow].filter((grant) => {
      const name = toolName(grant);
      return grant === name || !allow.has(name);
    }),
  };
}

/** The shipped profiles on this set's view before restrictions and profiles. */
export function shippedProfiles(
  view: ProviderView,
  library?: ResourceProvider,
): ReadonlyMap<string, ProfileGrants> {
  const profiles = new Map<string, ProfileGrants>();
  for (const [name, page] of PROFILE_PAGES) {
    const profile = profileOf(view, page, library);
    if (profile !== undefined) profiles.set(name, profile);
  }
  return profiles;
}

/** The guide URI of the shipped profile `name`. */
export function profilePageUri(name: string): string | undefined {
  return PROFILE_PAGES.has(name) ? `${GUIDE_PREFIX}usecase/${name}` : undefined;
}

/** The profile page's title and index line, for the choose-profile prompt. */
export function profilePurpose(name: string): string | undefined {
  const page = PROFILE_PAGES.get(name);
  return page === undefined ? undefined : `${page.title}: ${page.summary}`;
}

/** The profile page's tools and scripts prompts, as the set serves them. */
export function profilePromptNames(name: string): readonly string[] {
  const page = PROFILE_PAGES.get(name);
  return page === undefined ? [] : rowsOf(page).map(promptName);
}

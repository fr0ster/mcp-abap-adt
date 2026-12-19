/**
 * The grants of the profiles still made from the former pages
 * (`formerPages.ts`): the tools the steps of a group's pages name, served
 * in the view, followed into the workarounds they link. A profile with use
 * cases (`useCases/`) takes nothing from here, so this file and its one call
 * in `profiles.ts` go with the former pages.
 */
import type {
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import { USE_CASES, type UseCase, type UseCaseGroup } from './formerPages.js';
import { GUIDE_PIECES } from './guidePieces.js';
import { libraryUri, needsOf, toolNeed } from './needs.js';
import type { Link, Page, ToolNames } from './pages.js';
import { type ProfileGrants, profileGrants } from './profileGrants.js';
import { PROMPT_ROWS, type PromptRow } from './promptRows.js';
import { linksOf } from './provider.js';
import { allServed, type Links, pageServed, toolServed } from './select.js';
import { WORKAROUNDS } from './workarounds.js';

/** What a walk over the use cases and their linked workarounds finds. */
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
    if (!links.workaround(link.workaround)) return;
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
    // The script calls what such a step names: the model only runs it.
    if (step.inScript === true) {
      found.scriptRoute = true;
      continue;
    }
    for (const link of [...(step.needs ?? []), ...(step.see ?? [])]) {
      walkLink(links, link, found);
    }
  }
}

function pagesOf(group: UseCaseGroup): UseCase[] {
  return USE_CASES.filter((page) => page.group === group);
}

/** The pages of `group` served in `links`' view, as the provider serves them. */
function servedPagesOf(links: Links, group: UseCaseGroup): UseCase[] {
  const { pages } = GUIDE_PIECES[links.view.setKind];
  return pagesOf(group).filter((page) => {
    const piece = pages.find(
      (each) => each.name === `usecase/${group}/${page.name}`,
    );
    return piece !== undefined && pageServed(links, piece);
  });
}

function rowsOf(page: UseCase): PromptRow[] {
  return PROMPT_ROWS.filter(
    (row) => row.group === page.group && row.page === page.name,
  );
}

/**
 * What `pages` grant together in one set's unrestricted view; a page about
 * using the server itself grants nothing.
 */
export function grantsOf(
  view: ProviderView,
  pages: readonly UseCase[],
  library?: ResourceProvider,
): ProfileGrants | undefined {
  const granting = pages.filter((page) => page.profile !== false);
  const found: StepGrants = {
    tools: new Set(),
    workarounds: new Set(),
    scriptRoute: false,
  };
  const links = linksOf(view, library);
  for (const page of granting) walkSteps(links, page, found);
  const family = view.setKind === 'compact' ? 'compact' : 'core';
  const scriptRoute =
    found.scriptRoute ||
    granting
      .flatMap(rowsOf)
      .some(
        (row) =>
          row.script !== undefined &&
          row.sets.includes(family) &&
          scriptServed(view, library, row.script),
      );
  return profileGrants(view, [...found.tools], scriptRoute);
}

/** What the pages of `group` served in `view` grant together. */
export function formerGrants(
  view: ProviderView,
  group: UseCaseGroup,
  library?: ResourceProvider,
): ProfileGrants | undefined {
  return grantsOf(view, servedPagesOf(linksOf(view, library), group), library);
}

/**
 * The shipped profiles, one per group of use cases. A profile's tools are
 * made from its use cases at build (`makeProfiles.ts`, written into
 * `profilePieces.ts`); here a server picks the ones its set serves, so
 * under `ro` the writing ones drop out. `profileGrants.ts` adds what every
 * profile holds. A profile that has no use case yet is made from the former
 * pages. `tiny` and `full` are no group's: the launcher serves them.
 */
import {
  offersValue,
  type ProviderView,
  type ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import {
  USE_CASE_GROUPS,
  USE_CASE_INDEXES,
  USE_CASES,
  type UseCaseGroup,
} from './formerPages.js';
import { formerGrants } from './formerProfiles.js';
import { GUIDE_PREFIX } from './needs.js';
import {
  type ProfileGrants,
  profileGrants,
  toolName,
} from './profileGrants.js';
import { PROFILE_PIECES } from './profilePieces.js';
import { PROMPT_ROWS, promptName } from './promptRows.js';
import type { UseCaseProfile } from './useCases/types.js';

export type { ProfileGrants } from './profileGrants.js';

/** The finished tools of each profile that has use cases, in one family. */
export type ProfileTools = {
  readonly [profile in UseCaseProfile]?: readonly string[];
};

/** The profile of each group of use cases. */
const PROFILE_OF_GROUP: Readonly<Record<UseCaseGroup, UseCaseProfile>> = {
  analytics: 'analysis',
  development: 'development',
  support: 'support',
};

/** The names of every shipped profile, whatever the set. */
export const SHIPPED_PROFILE_NAMES: readonly string[] = USE_CASE_GROUPS.map(
  (group) => PROFILE_OF_GROUP[group],
);

/** The group the profile `name` is made from; `undefined` where none is. */
function groupOfProfile(name: string): UseCaseGroup | undefined {
  return USE_CASE_GROUPS.find((group) => PROFILE_OF_GROUP[group] === name);
}

/** The ones of a profile's finished `tools` that `view` serves. */
export function servedTools(
  view: ProviderView,
  tools: readonly string[],
): readonly string[] {
  return tools.filter((grant) => {
    const name = toolName(grant);
    const tool = view.modelTools.get(name);
    if (tool === undefined) return false;
    return grant === name || offersValue(tool, grant.slice(name.length + 1));
  });
}

/** The profile of `group` in one set's unrestricted view. */
function profileOf(
  view: ProviderView,
  group: UseCaseGroup,
  library: ResourceProvider | undefined,
): ProfileGrants | undefined {
  const family = view.setKind === 'compact' ? 'compact' : 'core';
  const tools = PROFILE_PIECES[family][PROFILE_OF_GROUP[group]];
  return tools === undefined
    ? formerGrants(view, group, library)
    : profileGrants(view, servedTools(view, tools), true);
}

/** The shipped profiles on this set's view before restrictions and profiles. */
export function shippedProfiles(
  view: ProviderView,
  library?: ResourceProvider,
): ReadonlyMap<string, ProfileGrants> {
  const profiles = new Map<string, ProfileGrants>();
  for (const group of USE_CASE_GROUPS) {
    const profile = profileOf(view, group, library);
    if (profile !== undefined) profiles.set(PROFILE_OF_GROUP[group], profile);
  }
  return profiles;
}

/** The guide URI of the shipped profile `name`: its group's index page. */
export function profilePageUri(name: string): string | undefined {
  const group = groupOfProfile(name);
  return group === undefined ? undefined : `${GUIDE_PREFIX}usecase/${group}`;
}

/** The one-line purpose of the shipped profile `name`, for the choose-profile prompt. */
export function profilePurpose(name: string): string | undefined {
  const group = groupOfProfile(name);
  return group === undefined ? undefined : USE_CASE_INDEXES[group].summary;
}

/** The tools and scripts prompts of the profile's pages, as the set serves them. */
export function profilePromptNames(name: string): readonly string[] {
  const group = groupOfProfile(name);
  return group === undefined
    ? []
    : USE_CASES.filter((page) => page.group === group && page.profile !== false)
        .flatMap((page) =>
          PROMPT_ROWS.filter(
            (row) => row.group === page.group && row.page === page.name,
          ),
        )
        .map(promptName);
}

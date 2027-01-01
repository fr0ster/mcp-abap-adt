/**
 * The shipped profiles, one per group of use cases (`profileNames.ts`). A profile's tools are
 * declared or made at build (`makeProfiles.ts`, written into
 * `profilePieces.ts`); here a server picks the ones its set serves, so
 * under `ro` the writing ones drop out. `profileGrants.ts` adds what every
 * profile holds. `tiny` and `full` are no group's: the launcher serves them.
 */
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { GUIDE_PIECES } from './guidePieces.js';
import {
  grantsIn,
  type ProfileGrants,
  profileGrants,
} from './profileGrants.js';
import {
  OWN_WORK,
  PROFILE_PURPOSES,
  USE_CASE_PROFILES,
  type UseCaseProfile,
} from './profileNames.js';
import { PROFILE_PIECES } from './profilePieces.js';
import type { PromptGroup } from './promptRows.js';

export type { ProfileGrants } from './profileGrants.js';

/** The finished tools of each profile that has use cases, in one family. */
export type ProfileTools = {
  readonly [profile in UseCaseProfile]?: readonly string[];
};

/** The names of every shipped profile, whatever the set. */
export const SHIPPED_PROFILE_NAMES: readonly string[] = USE_CASE_PROFILES;

/** The shipped profile `name`; `undefined` where none is. */
function shippedProfile(name: string): UseCaseProfile | undefined {
  return USE_CASE_PROFILES.find((each) => each === name);
}

/** The ones of a profile's finished `tools` that it holds in `view`. */
export function servedTools(
  view: ProviderView,
  tools: readonly string[],
): readonly string[] {
  return tools.filter((grant) => grantsIn(view, grant));
}

/** The shipped profiles on this set's view before restrictions and profiles; one the view serves nothing of is left out. */
export function shippedProfiles(
  view: ProviderView,
): ReadonlyMap<string, ProfileGrants> {
  const pieces =
    PROFILE_PIECES[view.setKind === 'compact' ? 'compact' : 'core'];
  const profiles = new Map<string, ProfileGrants>();
  for (const name of USE_CASE_PROFILES) {
    const grants = profileGrants(view, servedTools(view, pieces[name] ?? []));
    if (grants !== undefined) profiles.set(name, grants);
  }
  return profiles;
}

/** The one-line purpose of the shipped profile `name`. */
export function profilePurpose(name: string): string | undefined {
  const profile = shippedProfile(name);
  return profile === undefined ? undefined : PROFILE_PURPOSES[profile];
}

/** The library group whose prompts `read-code` lists. */
const SCRIPTS_GROUP: PromptGroup = 'analysis';

/** The profile a prompt of `group` is listed under: the scripts of the library group `analysis` read code. */
export const profileOfGroup = (group: PromptGroup): string =>
  group === SCRIPTS_GROUP ? 'read-code' : group;

/**
 * The guides' prompts listed under the profile `name`: one per use case, its
 * own, those of the user's own work and, where the model switches profiles
 * (`switches`), those of the others, which ask for the switch; and the ones
 * that run a library script of its work.
 */
export function profilePromptNames(
  name: string,
  switches = false,
): readonly string[] {
  // Both families have the same use cases.
  const { useCases, prompts } = GUIDE_PIECES.core;
  return [
    ...useCases
      .filter(
        ({ profile }) => switches || profile === name || profile === OWN_WORK,
      )
      .map((each) => each.name),
    ...(name === profileOfGroup(SCRIPTS_GROUP)
      ? prompts
          .filter((each) => each.group === SCRIPTS_GROUP)
          .map((each) => each.name)
      : []),
  ];
}

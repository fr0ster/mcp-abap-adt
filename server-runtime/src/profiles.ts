/**
 * The tool profile a launcher serves (named tool profiles design,
 * 2026-12-16): `--profile` / `MCP_PROFILE` / YAML `profile` names one —
 * a shipped one, derived from its guide page in the set's view (the
 * guides' `shippedProfiles`), or one of the config file's own (YAML
 * `profiles`). Resolved once, at start: an unknown name, a profile that
 * leaves the set no tool, or a custom profile named like a shipped one
 * stops the start, in words naming the profile and the reason. No fallback.
 */
import {
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
} from '@mcp-abap-adt/guides';
import {
  type AccessRestrictions,
  profileSwitchOf,
  profileToolCount,
  type ServedTools,
  type ServedTransport,
  type SetViewHost,
  setProviderView,
  type ToolProfile,
  type ToolProfileSwitch,
  type ToolSet,
  toolProfileOf,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';

/** What a launcher reads for its profile: the selection, the file's own profiles, the library switch. */
export interface LauncherProfileSettings {
  readonly profile?: string | undefined;
  readonly profiles?: ReadonlyMap<string, ToolProfile> | undefined;
  readonly scriptLibrary?: boolean | undefined;
}

/** The profile a start serves, and the prompts of its page; or why it does not start. */
export type LauncherProfile =
  | {
      readonly profile: ToolProfile;
      /** The start log names the profile and describes tiny's fixed list. */
      readonly startLine: string;
      /** The provider prompts listed: the profile page's (none for a custom profile). */
      readonly prompts: ReadonlySet<string>;
      /** The guide page the instructions start from: the shipped profile's; none for a custom one. */
      readonly startPage: string | undefined;
    }
  | { readonly refusal: string };

/** The refusal of the profile `name` for `reason`: the start stops. */
function refused(name: string, reason: string): LauncherProfile {
  return {
    refusal: `Tool profile "${name}": ${reason}; the server did not start`,
  };
}

/**
 * The profile `settings` select for `toolSet` on `transport`; `undefined`
 * where none is selected and the file's profiles take no shipped name.
 */
export function launcherProfile(
  settings: LauncherProfileSettings,
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
): LauncherProfile | undefined {
  const custom = settings.profiles ?? new Map<string, ToolProfile>();
  for (const name of custom.keys()) {
    if (SHIPPED_PROFILE_NAMES.includes(name)) {
      return refused(
        name,
        'the config file’s profiles name a shipped profile; give yours another name',
      );
    }
  }
  const name = settings.profile;
  if (name === undefined) return undefined;
  const own = custom.get(name);
  if (own !== undefined) {
    return profileToolCount(
      toolSet,
      transport,
      served,
      host.resourceTools,
      own,
    ) === 0
      ? refused(name, 'it leaves this tool set no tool')
      : {
          profile: own,
          startLine: `[MCP] Tool profile: ${name}`,
          prompts: new Set(),
          startPage: undefined,
        };
  }
  if (!SHIPPED_PROFILE_NAMES.includes(name)) {
    return refused(
      name,
      'no such profile: a shipped one is named after its guide page (analytics/understand-development, support/debug, …), else one of the config file’s profiles',
    );
  }
  const view = setProviderView(toolSet, transport, served, host);
  const library =
    settings.scriptLibrary === false ? undefined : scriptLibraryProvider();
  const grants = shippedProfiles(view, library).get(name);
  if (grants === undefined) {
    return refused(name, 'it leaves this tool set no tool');
  }
  return {
    profile: toolProfileOf(name, grants, () => `tool profile ${name}`),
    startLine: `[MCP] Tool profile: ${name}${view.ceiling ? ' (narrows nothing on tiny)' : ''}`,
    prompts: new Set(profilePromptNames(name)),
    startPage: profilePageUri(name),
  };
}

/**
 * `UseProfile`'s switch for a launcher: every shipped profile of the set's
 * view and every profile of the config file, offered where `restrictions`
 * on `toolSet` allow it whole (`profileSwitchOf`); `start`, the start's
 * profile, is where the model starts, never a bound.
 */
export function launcherProfileSwitch(
  settings: LauncherProfileSettings,
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  restrictions: AccessRestrictions,
  start: ToolProfile | undefined,
): ToolProfileSwitch {
  const view = setProviderView(toolSet, transport, served, host);
  const library =
    settings.scriptLibrary === false ? undefined : scriptLibraryProvider();
  const profiles = new Map<string, ToolProfile>();
  for (const [name, grants] of shippedProfiles(view, library)) {
    profiles.set(
      name,
      toolProfileOf(name, grants, () => `tool profile ${name}`),
    );
  }
  for (const [name, profile] of settings.profiles ??
    new Map<string, ToolProfile>()) {
    profiles.set(name, profile);
  }
  // The start's own profile, as resolved: the one a switch returns to.
  if (start !== undefined) profiles.set(start.name, start);
  return profileSwitchOf(
    toolSet,
    transport,
    served,
    restrictions,
    start,
    profiles,
    {
      // A custom profile has no page: no prompt and no purpose of one.
      prompts: (name) => new Set(profilePromptNames(name)),
      purpose: profilePurpose,
    },
  );
}

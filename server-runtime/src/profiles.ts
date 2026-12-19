/**
 * What a start serves (set and profile design, 2026-12-19): two filters
 * that know nothing of each other.
 *
 * - The set, `--set ro|rw` (`ro` when not given): whether development objects
 *   may be changed. The launcher builds everything — the model's tools, a script's,
 *   the profiles a switch offers — from the one set chosen here, so nothing
 *   a start or a switch serves reaches past it.
 * - The profile, `--profile` (`tiny` when not given): what the model sees
 *   within the set. `tiny`, `full`, a task derived from its guide page in
 *   the set's view (the guides' `shippedProfiles`), or one of the config
 *   file's own (YAML `profiles`).
 *
 * Both are resolved once, at start: an unknown profile, a task the set
 * cannot carry out, a profile that leaves the set no tool, or a custom one
 * named like a shipped one stops the start, in words naming the profile and
 * the reason. No fallback.
 */
import {
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  profileWrites,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
} from '@mcp-abap-adt/guides';
import {
  DEFAULT_PROFILE,
  DEFAULT_SET,
  FULL_PROFILE,
  TINY_PROFILE,
} from '@mcp-abap-adt/lib/config';
import {
  type AccessRestrictions,
  isToolSets,
  keptAgainstLists,
  profileSwitchOf,
  profileTools,
  type ServedBeside,
  type ServedTools,
  type ServedTransport,
  type SetViewHost,
  setProviderView,
  type ToolAccessOptions,
  type ToolProfile,
  type ToolProfileSwitch,
  type ToolSet,
  type ToolSetName,
  type ToolSets,
  tinyProfileOptions,
  toolProfileOf,
  toolSetNameOf,
} from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';

/** What a launcher reads for its set and profile: the two parameters, the file's own profiles, the library switch. */
export interface LauncherProfileSettings {
  readonly set?: ToolSetName | undefined;
  readonly profile?: string | undefined;
  readonly profiles?: ReadonlyMap<string, ToolProfile> | undefined;
  readonly scriptLibrary?: boolean | undefined;
  readonly guides?: boolean | undefined;
}

/**
 * The one set a start serves: the family's that `--set` names, or the set
 * the command is fixed to — a tiny set's whole set, `tiny` being its
 * profile.
 */
export function launcherSet(
  tools: ToolSet | ToolSets,
  set: ToolSetName | undefined,
): ToolSet {
  return isToolSets(tools) ? tools[set ?? DEFAULT_SET] : (tools.base ?? tools);
}

/** What a start serves the model within its set; or why it does not start. */
export type LauncherStart =
  | {
      /** The access options of the profile: `tiny`'s ceiling, a task's or a custom profile, none for `full`. */
      readonly options: ToolAccessOptions | undefined;
      /** The start log's lines: the set and the profile in force; under `tiny`, the tools kept although a list names them. */
      readonly startLines: readonly string[];
      /** The provider prompts listed: the profile page's (none for a custom profile); `undefined`: all. */
      readonly prompts: ReadonlySet<string> | undefined;
      /** The guide page the instructions start from: a task's; none else. */
      readonly startPage: string | undefined;
      /** `UseProfile` and `choose-profile`; none under `full`. */
      readonly profileSwitch: ToolProfileSwitch | undefined;
    }
  | { readonly refusal: string };

/** The refusal of the profile `name` for `reason`: the start stops. */
function refused(name: string, reason: string): { readonly refusal: string } {
  return {
    refusal: `Tool profile "${name}": ${reason}; the server did not start`,
  };
}

/** The names no custom profile may take. */
const SHIPPED_NAMES: readonly string[] = [
  TINY_PROFILE,
  FULL_PROFILE,
  ...SHIPPED_PROFILE_NAMES,
];

/** `tiny`'s line in the `choose-profile` prompt. */
const TINY_PURPOSE =
  'Scripts, guides and resources: the model works through scripts, which reach the tools of this server its access lists leave them.';

/** The same where this server runs no script. */
const TINY_WITHOUT_RUNS = 'The guides alone: this server runs no scripts.';

/** The start log's line for the tools `tiny` keeps although an access list names them. */
function fixedToolsLine(names: readonly string[]): readonly string[] {
  return names.length === 0
    ? []
    : [
        `[MCP] The profile ${TINY_PROFILE} keeps its own tools; the access lists naming ${names.join(', ')} hold for scripts alone. To let them decide the model's tools too: --profile ${FULL_PROFILE}`,
      ];
}

/** The way back to what a start without parameters served before 26.6. */
const FORMER_TOOLS = '--set rw --profile full';

/** The start log's line; with the way back where the start gave neither parameter. */
function startLineOf(
  set: ToolSetName,
  profile: string,
  neitherGiven: boolean,
): string {
  const inForce = `[MCP] Tool set: ${set}; tool profile: ${profile}`;
  return neitherGiven
    ? `${inForce} (the defaults, neither being given; every tool as before 26.6: ${FORMER_TOOLS})`
    : inForce;
}

/**
 * What a start serves of `set` ({@link launcherSet}) on `transport` under
 * `settings` and `restrictions`. `tools`: what the command was handed — a
 * family reads the profile from the settings; one set is fixed to `full`,
 * or to `tiny` where it carries the ceiling.
 */
export function launcherStart(
  settings: LauncherProfileSettings,
  tools: ToolSet | ToolSets,
  set: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  restrictions: AccessRestrictions | undefined,
): LauncherStart {
  const custom = settings.profiles ?? new Map<string, ToolProfile>();
  for (const name of custom.keys()) {
    if (SHIPPED_NAMES.includes(name)) {
      return refused(
        name,
        'the config file’s profiles name a shipped profile; give yours another name',
      );
    }
  }
  const setName = toolSetNameOf(set);
  const chosen = isToolSets(tools);
  const name = chosen
    ? (settings.profile ?? DEFAULT_PROFILE)
    : tools.base === undefined
      ? FULL_PROFILE
      : TINY_PROFILE;
  const startLine = startLineOf(
    setName,
    name,
    chosen && settings.set === undefined && settings.profile === undefined,
  );
  if (name === FULL_PROFILE) {
    return {
      options: undefined,
      startLines: [startLine],
      prompts: undefined,
      startPage: undefined,
      profileSwitch: undefined,
    };
  }
  if (
    name !== TINY_PROFILE &&
    !custom.has(name) &&
    !SHIPPED_PROFILE_NAMES.includes(name)
  ) {
    return refused(
      name,
      `no such profile: ${TINY_PROFILE}, ${FULL_PROFILE}, a task named after its guide page (analytics/understand-development, support/debug, …), or one of the config file’s profiles`,
    );
  }
  if (setName === 'ro' && profileWrites(name)) {
    return refused(
      name,
      'the set ro cannot carry this task out: it changes development objects; start with --set rw',
    );
  }
  const profiles = profilesOf(
    settings,
    custom,
    set,
    transport,
    served,
    host,
    setName,
  );
  const options = profiles.get(name);
  if (options === undefined) {
    return refused(name, 'it leaves this tool set no tool');
  }
  const beside: ServedBeside = {
    resourceTools: host.resourceTools,
    guideTools: settings.guides !== false,
    scriptRuns: host.scriptRuns,
  };
  // Empty by itself: no access list stops a start.
  if (profileTools(set, transport, served, beside, options).size === 0) {
    return refused(name, 'it leaves this tool set no tool');
  }
  const lists = restrictions ?? { deniedActions: [], lists: {} };
  const fixed =
    name === TINY_PROFILE
      ? keptAgainstLists(set, transport, served, beside, options, lists)
      : [];
  return {
    options,
    startLines: [startLine, ...fixedToolsLine(fixed)],
    prompts: promptsOf(name),
    startPage: profilePageUri(name),
    profileSwitch: profileSwitchOf(
      set,
      transport,
      served,
      beside,
      lists,
      name,
      profiles,
      {
        prompts: promptsOf,
        purpose: (each) =>
          each !== TINY_PROFILE
            ? profilePurpose(each)
            : host.scriptRuns
              ? TINY_PURPOSE
              : TINY_WITHOUT_RUNS,
      },
    ),
  };
}

/** The provider prompts of the profile `name`: all under `tiny`, none of a custom profile, which has no page. */
function promptsOf(name: string): ReadonlySet<string> | undefined {
  return name === TINY_PROFILE ? undefined : new Set(profilePromptNames(name));
}

/**
 * Every profile a start of `set` may serve but `full`, each by the options
 * it is served under: the tasks the set can carry out, in the guides'
 * order, the config file's own, and `tiny`.
 */
function profilesOf(
  settings: LauncherProfileSettings,
  custom: ReadonlyMap<string, ToolProfile>,
  set: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  setName: ToolSetName,
): ReadonlyMap<string, ToolAccessOptions> {
  const library =
    settings.scriptLibrary === false ? undefined : scriptLibraryProvider();
  const profiles = new Map<string, ToolAccessOptions>();
  const view = setProviderView(set, transport, served, host);
  for (const [name, grants] of shippedProfiles(view, library)) {
    if (setName === 'ro' && profileWrites(name)) continue;
    profiles.set(name, {
      profile: toolProfileOf(name, grants, () => `tool profile ${name}`),
    });
  }
  for (const [name, profile] of custom) profiles.set(name, { profile });
  profiles.set(TINY_PROFILE, tinyProfileOptions(transport));
  return profiles;
}

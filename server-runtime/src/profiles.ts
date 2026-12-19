/**
 * What a start serves (set and profile design, 2026-12-19): two filters
 * that know nothing of each other.
 *
 * - The set, `--set ro|rw` (`ro` when not given): whether development objects
 *   may be changed. The launcher builds everything — the model's tools, a script's,
 *   the profiles a switch offers — from the one set chosen here, so nothing
 *   a start or a switch serves reaches past it.
 * - The profile, `--profile` (`tiny` when not given): what the model sees
 *   within the set. `tiny`, `full`, a kind of work derived from its guide
 *   pages in the set's view (the guides' `shippedProfiles`: under `ro`
 *   without its writing tools), or one of the config file's own (YAML
 *   `profiles`).
 *
 * Both are resolved once, at start: an unknown profile or one that leaves
 * the set no tool stops the start, in words naming the profile and the
 * reason. So does any fault of the config file's own profiles, the selected
 * one or not, and of the restrictions' action lists
 * ({@link refuseActionFaults}). No fallback.
 */
import {
  guidesProvider,
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  SHIPPED_PROFILE_NAMES,
  shippedProfiles,
} from '@mcp-abap-adt/guides';
import {
  DEFAULT_PROFILE,
  DEFAULT_SET,
  FULL_PROFILE,
  ParameterRefusal,
  profileListForm,
  readActionLists,
  readProfiles,
  TINY_PROFILE,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import {
  type ProviderView,
  READ_GUIDE,
  READ_RESOURCE,
  type ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type AccessRestrictions,
  familyNames,
  type InstructionStart,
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
  USE_PROFILE,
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

/** The one set a start serves: the one `--set` names. */
export function launcherSet(
  tools: ToolSets,
  set: ToolSetName | undefined,
): ToolSet {
  return tools[set ?? DEFAULT_SET];
}

/** What a start serves the model within its set; or why it does not start. */
export type LauncherStart =
  | {
      /** The access options of the profile: `tiny`'s ceiling, a shipped or a custom profile, none for `full`. */
      readonly options: ToolAccessOptions | undefined;
      /** The start log's lines: the set and the profile in force; under `tiny`, the tools kept although a list names them. */
      readonly startLines: readonly string[];
      /** The provider prompts listed: the profile's pages' (none for a custom profile); `undefined`: all. */
      readonly prompts: ReadonlySet<string> | undefined;
      /** The guide page the instructions start from: a shipped profile's index of use cases (`closed` where it cannot be read); none else. */
      readonly startPage: InstructionStart | undefined;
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

/**
 * Refuses a start whose action lists hold a fault — `--deny-actions`,
 * `--script-only-actions`, `--allow-actions` in any form, and every profile
 * of the config file, selected or not: a malformed entry, one that names
 * nothing (`familyNames`), a profile without `allow-actions` or with a
 * shipped one's name. The three lists are judged by both families, so one
 * config file fits all four binaries; a profile by the family `tools` is. One
 * `ParameterRefusal` names every fault, each where it stands.
 */
export function refuseActionFaults(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
  tools: ToolSets,
): void {
  const lists = readActionLists(argv, env, yaml);
  const own = readProfiles(yaml);
  if (lists.length === 0 && own.profiles.length === 0) {
    if (own.faults.length > 0) throw faultsRefusal(own.faults);
    return;
  }
  const names = familyNames(tools);
  const nothing = (
    form: string,
    family: string,
    unmatched: readonly string[],
  ) =>
    unmatched.length === 0
      ? []
      : [
          `${form} names nothing among the ${family} tools: ${unmatched.map((entry) => `"${entry}"`).join(', ')}`,
        ];
  const faults = [
    ...lists.flatMap((list) => [
      ...list.faults,
      ...nothing(
        list.form,
        'core or compact',
        names.unmatchedInBoth(
          list.entries,
          list.grants ? undefined : 'formerNames',
        ),
      ),
    ]),
    ...own.faults,
    ...own.profiles.flatMap(({ profile, faults, listsNothing }) => {
      const allowForm = profileListForm(profile.name);
      const found = [
        ...(SHIPPED_NAMES.includes(profile.name)
          ? [
              'the config file’s profiles name a shipped profile; give yours another name',
            ]
          : []),
        ...faults,
        ...(listsNothing
          ? [`${allowForm} is missing or empty: a profile lists what it serves`]
          : []),
        ...nothing(allowForm, names.family, names.unmatched(profile.allowed)),
      ];
      return found.length === 0
        ? []
        : [`Tool profile "${profile.name}": ${found.join('; ')}`];
    }),
  ];
  if (faults.length > 0) throw faultsRefusal(faults);
}

function faultsRefusal(faults: readonly string[]): ParameterRefusal {
  return new ParameterRefusal(`${faults.join('; ')}; the server did not start`);
}

/** Why a selected profile with `entries` leaves no tool on a launch that serves `served`'s names. */
function nothingServedWords(
  entries: ToolProfile['allowed'],
  servedNames: ReadonlySet<string>,
): string {
  // A lock is listed only where its unlock is allowed too, so one named
  // alone serves nothing although its tool is here.
  const locksAlone = (entry: ToolProfile['allowed'][number]) =>
    entry.text === 'HandlerLock.lock' && servedNames.has(entry.tool);
  const others = entries.filter(
    (entry) => entry.text !== USE_PROFILE && !locksAlone(entry),
  );
  const reasons = [
    ...(others.length === 0
      ? []
      : [
          `this launch does not serve ${others.map((entry) => entry.text).join(', ')}`,
        ]),
    ...(entries.some(locksAlone)
      ? ['HandlerLock.lock is served only together with HandlerLock.unlock']
      : []),
  ];
  return ['it leaves this tool set no tool', reasons.join('; ')]
    .filter((words) => words !== '')
    .join(': ');
}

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
 * `settings` and `restrictions`.
 */
export function launcherStart(
  settings: LauncherProfileSettings,
  set: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  restrictions: AccessRestrictions | undefined,
): LauncherStart {
  const custom = settings.profiles ?? new Map<string, ToolProfile>();
  const name = settings.profile ?? DEFAULT_PROFILE;
  const startLine = startLineOf(
    toolSetNameOf(set),
    name,
    settings.set === undefined && settings.profile === undefined,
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
      `no such profile: ${TINY_PROFILE}, ${FULL_PROFILE}, ${SHIPPED_PROFILE_NAMES.join(', ')}, or one of the config file’s profiles`,
    );
  }
  const profiles = profilesOf(settings, custom, set, transport, served, host);
  const options = profiles.get(name);
  if (options === undefined) {
    return refused(name, 'it leaves this tool set no tool');
  }
  const beside: ServedBeside = {
    resourceTools: host.resourceTools,
    guideTools: settings.guides !== false,
    scriptRuns: host.scriptRuns,
    systemType: host.systemType,
  };
  // Empty by itself: no access list stops a start. Then this launch serves
  // none of the entries; UseProfile is no profile's to serve.
  if (profileTools(set, transport, served, beside, options).size === 0) {
    return refused(
      name,
      nothingServedWords(
        custom.get(name)?.allowed ?? [],
        profileTools(set, transport, served, beside, {}),
      ),
    );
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
    startPage: startPageOf(
      name,
      settings,
      profileTools(set, transport, served, beside, options, lists),
      setProviderView(set, transport, served, host, lists, options),
    ),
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
        page: profilePageUri,
      },
    ),
  };
}

/** Where the instructions of a start with the profile `name` start: its guide page, where `view` serves it and a tool of `tools` reads it. */
function startPageOf(
  name: string,
  settings: LauncherProfileSettings,
  tools: ReadonlySet<string>,
  view: ProviderView,
): InstructionStart | undefined {
  const uri = profilePageUri(name);
  if (uri === undefined) return undefined;
  const reader = [READ_RESOURCE, READ_GUIDE].find((tool) => tools.has(tool));
  const guides = guidesProvider({ library: libraryOf(settings) });
  return reader === undefined || guides.read(uri, view) === undefined
    ? 'closed'
    : { uri, reader };
}

/** The script library a start serves beside the guides, if any. */
function libraryOf(
  settings: LauncherProfileSettings,
): ResourceProvider | undefined {
  return settings.scriptLibrary === false ? undefined : scriptLibraryProvider();
}

/** The provider prompts of the profile `name`: all under `tiny`, none of a custom profile, which has no page. */
function promptsOf(name: string): ReadonlySet<string> | undefined {
  return name === TINY_PROFILE ? undefined : new Set(profilePromptNames(name));
}

/**
 * Every profile a start of `set` may serve but `full`, each by the options
 * it is served under: the shipped ones, in the guides' order, the config
 * file's own, and `tiny`.
 */
function profilesOf(
  settings: LauncherProfileSettings,
  custom: ReadonlyMap<string, ToolProfile>,
  set: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
): ReadonlyMap<string, ToolAccessOptions> {
  const library = libraryOf(settings);
  const profiles = new Map<string, ToolAccessOptions>();
  const view = setProviderView(set, transport, served, host);
  for (const [name, grants] of shippedProfiles(view, library)) {
    profiles.set(name, {
      profile: toolProfileOf(name, grants, `tool profile ${name}`),
    });
  }
  for (const [name, profile] of custom) profiles.set(name, { profile });
  profiles.set(TINY_PROFILE, tinyProfileOptions(transport));
  return profiles;
}

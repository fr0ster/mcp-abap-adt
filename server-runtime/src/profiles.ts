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
 *   the set's view (the guides' `shippedProfiles`), one of the config
 *   file's own (YAML `profiles`), or one kept as a resource no session owns.
 *
 * Both are resolved once, at start: an unknown profile, a task the set
 * cannot carry out or a profile that leaves the set no tool stops the start,
 * in words naming the profile and the reason. So does any fault of the
 * user's own profiles, the selected one or not, and of the restrictions'
 * action lists: all in one message ({@link refuseActionFaults},
 * {@link storedAtStart}). No fallback.
 */
import {
  isGuidePage,
  profilePageUri,
  profilePromptNames,
  profilePurpose,
  profileWrites,
  SHIPPED_PROFILE_NAMES,
  SHIPPED_PROMPT_NAMES,
  shippedProfiles,
} from '@mcp-abap-adt/guides';
import {
  DEFAULT_PROFILE,
  DEFAULT_SET,
  FULL_PROFILE,
  namesNothingFaults,
  ParameterRefusal,
  type ParameterTable,
  profileListFaults,
  profileListForm,
  readActionLists,
  readProfiles,
  TINY_PROFILE,
  type YamlConfig,
} from '@mcp-abap-adt/lib/config';
import {
  faultyProfileWords,
  faultyPromptWords,
  type PlacedProfile,
  storedOwn,
  storedPrompts,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type AccessRestrictions,
  familyNames,
  keptAgainstLists,
  nothingServedWords,
  type ProfileRules,
  profileRulesOf,
  profileSwitchOf,
  profileTools,
  type ServedBeside,
  type ServedTools,
  type ServedTransport,
  type SetViewHost,
  type StoredProfiles,
  setProviderView,
  shippedPromptWords,
  storedProfileOptions,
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
import {
  isLibraryCatalog,
  scriptLibraryProvider,
} from '@mcp-abap-adt/script-library';
import type { LauncherOwnStore } from './scriptRuns.js';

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
      /** The profile it serves, by name. */
      readonly profile: string;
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

/**
 * What a launcher's server judges an own profile by: the family `tools` is,
 * and as taken names the shipped profiles and the config file's `custom`;
 * and an own prompt, by what both families ship.
 */
export function launcherProfileRules(
  tools: ToolSets,
  custom: ReadonlyMap<string, ToolProfile> | undefined,
): ProfileRules {
  const names = [...(custom?.keys() ?? [])];
  return profileRulesOf(
    tools,
    new Map([
      ...names.map((name) => [name, 'a profile of the config file'] as const),
      ...SHIPPED_NAMES.map((name) => [name, 'a shipped profile'] as const),
    ]),
    {
      takenBy: (name) => shippedPromptWords(name, SHIPPED_PROMPT_NAMES),
      shipped: new Set([TINY_PROFILE, ...SHIPPED_PROFILE_NAMES]),
      configured: new Set(names),
      isShippedGuide: (uri, family) =>
        isGuidePage(uri, family) || isLibraryCatalog(uri),
    },
  );
}

/**
 * Refuses a start whose action lists hold a fault — `--deny-actions`,
 * `--script-only-actions`, `--allow-actions` in any form, and every profile
 * of the config file, selected or not: a malformed entry, one that names
 * nothing (`familyNames`), a profile without `allow-actions` or with a
 * shipped one's name. The three lists are judged by both families, so one
 * config file fits all four binaries; a profile by the family `tools` is. One
 * `ParameterRefusal` names every fault, each where it stands.
 *
 * With `told` the faults are handed to it instead, for a start that tells
 * them with those of the stored profiles ({@link storedAtStart}); the answer
 * is whether there are any.
 */
export function refuseActionFaults(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
  tools: ToolSets,
  told?: ((faults: readonly string[]) => void) | undefined,
): boolean {
  const refuse = (faults: readonly string[]): boolean => {
    if (faults.length === 0) return false;
    if (told === undefined) {
      throw new ParameterRefusal(startFaultsWords(faults));
    }
    told(faults);
    return true;
  };
  const lists = readActionLists(argv, env, yaml);
  const own = readProfiles(yaml);
  if (lists.length === 0 && own.profiles.length === 0) {
    return refuse(own.faults);
  }
  const names = familyNames(tools);
  const faults = [
    ...lists.flatMap((list) => [
      ...list.faults,
      ...namesNothingFaults(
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
        ...profileListFaults(
          allowForm,
          { entries: profile.allowed, listsNothing },
          names,
        ),
      ];
      return found.length === 0
        ? []
        : [`Tool profile "${profile.name}": ${found.join('; ')}`];
    }),
  ];
  return refuse(faults);
}

/** `table` without the action lists, whose faults {@link refuseActionFaults} told. */
export function withoutActionLists(table: ParameterTable): ParameterTable {
  return {
    ...table,
    rows: table.rows.filter((row) => row.refusedAtStart !== true),
  };
}

/** The words of a start the faults of the action lists and the profiles stop. */
export const startFaultsWords = (faults: readonly string[]): string =>
  `${faults.join('; ')}; the server did not start`;

/** The stored profiles a start found: where a switch reads them again, and the ones it may start with. */
export interface StoredAtStart extends StoredProfiles {
  readonly profiles: readonly PlacedProfile[];
}

/**
 * The stored profiles of a start: every one no session owns, judged by
 * `rules` whatever profile is selected; and every fault of the own prompts
 * no session owns, of this family. `stored` is
 * `undefined` where the start keeps no resources. Any fault stops the start,
 * told together with `faults`, those of the configuration; so does a file
 * that should hold one of either and is no whole record, and a store that cannot
 * be read. The file of a faulty one is named beside its URI, so it can be
 * corrected while the server is down.
 */
export async function storedAtStart(
  kept: LauncherOwnStore | undefined,
  rules: ProfileRules,
  faults: readonly string[],
): Promise<
  { readonly stored: StoredAtStart | undefined } | { readonly refusal: string }
> {
  const found = kept === undefined ? undefined : await judged(kept, rules);
  const all = [...faults, ...(found?.faults ?? [])];
  if (all.length > 0) return { refusal: startFaultsWords(all) };
  return {
    stored:
      kept === undefined
        ? undefined
        : { store: kept.store, rules, profiles: found?.profiles ?? [] },
  };
}

/** The profiles of `kept` no session owns, and every fault of them and of the prompts in words. */
async function judged(
  kept: LauncherOwnStore,
  rules: ProfileRules,
): Promise<{
  readonly profiles: readonly PlacedProfile[];
  readonly faults: readonly string[];
}> {
  try {
    const { profiles, faulty } = await storedOwn(kept.store, undefined, rules);
    const prompts = await storedPrompts(kept.store, undefined, rules);
    const whereOf = (kind: 'profile' | 'prompt', place: string): string => {
      const file = kept.fileOf(kind, place);
      return file === undefined ? place : `${place}, ${file}`;
    };
    const brokenWords = (file: string): string =>
      `(${file}): the file cannot be opened or is no whole record`;
    return {
      profiles,
      faults: [
        ...faulty.map((each) =>
          faultyProfileWords(each, whereOf('profile', each.place)),
        ),
        ...(await kept.broken('profile')).map(
          (file) => `Tool profile ${brokenWords(file)}`,
        ),
        ...prompts.faulty.map((each) =>
          faultyPromptWords(each, whereOf('prompt', each.place)),
        ),
        ...(await kept.broken('prompt')).map(
          (file) => `Prompt ${brokenWords(file)}`,
        ),
      ],
    };
  } catch {
    return {
      profiles: [],
      faults: [
        'the resource store could not be read, so the tool profiles and prompts kept in it could not be checked',
      ],
    };
  }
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
 * `settings` and `restrictions`; `stored`: the own profiles kept as
 * resources ({@link storedAtStart}).
 */
export function launcherStart(
  settings: LauncherProfileSettings,
  set: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  restrictions: AccessRestrictions | undefined,
  stored?: StoredAtStart | undefined,
): LauncherStart {
  const custom = settings.profiles ?? new Map<string, ToolProfile>();
  const setName = toolSetNameOf(set);
  const name = settings.profile ?? DEFAULT_PROFILE;
  const startLine = startLineOf(
    setName,
    name,
    settings.set === undefined && settings.profile === undefined,
  );
  if (name === FULL_PROFILE) {
    return {
      profile: name,
      options: undefined,
      startLines: [startLine],
      prompts: undefined,
      startPage: undefined,
      profileSwitch: undefined,
    };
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
  // Found in this order: shipped, the config file's, stored.
  const kept = stored?.profiles.find((each) => each.profile.name === name);
  const options =
    profiles.get(name) ??
    (kept === undefined ? undefined : storedProfileOptions(kept));
  if (options === undefined) {
    if (SHIPPED_PROFILE_NAMES.includes(name)) {
      return refused(name, 'it leaves this tool set no tool');
    }
    const names = [
      ...profiles.keys(),
      FULL_PROFILE,
      ...(stored?.profiles.map((each) => each.profile.name) ?? []),
    ];
    return refused(
      name,
      `no such profile on this start; there are: ${names.join(', ')}`,
    );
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
        options.profile?.allowed ?? [],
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
    profile: name,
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
      { name, options },
      profiles,
      {
        prompts: promptsOf,
        purpose: (each) =>
          each !== TINY_PROFILE
            ? (custom.get(each)?.purpose ?? profilePurpose(each))
            : host.scriptRuns
              ? TINY_PURPOSE
              : TINY_WITHOUT_RUNS,
      },
      stored,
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
      profile: toolProfileOf(name, grants, `tool profile ${name}`),
    });
  }
  for (const [name, profile] of custom) profiles.set(name, { profile });
  profiles.set(TINY_PROFILE, tinyProfileOptions(transport));
  return profiles;
}

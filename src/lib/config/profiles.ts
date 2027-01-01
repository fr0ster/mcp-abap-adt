/**
 * Named tool profiles in a launch configuration (named tool profiles
 * design, 2026-12-16): `--profile` / `MCP_PROFILE` / YAML `profile` selects
 * one profile, shipped (the guides', one per group of use cases)
 * or the configuration's own, YAML `profiles`:
 *
 * ```yaml
 * profiles:
 *   my-reads:
 *     purpose: Reading programs
 *     allow-actions: [GetProgram, GetInclude]
 * ```
 *
 * or one kept as a resource no session owns (`storedOwn`). `purpose` is
 * optional: one line for whoever chooses. The list is in the grammar of `restrictions.allow-actions`. A profile only narrows the model's
 * list: the model is served what its set, the profile and the
 * restrictions all serve; a script what its set and the restrictions
 * serve, whatever the profile (owner, 2026-12-16). So a profile holds no
 * other list: what is denied, and what scripts alone reach, stands in
 * `restrictions`.
 */
import {
  type AllowedEntry,
  type DeniedActions,
  parseAllowedEntry,
} from '../access/deniedActions.js';
import type { ToolProfile } from '../access/toolAccess.js';
import { isJsonObject, type JsonValue } from '../json.js';
import { isPrintableResourceText } from '../resources/index.js';
import { type ReadEntries, readEntries } from './accessRestrictions.js';
import {
  type Parameter,
  ParameterRefusal,
  type YamlMapping,
} from './authParameters.js';
import type { BinaryFamily } from './binaries.js';
import type { YamlConfig } from './yamlConfig.js';

export const PROFILE_CLI = '--profile';
export const PROFILE_ENV = 'MCP_PROFILE';
export const PROFILE_YAML = 'profile';
export const PROFILES_YAML = 'profiles';

/** The key of a profile's list: what it shows. */
export const PROFILE_LIST = 'allow-actions';
/** The key of what a profile is for, in one line; optional. */
export const PROFILE_PURPOSE = 'purpose';

/**
 * The profile `tiny`: the model works with the script runs, the guides, the
 * resources and the profile switch; its scripts reach the whole set.
 */
export const TINY_PROFILE = 'tiny';

/** The tool that switches the model's tools to another profile. */
export const USE_PROFILE = 'UseProfile';

/** The profile `full`: every tool of the set, and no profile switch. */
export const FULL_PROFILE = 'full';

/** The profile of a start that names none. */
export const DEFAULT_PROFILE = TINY_PROFILE;

/**
 * `--profile` / `MCP_PROFILE` / YAML `profile`: what the model sees within
 * the set (`--set`) — `tiny`, `full`, a kind of work (`read-code`, `model`,
 * `changes`, `quality`, `support`, `debug`, `development`), one of YAML
 * `profiles` or one kept as a global resource. Not given: `tiny`. An unknown name, or a profile none of whose
 * tools this launch serves, stops the start (the launcher's `launcherStart`);
 * a profile the access lists leave no tool does not.
 */
export const PROFILE_ROW: Parameter = {
  key: 'profile',
  cli: PROFILE_CLI,
  env: PROFILE_ENV,
  yaml: PROFILE_YAML,
  kind: 'string',
  valueHint: '=<name>',
  section: 'OPTIONS',
  help: 'What the model is shown within the set (--set) and the restrictions; scripts reach the whole set under any profile. tiny: scripts, guides, resources and UseProfile, which switches the profile. full: every tool of the set and no switching; a long tool list makes it harder for a model to choose, so prefer tiny or a kind of work. read-code: read code. model: read tables, CDS views, services, forms and packages. changes: read versions, saved changes and transports. quality: read what the checks say. support: find a fault without the debugger. debug: follow a running program. development: create, change, delete, run and test. Or a profile of your own: the config file’s, or one kept as a global resource. Not given: tiny. An unknown name, or a profile none of whose tools this launch serves, stops the start; restrictions that leave it no tool do not.',
};

/** The form the list of the custom profile `name` is read from. */
export function profileListForm(name: string): string {
  return `${PROFILES_YAML}.${name}.${PROFILE_LIST} (config file)`;
}

/** A profile's list as read: its entries, and every fault of its grammar. */
export interface ReadProfileList extends ReadEntries<AllowedEntry> {
  /** No list, or an empty one. */
  readonly listsNothing: boolean;
}

/** The list of a profile, stated in `form` (the config file's, a stored document's). */
export function readProfileList(
  raw: JsonValue | undefined,
  form: string,
): ReadProfileList {
  const { entries, faults } = readEntries(raw ?? [], form, parseAllowedEntry);
  return {
    entries,
    faults,
    listsNothing: entries.length === 0 && faults.length === 0,
  };
}

/** The fault of the entries of `form` that name nothing in `family`; none where every one does. */
export function namesNothingFaults(
  form: string,
  family: string,
  unmatched: readonly string[],
): readonly string[] {
  return unmatched.length === 0
    ? []
    : [
        `${form} names nothing among the ${family} tools: ${unmatched.map((entry) => `"${entry}"`).join(', ')}`,
      ];
}

/**
 * What is wrong with the list a profile states in `form`, beside its
 * grammar: that there is none, and, by `names`, the entries that name
 * nothing. The one judgement of the config file's profiles and the stored
 * ones.
 */
export function profileListFaults(
  form: string,
  list: Pick<ReadProfileList, 'entries' | 'listsNothing'>,
  names?:
    | {
        readonly family: BinaryFamily;
        unmatched(entries: DeniedActions): readonly string[];
      }
    | undefined,
): readonly string[] {
  return [
    ...(list.listsNothing
      ? [`${form} is missing or empty: a profile lists what it serves`]
      : []),
    ...(names === undefined
      ? []
      : namesNothingFaults(form, names.family, names.unmatched(list.entries))),
  ];
}

/** The rule of a profile's name, wherever it is stated. */
export const PROFILE_NAME_RULE =
  'a profile name is not empty and has no white space around it';

/** Whether `name` keeps {@link PROFILE_NAME_RULE}. */
export function isProfileName(name: string): boolean {
  return name !== '' && name === name.trim();
}

/** What a profile is for, as stated: its line, the white space around it dropped; or its fault. */
export function readProfilePurpose(stated: JsonValue | undefined): {
  readonly purpose?: string | undefined;
  readonly faults: readonly string[];
} {
  // A key without a value is one not given.
  if (stated === undefined || stated === null) return { faults: [] };
  const purpose = typeof stated === 'string' ? stated.trim() : '';
  return isPrintableResourceText(purpose)
    ? { purpose, faults: [] }
    : { faults: [`${PROFILE_PURPOSE} is not one line of text`] };
}

/** A custom profile as the config file states it, and what is wrong with it. */
export interface ReadProfile {
  readonly profile: ToolProfile;
  /** Its refusals' words: the name, a key, the list's value, an entry. */
  readonly faults: readonly string[];
  /** No `allow-actions`, or an empty one. */
  readonly listsNothing: boolean;
}

/** YAML `profiles` as read: every profile, and the fault of `profiles` itself. */
export interface ReadProfiles {
  readonly profiles: readonly ReadProfile[];
  readonly faults: readonly string[];
}

/**
 * The custom profiles of a config file (YAML `profiles`), each parsed in
 * the allow list's grammar with every fault of it: a `profiles` that is not
 * a mapping of names to mappings, an unknown key, a malformed entry.
 */
export function readProfiles(
  yaml: YamlConfig | null | undefined,
): ReadProfiles {
  const raw = yaml?.[PROFILES_YAML];
  if (
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && raw.trim() === '')
  ) {
    return { profiles: [], faults: [] };
  }
  if (!isJsonObject(raw)) {
    return {
      profiles: [],
      faults: [
        `Invalid ${PROFILES_YAML} (config file): a mapping of profile names, each to its ${PROFILE_LIST}`,
      ],
    };
  }
  return {
    profiles: Object.entries(raw).map(([name, lists]) =>
      profileOf(name, lists),
    ),
    faults: [],
  };
}

/**
 * The custom profiles of a config file, by name; empty where none is
 * given. Any fault of the grammar throws a `ParameterRefusal` naming them
 * all ({@link readProfiles}).
 */
export function readCustomProfiles(
  yaml: YamlConfig | null | undefined,
): ReadonlyMap<string, ToolProfile> {
  const { profiles, faults } = readProfiles(yaml);
  const words = [...faults, ...profiles.flatMap((each) => each.faults)];
  if (words.length > 0) throw new ParameterRefusal(words.join('; '));
  return byName(profiles);
}

/**
 * The custom profiles of a config file a start tells the faults of
 * ({@link readProfiles}): by name, each with what it states rightly.
 */
export function statedCustomProfiles(
  yaml: YamlConfig | null | undefined,
): ReadonlyMap<string, ToolProfile> {
  return byName(readProfiles(yaml).profiles);
}

const byName = (
  profiles: readonly ReadProfile[],
): ReadonlyMap<string, ToolProfile> =>
  new Map(profiles.map(({ profile }) => [profile.name, profile]));

/** The custom profile `name` of its YAML `stated`. */
function profileOf(name: string, stated: JsonValue): ReadProfile {
  const named = isProfileName(name)
    ? []
    : [`Invalid ${PROFILES_YAML} (config file): ${PROFILE_NAME_RULE}`];
  if (!isJsonObject(stated)) {
    return {
      profile: { name, allowed: [] },
      faults: [
        ...named,
        `Invalid ${PROFILES_YAML}.${name} (config file): a mapping that holds ${PROFILE_LIST}`,
      ],
      listsNothing: false,
    };
  }
  const unknown = Object.keys(stated)
    .filter((key) => key !== PROFILE_LIST && key !== PROFILE_PURPOSE)
    .map(
      (key) =>
        `Invalid ${PROFILES_YAML}.${name} (config file): "${key}" is no key of a profile, which holds ${PROFILE_LIST} and ${PROFILE_PURPOSE}`,
    );
  const allowed = readProfileList(stated[PROFILE_LIST], profileListForm(name));
  const { purpose, faults } = readProfilePurpose(stated[PROFILE_PURPOSE]);
  return {
    profile: {
      name,
      ...(purpose === undefined ? {} : { purpose }),
      allowed: allowed.entries,
    },
    faults: [
      ...named,
      ...unknown,
      ...faults.map(
        (fault) => `Invalid ${PROFILES_YAML}.${name} (config file): ${fault}`,
      ),
      ...allowed.faults,
    ],
    listsNothing: allowed.listsNothing,
  };
}

/** YAML `profiles` beside a table's rows; its faults are told at start, with the action lists' ({@link readProfiles}). */
export const PROFILES_MAPPING: YamlMapping = { yaml: PROFILES_YAML };

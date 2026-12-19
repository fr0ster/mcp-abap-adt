/**
 * Named tool profiles in a launch configuration (named tool profiles
 * design, 2026-12-16): `--profile` / `MCP_PROFILE` / YAML `profile` selects
 * one profile, shipped (the guides', one per use-case page)
 * or the configuration's own, YAML `profiles`:
 *
 * ```yaml
 * profiles:
 *   my-reads:
 *     allow-actions: [GetProgram, GetInclude]
 *     deny-actions: []
 * ```
 *
 * Each list is in the grammar of its restriction list
 * (`restrictions.allow-actions`, …). A profile only narrows the model's
 * list: the model is served what its set, the profile and the
 * restrictions all serve; a script what its set and the restrictions
 * serve, whatever the profile (owner, 2026-12-16) — so a profile has no
 * script-only list, which `restrictions.script-only-actions` holds.
 */
import type { ToolProfile } from '../access/toolAccess.js';
import { toolProfileOf } from '../access/toolProfile.js';
import { isJsonObject, type JsonValue } from '../json.js';
import { entriesOf } from './accessRestrictions.js';
import {
  type Parameter,
  ParameterRefusal,
  type YamlMapping,
} from './authParameters.js';
import type { YamlConfig } from './yamlConfig.js';

export const PROFILE_CLI = '--profile';
export const PROFILE_ENV = 'MCP_PROFILE';
export const PROFILE_YAML = 'profile';
export const PROFILES_YAML = 'profiles';

/** The lists a profile in YAML holds, by their keys. */
const PROFILE_LISTS = ['allow-actions', 'deny-actions'] as const;

type ProfileList = (typeof PROFILE_LISTS)[number];

/**
 * The profile `tiny`: the model works with the script runs, the guides, the
 * resources and the profile switch; its scripts reach the whole set.
 */
export const TINY_PROFILE = 'tiny';

/** The profile `full`: every tool of the set, and no profile switch. */
export const FULL_PROFILE = 'full';

/** The profile of a start that names none. */
export const DEFAULT_PROFILE = TINY_PROFILE;

/**
 * `--profile` / `MCP_PROFILE` / YAML `profile`: what the model sees within
 * the set (`--set`) — `tiny`, `full`, a task by its guide page
 * (`analytics/understand-development`, `support/debug`) or one of YAML
 * `profiles`. Not given: `tiny`. An unknown name, a task the set cannot
 * carry out, or a profile that leaves the set no tool stops the start (the
 * launcher's `launcherStart`).
 */
export const PROFILE_ROW: Parameter = {
  key: 'profile',
  cli: PROFILE_CLI,
  env: PROFILE_ENV,
  yaml: PROFILE_YAML,
  kind: 'string',
  valueHint: '=<name>',
  section: 'OPTIONS',
  help: 'What the model is shown within the set (--set) and the restrictions; scripts reach the whole set under any profile. tiny: scripts, guides, resources and UseProfile, which switches the profile. full: every tool of the set and no switching; a long tool list makes it harder for a model to choose, so prefer tiny or a task. A task: the tools its guide page needs (analytics/understand-development, support/debug, …). Or one of the config file’s profiles. Not given: tiny. An unknown name, a task the set cannot carry out, or a profile that leaves the model no tool stops the start.',
};

/** The form one list of the custom profile `name` is read from. */
function listForm(name: string, list: ProfileList): string {
  return `${PROFILES_YAML}.${name}.${list} (config file)`;
}

/**
 * The custom profiles of a config file (YAML `profiles`), each parsed in
 * its lists' grammar; empty where none is given. A `profiles` that is not
 * a mapping of names to mappings of the three lists, an unknown key, or a
 * malformed entry throws a `ParameterRefusal` naming the key.
 */
export function readCustomProfiles(
  yaml: YamlConfig | null | undefined,
): ReadonlyMap<string, ToolProfile> {
  const profiles = new Map<string, ToolProfile>();
  const raw = yaml?.[PROFILES_YAML];
  if (raw === undefined || raw === null) return profiles;
  if (typeof raw === 'string' && raw.trim() === '') return profiles;
  if (!isJsonObject(raw)) {
    throw new ParameterRefusal(
      `Invalid ${PROFILES_YAML} (config file): a mapping of profile names, each to its ${PROFILE_LISTS.join(', ')}`,
    );
  }
  for (const [name, lists] of Object.entries(raw)) {
    profiles.set(name, profileOf(name, lists));
  }
  return profiles;
}

/** The custom profile `name` of its YAML `lists`. */
function profileOf(name: string, lists: JsonValue): ToolProfile {
  if (name.trim() === '' || name !== name.trim()) {
    throw new ParameterRefusal(
      `Invalid ${PROFILES_YAML} (config file): a profile name is not empty and has no white space around it`,
    );
  }
  if (!isJsonObject(lists)) {
    throw new ParameterRefusal(
      `Invalid ${PROFILES_YAML}.${name} (config file): a mapping of ${PROFILE_LISTS.join(', ')}`,
    );
  }
  const read: Partial<Record<ProfileList, readonly string[]>> = {};
  for (const [key, value] of Object.entries(lists)) {
    const list = PROFILE_LISTS.find((each) => each === key);
    if (list === undefined) {
      throw new ParameterRefusal(
        `Invalid ${PROFILES_YAML}.${name} (config file): "${key}" is none of ${PROFILE_LISTS.join(', ')}`,
      );
    }
    read[list] = value === null ? [] : entriesOf(value, listForm(name, list));
  }
  return toolProfileOf(
    name,
    {
      allow: read['allow-actions'] ?? [],
      deny: read['deny-actions'] ?? [],
    },
    (list) => listForm(name, list),
  );
}

/** YAML `profiles` beside a table's rows: refused at startup where it cannot be served. */
export const PROFILES_MAPPING: YamlMapping = {
  yaml: PROFILES_YAML,
  check: (yaml) => {
    readCustomProfiles(yaml);
  },
};

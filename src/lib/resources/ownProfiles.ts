/**
 * An own tool profile kept as a resource: a YAML document that states what
 * the model is shown, read and judged in one place, for a write, a start and
 * a switch. Its list is read and judged as the config file's profiles are
 * (`readProfileList`, `profileListFaults`).
 *
 * A store may serve both families (core and compact), whose tools differ: a
 * profile names its own in `tools`. Another family's is not offered here and
 * is no fault of this server.
 */
import type { DeniedActions } from '../access/deniedActions.js';
import type { BinaryFamily } from '../config/binaries.js';
import {
  isProfileName,
  PROFILE_LIST,
  PROFILE_NAME_RULE,
  PROFILE_PURPOSE,
  profileListFaults,
  type ReadProfileList,
  readProfileList,
  readProfilePurpose,
} from '../config/profiles.js';
import type { JsonValue } from '../json.js';
import type { SessionKey } from '../state/sessionKeys.js';
import { readYamlMapping } from '../yamlText.js';
import type { IResourceStore } from './index.js';
import type { PromptRules } from './ownPrompts.js';

export interface OwnProfile {
  readonly name: string;
  /** What it is for, in one line. */
  readonly purpose?: string | undefined;
  readonly tools: BinaryFamily;
  /** The entries of `allow-actions`, each in that list's grammar. */
  readonly allow: readonly string[];
}

/** An own profile and where it is kept: its URI. */
export interface PlacedProfile {
  readonly place: string;
  readonly profile: OwnProfile;
}

/** A stored profile that cannot be used, and every fault of it. */
export interface FaultyProfile {
  readonly place: string;
  /** Its name, where it states one. */
  readonly name?: string | undefined;
  readonly faults: readonly string[];
}

/** What is wrong with a stored profile, in one clause; `where`: its place as the reader knows it. */
export function faultyProfileWords(
  { place, name, faults }: FaultyProfile,
  where: string = place,
): string {
  const named = name === undefined ? '' : `"${name}" `;
  return `Tool profile ${named}(${where}): ${faults.join('; ')}`;
}

/** What a server judges an own profile, and an own prompt, by (`profileRulesOf`). */
export interface ProfileRules {
  /** The family of the tools the server serves. */
  readonly family: BinaryFamily;
  /** The entries of `list` that name nothing in that family. */
  unmatched(list: DeniedActions): readonly string[];
  /** The names no own profile may take, each with whose it is (`a shipped profile`). */
  readonly taken: ReadonlyMap<string, string>;
  /** What an own prompt is judged by beside them. */
  readonly prompts: PromptRules;
}

const FAMILIES: readonly BinaryFamily[] = ['core', 'compact'];
const KEYS: readonly string[] = [
  'name',
  PROFILE_PURPOSE,
  'tools',
  PROFILE_LIST,
];

/** What a profile is, in one line: what a refused one is corrected from. */
export const PROFILE_FORMAT_WORDS = `A profile is a YAML mapping of name, purpose (optional, one line), tools (${FAMILIES.join(' or ')}) and ${PROFILE_LIST} (a list of what it shows, each Tool or Tool.value), and no other key.`;

/** A document as read: what it states rightly, and every fault of its form. */
interface Reading {
  readonly name?: string | undefined;
  readonly purpose?: string | undefined;
  readonly tools?: BinaryFamily | undefined;
  /** `undefined`: the document is no mapping, so it states no list. */
  readonly list?: ReadProfileList | undefined;
  readonly faults: readonly string[];
}

function nameFaults(name: JsonValue): readonly string[] {
  if (name === null) return ['name is missing'];
  if (typeof name !== 'string') return ['name is not text: put it in quotes'];
  return isProfileName(name) ? [] : [PROFILE_NAME_RULE];
}

function readOwnProfile(text: string): Reading {
  const read = readYamlMapping(text);
  if ('fault' in read) return { faults: [`the document ${read.fault}`] };
  const { mapping } = read;
  // A key without a value is one not given.
  const { name = null, tools: stated = null } = mapping;
  const purpose = readProfilePurpose(mapping[PROFILE_PURPOSE]);
  const tools = FAMILIES.find((family) => family === stated);
  const list = readProfileList(mapping[PROFILE_LIST], PROFILE_LIST);
  return {
    name: typeof name === 'string' && isProfileName(name) ? name : undefined,
    purpose: purpose.purpose,
    tools,
    list,
    faults: [
      ...Object.keys(mapping)
        .filter((key) => !KEYS.includes(key))
        .map((key) => `"${key}" is no key of a profile`),
      ...nameFaults(name),
      ...purpose.faults,
      ...(tools === undefined
        ? [
            `tools is ${stated === null ? 'missing' : 'neither'}: ${FAMILIES.join(' or ')}`,
          ]
        : []),
      ...list.faults,
    ],
  };
}

/** The name and the family the profile `text` states, each where it states it rightly; its other faults aside. */
export function ownProfileIdentity(text: string): {
  readonly name: string | undefined;
  readonly tools: BinaryFamily | undefined;
} {
  const { name, tools } = readOwnProfile(text);
  return { name, tools };
}

/** The profile a reading without a fault states. */
function profileOf({
  name,
  purpose,
  tools,
  list,
  faults,
}: Reading): OwnProfile | undefined {
  return faults.length > 0 ||
    name === undefined ||
    tools === undefined ||
    list === undefined
    ? undefined
    : {
        name,
        ...(purpose === undefined ? {} : { purpose }),
        tools,
        allow: list.entries.map((entry) => entry.text),
      };
}

/**
 * The own profile `text` states, or every fault of its form. Whether its
 * entries name a tool and its name is free is a server's to say
 * (`storedOwn`, `ownProfileFaults`).
 */
export function parseOwnProfile(
  text: string,
): OwnProfile | { readonly faults: readonly string[] } {
  const reading = readOwnProfile(text);
  const faults = [
    ...reading.faults,
    ...(reading.list === undefined
      ? []
      : profileListFaults(PROFILE_LIST, reading.list)),
  ];
  return profileOf({ ...reading, faults }) ?? { faults };
}

/** Every fault of a reading on a server of `rules`; `holder`: whose its name is already, as far as stored profiles go. */
function faultsOf(
  { name, tools, list, faults }: Reading,
  rules: ProfileRules,
  holder: string | undefined,
): readonly string[] {
  const taken =
    name === undefined ? undefined : (rules.taken.get(name) ?? holder);
  const foreign = tools !== undefined && tools !== rules.family;
  return [
    ...faults,
    ...(foreign
      ? [
          `tools is ${tools}, and this server serves the ${rules.family} tools: a server of the ${tools} tools takes it`,
        ]
      : []),
    ...(list === undefined
      ? []
      : profileListFaults(PROFILE_LIST, list, foreign ? undefined : rules)),
    ...(taken === undefined ? [] : [`the name "${name}" is taken by ${taken}`]),
  ];
}

/** What the stored profiles are read from: a store's listing and its reads. */
export type ProfileSource = Pick<IResourceStore, 'list' | 'read'>;

interface Placed {
  readonly place: string;
  readonly reading: Reading;
}

/** The profiles `key` reaches in `store`, another family's left out; one discarded meanwhile is none. */
async function placedOf(
  store: ProfileSource,
  key: SessionKey | undefined,
  family: BinaryFamily,
): Promise<readonly Placed[]> {
  const placed: Placed[] = [];
  for (const { kind, uri } of await store.list(key)) {
    if (kind !== 'profile') continue;
    const record = await store.read(key, uri);
    if (record === undefined) continue;
    const reading = readOwnProfile(record.text);
    if (reading.tools === undefined || reading.tools === family) {
      placed.push({ place: uri, reading });
    }
  }
  return placed;
}

const holderWords = (place: string): string => `the stored profile ${place}`;

/**
 * The own profiles of this server's family `key` reaches in `store` —
 * without a key, the ones no session owns — that can be used, and the faults
 * of the others, each with its place. Of two profiles of one name a
 * session's own wins over one no session owns, which is then neither
 * offered nor judged; of two in the same place the one listed later is at
 * fault. A store that cannot be read rejects as it does.
 */
export async function storedOwn(
  store: ProfileSource,
  key: SessionKey | undefined,
  rules: ProfileRules,
): Promise<{
  readonly profiles: readonly PlacedProfile[];
  readonly faulty: readonly FaultyProfile[];
}> {
  const placed = await placedOf(store, key, rules.family);
  const shared = new Set(
    key === undefined
      ? []
      : (await store.list(undefined)).map((reference) => reference.uri),
  );
  const ofSession = placed.filter(({ place }) => !shared.has(place));
  const sessionNames = new Set(ofSession.map(({ reading }) => reading.name));
  const ofNone = placed.filter(
    ({ place, reading }) =>
      shared.has(place) &&
      (reading.name === undefined || !sessionNames.has(reading.name)),
  );
  const holders = new Map<string, string>();
  const profiles: PlacedProfile[] = [];
  const faulty: FaultyProfile[] = [];
  for (const { place, reading } of [...ofSession, ...ofNone]) {
    const { name } = reading;
    const found = faultsOf(
      reading,
      rules,
      name === undefined ? undefined : holders.get(name),
    );
    if (name !== undefined && !holders.has(name)) {
      holders.set(name, holderWords(place));
    }
    const profile = profileOf({ ...reading, faults: found });
    if (profile !== undefined) profiles.push({ place, profile });
    else faulty.push({ place, name, faults: found });
  }
  return { profiles, faulty };
}

/**
 * Every fault of the profile `text` about to be written to `store` under
 * `key`; empty: it can be kept. A name is taken by any profile of this
 * server's family in reach, a faulty one included.
 */
export async function ownProfileFaults(
  text: string,
  store: IResourceStore,
  key: SessionKey,
  rules: ProfileRules,
): Promise<readonly string[]> {
  const reading = readOwnProfile(text);
  const { name } = reading;
  const holder =
    name === undefined
      ? undefined
      : (await placedOf(store, key, rules.family)).find(
          (placed) => placed.reading.name === name,
        );
  return faultsOf(
    reading,
    rules,
    holder === undefined ? undefined : holderWords(holder.place),
  );
}

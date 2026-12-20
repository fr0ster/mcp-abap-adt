/**
 * An own prompt kept as a resource: a frontmatter that states what it is
 * listed with and what it needs, and below it the text, which is the user's
 * own. What the frontmatter states is checked, at a write and at a start
 * alike; the text is never judged, changed or warned about. A document
 * without a frontmatter is stored as it is.
 *
 * A prompt that states its `tools` is of one family (core or compact), and
 * another family's is not offered here and is no fault of this server; one
 * without is offered by both, so a profile it names is one both ship.
 */
import type { BinaryFamily } from '../config/binaries.js';
import { isJsonObject, type JsonValue } from '../json.js';
import type { SessionKey } from '../state/sessionKeys.js';
import { readFrontmatter } from './frontmatter.js';
import {
  type IResourceStore,
  isPrintableResourceText,
  type ResourceReference,
} from './index.js';
import { ownProfileIdentity, type ProfileRules } from './ownProfiles.js';

/** An argument a prompt takes. */
export interface UseCaseArgument {
  readonly name: string;
  readonly description?: string | undefined;
  readonly required: boolean;
}

export interface OwnPrompt {
  /** The name it is listed with. */
  readonly name: string;
  readonly description?: string | undefined;
  /** The family it is for; absent: both. */
  readonly tools?: BinaryFamily | undefined;
  /** The tool profile it is done with. */
  readonly profile?: string | undefined;
  /** The guides to read first, by their URI. */
  readonly guides: readonly string[];
  readonly arguments: readonly UseCaseArgument[];
  /** The text below the frontmatter, as written. */
  readonly goal: string;
}

/** What a server judges an own prompt by beside its tools. */
export interface PromptRules {
  /** Whose the name is already, where no own prompt may take it (`a prompt of the server`). */
  takenBy(name: string): string | undefined;
  /** The shipped profiles a switch takes, the same on both families. */
  readonly shipped: ReadonlySet<string>;
  /** The profiles the host configured beside them, of this server's family. */
  readonly configured: ReadonlySet<string>;
  /** Whether `uri` is a page of the shipped guides of the family `tools`, without it of both. */
  isShippedGuide(uri: string, tools: BinaryFamily | undefined): boolean;
}

/** An own prompt and where it is kept: its URI. */
export interface PlacedPrompt {
  readonly place: string;
  readonly prompt: OwnPrompt;
}

/** A stored prompt that cannot be used, and every fault of its frontmatter. */
export interface FaultyPrompt {
  readonly place: string;
  /** Its name, where it states one. */
  readonly name?: string | undefined;
  readonly faults: readonly string[];
}

/** What is wrong with a stored prompt, in one clause; `where`: its place as the reader knows it. */
export function faultyPromptWords(
  { place, name, faults }: FaultyPrompt,
  where: string = place,
): string {
  const named = name === undefined ? '' : `"${name}" `;
  return `Prompt ${named}(${where}): ${faults.join('; ')}`;
}

const FAMILIES: readonly BinaryFamily[] = ['core', 'compact'];
const KEYS: readonly string[] = [
  'name',
  'description',
  'tools',
  'arguments',
  'profile',
  'guides',
];
const ARGUMENT_KEYS: readonly string[] = ['name', 'description', 'required'];

/** What a prompt is, in one line: what a refused one is corrected from. */
export const PROMPT_FORMAT_WORDS =
  'A prompt is a Markdown text; to be listed it begins with a line ---, then in YAML name, and where wanted description, tools (core or compact), arguments (a list of name, description, required), profile and guides (a list of URIs), and no other key, then a line ---.';

/** A frontmatter as read: what it states rightly, and every fault of its form. */
interface Reading {
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  readonly tools?: BinaryFamily | undefined;
  readonly profile?: string | undefined;
  readonly guides: readonly string[];
  readonly arguments: readonly UseCaseArgument[];
  readonly goal: string;
  readonly faults: readonly string[];
}

/** One value as stated: what it gives, where it is rightly given, and its faults. */
interface Read<T> {
  readonly value?: T | undefined;
  readonly faults: readonly string[];
}

const NOT_GIVEN = { faults: [] } as const;

/** A text under `key`; a key without a value is one not given. */
function textOf(stated: JsonValue | undefined, key: string): Read<string> {
  if (stated === undefined || stated === null) return NOT_GIVEN;
  if (typeof stated !== 'string') {
    return { faults: [`${key} is not text: put it in quotes`] };
  }
  return stated.trim() === ''
    ? { faults: [`${key} is empty`] }
    : { value: stated, faults: [] };
}

/** A name under `key`: one line of text with no white space around it. */
function nameOf(stated: JsonValue | undefined, key: string): Read<string> {
  const read = textOf(stated, key);
  return read.value === undefined ||
    (read.value === read.value.trim() && isPrintableResourceText(read.value))
    ? read
    : { faults: [`${key} is not one line, or has white space around it`] };
}

/** The entries of a list under `key`. */
function listOf(
  stated: JsonValue | undefined,
  key: string,
): Read<readonly JsonValue[]> {
  if (stated === undefined || stated === null) return NOT_GIVEN;
  return Array.isArray(stated)
    ? { value: stated, faults: [] }
    : { faults: [`${key} is no list`] };
}

/** One entry of `arguments`. */
function argumentOf(stated: JsonValue): Read<UseCaseArgument> {
  if (!isJsonObject(stated)) {
    return { faults: ['arguments holds an entry that is no mapping'] };
  }
  const read = nameOf(stated.name, 'name');
  // The name stands in quotes in the text of the prompt.
  const name = read.value?.includes('"')
    ? { faults: ['name holds a quotation mark'] }
    : read;
  const description = textOf(stated.description, 'description');
  const { required = null } = stated;
  const faults = [
    ...(name.value === undefined && name.faults.length === 0
      ? ['name is missing']
      : name.faults),
    ...description.faults,
    ...(required === null || typeof required === 'boolean'
      ? []
      : ['required is neither true nor false']),
    ...Object.keys(stated)
      .filter((key) => !ARGUMENT_KEYS.includes(key))
      .map((key) => `"${key}" is no key of an argument`),
  ];
  const where =
    name.value === undefined ? 'an argument' : `argument "${name.value}"`;
  return {
    value:
      name.value === undefined
        ? undefined
        : {
            name: name.value,
            ...(description.value === undefined
              ? {}
              : { description: description.value }),
            required: required === true,
          },
    faults: faults.map((fault) => `${where}: ${fault}`),
  };
}

function argumentsOf(
  stated: JsonValue | undefined,
): Read<readonly UseCaseArgument[]> {
  const list = listOf(stated, 'arguments');
  const read = (list.value ?? []).map(argumentOf);
  const value = read.flatMap((each) => each.value ?? []);
  const names = value.map((each) => each.name);
  const twice = new Set(
    names.filter((name, index) => names.indexOf(name) !== index),
  );
  return {
    value,
    faults: [
      ...list.faults,
      ...read.flatMap((each) => each.faults),
      ...[...twice].map((name) => `argument "${name}" stands twice`),
    ],
  };
}

function guidesOf(stated: JsonValue | undefined): Read<readonly string[]> {
  const list = listOf(stated, 'guides');
  const read = (list.value ?? []).map((each) =>
    each === null
      ? { faults: ['an entry of guides is empty'] }
      : nameOf(each, 'an entry of guides'),
  );
  return {
    value: read.flatMap((each) => each.value ?? []),
    faults: [...list.faults, ...read.flatMap((each) => each.faults)],
  };
}

/** The frontmatter of `text` read; `undefined` where it has none. */
function readOwnPrompt(text: string): Reading | undefined {
  const read = readFrontmatter(text);
  if (read === undefined) return undefined;
  if ('faults' in read) {
    return { guides: [], arguments: [], goal: text, faults: read.faults };
  }
  const { keys, body } = read;
  const { tools: stated = null } = keys;
  const tools = FAMILIES.find((family) => family === stated);
  const name = nameOf(keys.name, 'name');
  const description = textOf(keys.description, 'description');
  const profile = nameOf(keys.profile, 'profile');
  const guides = guidesOf(keys.guides);
  const taken = argumentsOf(keys.arguments);
  return {
    name: name.value,
    description: description.value,
    tools,
    profile: profile.value,
    guides: guides.value ?? [],
    arguments: taken.value ?? [],
    goal: body,
    faults: [
      ...Object.keys(keys)
        .filter((key) => !KEYS.includes(key))
        .map((key) => `"${key}" is no key of a prompt`),
      ...name.faults,
      ...description.faults,
      ...(stated !== null && tools === undefined
        ? [`tools is neither ${FAMILIES.join(' nor ')}`]
        : []),
      ...taken.faults,
      ...profile.faults,
      ...guides.faults,
    ],
  };
}

/** The prompt a reading without a fault states; `undefined` where it has no name: it is not listed. */
function promptOf(reading: Reading): OwnPrompt | undefined {
  const { name, description, tools, profile, guides, goal } = reading;
  return name === undefined
    ? undefined
    : {
        name,
        ...(description === undefined ? {} : { description }),
        ...(tools === undefined ? {} : { tools }),
        ...(profile === undefined ? {} : { profile }),
        guides,
        arguments: reading.arguments,
        goal,
      };
}

/**
 * The own prompt `text` states, or every fault of its frontmatter's form.
 * `plain`: it has no frontmatter, or one that states no name: it is stored
 * as it is and not listed. Whether what it names exists and its name is
 * free is a server's to say (`storedPrompts`, `ownPromptFaults`).
 */
export function parseOwnPrompt(
  text: string,
): OwnPrompt | 'plain' | { readonly faults: readonly string[] } {
  const reading = readOwnPrompt(text);
  if (reading === undefined) return 'plain';
  return reading.faults.length > 0
    ? { faults: reading.faults }
    : (promptOf(reading) ?? 'plain');
}

/** Whether a server of `rules` lists the prompt `text`, its names aside. */
export function isListedPrompt(text: string, rules: ProfileRules): boolean {
  const read = parseOwnPrompt(text);
  return (
    read !== 'plain' &&
    !('faults' in read) &&
    (read.tools === undefined || read.tools === rules.family)
  );
}

/** What the stored prompts are read from: a store's listing and its reads. */
export type PromptSource = Pick<IResourceStore, 'list' | 'read'>;

/** Something a prompt may name, as one caller reaches it. */
interface Kept {
  readonly scope: string;
  /** No session owns it: every session reaches it. */
  readonly shared: boolean;
}

/** One stored document of the kind asked for. */
interface Document extends Kept {
  readonly place: string;
  readonly text: string;
}

/** What `key` reaches in a store, read for judging prompts. */
interface Reach {
  readonly prompts: readonly (Kept & {
    readonly place: string;
    readonly reading: Reading;
  })[];
  readonly guides: ReadonlyMap<string, Kept>;
  readonly profiles: readonly (Kept & {
    readonly place: string;
    readonly name: string | undefined;
    readonly tools: BinaryFamily | undefined;
  })[];
}

async function reachOf(
  store: PromptSource,
  key: SessionKey | undefined,
): Promise<Reach> {
  const listed = await store.list(key);
  const shared =
    key === undefined
      ? undefined
      : new Set((await store.list(undefined)).map(({ uri }) => uri));
  const keptAs = ({ uri, scope }: ResourceReference): Kept => ({
    scope,
    shared: shared === undefined || shared.has(uri),
  });
  // One discarded since it was listed is none.
  const documents = async (kind: 'prompt' | 'profile') => {
    const found: Document[] = [];
    for (const reference of listed) {
      if (reference.kind !== kind) continue;
      const record = await store.read(key, reference.uri);
      if (record === undefined) continue;
      found.push({
        place: reference.uri,
        text: record.text,
        ...keptAs(reference),
      });
    }
    return found;
  };
  return {
    prompts: (await documents('prompt')).flatMap(({ text, ...kept }) => {
      const reading = readOwnPrompt(text);
      return reading === undefined ? [] : [{ ...kept, reading }];
    }),
    guides: new Map(
      listed
        .filter(({ kind }) => kind === 'guide')
        .map((reference) => [reference.uri, keptAs(reference)]),
    ),
    profiles: (await documents('profile')).map(({ text, ...kept }) => ({
      ...kept,
      ...ownProfileIdentity(text),
    })),
  };
}

/**
 * The faults of what a prompt names. `kept`: how the prompt itself is kept;
 * one every session reaches names only what every session reaches too.
 */
function referenceFaults(
  { tools, profile, guides }: Reading,
  rules: ProfileRules,
  reach: Reach,
  alsoOwn: (named: Kept) => boolean,
): readonly string[] {
  const { shipped, configured, isShippedGuide } = rules.prompts;
  const faultOf = (what: string, found: readonly Kept[]): string[] =>
    found.length === 0
      ? [`there is no ${what}`]
      : found.some((each) => each.shared || alsoOwn(each))
        ? []
        : [`the ${what} is kept for this session alone, the prompt is not`];
  const profileFaults = (): readonly string[] => {
    if (profile === undefined || shipped.has(profile)) return [];
    if (tools === undefined) {
      return [
        `a prompt without tools is for the core and the compact tools alike, and "${profile}" is no shipped profile both can switch to: state tools, or name a shipped one`,
      ];
    }
    // Another family's profiles are that family's server's to know.
    if (tools !== rules.family || configured.has(profile)) return [];
    return faultOf(
      `tool profile "${profile}"`,
      reach.profiles.filter(
        (each) => each.name === profile && each.tools === tools,
      ),
    );
  };
  return [
    ...profileFaults(),
    ...guides
      .filter((uri) => !isShippedGuide(uri, tools))
      .flatMap((uri) => {
        const found = reach.guides.get(uri);
        return faultOf(`guide ${uri}`, found === undefined ? [] : [found]);
      }),
  ];
}

const holderWords = (place: string): string => `the stored prompt ${place}`;

/** Every fault of a reading on a server of `rules`; `holder`: whose its name is already, as far as stored prompts go. */
function faultsOf(
  reading: Reading,
  rules: ProfileRules,
  holder: string | undefined,
  references: readonly string[],
): readonly string[] {
  const { name, tools } = reading;
  const taken =
    name === undefined ? undefined : (rules.prompts.takenBy(name) ?? holder);
  return [
    ...reading.faults,
    ...(tools !== undefined && tools !== rules.family
      ? [
          `tools is ${tools}, and this server serves the ${rules.family} tools: a server of the ${tools} tools takes it`,
        ]
      : []),
    ...references,
    ...(taken === undefined ? [] : [`the name "${name}" is taken by ${taken}`]),
  ];
}

/** Whether one server offers both: one without `tools` is of both families. */
const meet = (a: Reading, b: Reading): boolean =>
  a.tools === undefined || b.tools === undefined || a.tools === b.tools;

/** Whether a prompt is this server's to offer and to judge. */
const isOfFamily = ({ tools }: Reading, { family }: ProfileRules): boolean =>
  tools === undefined || tools === family;

/**
 * The own prompts of this server's family `key` reaches in `store` —
 * without a key, the ones no session owns — that are listed, and the faults
 * of the others, each with its place. Of two prompts of one name a
 * session's own wins over one no session owns, which is then neither
 * offered nor judged; of two in the same place the one listed later is at
 * fault. A store that cannot be read rejects as it does.
 */
export async function storedPrompts(
  store: PromptSource,
  key: SessionKey | undefined,
  rules: ProfileRules,
): Promise<{
  readonly prompts: readonly PlacedPrompt[];
  readonly faulty: readonly FaultyPrompt[];
}> {
  const reach = await reachOf(store, key);
  const own = reach.prompts.filter(({ reading }) => isOfFamily(reading, rules));
  const ofSession = own.filter((each) => !each.shared);
  const sessionNames = new Set(ofSession.map(({ reading }) => reading.name));
  const ofNone = own.filter(
    ({ shared, reading }) =>
      shared && (reading.name === undefined || !sessionNames.has(reading.name)),
  );
  const holders = new Map<string, string>();
  const prompts: PlacedPrompt[] = [];
  const faulty: FaultyPrompt[] = [];
  for (const { place, shared, reading } of [...ofSession, ...ofNone]) {
    const { name } = reading;
    const faults = faultsOf(
      reading,
      rules,
      name === undefined ? undefined : holders.get(name),
      referenceFaults(reading, rules, reach, () => !shared),
    );
    if (name !== undefined && !holders.has(name)) {
      holders.set(name, holderWords(place));
    }
    const prompt = promptOf(reading);
    if (faults.length > 0) faulty.push({ place, name, faults });
    else if (prompt !== undefined) prompts.push({ place, prompt });
  }
  return { prompts, faulty };
}

/**
 * Every fault of the frontmatter of the prompt `text` about to be written to
 * `store` under `key` into `scope`; empty: it can be kept. A name is taken
 * by any prompt in reach a server of either family offers beside this one, a
 * faulty one included: what is kept here stops no other server's start.
 * What one session keeps is named only by a prompt that goes into the same
 * scope; `scope` is `undefined` where the store alone decides it.
 */
export async function ownPromptFaults(
  text: string,
  scope: string | undefined,
  store: PromptSource,
  key: SessionKey,
  rules: ProfileRules,
): Promise<readonly string[]> {
  const reading = readOwnPrompt(text);
  if (reading === undefined) return [];
  const { name } = reading;
  const reach = await reachOf(store, key);
  const holder =
    name === undefined
      ? undefined
      : reach.prompts.find(
          (placed) =>
            placed.reading.name === name && meet(placed.reading, reading),
        );
  return faultsOf(
    reading,
    rules,
    holder === undefined ? undefined : holderWords(holder.place),
    referenceFaults(reading, rules, reach, (named) => named.scope === scope),
  );
}

/**
 * The stored prompts `key` reaches that would lose what they name with the
 * guide or the profile `uri`, each by its name and URI; of either family.
 * A profile of the same name that stays is enough for a prompt.
 */
export async function promptsThatNeed(
  uri: string,
  store: PromptSource,
  key: SessionKey | undefined,
  rules: ProfileRules,
): Promise<readonly string[]> {
  const reach = await reachOf(store, key);
  const guide = reach.guides.has(uri);
  const profile = reach.profiles.find(({ place }) => place === uri);
  const isNeeded = ({
    reading,
    shared,
  }: {
    readonly reading: Reading;
    readonly shared: boolean;
  }): boolean => {
    if (guide) return reading.guides.includes(uri);
    if (profile === undefined || (shared && !profile.shared)) return false;
    const { name, tools } = profile;
    return (
      name !== undefined &&
      reading.profile === name &&
      reading.tools !== undefined &&
      reading.tools === tools &&
      !(tools === rules.family && rules.prompts.configured.has(name)) &&
      !rules.prompts.shipped.has(name) &&
      !reach.profiles.some(
        (other) =>
          other.place !== uri &&
          other.name === name &&
          other.tools === tools &&
          (other.shared || !shared),
      )
    );
  };
  return reach.prompts
    .filter(isNeeded)
    .map(({ place, reading: { name } }) =>
      name === undefined ? place : `"${name}" (${place})`,
    );
}

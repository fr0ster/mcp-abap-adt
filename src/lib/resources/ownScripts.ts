/**
 * The user's own scripts as the script finder looks through them (owner,
 * 2026-12-30): the ones saved and the operator's files alike, each by its
 * URI, its file name and what its typed header says, read at the call and
 * kept nowhere. One with no header, or a header that cannot be read, is
 * found and answered by what is known of it.
 */
import { scriptWords } from '../description/index.js';
import type { ScriptHeader } from '../scriptHeader/header.js';
import { parseScriptHeader } from '../scriptHeader/index.js';
import type { ScriptSchema } from '../scriptHeader/schema.js';
import type { SessionKey } from '../state/sessionKeys.js';
import type {
  FindableScript,
  FindableScripts,
  IResourceStore,
} from './index.js';

/** The group the user's own scripts are answered in. */
const OWN_GROUP = 'own';

/** What the entry of a script says whose typed header cannot be read. */
export const SCRIPT_HEADER_UNREAD_WORDS =
  'Its typed header cannot be read: a run is refused until it is corrected.';

/** What the finder says where a part of the user's own scripts could not be read. */
export const OWN_SCRIPTS_PARTLY_UNREAD_WORDS =
  "Some of the user's own scripts could not be read and may be missing here.";

/** A script as it is answered. */
export type FoundScript = {
  readonly uri: string;
  readonly group: string;
  readonly does: string;
  readonly args?: string;
  readonly returns?: string;
  readonly here?: string;
  readonly how?: string;
  readonly arg_descriptions?: Readonly<Record<string, string>>;
};

/** A script the finder can answer: its short entry, and what it is found by. */
export interface Candidate {
  readonly entry: FoundScript;
  /** Its URI, and an own script's names, lower case: a word here ranks higher. */
  readonly uri: string;
  /** What it does and its header's other words, lower case. */
  readonly words: string;
  /** What asks for it alone, lower case: its URI, a name of its own. */
  readonly names: readonly string[];
  /** Its typed header, where one could be read. */
  readonly header?: ScriptHeader | undefined;
}

/**
 * The scripts of a store that has no `findableScripts`: those it lists,
 * each read. One it lists and then does not hold is gone; one whose read
 * fails is kept as it is listed.
 */
export async function listedScripts(
  store: IResourceStore,
  key: SessionKey | undefined,
): Promise<FindableScripts> {
  const listed = (await store.list(key)).filter(
    ({ kind }) => kind === 'script',
  );
  let unread = false;
  const read = await Promise.all(
    listed.map(async (reference): Promise<FindableScript | undefined> => {
      try {
        return await store.read(key, reference.uri);
      } catch {
        unread = true;
        return reference;
      }
    }),
  );
  return { scripts: read.filter((each) => each !== undefined), unread };
}

/** `uri` with its escapes decoded (`first%20step.js`), or as it is where they do not decode. */
function decoded(uri: string): string {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
}

/** The names and descriptions `schema` declares, its members' at every depth; never its types. */
function schemaWords(schema: ScriptSchema): readonly string[] {
  return [
    schema.description ?? '',
    ...(schema.properties ?? []).flatMap((property) => [
      property.name,
      ...schemaWords(property.schema),
    ]),
    ...(schema.items === undefined ? [] : schemaWords(schema.items)),
  ];
}

/** One of the user's own scripts, as the finder looks at it. */
export function ownCandidate(script: FindableScript): Candidate {
  const { uri, text } = script;
  const description = script.description ?? '';
  const parsed = text === undefined ? undefined : parseScriptHeader(text);
  const names = [uri, decoded(uri)];
  if (parsed === undefined || 'problems' in parsed) {
    const does =
      parsed === undefined
        ? description
        : [description, SCRIPT_HEADER_UNREAD_WORDS]
            .filter((each) => each !== '')
            .join(' ');
    return {
      entry: { uri, group: OWN_GROUP, does },
      uri: names.join('\n').toLowerCase(),
      words: description.toLowerCase(),
      names: names.map((name) => name.toLowerCase()),
    };
  }
  const named = [...names, parsed.name, `${parsed.name}.js`];
  return {
    entry: {
      uri,
      group: OWN_GROUP,
      does:
        parsed.tags.find((tag) => tag.name === 'purpose')?.text ||
        parsed.description,
      args: scriptWords(parsed).args,
    },
    uri: named.join('\n').toLowerCase(),
    words: [
      description,
      parsed.description,
      ...parsed.tags.map((tag) => tag.text),
      ...schemaWords(parsed.input),
      ...(parsed.output === undefined ? [] : schemaWords(parsed.output)),
    ]
      .join('\n')
      .toLowerCase(),
    names: named.map((name) => name.toLowerCase()),
    header: parsed,
  };
}

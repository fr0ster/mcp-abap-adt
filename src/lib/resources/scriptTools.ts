/**
 * FindScript (owner, 2026-12-20): the scripts the server's providers serve
 * in its view, and the user's own scripts kept as resources. An answer, not
 * a tool's description: a client cuts a long description, and the model
 * then writes a script it already has.
 *
 * Words of a task answer the scripts that hold the most of them, best first,
 * each in one short entry — its URI, group, what it does in one sentence, its
 * args and what a run does here — at most `limit` (default
 * {@link FIND_SCRIPT_LIMIT}), the answer saying how many more there are
 * (owner, 2026-12-25: a word no script has listed the whole catalogue, about
 * 16 KB, measured in the bench). A script's name or URI alone answers that
 * script whole: its args in words, how it works and what it returns. Ranking
 * is plain code: the words of the query found in a script's URI, its
 * description or its purpose; ties in catalogue order.
 *
 * The own scripts are asked of the store at each call, under the call's
 * session key; nothing of them is kept.
 */
import * as z from 'zod';
import { ServerRefusal, serverRefusalOf } from '../auth/serverRefusal.js';
import {
  argDescriptions,
  purpose,
  scriptWords,
  toolDescription,
} from '../description/index.js';
import type { LibraryScriptInterface } from '../description/librarySection.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import type { JsonObject } from '../json.js';
import { type ListedResource, PROVIDER_SCOPE } from './port.js';
import { matchesQuery, wordsOf } from './providers.js';
import {
  type ProviderSetKind,
  type ProviderView,
  runCallText,
  runToolOf,
} from './providerView.js';
import { startsRuns } from './scriptStart.js';

export const FIND_SCRIPT = 'FindScript';

/**
 * The scripts one answer holds where `limit` is not given: enough for the
 * script a task needs, which the bench's queries found first or second
 * (2026-12-25), and five short entries stay under about 2.5 KB.
 */
export const FIND_SCRIPT_LIMIT = 5;

/** What `FindScript` says where the store could not be read. */
export const OWN_SCRIPTS_UNREAD_WORDS =
  "The user's own scripts could not be read: resource storage is unavailable. The scripts are the shipped ones alone.";

/** What `FindScript` says where no script has every word asked, but some have some. */
export const NO_SCRIPT_MATCHED_WORDS =
  'No script has all these words: those with the most of them are listed first.';

/** How the finder is called in `setKind`'s words: `FindScript`, compact's `HandlerScript` find. */
function finderWords(setKind: ProviderSetKind): string {
  return setKind === 'compact' ? 'HandlerScript find' : FIND_SCRIPT;
}

/** The finder's count field in `setKind`: `limit`, compact's shared `max_results`. */
function countField(setKind: ProviderSetKind): string {
  return setKind === 'compact' ? 'max_results' : 'limit';
}

/** What the finder of `setKind` says where no script has any word asked. */
export function noScriptHasWords(setKind: ProviderSetKind): string {
  return `No script has any of these words: call ${finderWords(setKind)} without query to list them.`;
}

/** What `FindScript` says where no script has any word asked. */
export const NO_SCRIPT_HAS_WORDS = noScriptHasWords('core');

/** What `FindScript` says where there is no script at all. */
export const NO_SCRIPT_WORDS = 'There is no ready script here.';

/** How the whole of one script is read, said where several are answered. */
function inFullWords(setKind: ProviderSetKind): string {
  return `${finderWords(setKind)} with a script's name alone answers it whole: its args in words, how it works and what it returns.`;
}

/** What the finder of `setKind` (FindScript where not given) says where more scripts matched than it answers. */
export function moreScriptsWords(
  more: number,
  all: number,
  setKind: ProviderSetKind = 'core',
): string {
  return `${more} more ${more === 1 ? 'script matches' : 'scripts match'}: give ${countField(setKind)} ${all} to see them all.`;
}

/** The group the user's own scripts are answered in. */
const OWN_GROUP = 'own';

/** The scripts of `scripts` whose URI or words hold every word of `query`. */
export function scriptsMatching(
  scripts: readonly LibraryScriptInterface[],
  query: string | undefined,
): readonly LibraryScriptInterface[] {
  return scripts.filter(({ uri, header }) =>
    matchesQuery({ uri, description: header.description }, query),
  );
}

/** A script FindScript can answer: its short entry, and the words it is found by. */
interface Candidate {
  readonly entry: FoundScript;
  /** Its URI, lower case. */
  readonly uri: string;
  /** Its description and purpose, lower case. */
  readonly words: string;
}

/** Whether `character` is an ASCII or Unicode letter or digit. */
function isLetterOrDigit(character: string): boolean {
  return (
    character.toLowerCase() !== character.toUpperCase() ||
    (character >= '0' && character <= '9')
  );
}

/**
 * Whether `text` holds `word` where a token starts: at its beginning, or
 * after a character that is not a letter or digit (`log` in `logs` and
 * `log-`, not in `catalog`). Plain code, no pattern.
 */
export function holdsWord(text: string, word: string): boolean {
  if (word === '') return false;
  let at = text.indexOf(word);
  while (at >= 0) {
    if (at === 0 || !isLetterOrDigit(text.charAt(at - 1))) return true;
    at = text.indexOf(word, at + 1);
  }
  return false;
}

/**
 * `candidates` ranked by `words` (distinct, lower case), each held where a
 * token starts ({@link holdsWord}): those holding at least one, the most held first, then the most in the URI, then in
 * catalogue order.
 */
export function rankedByWords<
  T extends { readonly uri: string; readonly words: string },
>(
  candidates: readonly T[],
  words: readonly string[],
): readonly { readonly candidate: T; readonly held: number }[] {
  const ranked = candidates.flatMap((candidate, index) => {
    let held = 0;
    let named = 0;
    for (const word of words) {
      const inUri = holdsWord(candidate.uri, word);
      if (inUri) named += 1;
      if (inUri || holdsWord(candidate.words, word)) held += 1;
    }
    return held === 0 ? [] : [{ candidate, index, held, named }];
  });
  return ranked.sort(
    (a, b) => b.held - a.held || b.named - a.named || a.index - b.index,
  );
}

/** The distinct words of `query`, lower case. */
function distinctWords(query: string): readonly string[] {
  return [...new Set(wordsOf(query.toLowerCase()))];
}

/**
 * FindScript over `scripts`, and over the own scripts where `own`; none
 * where the model is served no run by URI, or there can be no script.
 */
export function findScript(
  scripts: readonly LibraryScriptInterface[],
  view: ProviderView,
  own: boolean,
): HandlerEntry | undefined {
  const runTool = runToolOf(view.setKind);
  if (
    !startsRuns(view.modelTools.get(runTool)) ||
    (scripts.length === 0 && !own)
  ) {
    return undefined;
  }
  return defineTool(
    {
      name: FIND_SCRIPT,
      description: toolDescription({
        tag: 'read-only',
        purpose: purpose(
          `Finds the ready scripts and the user’s own for the words of a task, best first, at most ${FIND_SCRIPT_LIMIT} unless limit says more: each with what it does and its args.`,
        ),
      }),
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe(
            'Words of the task, each looked for in a script’s URI, what it does and its purpose; the scripts holding the most of them come first, and where none holds them all the answer says so. A script’s name or URI alone answers that script whole, with its args in words, how it works and what it returns. Leave it out to list the scripts in catalogue order.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            `The most scripts answered; ${FIND_SCRIPT_LIMIT} where not given. The answer says how many more there are.`,
          ),
      }),
      outputSchema: z.object({
        run: z.string().describe('The call that runs a script found.'),
        scripts: z
          .array(
            z.object({
              uri: z.string().describe('The script: give it as script_uri.'),
              group: z
                .string()
                .describe(
                  "The kind of work it belongs to; own: the user's own script.",
                ),
              does: z
                .string()
                .describe(
                  'What it does: in one sentence, or whole where one script is asked by its name.',
                ),
              args: z
                .string()
                .optional()
                .describe(
                  'Its args with their types; ? marks an optional one, (with …) the mode it belongs to.',
                ),
              returns: z
                .string()
                .optional()
                .describe(
                  'The fields its answer holds: only where one script is asked by its name.',
                ),
              here: z
                .string()
                .optional()
                .describe(
                  'What a run does on this server: the ways it takes here, and whether it creates anything.',
                ),
              how: z
                .string()
                .optional()
                .describe(
                  'How it works, in words: only where one script is asked by its name.',
                ),
              arg_descriptions: z
                .record(z.string(), z.string())
                .optional()
                .describe(
                  'Each arg in words, by name: only where one script is asked by its name.',
                ),
            }),
          )
          .describe(
            'The scripts, best match first; without query by group, own scripts last.',
          ),
        groups: z
          .record(z.string(), z.number().int())
          .optional()
          .describe(
            'Every group with the number of its scripts, in catalogue order: only without query.',
          ),
        more: z
          .number()
          .int()
          .optional()
          .describe(
            'How many more scripts matched than are answered: only where some did.',
          ),
        note: z
          .string()
          .optional()
          .describe(
            "Where there is no script, none has all the words asked, more matched than are answered, or the user's own could not be read; and how to read one whole.",
          ),
      }),
    },
    async (context, { query, limit }) => {
      const shipped = scripts.map((script): Candidate => {
        const { uri, group, header, here } = script;
        const { args } = scriptWords(header);
        return {
          entry: {
            uri,
            group,
            does: script.purpose ?? header.description,
            args,
            ...(here === undefined ? {} : { here }),
          },
          uri: uri.toLowerCase(),
          words: `${header.description}\n${script.purpose ?? ''}`.toLowerCase(),
        };
      });
      const kept = own ? await ownScripts(context.resources) : [];
      const all = [
        ...shipped,
        ...(kept ?? []).map(
          (entry): Candidate => ({
            entry,
            uri: entry.uri.toLowerCase(),
            words: entry.does.toLowerCase(),
          }),
        ),
      ];
      const unread = kept === undefined ? [OWN_SCRIPTS_UNREAD_WORDS] : [];
      const asked = query?.trim() ?? '';
      const name = asked.toLowerCase();
      // A script's name or URI alone finds that script alone, whole.
      const named = all.filter(
        ({ uri }) =>
          name !== '' &&
          (uri === name ||
            uri.endsWith(`/${name}.js`) ||
            (name.endsWith('.js') && uri.endsWith(`/${name}`))),
      );
      const only = named.length === 1 ? named[0] : undefined;
      if (only !== undefined) {
        const described = scripts.find(
          (script) => script.uri === only.entry.uri,
        );
        const whole: FoundScript =
          described === undefined
            ? only.entry
            : wholeScript(described, only.entry);
        return answer({
          run: runCallText(view.setKind, '{ script_uri: <uri>, args: { … } }'),
          scripts: [whole],
          ...(unread.length === 0 ? {} : { note: unread.join(' ') }),
        });
      }
      const words = distinctWords(asked);
      const ranked =
        words.length === 0
          ? all.map((candidate) => ({ candidate, held: 0 }))
          : rankedByWords(all, words);
      const cap = limit ?? FIND_SCRIPT_LIMIT;
      const shown = ranked.slice(0, cap);
      const more = ranked.length - shown.length;
      const notes = [
        ...(all.length === 0
          ? [NO_SCRIPT_WORDS]
          : ranked.length === 0
            ? [noScriptHasWords(view.setKind)]
            : words.length > 0 && ranked[0]?.held !== words.length
              ? [NO_SCRIPT_MATCHED_WORDS]
              : []),
        ...(more > 0
          ? [moreScriptsWords(more, ranked.length, view.setKind)]
          : []),
        ...unread,
        ...(shown.length === 0 ? [] : [inFullWords(view.setKind)]),
      ];
      // No words: every group with its count, beside the first scripts.
      const groups: Record<string, number> = {};
      if (words.length === 0) {
        for (const { entry } of all) {
          groups[entry.group] = (groups[entry.group] ?? 0) + 1;
        }
      }
      return answer({
        run: runCallText(view.setKind, '{ script_uri: <uri>, args: { … } }'),
        scripts: shown.map(({ candidate }) => candidate.entry),
        ...(words.length === 0 && all.length > 0 ? { groups } : {}),
        ...(more > 0 ? { more } : {}),
        ...(notes.length === 0 ? {} : { note: notes.join(' ') }),
      });
    },
  );
}

/** One script whole: what it does in full, what it returns, how it works, its args in words. */
function wholeScript(
  script: LibraryScriptInterface,
  entry: FoundScript,
): FoundScript {
  const { does, args, returns } = scriptWords(script.header);
  return {
    uri: entry.uri,
    group: entry.group,
    does,
    args,
    ...(returns === undefined ? {} : { returns }),
    ...(script.here === undefined ? {} : { here: script.here }),
    ...(script.header.input.description === undefined
      ? {}
      : { how: script.header.input.description }),
    arg_descriptions: argDescriptions(script.header.input),
  };
}

/** The answer of FindScript, as content and structured content. */
function answer(json: JsonObject): {
  content: { type: 'json'; json: JsonObject }[];
  structuredContent: JsonObject;
} {
  return {
    content: [{ type: 'json' as const, json }],
    structuredContent: json,
  };
}

/** A script as it is answered. */
type FoundScript = {
  readonly uri: string;
  readonly group: string;
  readonly does: string;
  readonly args?: string;
  readonly returns?: string;
  readonly here?: string;
  readonly how?: string;
  readonly arg_descriptions?: Readonly<Record<string, string>>;
};

/** The user's own scripts the caller reaches; `undefined` where the store could not be read. */
async function ownScripts(
  resources: { list(): Promise<readonly ListedResource[]> } | undefined,
): Promise<readonly FoundScript[] | undefined> {
  if (resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  try {
    const listed = await resources.list();
    return listed
      .filter(
        ({ kind, scope }) => kind === 'script' && scope !== PROVIDER_SCOPE,
      )
      .map(({ uri, description }) => ({
        uri,
        group: OWN_GROUP,
        does: description ?? '',
      }));
  } catch (error) {
    if (serverRefusalOf(error)?.code === 'resource_store_unavailable') {
      return undefined;
    }
    throw error;
  }
}

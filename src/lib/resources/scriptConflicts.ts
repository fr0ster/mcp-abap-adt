/**
 * Scripts of one name (owner, 2026-12-30): a mistake only the user can put
 * right. None is saved under a name another has, and where two have one
 * all the same — files of the operator's, copies an earlier version kept —
 * neither runs by its URI until one is deleted or renamed. The refusals and
 * the finder's note say it in the same words: the name, every script that
 * has it, and what can be done.
 *
 * What counts is what the caller reaches — the library as served, the
 * session's scripts, the global ones and the operator's files —, read when
 * it is asked and kept nowhere. Names are {@link scriptNames}: a script no
 * name is known of conflicts with none.
 */
import { ServerRefusal, serverRefusalOf } from '../auth/serverRefusal.js';
import type { ScriptHeader } from '../scriptHeader/header.js';
import { parseScriptHeader } from '../scriptHeader/index.js';
import { OPERATOR_SCRIPT_URI_PREFIX } from './index.js';
import { decoded, scriptNames } from './ownScripts.js';
import type { ResourceTools } from './port.js';
import type { ProviderSetKind } from './providerView.js';

/** Where a script lives: it says how it can be renamed. */
type ScriptPlace = 'library' | 'saved' | 'folder';

/** A script by its names. */
export interface NamedScript {
  readonly uri: string;
  readonly names: readonly string[];
  readonly place: ScriptPlace;
}

/** The names more than one script has, each with those scripts. */
export type SharedNames = ReadonlyMap<string, readonly NamedScript[]>;

const PLACE_WORDS: Readonly<Record<ScriptPlace, string>> = {
  library: 'shipped library',
  saved: 'saved',
  folder: "the server's script folder",
};

/** A script of the caller's own: a file of the operator's folder, or a saved one. */
export function ownPlace(uri: string): ScriptPlace {
  return uri.startsWith(OPERATOR_SCRIPT_URI_PREFIX) ? 'folder' : 'saved';
}

/** Each name of `scripts` that more than one of them has. */
export function sharedNames(scripts: readonly NamedScript[]): SharedNames {
  const holders = new Map<string, NamedScript[]>();
  for (const script of scripts) {
    for (const name of script.names) {
      const held = holders.get(name);
      if (held === undefined) holders.set(name, [script]);
      else held.push(script);
    }
  }
  return new Map([...holders].filter(([, held]) => held.length > 1));
}

/** How a script of `place` is deleted or renamed, in `setKind`'s tools. */
function wayWords(place: ScriptPlace, setKind: ProviderSetKind): string {
  const compact = setKind === 'compact';
  switch (place) {
    case 'saved':
      return `a saved script is deleted by ${compact ? 'HandlerResource discard' : 'DiscardResource'}, and renamed by saving it under another @script name (${compact ? 'HandlerResource write, kind script' : 'WriteScript'}) and then deleting the old one; an inline script can do both, calling these tools`;
    case 'folder':
      return "a file of the script folder (MCP_SCRIPT_DIR) is deleted or renamed, its file name and its @script, on the server's machine by whoever may change it: no tool writes there";
    case 'library':
      return 'a shipped script cannot be changed: the other one is deleted or renamed';
  }
}

/** The scripts of each name of `shared`, and how they can be changed. */
function factsAndWays(
  shared: SharedNames,
  verb: string,
  asking: string,
  setKind: ProviderSetKind,
): string {
  const facts = [...shared].map(
    ([name, scripts]) =>
      `The name "${name}" ${verb} ${scripts
        .map(({ uri, place }) => `${uri} (${PLACE_WORDS[place]})`)
        .join(', ')}.`,
  );
  const places = new Set([...shared.values()].flat().map(({ place }) => place));
  const ways = [...places].map((place) => wayWords(place, setKind));
  return `${facts.join(' ')} ${asking} How: ${ways.join('; ')}.`;
}

/** What is said of scripts that share a name, in `setKind`'s tools. */
export function sharedNameWords(
  shared: SharedNames,
  setKind: ProviderSetKind,
): string {
  return factsAndWays(
    shared,
    'is shared by',
    'Scripts that share a name cannot be run by their URI until one of them is deleted or renamed. Ask the user which one; do not choose yourself.',
    setKind,
  );
}

/** The typed header of `text`; `undefined` where it has none that can be read. */
function headerOf(text: string | undefined): ScriptHeader | undefined {
  const parsed = text === undefined ? undefined : parseScriptHeader(text);
  return parsed === undefined || 'problems' in parsed ? undefined : parsed;
}

/** The scripts a look reached, and whether some could not be read. */
interface Reached {
  readonly scripts: readonly NamedScript[];
  readonly unread: boolean;
}

/** Every script the caller of `resources` reaches; a store that cannot be asked adds none. */
async function reachedScripts(
  resources: Pick<ResourceTools, 'libraryScripts' | 'ownScripts'>,
): Promise<Reached> {
  const library = resources.libraryScripts().map(
    ({ uri, header }): NamedScript => ({
      uri,
      names: scriptNames(uri, header),
      place: 'library',
    }),
  );
  try {
    const { scripts, unread } = await resources.ownScripts();
    const own = scripts.map(
      ({ uri, text }): NamedScript => ({
        uri,
        names: scriptNames(uri, headerOf(text)),
        place: ownPlace(uri),
      }),
    );
    return { scripts: [...library, ...own], unread };
  } catch (error) {
    if (serverRefusalOf(error)?.code === 'resource_store_unavailable') {
      return { scripts: library, unread: true };
    }
    throw error;
  }
}

/**
 * The names the script at `uri`, of `text`, shares with others the caller
 * reaches. A URI that names it in another spelling (an escape, the case of
 * a file on a system that ignores it) is the same script.
 */
async function namesSharedBy(
  resources: ResourceTools,
  uri: string,
  text: string,
): Promise<SharedNames> {
  const names = scriptNames(uri, headerOf(text));
  if (names.length === 0) return new Map();
  const { scripts: reached } = await reachedScripts(resources);
  const at = decoded(uri);
  const itself =
    reached.find((each) => decoded(each.uri) === at) ??
    reached.find(
      (each) => decoded(each.uri).toLowerCase() === at.toLowerCase(),
    );
  const script = { uri, names, place: itself?.place ?? ownPlace(uri) };
  return new Map(
    [
      ...sharedNames([script, ...reached.filter((each) => each !== itself)]),
    ].filter(([name]) => names.includes(name)),
  );
}

/**
 * The text of the script at `uri`, to be run: refused
 * `resource_kind_mismatch` where it is no script, `script_name_conflict`
 * where another script the caller reaches has its name.
 */
export async function runnableScript(
  resources: ResourceTools,
  uri: string,
): Promise<string> {
  const { kind, text } = await resources.read(uri);
  if (kind !== 'script') throw new ServerRefusal('resource_kind_mismatch');
  const shared = await namesSharedBy(resources, uri, text);
  if (shared.size > 0) {
    throw new ServerRefusal(
      'script_name_conflict',
      `${sharedNameWords(shared, resources.setKind)} Nothing was started.`,
    );
  }
  return text;
}

/**
 * Refuses the save of a script of `text` whose `@script` name another one
 * the caller reaches has: `script_name_conflict`, to be asked before
 * anything is stored. A script without a readable header has no name and is
 * free. Answers whether some scripts could not be read, so that the name
 * may be theirs.
 */
export async function checkNameFree(
  resources: Pick<ResourceTools, 'libraryScripts' | 'ownScripts' | 'setKind'>,
  text: string,
): Promise<boolean> {
  const name = headerOf(text)?.name.toLowerCase();
  if (name === undefined) return false;
  const { scripts, unread } = await reachedScripts(resources);
  const holders = scripts.filter(({ names }) => names.includes(name));
  if (holders.length > 0) {
    throw new ServerRefusal(
      'script_name_conflict',
      factsAndWays(
        new Map([[name, holders]]),
        'is taken by',
        'Nothing was saved. Ask the user whether the one that has it is deleted and this one saved again, or this one gets another @script name; do not choose yourself.',
        resources.setKind,
      ),
    );
  }
  return unread;
}

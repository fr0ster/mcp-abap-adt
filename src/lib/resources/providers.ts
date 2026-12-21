/**
 * Resource providers (spec §1): read-only resources a server serves beside
 * its store — guides, a library of scripts — each under a URI prefix of its
 * own. `ListResources` lists the store's resources, then every provider's
 * entries; `ReadResource` reads a provider's URI from its provider; a
 * provider's URI is never written or discarded. A provider decides what it
 * shows from the `ProviderView` it is given: the tools this server serves
 * to the model and to scripts, and the access decision. It reads no
 * environment.
 */
import type { LibraryScriptInterface } from '../description/librarySection.js';
import type { JsonValue } from '../json.js';
import type { PROMPT_CLIENTS, PromptClient } from '../prompts/launch.js';
import type {
  PromptArgumentsSchema,
  PromptInstruction,
} from '../prompts/types.js';
import type { GuidePage, ToolCard } from './guideTools.js';
import type { ProviderKind } from './index.js';
import type { ProviderSetKind, ProviderView } from './providerView.js';

export type { ProviderKind } from './index.js';

/** One resource a provider serves. */
export interface ProviderEntry {
  /** Under the provider's `prefix`. */
  readonly uri: string;
  readonly kind: ProviderKind;
  /** What the resource holds, on one line: shown in the listing. */
  readonly description: string;
  /** The text's size in UTF-8 bytes; a provider may count it when it is first read. */
  readonly bytes: number;
  readonly mime_type: string;
}

/** The tool profiles of a server, as a prompt names them. */
export interface ServedProfiles {
  /** The profile in use; `undefined`: none, every tool of the server is served. */
  readonly inUse: string | undefined;
  /** The profiles `UseProfile` takes; none where it is not served. */
  readonly switchable: readonly string[];
  /** What the model is served after a switch to one of them ({@link ServedAfterSwitch}). */
  readonly serves: ServedAfterSwitch;
}

/**
 * Whether the model is served `tool` (on compact with the dispatch value
 * `value`, where one is given) after a switch to `profile`, the server's
 * restrictions applied; `false` for a profile no switch takes.
 */
export type ServedAfterSwitch = (
  profile: string,
  tool: string,
  value?: string,
) => boolean;

/** A server that names no profile and switches to none. */
export const NO_PROFILES: ServedProfiles = Object.freeze({
  inUse: undefined,
  switchable: [],
  serves: () => false,
});

/**
 * Whether a prompt whose goal needs `profile` is listed, ours and a user's
 * own alike: it is in use, or a switch takes it; every one where the server
 * names no profile and so serves every tool.
 */
export function profileReached(
  { inUse, switchable }: Pick<ServedProfiles, 'inUse' | 'switchable'>,
  profile: string,
): boolean {
  return (
    inUse === profile ||
    switchable.includes(profile) ||
    (inUse === undefined && switchable.length === 0)
  );
}

/** `profile` as a prompt's text names it; `undefined` where no profile is in use: every tool is served, and none is named. */
export function statedProfile(
  { inUse }: Pick<ServedProfiles, 'inUse'>,
  profile: string,
): { readonly name: string; readonly inUse: boolean } | undefined {
  return inUse === undefined
    ? undefined
    : { name: profile, inUse: inUse === profile };
}

/**
 * What lib hands a provider's prompts (`ResourceProvider.prompts`): the
 * view, and the launch words and argument helpers a prompt that runs a
 * library script shares with lib, so a provider renders a prompt without a
 * copy of them (`promptKitOf`).
 */
export interface PromptKit {
  readonly view: ProviderView;
  /** The tool profiles of the server: a prompt names the one its goal needs. */
  readonly profiles: ServedProfiles;
  /** Whether every listed tool declares `state_handle` (`PromptSource.stateHandle`). */
  readonly stateHandle: boolean;
  /** The MCP clients a prompt names a launch for. */
  readonly clients: typeof PROMPT_CLIENTS;
  /** The required `client` argument: its words, the clients, their completion. */
  readonly clientArgument: () => PromptArgumentsSchema[string];
  /** How the run is launched for `client` (`launchParagraph(client, stateHandle)`). */
  readonly launchParagraph: (client: PromptClient) => string;
  /**
   * How the runs of a script the model writes itself fit `client`
   * (`scriptRunParagraph(client)`): one long run as a task, or stages that
   * each fit the client's per-tool time limit.
   */
  readonly scriptRun: (client: PromptClient) => string;
  /** What is asked after the run: the stored resources read. */
  readonly readParagraph: string;
  /** What is asked of each step: its reason, said first. */
  readonly explainParagraph: string;
  /** Refuses an argument: throws the prompts' refusal with `words`. */
  readonly refuse: (words: string) => never;
  /** The `client` prompt `name` was given; refused when absent or not one of {@link clients}. */
  readonly client: (
    name: string,
    args: Readonly<Record<string, string | undefined>>,
  ) => PromptClient;
  /** A string argument described by `description`, required or optional. */
  readonly argument: (
    description: string,
    required: boolean,
  ) => PromptArgumentsSchema[string];
  /** `text` read as JSON; `undefined` where it is not JSON. */
  readonly parseJson: (text: string) => JsonValue | undefined;
  /** `value` as a JSON literal that never breaks a line, as a step writes a value. */
  readonly literal: (value: JsonValue) => string;
}

/** One prompt a provider offers in a view. */
export interface ProvidedPrompt {
  readonly name: string;
  readonly description: string;
  readonly argsSchema: PromptArgumentsSchema;
  /** The instruction for `args`; throws `kit.refuse(…)` for an argument it refuses. */
  instruction(
    args: Readonly<Record<string, string | undefined>>,
  ): PromptInstruction;
}

/** The tool profile a server starts with, as its instructions name it. */
export interface InstructionProfile {
  readonly name: string;
  /** Its one-line purpose; `undefined` for a profile that states none. */
  readonly purpose: string | undefined;
}

/**
 * What the server's instructions may point to (owner, 2026-12-16: never a
 * route or a tool for something switched off), known when the server is
 * constructed: whether the model is served a script run, and the tool
 * profile it starts with.
 */
export interface InstructionScope {
  /** The model's run tool (`RunScript`, compact `HandlerScriptRun`) is served. */
  readonly scriptRuns: boolean;
  /** The profile of the start; absent: every tool is served. */
  readonly profile?: InstructionProfile | undefined;
  /** Whether `UseProfile` is served, to switch that profile; a `BaseMcpServer` states it from its `profileSwitch`. */
  readonly profileSwitch?: boolean | undefined;
}

/** A provider's resource as it is read: its entry and its text. */
export interface ProvidedResource {
  readonly entry: ProviderEntry;
  readonly text: string;
}

/**
 * A resource whose text is put together when it is first read: its entry
 * names it without it, and the text, and the `bytes` counted on it, are
 * made once, when a caller asks for either.
 */
export function providedWhenRead(
  listed: Omit<ProviderEntry, 'bytes'>,
  render: () => string,
): ProvidedResource {
  const { uri, kind, description, mime_type } = listed;
  let made: string | undefined;
  const text = (): string => {
    made ??= render();
    return made;
  };
  return {
    entry: {
      uri,
      kind,
      description,
      get bytes(): number {
        return Buffer.byteLength(text(), 'utf8');
      },
      mime_type,
    },
    get text(): string {
      return text();
    },
  };
}

/** A read-only source of resources under one URI prefix. *
 * `guidePages`, `toolCards`, `scriptInterfaces` and `prompts` are asked once
 * for all instances a server starts alike, and once more at a session's
 * profile switch (`StartSelections`): what they answer is fixed from then
 * on. `list` and `read` are asked at every call.
 */
export interface ResourceProvider {
  /** Every URI this provider serves starts with it; no other provider's does. */
  readonly prefix: string;
  /** The entries `view` may see, in listing order. */
  list(view: ProviderView): readonly ProviderEntry[];
  /** The entry at `uri` and its text, when `view` may see it; else `undefined`. */
  read(uri: string, view: ProviderView): ProvidedResource | undefined;
  /**
   * Lines this provider adds to the server's instructions for `setKind`,
   * naming only what `scope` says is served.
   */
  instructionLines?(
    setKind: ProviderSetKind,
    scope: InstructionScope,
  ): readonly string[];
  /** Where this provider's guidance starts, named in the server's description. */
  readonly entryUri?: string;
  /**
   * The pages this provider offers as guidance in `view` (FindGuide,
   * ReadGuide): each one it serves at that URI.
   */
  guidePages?(view: ProviderView): readonly GuidePage[];
  /** The tools this provider can tell about in `view` (FindTool). */
  toolCards?(view: ProviderView): readonly ToolCard[];
  /**
   * The scripts this provider serves in `view` to be run by their URI,
   * each with its group and typed header: `FindScript` lists them, in this
   * order, and the run tools' descriptions name it (`librarySection`).
   */
  scriptInterfaces?(view: ProviderView): readonly LibraryScriptInterface[];
  /**
   * What this provider says of running its scripts together in `view`, for
   * those of `scope` (their URIs; absent, every one it serves): the call of
   * the run tool for several scripts that runs them side by side and, per
   * kind of data their args take (`dataKind` in `@input`), the scripts that
   * store it and those that take it. `undefined` where the model lacks
   * that call or no script of `scope` is served to it. The one source of
   * these words: the provider's own pages and a guide naming its scripts
   * show the same string.
   */
  togetherText?(
    view: ProviderView,
    scope?: readonly string[],
  ): string | undefined;
  /** The prompts this provider offers in `kit.view`, after lib's operation prompts. */
  prompts?(kit: PromptKit): readonly ProvidedPrompt[];
}

/** Whether `character` is white space (`String.prototype.trim`'s set). */
function isSpace(character: string): boolean {
  return character.trim() === '';
}

/** The words of `query`: the runs of characters between white space. */
function wordsOf(query: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const character of query) {
    if (isSpace(character)) {
      if (word !== '') words.push(word);
      word = '';
    } else {
      word += character;
    }
  }
  if (word !== '') words.push(word);
  return words;
}

/**
 * Whether `entry` matches `query` (`ListResources`' `query`): every word of
 * the query — split on white space — occurs, case-insensitively, in the
 * entry's URI or its description. An absent, empty or blank query matches
 * every entry. Plain code, no pattern.
 */
export function matchesQuery(
  entry: { readonly uri: string; readonly description?: string | undefined },
  query: string | undefined,
): boolean {
  if (query === undefined) return true;
  const uri = entry.uri.toLowerCase();
  const description = (entry.description ?? '').toLowerCase();
  return wordsOf(query.toLowerCase()).every(
    (word) => uri.includes(word) || description.includes(word),
  );
}

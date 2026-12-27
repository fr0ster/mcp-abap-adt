/**
 * What the instances of one server serve of their resource providers from
 * their start, selected once: the library section of the run tools, the
 * providers' prompts and the guide tools. The server — the host that makes
 * the instances: Streamable HTTP's, one per request — owns it and hands it
 * to each (`startSelections` of `BaseMcpServer`); an instance takes what
 * the first one selected and selects nothing again. An instance whose view
 * changes (a profile switch) selects for itself.
 *
 * The set, the start's profile, the kind and the access lists are the
 * server's, so its instances start with the same view. That is checked,
 * never assumed: a start that differs from the first in what a selection
 * reads of it ({@link StartFacts}) is answered its own selection, kept for
 * nobody.
 */
import {
  type LibraryScriptInterface,
  type LibrarySection,
  librarySection,
  withLibrarySection,
} from '../description/librarySection.js';
import type { IHandlerGroup } from '../handlers/interfaces.js';
import type {
  ProvidedPrompt,
  ResourceProvider,
  ServedProfiles,
} from './providers.js';
import type { ProviderView, ViewTool } from './providerView.js';

/** What a start's selections are made from. */
export interface StartFacts {
  /** The registry whose tools the view holds: it fixes their schemas and the access decision. */
  readonly registry: object;
  readonly providers: readonly ResourceProvider[];
  readonly view: ProviderView;
  /** Whether every tool declares `state_handle`: the prompts' words name it. */
  readonly stateHandle: boolean;
  /** The profile in use and those `UseProfile` takes: the prompts name them. */
  readonly profiles: ServedProfiles;
}

/** Whether two maps hold the same tools, listed in the same words and order. */
function sameTools(
  one: ReadonlyMap<string, ViewTool>,
  other: ReadonlyMap<string, ViewTool>,
): boolean {
  if (one.size !== other.size) return false;
  const others = other.values();
  for (const tool of one.values()) {
    const next = others.next();
    if (
      next.done === true ||
      next.value.name !== tool.name ||
      next.value.description !== tool.description
    ) {
      return false;
    }
  }
  return true;
}

/** Whether a selection made from `one` is `other`'s too. */
function sameStart(one: StartFacts, other: StartFacts): boolean {
  const [a, b] = [one.view, other.view];
  return (
    one.registry === other.registry &&
    one.stateHandle === other.stateHandle &&
    one.profiles.inUse === other.profiles.inUse &&
    one.profiles.switchable.length === other.profiles.switchable.length &&
    one.profiles.switchable.every(
      (name, at) => name === other.profiles.switchable[at],
    ) &&
    one.profiles.serves === other.profiles.serves &&
    one.providers.length === other.providers.length &&
    one.providers.every((each, at) => each === other.providers[at]) &&
    a.setKind === b.setKind &&
    a.ceiling === b.ceiling &&
    a.sessionKeys === b.sessionKeys &&
    a.nestingDepth === b.nestingDepth &&
    a.systemKind === b.systemKind &&
    a.codeRuns === b.codeRuns &&
    sameTools(a.modelTools, b.modelTools) &&
    sameTools(a.scriptTools, b.scriptTools)
  );
}

/** One selection: made by the first start that asks, taken by every start like it. */
class SelectedOnce<T> {
  private first: { readonly facts: StartFacts; readonly value: T } | undefined;

  take(facts: StartFacts, select: () => T): T {
    if (this.first === undefined) {
      const value = select();
      this.first = { facts, value };
      return value;
    }
    return sameStart(this.first.facts, facts) ? this.first.value : select();
  }
}

/** The scripts the providers serve, and the run tools' descriptions with their section, each written once. */
export class SelectedLibrary {
  private readonly described = new Map<string, string>();

  private readonly section: LibrarySection | undefined;

  /** `compact`: the section names compact's finder (`HandlerScript` `find`). */
  constructor(
    readonly scripts: readonly LibraryScriptInterface[],
    compact = false,
  ) {
    this.section = librarySection(scripts, compact);
  }

  /** `description` with the section (`withLibrarySection`). */
  describe(description: string): string {
    let described = this.described.get(description);
    if (described === undefined) {
      described = withLibrarySection(description, this.section);
      this.described.set(description, described);
    }
    return described;
  }
}

/** The selections of one server's start. */
export class StartSelections {
  readonly library = new SelectedOnce<SelectedLibrary>();
  readonly prompts = new SelectedOnce<readonly ProvidedPrompt[]>();
  readonly guides = new SelectedOnce<IHandlerGroup | undefined>();
}

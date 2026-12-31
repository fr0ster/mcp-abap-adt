/**
 * The guides' finished words, one set of them for the core names and one
 * for the compact ones (`guidePieces.ts`, generated at build by
 * `makePieces.ts` from the pages, hints, advice, examples and prompt rows).
 * A piece carries what it needs to be shown ({@link Need}) with the name a
 * page calls it by already written; a server picks the pieces its view
 * serves (`select.ts`) and writes none.
 */
import type { AbapSystemKind, Caller } from '@mcp-abap-adt/lib/embeddable';
import type { ToolGroup } from './groups.js';
import type { UseCaseGroup, UseCaseProfile } from './profileNames.js';
import type { PromptGroup, PromptSet, PromptSubgroup } from './promptRows.js';
import type { DispatchField } from './render.js';
import type { OwnDocument, OwnExample } from './useCases/types.js';

/** A tool a piece needs, with what its registered schema must offer. */
export interface ToolNeed {
  readonly kind: 'tool';
  /** As a page names it: `` `HandlerRead` `PACKAGE` part `contents` ``. */
  readonly name: string;
  readonly tool: string;
  /** A value of one of its dispatch fields. */
  readonly value?: string;
  /** An argument it has. */
  readonly property?: string;
  /** A value the enum of `field` lists. */
  readonly part?: { readonly field: string; readonly value: string };
}

/** What must be served for a piece to be shown; with a `name`, named after the step's text. */
export type Need =
  | ToolNeed
  | { readonly kind: 'hint'; readonly name: string; readonly group: ToolGroup }
  | {
      readonly kind: 'workaround';
      readonly name: string;
      readonly page: string;
    }
  | {
      readonly kind: 'script';
      readonly name: string;
      readonly uri: string;
      /** The URI of its group's catalog. */
      readonly catalog: string;
    }
  | { readonly kind: 'scriptsGuide'; readonly name: string }
  /** Any one of them. */
  | { readonly kind: 'anyOf'; readonly of: readonly Need[] }
  /** Its tools checked for `caller` alone. */
  | { readonly kind: 'caller'; readonly caller: Caller; readonly of: Need }
  /** A script may run a script by its URI, a level below itself. */
  | { readonly kind: 'nestedRuns' }
  | { readonly kind: 'sessionKeys'; readonly keys: number }
  | { readonly kind: 'system'; readonly system: AbapSystemKind }
  | { readonly kind: 'codeRuns' }
  | { readonly kind: 'library' };

/** One step of a page on one set; a step of the other set, or one that can never be shown, has no piece. */
export interface StepPiece {
  readonly text: string;
  /** Each must be served; each with a name is named after the text. */
  readonly needs?: readonly Need[];
  /** Named after the text where served. */
  readonly see?: readonly Need[];
  /** The step is left out where every one of these is served. */
  readonly unless?: readonly Need[];
  /** Worded as work inside a script of the model's own. */
  readonly inScript?: true;
  /** Worded as a script's call where only a script has its tools. */
  readonly callable?: true;
  /** Shown on tiny as a call inside a script of the model's own. */
  readonly ownCall?: true;
}

/** A workaround, or what a script's prompt says of its task, on one set. */
export interface PagePiece {
  readonly title: string;
  readonly requires: readonly Need[];
  readonly steps: readonly StepPiece[];
  readonly answer?: string;
}

/** How a guide is listed: its name under the guides' prefix, its title and its line. */
export interface ListedPiece {
  readonly name: string;
  readonly title: string;
  readonly description: string;
}

/** A client hint: whole, whatever the view. */
export interface ClientPiece extends ListedPiece {
  readonly text: string;
  /** The size of `text` in UTF-8 bytes. */
  readonly bytes: number;
}

/** One tool of a hint; with `field`, only `values` of that dispatch field. */
export interface HintEntry {
  readonly tool: string;
  readonly field?: DispatchField;
  readonly values?: readonly string[];
  /** Dispatch fields the entry does not list: none of its values takes them. */
  readonly omit?: readonly DispatchField[];
  /** The object types it lists, where `object_type` is not `field`: the group's. */
  readonly types?: readonly string[];
  /**
   * The values of each entry joined into this one (`mergedEntries`), in
   * order: each shows its own first example, as it did alone.
   */
  readonly joined?: readonly (readonly string[])[];
}

/** A tool hint on one set. */
export interface HintPiece extends ListedPiece {
  readonly group: ToolGroup;
  /** Its title and text. */
  readonly head: string;
  /** Paragraphs after the text, each where its needs are served. */
  readonly extras: readonly {
    readonly text: string;
    readonly needs: readonly Need[];
  }[];
  readonly entries: readonly HintEntry[];
}

/** A guide of steps as it is listed and rendered. */
export interface ListedPage extends ListedPiece, PagePiece {}

/** One advice line and what it needs to be shown, its conditions on the tool's own schema included. */
export interface AdvicePiece {
  readonly text: string;
  /** Tools that must be served. */
  readonly names?: readonly string[];
  /** The URIs of library scripts that must be served. */
  readonly scripts?: readonly string[];
  readonly property?: string;
  readonly values?: readonly string[];
  readonly fieldValues?: readonly {
    readonly field: string;
    readonly values: readonly string[];
  }[];
}

/** One example call of a compact tool. */
export interface ExamplePiece {
  /** Its arguments as a call writes them. */
  readonly text: string;
  /** Each argument, with its value where that is a string. */
  readonly arguments: readonly {
    readonly name: string;
    readonly value?: string;
  }[];
  /** It runs a script by its URI. */
  readonly byUri?: true;
}

/** What the guides know of one tool. */
export interface ToolPiece {
  /** The hints that list it, in order. */
  readonly groups: readonly ToolGroup[];
  /** What it does. */
  readonly actions: readonly string[];
  /** What each of its `action` values does, where that decides it. */
  readonly actionsByValue?: Readonly<Record<string, string>>;
  /** What it works on. */
  readonly objects: readonly string[];
  /** What each of its `object_type` values is, where those offered decide it. */
  readonly objectsByType?: Readonly<Record<string, string>>;
  /** Its advice, first to last: the first shown is taken. */
  readonly advice?: readonly AdvicePiece[];
  /** Advice for one group, before its own. */
  readonly groupAdvice?: Readonly<Record<string, readonly AdvicePiece[]>>;
  /** Its call from a script, where an example writes one. */
  readonly call?: string;
  readonly examples?: readonly ExamplePiece[];
  /** Reads of one unit by name and lists of names. */
  readonly units?: readonly ExamplePiece[];
}

/** One argument of a prompt. */
export interface ArgumentPiece {
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
  /** Written as JSON, else a string. */
  readonly json: boolean;
}

/** One row of the prompt catalog on one set's names. */
export interface PromptPiece {
  readonly name: string;
  readonly description: string;
  /** The first words of its instruction, up to the arguments given. */
  readonly lead: string;
  /** Whose work it is: a profile's, or none's for a workaround. */
  readonly group: PromptGroup;
  readonly subgroup: PromptSubgroup;
  readonly sets: readonly PromptSet[];
  /** What it says of its task: the steps it takes. */
  readonly page: PagePiece;
  readonly requires: readonly Need[];
  /** The URI of the library script it runs. */
  readonly script?: string;
  readonly arguments: readonly ArgumentPiece[];
  readonly ownScripts?: true;
  readonly after?: readonly StepPiece[];
}

/** A prompt that runs one library script, its words the script's header's. */
export interface ScriptPromptPiece {
  readonly name: string;
  readonly lead: string;
  readonly group: PromptGroup;
  readonly script: string;
  readonly requires: readonly Need[];
}

/** A use case as its prompt states it and FindTool searches it, in one family's words. */
export interface UseCasePiece {
  /** Its prompt's name, `<profile>-<use case>`. */
  readonly name: string;
  readonly profile: UseCaseGroup;
  readonly title: string;
  readonly task: string;
  readonly arguments: readonly {
    readonly name: string;
    readonly description: string;
    readonly required: boolean;
  }[];
  /** Arguments of which at least one is given. */
  readonly oneOf?: readonly string[];
  /** What its calls take, each once. */
  readonly calls: readonly CallPiece[];
  /** Those of `calls` without any of which the goal is out of reach; absent: all of them. */
  readonly onlyWith?: readonly CallPiece[];
  /** The guides its prompt names, each by its name, where served. */
  readonly guides?: readonly string[];
  /** What it says where none of the changes `without` names can be made. */
  readonly unchanged?: {
    readonly without: readonly CallPiece[];
    readonly title: string;
    readonly task: string;
    readonly arguments: UseCasePiece['arguments'];
  };
  /** The document of the user's own it has written. */
  readonly own?: OwnDocument & {
    /** How a stored one is changed; said where the tools it names are there. */
    readonly change: string;
    /** Some of it in the family's tools, the first whose `uses` are served shown. */
    readonly examples: readonly {
      /** Its text, line by line. */
      readonly lines: readonly string[];
      readonly uses: OwnExample['uses'];
    }[];
  };
}

/** One call of a use case: its tool, on compact with the value it dispatches on. */
export interface CallPiece {
  readonly tool: string;
  /** The profile whose work it is, where not the use case's own. */
  readonly profile?: UseCaseProfile;
  /** Of another profile's `HandlerRead`: the part it reads. */
  readonly part?: { readonly field: string; readonly value: string };
  readonly value?: string;
  /** Only a script makes it: the model needs the script run for it. */
  readonly inScript?: true;
  /** It only serves the others: alone it reaches no goal. */
  readonly beside?: true;
}

/** Every piece of one set. */
export interface GuidePieces {
  readonly hints: readonly HintPiece[];
  /** The workarounds, in listing order. */
  readonly pages: readonly ListedPage[];
  /** The goals of the shipped profiles: their prompts, and the tasks FindTool finds tools by. */
  readonly useCases: readonly UseCasePiece[];
  readonly tools: Readonly<Record<string, ToolPiece>>;
  readonly prompts: readonly PromptPiece[];
  readonly scriptPrompts: readonly ScriptPromptPiece[];
}

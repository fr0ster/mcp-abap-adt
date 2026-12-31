/**
 * A use case describes a goal, or a class of goals, with the calls that
 * reach it. `development` of the core tools is made from them at build; every
 * other profile is declared (`coreProfiles.ts`, `compactProfiles.ts`), and
 * the calls are its check (`makeProfiles.ts`). It is the server's own source, never shown to the model as something to choose.
 */
import type { UseCaseArgument } from '@mcp-abap-adt/lib/embeddable';
import type { Example } from '../compactExamples.js';
import type { ReadingProfile, UseCaseGroup } from '../profileNames.js';

/** The arguments of a call, as it is made. */
export type JsonObject = Example;

/** The kinds of system a server is started for. */
export type SystemKind = 'onprem' | 'cloud';

/** One call on the way to the goal, with example arguments its schema takes. */
export interface UseCaseCall {
  /**
   * The tool called. On compact the profile grants it with the value it
   * dispatches on, read from `args`: `HandlerRead` with `object_type`
   * `CLASS` is `HandlerRead.CLASS`.
   */
  readonly tool: string;
  readonly args: JsonObject;
  /** A script makes the call: the model only runs the script, so the profile grants nothing for it. */
  readonly inScript?: true;
  /** The call only serves the others, as a batch they are sent in or the meaning of a keyword: alone it reaches no goal, so no prompt is offered for it. */
  readonly beside?: true;
  /**
   * The profile whose work the call is, where the use case's own is another:
   * a dump that leads to the debugger. It grants its own profile nothing;
   * the prompt asks for the switch (`prompts.ts`), and the build fails where
   * the named profile does not serve the call. Never `development`: a read
   * has a reading profile.
   */
  readonly profile?: ReadingProfile;
  /** The variant of the goal the call belongs to; absent, every one. */
  readonly when?: string;
  /** The one kind of system the call is for; absent, both. */
  readonly system?: SystemKind;
}

/** One argument of the use case's prompt, described in the words it shows. */
export type DescribedArgument = UseCaseArgument & {
  readonly description: string;
};

/** One of something for each family of tools. */
export interface ByFamily<T> {
  readonly core: T;
  readonly compact: T;
}

/** A document of the user's own, as the prompt that has it written describes it. */
export interface OwnDocument {
  readonly kind: 'script' | 'prompt' | 'guide' | 'profile';
  /** What such a document is made of. */
  readonly format: string;
}

/** One such document, shown where a script is served every call it names. */
export interface OwnExample {
  readonly text: string;
  /** The tools its text names, on compact with the value they dispatch on. */
  readonly uses: readonly { readonly tool: string; readonly value?: string }[];
}

/** One goal. */
export interface UseCase {
  readonly name: string;
  readonly title: string;
  readonly group: UseCaseGroup;
  /** The goal in a user's words, with the variants it covers. */
  readonly task: string;
  /** What else the task says where a family's tools do it differently. */
  readonly also?: { readonly core?: string; readonly compact?: string };
  /** What its prompt says beside the task of a document that is stored. */
  readonly own?: OwnDocument & {
    /** How a stored one is changed; said where the tools it names are there. */
    readonly change: ByFamily<string>;
    /** The examples, the first whose calls are served shown; the first call writes the first. */
    readonly examples: ByFamily<readonly OwnExample[]>;
  };
  /** What its prompt takes. */
  readonly arguments: readonly DescribedArgument[];
  /** Arguments of which at least one is given. */
  readonly oneOf?: readonly string[];
  /**
   * Its calls without any of which the goal is out of reach, each as a tool
   * or, on compact, `Tool.value`; a tool alone stands for every call of it.
   * The prompt is offered only where one of them can be made. Absent, any of
   * its calls will do.
   */
  readonly onlyWith?: {
    readonly core: readonly string[];
    readonly compact: readonly string[];
  };
  /** The guides its prompt names, each by its name: on which way to take, never in the task. */
  readonly guides?: readonly string[];
  /**
   * What its prompt says where none of the changes the task speaks of can be
   * made, as under the set `ro`: the goal that is left. `without` names
   * those changes as `onlyWith` does.
   */
  readonly unchanged?: {
    readonly without: ByFamily<readonly string[]>;
    readonly title: string;
    readonly task: string;
    readonly arguments: readonly DescribedArgument[];
  };
  readonly core: readonly UseCaseCall[];
  readonly compact: readonly UseCaseCall[];
}

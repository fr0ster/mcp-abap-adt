/**
 * A use case describes a goal, or a class of goals, with the calls that
 * reach it. The profile of its group is made from them at build
 * (`makeProfiles.ts`): nothing else lists a profile's tools. It is the
 * server's own source, never shown to the model as something to choose.
 */
import type { Example } from '../compactExamples.js';
import type { UseCaseProfile } from '../profileNames.js';

/** The arguments of a call, as it is made. */
export type JsonObject = Example;

/** The kinds of system a server is started for. */
export type SystemKind = 'onprem' | 'cloud';

/** One call on the way to the goal, with example arguments its schema takes. */
export interface UseCaseCall {
  /**
   * The tool called. On compact the profile grants it with the value it
   * dispatches on, read from `args`: `HandlerGet` with `object_type`
   * `CLASS` is `HandlerGet.CLASS`.
   */
  readonly tool: string;
  readonly args: JsonObject;
  /** A script makes the call: the model only runs the script, so the profile grants nothing for it. */
  readonly inScript?: true;
  /** The variant of the goal the call belongs to; absent, every one. */
  readonly when?: string;
  /** The one kind of system the call is for; absent, both. */
  readonly system?: SystemKind;
}

/** One argument of the use case's prompt. */
export interface UseCaseArgument {
  readonly name: string;
  /** What a user gives, in the words the prompt shows. */
  readonly description: string;
  /** The goal means nothing without it. */
  readonly required: boolean;
}

/** One goal. */
export interface UseCase {
  readonly name: string;
  readonly title: string;
  readonly group: UseCaseProfile;
  /** The goal in a user's words, with the variants it covers. */
  readonly task: string;
  /** What else the task says where a family's tools do it differently. */
  readonly also?: { readonly core?: string; readonly compact?: string };
  /** What its prompt takes. */
  readonly arguments: readonly UseCaseArgument[];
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
  readonly core: readonly UseCaseCall[];
  readonly compact: readonly UseCaseCall[];
}

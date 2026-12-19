/**
 * A use case describes a goal, or a class of goals, with the calls that
 * reach it. The profile of its group is made from them at build
 * (`makeProfiles.ts`): nothing else lists a profile's tools. It is the
 * server's own source, never shown to the model as something to choose.
 */
import type { Example } from '../compactExamples.js';

/** The kinds of work the use cases are grouped by, and the profile made from each. */
export const USE_CASE_PROFILES = [
  'analysis',
  'development',
  'support',
] as const;

/** One of them. */
export type UseCaseProfile = (typeof USE_CASE_PROFILES)[number];

/** The arguments of a call, as it is made. */
export type JsonObject = Example;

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
}

/** One goal. */
export interface UseCase {
  readonly name: string;
  readonly title: string;
  readonly group: UseCaseProfile;
  /** The goal in a user's words, with the variants it covers. */
  readonly task: string;
  readonly core: readonly UseCaseCall[];
  readonly compact: readonly UseCaseCall[];
}

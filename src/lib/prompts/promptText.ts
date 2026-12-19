/**
 * The text of a prompt, in one section per XML tag: `<goal>`, the values
 * given in `<arguments>`, `<profile>` and `<guides>`; before them, what to do
 * first. The prompts of the shipped use cases and a user's own are written by
 * it alike. Every value and text stands as it was given.
 */
import { USE_PROFILE } from '../config/profiles.js';

/** What a prompt states. */
export interface PromptTextParts {
  /** The task, or the user's own text, as written. */
  readonly goal: string;
  /** What the user wants to know or to have done, in their words; stands inside <goal> after the task. */
  readonly purpose?: string | undefined;
  /** Only the arguments a value was given for, in the order declared; `purpose` and `request` are not repeated here. */
  readonly arguments: readonly {
    readonly name: string;
    readonly value: string;
  }[];
  /** `inUse`: the profile is on already, so no switch is asked for. */
  readonly profile?:
    | { readonly name: string; readonly inUse: boolean }
    | undefined;
  readonly guides: readonly string[];
}

/** `lines` between the tags `tag`; nothing where there are none. */
function section(tag: string, lines: readonly string[]): readonly string[] {
  return lines.length === 0
    ? []
    : [[`<${tag}>`, ...lines, `</${tag}>`].join('\n')];
}

/** The text `parts` make. */
export function promptText(parts: PromptTextParts): string {
  const { goal, purpose, profile, guides } = parts;
  const first = [
    ...(profile === undefined || profile.inUse
      ? []
      : [
          `First call ${USE_PROFILE} with the profile in <profile>: it gives you the tools the goal needs.`,
        ]),
    ...(guides.length === 0
      ? []
      : ['Read the guides in <guides> before you start.']),
    'Reach the goal in <goal> with the tools of this server.',
  ].join(' ');
  return [
    first,
    ...section('goal', [
      purpose === undefined ? goal : `${goal}\n\n${purpose}`,
    ]),
    ...section(
      'arguments',
      parts.arguments.map(
        ({ name, value }) => `<argument name="${name}">${value}</argument>`,
      ),
    ),
    ...section('profile', profile === undefined ? [] : [profile.name]),
    ...section(
      'guides',
      guides.map((uri) => `<guide>${uri}</guide>`),
    ),
  ].join('\n\n');
}

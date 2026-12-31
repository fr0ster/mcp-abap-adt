/**
 * The text of a prompt, in one section per XML tag: `<goal>`, the values
 * given in `<arguments>`, `<profile>`, `<other_profiles>` and `<guides>`; before them, what to do
 * first. The prompts of the shipped use cases and a user's own are written by
 * it alike. Every value and text stands as it was given: there is no
 * template language.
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
  /** The profiles some steps need beside `profile`, each with the tools it is switched to for. */
  readonly others?:
    | readonly { readonly name: string; readonly tools: string }[]
    | undefined;
  readonly guides: readonly string[];
  /** The call that switches the profile: compact's `HandlerHelp use_profile`; absent: `UseProfile`. */
  readonly switcher?: string | undefined;
}

/** `lines` between the tags `tag`; nothing where there are none. */
function section(tag: string, lines: readonly string[]): readonly string[] {
  return lines.length === 0
    ? []
    : [[`<${tag}>`, ...lines, `</${tag}>`].join('\n')];
}

/** `text` without the line break it ends with: the section ends the line. */
const unended = (text: string): string =>
  text.endsWith('\n') ? text.slice(0, -1) : text;

/** The text `parts` make. A section with nothing in it is left out. */
export function promptText(parts: PromptTextParts): string {
  const { goal, purpose, profile, others = [], guides } = parts;
  const switcher = parts.switcher ?? USE_PROFILE;
  const wanted = [goal, purpose ?? '']
    .filter((text) => text !== '')
    .map(unended);
  const first = [
    ...(profile === undefined || profile.inUse
      ? []
      : [
          `First call ${switcher} with the profile in <profile>: it gives you the tools the goal needs.`,
        ]),
    ...(others.length === 0
      ? []
      : [
          `For a step that needs a tool in <other_profiles>, call ${switcher} with the profile named there; to go on, call it with the one in <profile>.`,
        ]),
    ...(guides.length === 0
      ? []
      : ['Read the guides in <guides> before you start.']),
    ...(wanted.length === 0
      ? []
      : ['Reach the goal in <goal> with the tools of this server.']),
  ];
  return [
    ...(first.length === 0 ? [] : [first.join(' ')]),
    ...section('goal', wanted.length === 0 ? [] : [wanted.join('\n\n')]),
    ...section(
      'arguments',
      parts.arguments.map(
        ({ name, value }) => `<argument name="${name}">${value}</argument>`,
      ),
    ),
    ...section('profile', profile === undefined ? [] : [profile.name]),
    ...section(
      'other_profiles',
      others.map(
        ({ name, tools }) => `<profile name="${name}">${tools}</profile>`,
      ),
    ),
    ...section(
      'guides',
      guides.map((uri) => `<guide>${uri}</guide>`),
    ),
  ].join('\n\n');
}

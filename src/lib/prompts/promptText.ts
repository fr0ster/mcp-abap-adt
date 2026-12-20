/**
 * The text of a prompt that states a goal: what the user wants, the values
 * given, the tool profile and the guides, each in a tag of its own, and
 * before them in plain words what to do with the last two. The values and
 * the text stand as given: there is no template language.
 */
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

/** `text` ended by a line break, the one it ends with kept as it is. */
const ended = (text: string): string =>
  text === '' || text.endsWith('\n') ? text : `${text}\n`;

/** The text the model gets. A section with nothing in it is left out. */
export function promptText(parts: PromptTextParts): string {
  const { goal, purpose, profile, guides } = parts;
  const before = [
    ...(profile === undefined || profile.inUse
      ? []
      : [
          'This task needs the tool profile named in <profile>: switch to it with UseProfile first.',
        ]),
    ...(guides.length === 0
      ? []
      : ['Read the guides named in <guides> before you begin.']),
  ];
  const wanted = ended(goal) + ended(purpose ?? '');
  return [
    ...before,
    ...(before.length === 0 ? [] : ['']),
    ...(wanted === '' ? [] : [`<goal>\n${wanted}</goal>`]),
    ...(parts.arguments.length === 0
      ? []
      : [
          '<arguments>',
          ...parts.arguments.map(
            ({ name, value }) => `<argument name="${name}">${value}</argument>`,
          ),
          '</arguments>',
        ]),
    ...(profile === undefined ? [] : [`<profile>${profile.name}</profile>`]),
    ...(guides.length === 0
      ? []
      : [
          '<guides>',
          ...guides.map((uri) => `<guide>${uri}</guide>`),
          '</guides>',
        ]),
  ].join('\n');
}

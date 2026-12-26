/**
 * The prompts of the user's own work (`useCases/own.ts`): a script, a prompt,
 * a guide or a tool profile written and stored. Every profile shows the tools
 * they call, so each is done in the profile in use; only where that one lacks
 * a tool they call, and a switch to `tiny` brings it, is the switch asked
 * for. The text names the tools that are there alone.
 */
import {
  type PromptKit,
  type ProviderView,
  runToolOf,
  runWordsOf,
  toolFields,
} from '@mcp-abap-adt/lib/embeddable';
import type { UseCasePiece } from './pieces.js';
import { USE_CASE_PROFILES } from './profileNames.js';
import { descriptionOf } from './render.js';
import { toolServed } from './select.js';

/** A use case that has a document written. */
export type OwnWork = UseCasePiece & Required<Pick<UseCasePiece, 'own'>>;

export const isOwnWork = (useCase: UseCasePiece): useCase is OwnWork =>
  useCase.own !== undefined;

/** Where the work is done, and what the model has there. */
interface Place {
  /** The profile to be in; `undefined` where the server names none. */
  readonly profile: string | undefined;
  readonly has: (tool: string) => boolean;
}

function placeOf(
  { view, profiles }: PromptKit,
  { profile: tiny, calls }: OwnWork,
): Place {
  const { inUse, serves } = profiles;
  const now = (tool: string): boolean => toolServed(view, { tool }, 'model');
  const switched = (tool: string): boolean => serves(tiny, tool);
  return inUse !== undefined &&
    calls.some(({ tool }) => !now(tool) && switched(tool))
    ? { profile: tiny, has: switched }
    : { profile: inUse, has: now };
}

/** The tool that stores the document of `useCase`, with the argument it goes into. */
function writingOf({ own: { kind } }: OwnWork) {
  return kind === 'script'
    ? { tool: 'WriteScript', argument: 'script' }
    : { tool: 'WriteResource', argument: 'text' };
}

/** A tool as this server has it, for the model or, after a switch, for it. */
const listedTool = (view: ProviderView, tool: string) =>
  view.modelTools.get(tool) ?? view.scriptTools.get(tool);

/** Whether the store takes the kind of `useCase`, as the tool's schema says. */
function kindKept(view: ProviderView, useCase: OwnWork): boolean {
  const { own } = useCase;
  const tool = listedTool(view, writingOf(useCase).tool);
  return (
    own.kind === 'script' ||
    tool === undefined ||
    toolFields(tool).values('kind').includes(own.kind)
  );
}

/**
 * The example of `useCase`: the first whose every call this server serves to
 * scripts — `undefined` where there is none —, with the profile a prompt is
 * done in named after its `tools`: `profile` where a stored prompt may name
 * it, the shipped ones and those a switch takes.
 */
function exampleIn(
  { view, profiles: { switchable } }: PromptKit,
  { own, profile: tiny }: OwnWork,
  profile: string | undefined,
): readonly string[] | undefined {
  const named =
    own.kind === 'prompt' &&
    profile !== undefined &&
    [tiny, ...USE_CASE_PROFILES, ...switchable].includes(profile);
  return own.examples
    .find(({ uses }) => uses.every((call) => toolServed(view, call, 'script')))
    ?.lines.flatMap((line) =>
      named && line.startsWith('tools: ')
        ? [line, `profile: ${JSON.stringify(profile)}`]
        : [line],
    );
}

/** How the document is written, where it is kept and, for a script, how it is tried. */
function writeLines(
  view: ProviderView,
  useCase: OwnWork,
  has: Place['has'],
): readonly string[] {
  const { tool, argument } = writingOf(useCase);
  const { kind } = useCase.own;
  const schema = listedTool(view, tool)?.inputSchema;
  const scope = descriptionOf(schema, 'scope');
  // Without `scope`, the argument a script goes into says where one is kept.
  const place = scope === undefined && kind === 'script' ? argument : 'scope';
  const kept = descriptionOf(schema, place);
  const run = runToolOf(view.setKind);
  return [
    kind === 'script'
      ? `Write it with \`${tool}\`, the program in \`${argument}\`. The answer gives its URI.`
      : `Write it with \`${tool}\`, \`kind\` \`${kind}\` and the document in \`${argument}\`. The answer gives its URI.`,
    ...(kept === undefined
      ? []
      : [`\`${place}\`: ${kept}${kept.endsWith('.') ? '' : '.'}`]),
    ...(kind === 'script' && has(run)
      ? [
          `Then try it: run it with \`${runWordsOf(view.setKind)}\` by its URI (\`script_uri\`) on a small input, and correct it until its answer is right.`,
        ]
      : []),
  ];
}

/** Where the copy of a changed text goes, and what is checked before the old one goes, where the store has more than one place for it. */
function placeLines(view: ProviderView, useCase: OwnWork): readonly string[] {
  const { tool } = writingOf(useCase);
  const listed = listedTool(view, tool);
  return listed !== undefined && toolFields(listed).values('scope').length > 1
    ? [
        'Write each new copy in the `scope` of the one it replaces, which `ReadResource` answers.',
        `Before you discard anything, check in the \`scope\` of \`${tool}\` that the store takes a text of that kind there; where it does not, discard nothing and tell the user.`,
      ]
    : [];
}

/** What the prompt of `useCase` offers on the server of `kit`; `undefined` where the document cannot be written. */
export function ownWork(
  kit: PromptKit,
  useCase: OwnWork,
):
  | {
      readonly goal: string;
      readonly profile: string | undefined;
      /** Whether a stored one can be changed: read, and discarded for its new copy. */
      readonly changes: boolean;
    }
  | undefined {
  const { view } = kit;
  const { own, task } = useCase;
  const { profile, has } = placeOf(kit, useCase);
  if (!has(writingOf(useCase).tool) || !kindKept(view, useCase)) {
    return undefined;
  }
  const changes = has('ReadResource') && has('DiscardResource');
  const example = exampleIn(kit, useCase, profile);
  return {
    goal: [
      task,
      own.format,
      ...writeLines(view, useCase, has),
      ...(changes ? [...placeLines(view, useCase), own.change] : []),
      ...(example === undefined
        ? []
        : [
            'One as it is written, for another task:',
            '<example>',
            ...example,
            '</example>',
          ]),
    ].join('\n'),
    profile,
    changes,
  };
}

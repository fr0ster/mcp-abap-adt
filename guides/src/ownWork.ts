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
 * The example of `useCase`, with the profile a prompt is done in named after
 * its `tools`: `profile` where a stored prompt may name it, the shipped ones
 * and those a switch takes.
 */
function exampleIn(
  { profiles: { switchable } }: PromptKit,
  { own, profile: tiny }: OwnWork,
  profile: string | undefined,
): readonly string[] {
  const named =
    own.kind === 'prompt' &&
    profile !== undefined &&
    [tiny, ...USE_CASE_PROFILES, ...switchable].includes(profile);
  return own.example.flatMap((line) =>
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
  const scopeOf = (name: string): string | undefined =>
    descriptionOf(listedTool(view, name)?.inputSchema, 'scope');
  const scope = scopeOf(tool);
  // One scope for a script is no argument of its tool.
  const kept = scope ?? scopeOf('WriteResource');
  const run = runToolOf(view.setKind);
  return [
    kind === 'script'
      ? `Write it with \`${tool}\`, the program in \`${argument}\`. The answer gives its URI.`
      : `Write it with \`${tool}\`, \`kind\` \`${kind}\` and the document in \`${argument}\`. The answer gives its URI.`,
    ...(kept === undefined
      ? []
      : [`${scope === undefined ? 'Where it is kept' : '`scope`'}: ${kept}.`]),
    ...(kind === 'script' && has(run)
      ? [
          `Then try it: run it with \`${run}\` by its URI (\`script_uri\`) on a small input, and correct it until its answer is right.`,
        ]
      : []),
  ];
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
  return {
    goal: [
      task,
      own.format,
      ...writeLines(view, useCase, has),
      ...(changes ? [own.change] : []),
      'One as it is written, for another task:',
      '<example>',
      ...exampleIn(kit, useCase, profile),
      '</example>',
    ].join('\n'),
    profile,
    changes,
  };
}

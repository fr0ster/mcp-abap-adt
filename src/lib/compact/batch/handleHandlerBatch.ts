import * as z from 'zod';
/**
 * `HandlerBatch`: batch mode, served by the compact sets alone; one tool
 * for the three actions — `begin`, `end`, `answers`. `number` /
 * `numbers` go with `answers` alone; given with another action, the call is
 * refused before anything runs.
 *
 * `begin` and `answers` work on no connection of the instance: the
 * dispatch reads the action before it takes one (`batchActionIsConnectionless`),
 * as it reads a long tool's arguments. `end` takes the instance's connection
 * in its turn.
 */
import { asksNumbers } from '../../batch/batchTools';
import { answersOf, beginBatch, endBatch } from '../../batch/tools';
import {
  type DescriptionParts,
  ownNote,
  pairsPurpose,
  stateHandleAnswered,
  toolDescription,
} from '../../description/index';
import type { HandlerContext, ToolArgs } from '../../handlers/index';
import { listedValues } from '../../handlers/listedValues';
import { FIELD_TEXTS, SCRIPT_NOTE_TEXTS } from '../fieldTexts';
import { textsOf } from '../memberTexts';

/** `HandlerBatch`'s actions. */
export const BATCH_ACTIONS = ['begin', 'end', 'answers'] as const;
type BatchAction = (typeof BATCH_ACTIONS)[number];

/** Each action as an action and object pair (owner). */
const PAIRS: { readonly [K in BatchAction]: string } =
  FIELD_TEXTS.HandlerBatch.pairs;

/** `HandlerBatch`'s parts with `actions`: each action by its function. */
export function handlerBatchParts(
  actions: readonly BatchAction[],
): DescriptionParts {
  return {
    tag: 'read-only',
    purpose: pairsPurpose(actions.map((action) => PAIRS[action])),
    ...(actions.includes('begin')
      ? { notes: [ownNote(SCRIPT_NOTE_TEXTS.batchRule), stateHandleAnswered] }
      : {}),
  };
}

/** Each action's words in `action`'s description. */
const ACTION_WORDS: ReadonlyArray<readonly [BatchAction, string]> = (
  ['begin', 'end', 'answers'] as const
).map((action) => [action, FIELD_TEXTS.HandlerBatch.action_words[action]]);

const NUMBER_PROPERTIES = {
  number: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(FIELD_TEXTS.HandlerBatch.number),
  numbers: z
    .array(z.number().int().min(1))
    .min(1)
    .optional()
    .describe(FIELD_TEXTS.HandlerBatch.numbers),
};

/**
 * `HandlerBatch`'s description and schema with `actions`: each text names
 * only the actions given; `number` / `numbers` go with `answers` alone.
 */
export function handlerBatchDefinition(actions: readonly BatchAction[]) {
  return {
    description: toolDescription(handlerBatchParts(actions)),
    inputSchema: z.object({
      action: listedValues(actions).describe(
        `${textsOf(actions, ACTION_WORDS).join('; ')}.`,
      ),
      ...(actions.includes('answers') ? NUMBER_PROPERTIES : {}),
    }),
  };
}

export const TOOL_DEFINITION = {
  name: 'HandlerBatch',
  description: toolDescription(handlerBatchParts(BATCH_ACTIONS)),
  inputSchema: z.object({
    action: listedValues(BATCH_ACTIONS).describe(
      `${textsOf(BATCH_ACTIONS, ACTION_WORDS).join('; ')}.`,
    ),
    ...NUMBER_PROPERTIES,
  }),
} as const;

/** `number` or `numbers` beside an action other than `answers`. */
export const NUMBER_WITHOUT_ANSWERS_WORDS =
  "number and numbers are given only with action 'answers'";

type BatchArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * Whether a `HandlerBatch` call works on no connection: every call but a
 * well-formed `end` — `begin` and `answers` never take one, and a call
 * refused for its arguments is refused before any is taken.
 */
export function batchActionIsConnectionless(args: ToolArgs): boolean {
  return (
    args.action !== 'end' ||
    args.number !== undefined ||
    args.numbers !== undefined
  );
}

export async function handleHandlerBatch(
  context: HandlerContext,
  args: BatchArgs,
) {
  if (args.action !== 'answers' && asksNumbers(args)) {
    throw new Error(NUMBER_WITHOUT_ANSWERS_WORDS);
  }
  switch (args.action) {
    case 'begin':
      return beginBatch(context);
    case 'end':
      return endBatch(context);
    case 'answers':
      return answersOf(context, args);
  }
}

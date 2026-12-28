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
import { answersOf, beginBatch, endBatch } from '../../batch/tools';
import {
  type DescriptionParts,
  ownNote,
  pairsPurpose,
  stateHandleAnswered,
  toolDescription,
} from '../../description/index';
import type { HandlerContext, ToolArgs } from '../../handlers/index';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS } from '../fieldTexts';
import { textsOf } from '../memberTexts';

/** `HandlerBatch`'s actions. */
export const BATCH_ACTIONS = ['begin', 'end', 'answers'] as const;

const HANDLER_BATCH = 'HandlerBatch';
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
      ? { notes: [ownNote(FIELD_TEXTS.HandlerBatch.rule), stateHandleAnswered] }
      : {}),
  };
}

/** Each action's words in `action`'s description. */
const ACTION_WORDS: ReadonlyArray<readonly [BatchAction, string]> = (
  ['begin', 'end', 'answers'] as const
).map((action) => [action, FIELD_TEXTS.HandlerBatch.action_words[action]]);

/**
 * `HandlerBatch`'s contract (spec §12; T24): its three actions and
 * `number` / `numbers`, which `answers` alone takes — given with another
 * action, the call is refused before anything runs, in §12.3's words.
 * Whether a call may be recorded is the batch table's, never this tool's.
 */
export const BATCH_CONTRACT = groupContract({
  tool: HANDLER_BATCH,
  actions: BATCH_ACTIONS,
  own: {
    number: {
      schema: z.number().int().min(1),
      text: FIELD_TEXTS.HandlerBatch.number,
    },
    numbers: {
      schema: z.array(z.number().int().min(1)).min(1),
      text: FIELD_TEXTS.HandlerBatch.numbers,
    },
  },
  shared: {},
  fields: {
    begin: { takes: [], needs: [] },
    end: { takes: [], needs: [] },
    answers: { takes: ['number', 'numbers'], needs: [] },
  },
  actionText: (open) => `${textsOf(open, ACTION_WORDS).join('; ')}.`,
});

/**
 * `HandlerBatch`'s description and schema with `actions`: each text names
 * only the actions given; `number` / `numbers` go with `answers` alone.
 */
export function handlerBatchDefinition(actions: readonly BatchAction[]) {
  return {
    description: toolDescription(handlerBatchParts(actions)),
    inputSchema: contractSchema(BATCH_CONTRACT, actions),
  };
}

export const TOOL_DEFINITION = {
  name: HANDLER_BATCH,
  ...handlerBatchDefinition(BATCH_ACTIONS),
} as const;

/** `HandlerBatch`'s parsed arguments: the contract refused every other name. */
export interface HandlerBatchArgs {
  readonly action: BatchAction;
  readonly number?: number | undefined;
  readonly numbers?: readonly number[] | undefined;
}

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
  args: HandlerBatchArgs,
) {
  switch (args.action) {
    case 'begin':
      return beginBatch(context);
    case 'end':
      return endBatch(context);
    case 'answers':
      return answersOf(context, args);
  }
}

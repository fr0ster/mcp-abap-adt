import * as z from 'zod';
/**
 * `HandlerDebugBatch`: the debugger batch in the compact set, one tool for
 * the three actions — `begin`, `end`, `answers` — each as the full set's
 * tool of the same meaning (`DebugBatchBegin`, `DebugBatchEnd`,
 * `DebugBatchAnswers`). `number` / `numbers` go with `answers` alone; given with
 * another action, the call is refused before anything runs.
 */

import { asksNumbers } from '../../batch/batchTools';
import { answersOf, beginDebugBatch, endDebugBatch } from '../../batch/tools';
import type { OutOfFlowContext } from '../../debugger/access';
import {
  type DescriptionParts,
  pairsPurpose,
  stateHandleAnswered,
  toolDescription,
} from '../../description/index';
import { listedValues } from '../../handlers/listedValues';
import { NUMBER_WITHOUT_ANSWERS_WORDS } from '../batch/handleHandlerBatch';
import { textsOf } from '../memberTexts';

/** `HandlerDebugBatch`'s actions. */
export const DEBUG_BATCH_ACTIONS = ['begin', 'end', 'answers'] as const;
type DebugBatchAction = (typeof DEBUG_BATCH_ACTIONS)[number];

/** Each action as an action and object pair (owner). */
const PAIRS: { readonly [K in DebugBatchAction]: string } = {
  begin: 'begins recording the debugger calls at a stopped debuggee',
  end: 'ends the recording and sends the recorded debugger calls together',
  answers: "reads each recorded debugger call's outcome by its number",
};

/** `HandlerDebugBatch`'s parts with `actions`: each action by its function. */
export function handlerDebugBatchParts(
  actions: readonly DebugBatchAction[],
): DescriptionParts {
  return {
    tag: 'debug',
    purpose: pairsPurpose(actions.map((action) => PAIRS[action])),
    ...(actions.includes('begin') ? { notes: [stateHandleAnswered] } : {}),
  };
}

/** Each action's words in `action`'s description. */
const ACTION_WORDS: ReadonlyArray<readonly [DebugBatchAction, string]> = [
  [
    'begin',
    'begin starts the debugger batch on the stopped ABAP debuggee or at the AMDP break',
  ],
  ['end', 'end sends the recorded calls and ends it'],
  [
    'answers',
    "answers reads the last batch's answers by number, with number or numbers",
  ],
];

const NUMBER_PROPERTIES = {
  number: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('answers: one batch number to read, at least 1.'),
  numbers: z
    .array(z.number().int().min(1))
    .min(1)
    .optional()
    .describe(
      'answers: several batch numbers to read, each at least 1, answered in the order given.',
    ),
};

/** The action's description: the actions' words, the last after "; ". */
function actionWords(actions: readonly DebugBatchAction[]): string {
  return `${textsOf(actions, ACTION_WORDS).join('; ')}.`;
}

/**
 * `HandlerDebugBatch`'s description and schema with `actions`: each text
 * names only the actions given; `number` / `numbers` go with `answers` alone.
 */
export function handlerDebugBatchDefinition(
  actions: readonly DebugBatchAction[],
) {
  return {
    description: toolDescription(handlerDebugBatchParts(actions)),
    inputSchema: z.object({
      action: listedValues(actions).describe(actionWords(actions)),
      ...(actions.includes('answers') ? NUMBER_PROPERTIES : {}),
    }),
  };
}

export const TOOL_DEFINITION = {
  name: 'HandlerDebugBatch',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(handlerDebugBatchParts(DEBUG_BATCH_ACTIONS)),
  inputSchema: z.object({
    action: listedValues(DEBUG_BATCH_ACTIONS).describe(
      actionWords(DEBUG_BATCH_ACTIONS),
    ),
    ...NUMBER_PROPERTIES,
  }),
} as const;

type DebugBatchArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleHandlerDebugBatch(
  context: OutOfFlowContext,
  args: DebugBatchArgs,
) {
  if (args.action !== 'answers' && asksNumbers(args)) {
    throw new Error(NUMBER_WITHOUT_ANSWERS_WORDS);
  }
  switch (args.action) {
    case 'begin':
      return beginDebugBatch(context);
    case 'end':
      return endDebugBatch(context);
    case 'answers':
      return answersOf(context, args);
  }
}

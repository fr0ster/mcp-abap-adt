/**
 * the answers read: the map of the last ended batch, read by number (spec §6).
 * A number's handler, waiting at its first request, is resumed with its
 * parts when the number is first read and builds its answer; the numbers
 * asked in one call are processed in parallel, and the answer is kept. A
 * number of a batch whose the batch end failed answers that error. Nothing is
 * sent to SAP; served while a batch is open, so the previous phase's
 * answers stay readable while the next phase is recorded.
 */
import type { McpResult } from '../answer';
import { jsonOrText } from '../json';
import type { BatchAnswer, InstanceBatch } from './InstanceBatch';

/** A number the last executed batch has no answer for (or no batch ran here). */
export type NoAnswer = { number: number; error: 'no_answer'; message: string };

/** One entry of the answers' answer: the number's answer, or that it has none. */
export type AnswerEntry = BatchAnswer | NoAnswer;

export const NO_ANSWER_WORDS = 'no answer with that number';

/** `number` and `numbers` both given, or neither. */
export const ANSWERS_ASK_WORDS =
  'give exactly one of number (an integer of at least 1) or numbers (a list of at least one such integer)';

/** A number that is not an integer of at least 1. */
export const ANSWERS_NUMBER_WORDS =
  'a batch answer number is an integer of at least 1';

/**
 * What the answers read was asked, as its schema parses it: exactly one of
 * `number` and `numbers`, each an integer of at least 1.
 */
export type AnswersAsk = {
  readonly number?: number | undefined;
  readonly numbers?: readonly number[] | undefined;
};

const isNumber = (value: number): boolean =>
  Number.isInteger(value) && value >= 1;

/** The numbers asked, in the order asked; throws its words for an ask it refuses — before anything is read. */
function numbersAsked(ask: AnswersAsk): readonly number[] {
  const { number, numbers } = ask;
  if ((number === undefined) === (numbers === undefined)) {
    throw new Error(ANSWERS_ASK_WORDS);
  }
  const asked = number !== undefined ? [number] : (numbers ?? []);
  if (asked.length === 0) throw new Error(ANSWERS_ASK_WORDS);
  if (!asked.every(isNumber)) throw new Error(ANSWERS_NUMBER_WORDS);
  return asked;
}

/**
 * One entry per number asked, in the order asked — a number asked twice is
 * answered twice, by one run of its handler: its answer, or "no answer with
 * that number" when the last ended batch has none (or no batch has ended on
 * this instance). The ask is checked first: a refused ask throws its words
 * before any handler is resumed.
 */
export function readAnswers(
  owner: InstanceBatch,
  ask: AnswersAsk,
): Promise<AnswerEntry[]> {
  const asked = numbersAsked(ask);
  return Promise.all(
    asked.map(
      (number): Promise<AnswerEntry> | AnswerEntry =>
        owner.answer(number) ?? {
          number,
          error: 'no_answer',
          message: NO_ANSWER_WORDS,
        },
    ),
  );
}

/**
 * The answers' answer: its entries, as JSON. When any entry has a structured
 * answer, the structured answer holds every number too — a client may hand its
 * model that alone (measured) — an entry without one as the text says it.
 */
export function batchAnswersAnswer(entries: AnswerEntry[]): McpResult {
  const legacy = entries.map((entry) => {
    if (!('structuredContent' in entry)) return entry;
    const { structuredContent: _structured, ...rest } = entry;
    return rest;
  });
  const content: McpResult['content'] = [
    { type: 'text', text: JSON.stringify(legacy) },
  ];
  const structured = entries.map((entry) =>
    'structuredContent' in entry ? entry.structuredContent : undefined,
  );
  if (structured.every((answer) => answer === undefined)) {
    return { isError: false, content };
  }
  const [only] = structured;
  if (structured.length === 1 && only !== undefined) {
    return { isError: false, content, structuredContent: only };
  }
  return {
    isError: false,
    content,
    structuredContent: {
      answers: entries.map((entry, index) => {
        const answer = structured[index];
        return answer === undefined
          ? jsonOrText(JSON.stringify(entry))
          : { number: entry.number, structuredContent: answer };
      }),
    },
  };
}

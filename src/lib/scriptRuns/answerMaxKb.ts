/**
 * The threshold of a script's answer: its default, its rule and the words
 * every refusal of it uses — the owner's construction and the launchers'
 * `--script-answer-max-kb` alike. An answer whose result is larger than the
 * threshold is not handed to the model whole.
 */

/**
 * The threshold, in KiB, when the host gives none. Provisional until
 * measured; not the released value.
 */
export const DEFAULT_SCRIPT_ANSWER_MAX_KB = 64;

/** Whether `value` is a threshold: a whole number of at least 1. */
export function isAnswerMaxKb(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

/** The words that refuse a threshold named `name`: fixed, the value never repeated. */
export function answerMaxKbRefusal(name: string): string {
  return `Invalid ${name}: must be a whole number of KiB, at least 1`;
}

/**
 * What a script reads of a tool's answer: its data always in
 * `structuredContent.answer.data`, whether the tool made a structured answer,
 * answered JSON as text, or text alone; a failure and a structured answer
 * stay as they are.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CallAnswer } from '../../../embeddable/admission/admitAndExecute';
import { withAnswerData } from '../../../lib/scriptRuns/answerData';

const answered = (...texts: string[]): CallAnswer => ({
  content: texts.map((text) => ({ type: 'text' as const, text })),
});

const dataOf = (answer: CallAnswer) =>
  withAnswerData(answer).structuredContent?.answer;

describe('withAnswerData', () => {
  it('gives JSON text as its value, and keeps the text', () => {
    const answer = answered('{"rows":[{"A":"1"}]}');
    assert.deepEqual(withAnswerData(answer), {
      ...answer,
      structuredContent: {
        answer: { kind: 'unstructured', data: { rows: [{ A: '1' }] } },
      },
    });
  });

  it('gives plain text, and text that reads as a bare number, as data.text', () => {
    for (const text of ['A\tB\n1\t2', '42', '']) {
      assert.deepEqual(dataOf(answered(text)), {
        kind: 'unstructured',
        data: { text },
      });
    }
  });

  it("keeps a tool's own structured answer", () => {
    const answer: CallAnswer = {
      ...answered('one'),
      structuredContent: { answer: { kind: 'answer', data: { a: 1 } } },
    };
    assert.equal(withAnswerData(answer), answer);
  });

  it('keeps a failure as it is', () => {
    const answer: CallAnswer = { ...answered('{"error":"x"}'), isError: true };
    assert.equal(withAnswerData(answer), answer);
  });
});

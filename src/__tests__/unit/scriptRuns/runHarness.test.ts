/**
 * The stand's waits show a failure as a failure: a start that rejects
 * before a run appears rejects the wait with its own error, at once, and
 * is never left unhandled.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answerInRun, fakeRunner, untilOrSettled } from './runHarness';

describe('the stand waits', () => {
  it('untilOrSettled throws the rejection it waits beside', async () => {
    await assert.rejects(
      untilOrSettled(Promise.reject(new Error('refused here')), () => false),
      /refused here/,
    );
  });

  it('untilOrSettled answers the value when it settles first', async () => {
    assert.deepEqual(await untilOrSettled(Promise.resolve(7), () => false), {
      value: 7,
    });
  });

  it('answerInRun shows a start that rejects', async () => {
    await assert.rejects(
      answerInRun(
        () => Promise.reject(new Error('refused here')),
        fakeRunner([]),
        'Echo',
        {},
      ),
      /refused here/,
    );
  });
});

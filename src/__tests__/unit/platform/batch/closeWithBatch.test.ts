/**
 * The platform part of an instance's end with a batch open (spec §8; the
 * rest: `unit/batch/closeWithBatch.test.ts`): each scenario runs under plain
 * node (`plainNode.ts`: inside the node:test runner an unhandled rejection
 * fails the file instead), a child process of its own — nothing sent after
 * the drop, every recorded handler settled, no unhandled rejection.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { runPlainNode } from '../../../helpers/plainNode';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const SCENARIO = 'src/__tests__/unit/batch/scenarios/batchDrop.scenario.ts';
const DURING_END =
  'src/__tests__/unit/batch/scenarios/closeDuringEnd.scenario.ts';
const UNREAD = 'src/__tests__/unit/batch/scenarios/unreadNumbers.scenario.ts';

describe('the instance close with a batch open', () => {
  for (const how of ['close', 'dispose']) {
    it(
      format(
        'plain node, %s with a batch open: nothing sent, every recorded handler settled, no unhandled rejection',
        how,
      ),
      async () => {
        const report = await runPlainNode(SCENARIO, [how]);
        assert.deepStrictEqual(report, {
          callAnswers: [[], []],
          numbers: [1, 2],
          mode: 'off',
          holdsState: false,
          signalAborted: true,
          executes: 0,
          direct: [],
          settled: true,
          unhandled: [],
        });
      },
    );
  }
});

describe('the instance close while HandlerBatch end executes', () => {
  it('plain node: nothing more sent after the drop, no answers afterwards, no unhandled rejection', async () => {
    const report = await runPlainNode(DURING_END);
    assert.deepStrictEqual(report, {
      numbers: [1, 2],
      // The batch's one envelope, both parts, was on the wire at the drop;
      // nothing went after it.
      envelopes: [2],
      direct: [],
      modeAtDrop: 'off',
      mode: 'off',
      holdsState: false,
      // the batch end's end() after the drop re-installs nothing.
      answers: [null, null],
      settled: true,
      endSettled: true,
      unhandled: [],
    });
  });
});

describe('numbers never read (spec §6)', () => {
  for (const how of ['replace', 'close']) {
    it(
      format(
        'plain node, the map %s: a handler never read finished inside the batch end, its answer is let go with no unhandled rejection',
        how,
      ),
      async () => {
        const report = await runPlainNode(UNREAD, [how]);
        assert.deepStrictEqual(report, {
          numbers: [1, 2],
          summary: { recorded: 2, sent: 3, received: 3 },
          read: [[1, [{ type: 'text', text: 'a' }]]],
          // The batch's one envelope; the replacing batch was empty.
          envelopes: [3],
          settledBefore: true,
          settled: true,
          holdsState: false,
          unhandled: [],
        });
      },
    );
  }
});

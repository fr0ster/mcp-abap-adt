/**
 * The transport creates in a communication batch: `CreateTransport`,
 * `HandlerTransport` `create_request` / `create_task` and
 * `CreateTransportTask` type the created task
 * from the create's answer, and `HandlerCreate` with `object_type`
 * `TRANSPORT` is the same create. One envelope cannot hold a request built
 * from another's answer (`src/lib/batch/eligibility.ts`), so none of them is
 * an entry of `tools/batch-handlers.json`: each call is refused
 * `batch_not_recordable`, takes no number, and sends nothing — no connection
 * receives a request, no envelope is executed.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import { batchNotRecordableWords } from '../../../lib/auth/serverRefusal';
import { recordedForms } from '../../../lib/batch/eligibility';
import * as connectionFactory from '../../../lib/connectionFactory';
import { batchStand, beyondLogon, payloadOf } from '../../helpers/batchStand';

// lib/connectionFactory's names replaced on the module that defines them
// (mock.method; their callers read them at call time); the names not replaced stay real.
// Every case restores every mock after it: they are replaced before each.
beforeEach(() => {
  mock.method(connectionFactory, 'createAbapConnection', () => undefined);
});

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

const CALLS: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ['CreateTransport', { description: 'text' }],
  ['HandlerTransport', { action: 'create_request', description: 'text' }],
  [
    'HandlerTransport',
    {
      action: 'create_task',
      transport_number: 'XXXK900001',
      target_user: 'USER_A',
    },
  ],
  [
    'CreateTransportTask',
    { transport_number: 'XXXK900001', target_user: 'USER_A' },
  ],
];

afterEach(() => mock.restoreAll());

describe('the transport creates in a batch', () => {
  for (const [tool, args] of CALLS) {
    it(
      format('%s is refused batch_not_recordable; nothing is sent', tool),
      async () => {
        const s = await batchStand({
          tools: [...new Set(CALLS.map(([name]) => name))],
          part: () => ({ status: 200, statusText: 'OK' }),
        });
        s.begin();
        const answer = await s.call(tool, args);
        assert.equal(answer.isError, true);
        assert.deepStrictEqual(payloadOf(answer), {
          error: 'batch_not_recordable',
          message: batchNotRecordableWords(
            tool,
            recordedForms(tool, 'compact'),
          ),
        });
        assert.deepStrictEqual(s.owner.opened()?.recorded ?? [], []);
        assert.deepStrictEqual(
          s.built.map((b) => beyondLogon(b.calls.makeAdtRequest).length),
          s.built.map(() => 0),
        );
        assert.equal(s.executes.mock.callCount(), 0);
        await s.close();
      },
    );
  }
});

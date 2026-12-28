/**
 * Many CDS unit tests in a batch per step (the owner, 2026-12-28): the
 * creates in one batch, the locks of their classes in the next, the updates
 * under those handles in the next. Each step is one envelope of N parts, one
 * request per call, and each call answers by its number once the batch
 * ended. A CDS_UNIT_TEST create is its class's create request alone, so it is
 * an entry of `tools/batch-handlers.json` like every other create.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import * as connectionFactory from '../../../lib/connectionFactory';
import { resetSystemContextCache } from '../../../lib/systemContext';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import {
  batchStand,
  LOCK_HANDLE_OF_XML,
  LOCK_SUCCESS_XML,
  type Stand,
} from '../../helpers/batchStand';
import { holding } from '../../helpers/heldLocks';
import { setSystemContext } from '../../helpers/processSystemContext';

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

beforeEach(() => {
  mock.method(connectionFactory, 'createAbapConnection', () => undefined);
  setSystemContext({
    masterSystem: 'SYSTEM_PLACEHOLDER',
    responsible: 'USER_PLACEHOLDER',
  });
});
afterEach(() => {
  resetSystemContextCache();
  mock.restoreAll();
});

/** SAP: a lock answers its handle, any other request a plain 200. */
function sap(inner: InnerRequest): PartAnswer {
  if (inner.url.includes('_action=LOCK')) {
    return {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/vnd.sap.as+xml' },
      body: LOCK_SUCCESS_XML,
    };
  }
  return { status: 200, statusText: 'OK' };
}

const NAMES = ['ZCL_CDSUT_A', 'ZCL_CDSUT_B', 'ZCL_CDSUT_C'];
const NUMBERS = NAMES.map((_, index) => index + 1);

/** Every envelope sent: its parts as method and path. */
function envelopes(s: Stand) {
  return s.built.flatMap((b) =>
    b.envelopes.map((e) =>
      e.parts.map((p) => `${p.method} ${p.url.split('?')[0]}`),
    ),
  );
}

/** One batch of `call` per name: recorded, ended, answered by number. */
async function oneBatch(
  s: Stand,
  call: (name: string) => Record<string, unknown>,
) {
  await s.call('HandlerBatch', { action: 'begin' });
  for (const name of NAMES) {
    const recorded = await s.call('HandlerWrite', call(name));
    assert.notEqual(recorded.isError, true, JSON.stringify(recorded));
  }
  await s.end();
  const answers = await s.answers(NUMBERS);
  assert.deepStrictEqual(
    answers.map((a) => a.number),
    NUMBERS,
  );
  for (const a of answers) {
    assert.ok(!('error' in a), JSON.stringify(a));
    assert.notEqual(a.isError, true, JSON.stringify(a));
  }
}

describe('many CDS unit tests: one batch per step', () => {
  it('N creates of CDS_UNIT_TEST: one envelope of N class creates, each answered by its number', async () => {
    const s = await batchStand({
      tools: ['HandlerWrite'],
      part: sap,
    });
    await oneBatch(s, (name) => ({
      action: 'create',
      object_type: 'CDS_UNIT_TEST',
      object_name: name,
      package_name: 'ZPKG_A',
    }));
    assert.deepStrictEqual(envelopes(s), [
      NAMES.map(() => 'POST /sap/bc/adt/oo/classes'),
    ]);
    await s.close();
  });

  it('N locks of their classes: one envelope of N locks, each answered by its number', async () => {
    const s = await batchStand({
      tools: ['HandlerWrite'],
      part: sap,
    });
    await oneBatch(s, (name) => ({
      action: 'lock',
      object_type: 'CLASS',
      object_name: name,
    }));
    assert.deepStrictEqual(envelopes(s), [
      NAMES.map((name) => `POST /sap/bc/adt/oo/classes/${name.toLowerCase()}`),
    ]);
    await s.close();
  });

  it('N updates of CDS_UNIT_TEST under their handles: one envelope of N test-include writes, each answered by its number', async () => {
    const s = await batchStand({
      heldLocks: holding(LOCK_HANDLE_OF_XML),
      tools: ['HandlerWrite'],
      part: sap,
    });
    await oneBatch(s, (name) => ({
      action: 'update',
      object_type: 'CDS_UNIT_TEST',
      object_name: name,
      test_class_source: 'CLASS ltc DEFINITION FOR TESTING. ENDCLASS.',
      lock_handle: LOCK_HANDLE_OF_XML,
    }));
    assert.deepStrictEqual(envelopes(s), [
      NAMES.map(
        (name) =>
          `PUT /sap/bc/adt/oo/classes/${name.toLowerCase()}/includes/testclasses`,
      ),
    ]);
    await s.close();
  });
});

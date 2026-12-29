/**
 * The wire's `call` message carries the session the call runs on: a whole
 * number, at least 0, read the same on both ends.
 *
 * Runs on every platform.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readChildMessage, readParentMessage } from '../runner/wire';

const call = (session: unknown): unknown => ({
  type: 'call',
  id: 1,
  name: 'T',
  args: {},
  session,
  log: [],
});

describe('the wire reads the session of a call', () => {
  it('a whole number of at least 0 is read as it is', () => {
    for (const session of [0, 3]) {
      assert.deepEqual(readChildMessage(call(session)), call(session));
    }
  });

  it('anything else is malformed', () => {
    for (const session of [
      -1,
      1.5,
      Number.NaN,
      2 ** 60,
      '1',
      null,
      true,
      [],
      {},
      undefined,
    ]) {
      assert.equal(readChildMessage(call(session)), undefined, String(session));
    }
  });

  it('a call without a session is malformed', () => {
    assert.equal(
      readChildMessage({ type: 'call', id: 1, name: 'T', args: {}, log: [] }),
      undefined,
    );
  });
});

describe('the wire reads whether a start writes', () => {
  const start = (writes: unknown): unknown => ({
    type: 'start',
    script: 'return 1;',
    parallelCalls: 1,
    writes,
  });

  it('true and false are read as they are', () => {
    for (const writes of [true, false]) {
      assert.deepEqual(readParentMessage(start(writes)), start(writes));
    }
  });

  it('anything but a boolean is malformed', () => {
    for (const writes of ['true', 1, null, {}]) {
      assert.equal(readParentMessage(start(writes)), undefined, String(writes));
    }
  });
});

describe('the wire reads the capability map of a start', () => {
  const start = (capabilities: unknown): unknown => ({
    type: 'start',
    script: 'return 1;',
    parallelCalls: 1,
    capabilities,
  });

  it('a JSON object is read as it is', () => {
    const map = { 'oo/classrun': { state: 'not-served' } };
    assert.deepEqual(readParentMessage(start(map)), start(map));
  });

  it('anything but a JSON object is malformed', () => {
    for (const capabilities of ['{}', 1, null, []]) {
      assert.equal(
        readParentMessage(start(capabilities)),
        undefined,
        String(capabilities),
      );
    }
  });
});

describe('the wire reads the temporary objects of a start', () => {
  const start = (temporaryObjects: unknown): unknown => ({
    type: 'start',
    script: 'return 1;',
    parallelCalls: 1,
    temporaryObjects,
  });

  it('allowed, package and prefix are read as they are', () => {
    const status = { allowed: true, package: '$TMP', prefix: 'ZCL_TMP_' };
    assert.deepEqual(readParentMessage(start(status)), start(status));
  });

  it('none allowed is read with why: ABAP Cloud, or no permission', () => {
    for (const refused of ['abap-cloud', 'no-permission']) {
      const status = { allowed: false, package: '', prefix: '', refused };
      assert.deepEqual(readParentMessage(start(status)), start(status));
    }
  });

  it('a missing field, a mistyped one or one more is malformed', () => {
    for (const status of [
      { allowed: true, package: '$TMP' },
      { allowed: 'yes', package: '$TMP', prefix: 'ZCL_TMP_' },
      { allowed: true, package: '$TMP', prefix: 'ZCL_TMP_', more: 1 },
      // A reason only where none is allowed, and only one of the two.
      {
        allowed: true,
        package: '$TMP',
        prefix: 'ZCL_TMP_',
        refused: 'abap-cloud',
      },
      { allowed: false, package: '', prefix: '', refused: 'later' },
      true,
    ]) {
      assert.equal(readParentMessage(start(status)), undefined);
    }
  });
});

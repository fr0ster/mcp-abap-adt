/**
 * The wire's `call` message carries the session the call runs on: a whole
 * number, at least 0, read the same on both ends.
 *
 * Runs on every platform.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readChildMessage } from '../runner/wire';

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

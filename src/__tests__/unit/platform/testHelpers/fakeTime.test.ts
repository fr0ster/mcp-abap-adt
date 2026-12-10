/**
 * The platform part of the fake-time helper's cases (`helpers/fakeTime.ts`,
 * spec §3.7, §3.8; the rest: `unit/testHelpers/fakeTime.test.ts`): a
 * scenario in a plain node process of its own, killed when the case is
 * cancelled.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';
import { promisify } from 'node:util';
import { reset } from '../../../helpers/fakeTime';
import { REAL_TURN_UNHANDLED } from '../../testHelpers/scenarios/realTurnUnhandled.scenario';

afterEach(() => reset());

describe('realTurn', () => {
  it('realTurn lets a rejection without a handler reach unhandledRejection before it resolves', async (t) => {
    // In a plain node process: node:test's own handler would fail this
    // case on the rejection the scenario leaves unhandled. Asynchronous,
    // and killed when the case is cancelled (its signal).
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [REAL_TURN_UNHANDLED],
      { encoding: 'utf8', env, signal: t.signal, killSignal: 'SIGKILL' },
    );
    const lines = stdout.trim().split('\n');
    assert.deepEqual(JSON.parse(lines[lines.length - 1] ?? ''), {
      seenBeforeResolve: ['left unhandled'],
    });
  });
});

/**
 * The hard-mode launcher's readiness on a stand-in process — no real one —
 * whose events the test fires in the order it chooses (plan C2 Step 4b): the
 * helper's answer must not depend on the platform's order of `exit` and
 * `close`. On fake children, real processes this test's platform part
 * starts: `unit/platform/coverage/hardModeLauncher.test.ts`.
 */

import assert from 'node:assert/strict';
import { ChildProcess } from 'node:child_process';
import { PassThrough, Writable } from 'node:stream';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { assertRejects } from '../../helpers/assertions';
import {
  childOf,
  stdioReady,
} from '../../integration/helpers/testers/hardMode';

/** Lets the event loop run once, so a settled promise has run its reactions. */
const turn = (): Promise<void> => new Promise((r) => setImmediate(r));

/**
 * A stand-in process — no real one — whose events the test fires in the
 * order it chooses: the helper's answer must not depend on the platform's
 * order of `exit` and `close`.
 */
function standIn(stdin: Writable): ChildProcess {
  const process = new ChildProcess();
  process.stdin = stdin;
  process.stdout = new PassThrough();
  process.stderr = new PassThrough();
  return process;
}

/** The stand-in ends with `code`, firing its events in `order`. */
function endStandIn(
  process: ChildProcess,
  code: number,
  order: ReadonlyArray<'exit' | 'close'>,
): void {
  for (const event of order) {
    if (event === 'exit') {
      Object.defineProperty(process, 'exitCode', { value: code });
    }
    process.emit(event, code, null);
  }
}

describe('stdio readiness, whatever the order of the child’s events', () => {
  for (const [_name, order] of [
    ['exit, then close', ['exit', 'close']],
    ['close, then exit', ['close', 'exit']],
  ] satisfies ReadonlyArray<[string, ReadonlyArray<'exit' | 'close'>]>) {
    it(format('%s: the exit status', _name), async () => {
      const process = standIn(new PassThrough());
      const child = childOf(process);
      const readiness = stdioReady(child);
      const rejected = assertRejects(
        readiness,
        'the child exited (4) before it was stopped:\nno answer',
      );
      process.stderr?.emit('data', 'no answer\n');
      await turn();
      endStandIn(process, 4, order);
      await rejected;
    });
  }

  it('a child that refuses the write: the exit status, none of the system’s words', async () => {
    const process = standIn(
      new Writable({
        write(_chunk, _encoding, done) {
          done(new Error('EPIPE words of the system'));
        },
      }),
    );
    const child = childOf(process);
    let settled: unknown;
    const readiness = stdioReady(child).catch((error: unknown) => {
      settled = error;
    });
    await turn();
    await turn();
    // The write failed, and the child has not closed yet: still waiting.
    assert.equal(settled, undefined);
    process.stderr?.emit('data', 'went away\n');
    endStandIn(process, 5, ['exit', 'close']);
    await readiness;
    assert.ok(
      String(settled).includes(
        'the child exited (5) before it was stopped:\nwent away',
      ),
    );
    assert.ok(!String(settled).includes('EPIPE'));
  });
});

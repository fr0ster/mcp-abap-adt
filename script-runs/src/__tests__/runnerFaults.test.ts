/**
 * A runner fault's cause (#478): each place the runner fails outside the
 * script maps what it caught to one cause, read from real values — a
 * WebAssembly `RuntimeError`, a host `RangeError`, a real worker's
 * out-of-memory end, uncaught error and exit —; each cause has its own
 * fixed words; and the wire's `failed` message admits the cause exactly as
 * it states it.
 *
 * Runs on every platform; the worker cases start real `worker_threads`
 * workers of a few lines each.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Worker } from 'node:worker_threads';
import {
  guestFault,
  workerErrorFault,
  workerExitFault,
} from '../runner/faults';
import {
  QUICKJS_ABORTED,
  RUNNER_FAULT,
  RUNNER_FAULT_CAUSES,
  RUNNER_FAULT_WORDS,
  readChildMessage,
  THREADS_MESSAGE_UNREAD,
  WORKER_EXITED,
  WORKER_FAILED,
  WORKER_OUT_OF_MEMORY,
} from '../runner/wire';

/** Node's global `WebAssembly`: the package's `lib` (es2022) does not declare it. */
declare const WebAssembly: {
  readonly RuntimeError: new (message?: string) => Error;
};

/** A worker of `source` (eval), and its first `error` or its `exit`. */
function workerEnd(
  source: string,
  resourceLimits?: { maxOldGenerationSizeMb: number },
): Promise<{ error: Error } | { exitCode: number }> {
  const worker = new Worker(source, {
    eval: true,
    ...(resourceLimits !== undefined ? { resourceLimits } : {}),
  });
  return new Promise((resolve) => {
    worker.once('error', (error: Error) => resolve({ error }));
    worker.once('exit', (exitCode: number) => resolve({ exitCode }));
  });
}

describe('a runner fault', () => {
  it('a WebAssembly RuntimeError around QuickJS is quickjs-abort, with what the abort said', () => {
    const thrown = new WebAssembly.RuntimeError('Aborted(the abort)');
    assert.deepEqual(guestFault(thrown, 'the abort'), {
      cause: 'quickjs-abort',
      abort: 'the abort',
    });
    assert.deepEqual(guestFault(thrown, undefined), { cause: 'quickjs-abort' });
  });

  it("any other throw around QuickJS is the host's, named by its class", () => {
    assert.deepEqual(guestFault(new RangeError('deep'), 'an earlier abort'), {
      cause: 'guest-host-exception',
      error_class: 'RangeError',
    });
    assert.deepEqual(guestFault('words', undefined), {
      cause: 'guest-host-exception',
      error_class: 'string',
    });
  });

  it('a worker Node ends out of memory is worker-out-of-memory', async () => {
    const end = await workerEnd(
      'const kept = []; for (;;) kept.push(new Array(100000).fill(1));',
      { maxOldGenerationSizeMb: 16 },
    );
    assert.ok('error' in end, JSON.stringify(end));
    assert.deepEqual(workerErrorFault(end.error), {
      cause: 'worker-out-of-memory',
      error_class: 'Error',
    });
  });

  it('another uncaught error of a worker is worker-error, named by its class', async () => {
    const end = await workerEnd("throw new TypeError('the worker failed');");
    assert.ok('error' in end, JSON.stringify(end));
    assert.deepEqual(workerErrorFault(end.error), {
      cause: 'worker-error',
      error_class: 'TypeError',
    });
  });

  it('a worker that exits is worker-exit, with its exit code', async () => {
    const end = await workerEnd('process.exit(3);');
    assert.ok('exitCode' in end, JSON.stringify(end));
    assert.deepEqual(workerExitFault(end.exitCode), {
      cause: 'worker-exit',
      exit_code: 3,
    });
  });

  it('each cause has its own fixed words', () => {
    assert.deepEqual(RUNNER_FAULT_WORDS, {
      'guest-host-exception': RUNNER_FAULT,
      'quickjs-abort': QUICKJS_ABORTED,
      'worker-out-of-memory': WORKER_OUT_OF_MEMORY,
      'worker-error': WORKER_FAILED,
      'worker-exit': WORKER_EXITED,
      ipc: THREADS_MESSAGE_UNREAD,
    });
    const words = RUNNER_FAULT_CAUSES.map((cause) => RUNNER_FAULT_WORDS[cause]);
    assert.equal(new Set(words).size, RUNNER_FAULT_CAUSES.length);
  });
});

describe("the wire's failed message and its fault", () => {
  const failed = (fault: unknown) => ({
    type: 'failed',
    error: { message: QUICKJS_ABORTED },
    log: ['a line'],
    fault,
  });

  it('admits every cause, with its exit code, class and abort text', () => {
    for (const cause of RUNNER_FAULT_CAUSES) {
      assert.deepEqual(readChildMessage(failed({ cause })), failed({ cause }));
    }
    const full = {
      cause: 'worker-exit',
      exit_code: 3,
      error_class: 'Error',
      abort: 'the abort',
    };
    assert.deepEqual(readChildMessage(failed(full)), failed(full));
  });

  it('a failed message without a fault reads as before, without the key', () => {
    const read = readChildMessage({
      type: 'failed',
      error: { message: 'boom', stack: 'at f' },
      log: [],
    });
    assert.deepEqual(read, {
      type: 'failed',
      error: { message: 'boom', stack: 'at f' },
      log: [],
    });
    assert.equal(read !== undefined && 'fault' in read, false);
  });

  it('refuses a fault that is not one the wire states', () => {
    const refused: unknown[] = [
      null,
      'quickjs-abort',
      [],
      {},
      { cause: 'out-of-memory' },
      { cause: 'worker-exit', exit_code: 1.5 },
      { cause: 'worker-exit', exit_code: '1' },
      { cause: 'worker-error', error_class: 1 },
      { cause: 'quickjs-abort', abort: null },
      { cause: 'ipc', words: 'more' },
    ];
    for (const fault of refused) {
      assert.equal(
        readChildMessage(failed(fault)),
        undefined,
        JSON.stringify(fault),
      );
    }
  });

  it('refuses a fault on a message other than failed', () => {
    assert.equal(
      readChildMessage({ type: 'done', log: [], fault: { cause: 'ipc' } }),
      undefined,
    );
  });
});

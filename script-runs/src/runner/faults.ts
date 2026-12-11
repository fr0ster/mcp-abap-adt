/**
 * A runner fault's cause (#478): what each place the runner fails outside
 * the script knows of why, for the server's log. The caller reads only the
 * cause's fixed words (`RUNNER_FAULT_WORDS`); nothing here is the script's.
 */

import type { RunnerFault } from './wire';

/**
 * Node's global `WebAssembly`, as far as it is read here: the package's
 * `lib` (es2022) does not declare it.
 */
declare const WebAssembly: {
  readonly RuntimeError: abstract new (...args: never[]) => Error;
};

/** The class of a thrown value: an `Error`'s `name`, else its `typeof`. */
function classOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.name : typeof thrown;
}

/**
 * What the worker caught around QuickJS: a WebAssembly trap or abort is
 * QuickJS's; any other throw is the host's.
 */
export function guestFault(thrown: unknown): RunnerFault {
  if (thrown instanceof WebAssembly.RuntimeError) {
    return { cause: 'quickjs-abort' };
  }
  return { cause: 'guest-host-exception', error_class: classOf(thrown) };
}

/** A message the runner could not write or post (its JSON text, the IPC channel). */
export function ipcFault(thrown: unknown): RunnerFault {
  return { cause: 'ipc', error_class: classOf(thrown) };
}

/** The worker's `error`: Node's out-of-memory end, or another uncaught error. */
export function workerErrorFault(error: Error): RunnerFault {
  const outOfMemory =
    'code' in error && error.code === 'ERR_WORKER_OUT_OF_MEMORY';
  return {
    cause: outOfMemory ? 'worker-out-of-memory' : 'worker-error',
    error_class: error.name,
  };
}

/** The worker could not be created (under `--permission` without `--allow-worker`, say). */
export function workerStartFault(thrown: unknown): RunnerFault {
  return { cause: 'worker-error', error_class: classOf(thrown) };
}

/** The worker's `exit` before the run's end. */
export function workerExitFault(exitCode: number): RunnerFault {
  return { cause: 'worker-exit', exit_code: exitCode };
}

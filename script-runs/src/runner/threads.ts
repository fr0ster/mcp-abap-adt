/**
 * The runner's two threads (spec §3.3): the main thread keeps the IPC with
 * the server and validates its messages; the guest runs in the runner's one
 * worker, whose native stack outlasts the guest's own limit. Between them
 * travel only these messages, every value as JSON text written without
 * recursion (`jsonText`), so a deep value crosses where structured cloning
 * would overflow.
 */

import type { RunnerFault } from './wire';

/**
 * The worker's native stack, in MB. The guest's own stack limit is
 * QuickJS's default (1 MiB); the runner sets none. Measured on Linux x64
 * (Node 26) under that limit: the most native-hungry guest work measured — a
 * `JSON.stringify` of a 200,000-deep array, which QuickJS recurses in C —
 * overflows the native stack at 12 MB and reaches the guest limit from
 * 14 MB; every other pattern measured (plain, getter, toString, apply,
 * Proxy, sort-callback, eval recursion, a deep `JSON.parse`) from 8 MB.
 * 64 MB keeps more than four times that margin. Node's default worker
 * stack (4 MB) does not: there a `JSON.stringify` of an object about
 * 20,000 levels deep overflows the native stack before the guest limit,
 * and the run ends in the runner's fault instead of the script's
 * catchable error (measured 2026-12-10). Node gives a worker this
 * stack as its thread's stack on every platform (`resourceLimits.stackSizeMb`);
 * the CI check on macOS and Windows is the launch's (Task 3/8).
 */
export const GUEST_NATIVE_STACK_MB = 64;

/** Main thread → worker. */
export type MainToGuest =
  | {
      readonly kind: 'start';
      readonly script: string;
      /** The program's global `args`, as JSON text (`{}` when the start gave none). */
      readonly argsText: string;
      /** The server's pid, recorded by the main thread at its start. */
      readonly recordedPpid: number;
    }
  | {
      readonly kind: 'answer';
      readonly id: number;
      readonly resultText: string;
    };

/** Worker → main thread. */
export type GuestToMain =
  | { readonly kind: 'ready' }
  /** A `call` or the run's end (`done` / `failed`), as JSON text. */
  | { readonly kind: 'call' | 'end'; readonly text: string }
  /**
   * A fault of the runner in the worker: fixed words, the lines not yet
   * sent, and its cause when it is one of `RunnerFault`'s.
   */
  | {
      readonly kind: 'fault';
      readonly words: string;
      readonly log: string[];
      readonly fault?: RunnerFault;
    }
  /** The interrupt handler found the server gone. */
  | { readonly kind: 'parent-gone' };

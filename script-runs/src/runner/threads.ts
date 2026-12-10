/**
 * The runner's two threads (spec §3.3): the main thread keeps the IPC with
 * the server and validates its messages; the guest runs in the runner's one
 * worker, on Node's default worker stack (the runner sets no limit of its
 * own). Between them travel only these messages, every value as JSON text
 * written without recursion (`jsonText`), so a deep value crosses where
 * structured cloning would overflow.
 */

import type { RunnerFault } from './wire';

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

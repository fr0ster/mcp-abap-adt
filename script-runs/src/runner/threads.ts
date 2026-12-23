/**
 * The runner's two threads (spec §3.3): the main thread keeps the IPC with
 * the server and validates its messages; the guest runs in the runner's one
 * worker. Between them travel only these messages, every value as JSON text
 * written without recursion (`jsonText`), so a deep value crosses where
 * structured cloning would overflow.
 */

import type { RunnerFault } from './wire';

/**
 * QuickJS's own stack guard, in bytes: what the engine (quickjs-wasi)
 * requires, not a limit of the runner's. It is the binary's maximum
 * (`MAX_STACK_SIZE`): the binary has a 1 MiB linker-defined stack, half of
 * it reserved for native frames and stack-overflow handling. Without it a
 * deep recursion runs past that stack and crashes the WebAssembly instance
 * instead of throwing the guest's catchable `RangeError`.
 */
export const QUICKJS_STACK_BYTES = 524_288;

/**
 * The worker's native stack, in MB: the least the engine needs of its
 * host, not a limit of the runner's. QuickJS recurses in native frames on
 * this stack for some work (`JSON.stringify`, `JSON.parse`); Node's default
 * worker stack (4 MB) is the real limit there — on it, a `JSON.stringify`
 * of an array 20,000 levels deep overflows the host before QuickJS's own
 * guard, and the run ends in the runner's fault instead of the script's
 * catchable `RangeError` (measured on quickjs-wasi 3.7.1, Node 26,
 * 2026-12-10). On 64 MB the guard is reached first, 200,000 levels deep
 * included. Node gives a worker this stack as its thread's stack on every
 * platform (`resourceLimits.stackSizeMb`).
 */
export const GUEST_NATIVE_STACK_MB = 64;

/** Main thread → worker. */
export type MainToGuest =
  | {
      readonly kind: 'start';
      readonly script: string;
      /** The program's global `args`, as JSON text (`{}` when the start gave none). */
      readonly argsText: string;
      /** How many calls the pump keeps in flight at once (the start's). */
      readonly parallelCalls: number;
      /** The server's pid, recorded by the main thread at its start. */
      readonly recordedPpid: number;
      /** What `mcp.rfc` tells, as JSON text. */
      readonly rfcText: string;
      /** What `mcp.temporaryObjects` tells, as JSON text. */
      readonly temporaryText: string;
      /** What `mcp.writes` tells. */
      readonly writes: boolean;
      /** What `mcp.capabilities()` answers, as JSON text. */
      readonly capabilitiesText: string;
    }
  | {
      /** A tool call's answer (`answer`) or an `rfc` call's (`rfc-answer`), as JSON text. */
      readonly kind: 'answer' | 'rfc-answer';
      readonly id: number;
      readonly resultText: string;
    };

/** Worker → main thread. */
export type GuestToMain =
  | { readonly kind: 'ready' }
  /** A `call`, an `rfc` call or the run's end (`done` / `failed`), as JSON text. */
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

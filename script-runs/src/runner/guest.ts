/**
 * The runner's one worker (spec §3.3): QuickJS and the job pump run here,
 * on Node's default worker stack, under QuickJS's own stack limit — the
 * runner sets neither. A recursion too deep is the guest's catchable
 * `RangeError: Maximum call stack size exceeded`; work QuickJS recurses in
 * C (a `JSON.stringify` or `JSON.parse` tens of thousands of levels deep)
 * can exhaust the worker's native stack first, which ends the run in the
 * runner's fault, its cause `guest-host-exception` (`RangeError`).
 *
 * The main thread validates the server's messages and keeps one call in
 * flight; this worker takes `start` and `answer`, and posts `call`, the
 * end, a fault of its own, or — from the interrupt handler, whose one
 * purpose is the parent check — that the server is gone.
 */

import { parentPort } from 'node:worker_threads';
import variant from '@jitl/quickjs-ng-wasmfile-release-sync';
import {
  type CustomizeVariantOptions,
  newQuickJSWASMModuleFromVariant,
  newVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { guestFault } from './faults';
import { jsonText } from './json';
import { parentGone } from './parentCheck';
import { ScriptPump } from './pump';
import type { GuestToMain, MainToGuest } from './threads';
import {
  QUICKJS_NOT_STARTED,
  RUNNER_FAULT_WORDS,
  type RunnerFault,
} from './wire';

const port = parentPort;

/** What QuickJS's last abort said (Emscripten's `onAbort`), for the fault's cause. */
let abortText: string | undefined;

/**
 * The module's Emscripten options: `onAbort`, which Emscripten calls with
 * the abort's text before it throws its `WebAssembly.RuntimeError` (the
 * loader options' type does not list it; the loader passes every option on).
 */
const emscriptenModule: NonNullable<
  CustomizeVariantOptions['emscriptenModule']
> & { onAbort(what: unknown): void } = {
  onAbort: (what) => {
    abortText = typeof what === 'string' ? what : undefined;
  },
};

function post(message: GuestToMain): void {
  port?.postMessage(message);
}

class Guest {
  private pump: ScriptPump | undefined;
  private over = false;
  private parentReported = false;

  constructor(private readonly module: QuickJSWASMModule) {}

  receive(message: MainToGuest): void {
    if (this.over) return;
    try {
      if (message.kind === 'start') {
        this.start(message.script, message.argsText, message.recordedPpid);
      } else if (!this.pump?.answer(message.id, message.resultText)) {
        this.fault({ cause: 'ipc' });
      }
    } catch (thrown) {
      // A host exception may have left QuickJS half-unwound: it is not
      // freed (its leak assertion would abort); the process exit frees it.
      this.fault(guestFault(thrown, abortText));
    }
  }

  private start(script: string, argsText: string, recordedPpid: number): void {
    const runtime = this.module.newRuntime();
    runtime.setInterruptHandler(() => {
      if (!parentGone(recordedPpid)) return false;
      if (!this.parentReported) {
        this.parentReported = true;
        post({ kind: 'parent-gone' });
      }
      return true;
    });
    const context = runtime.newContext();
    this.pump = new ScriptPump(runtime, context, {
      sendCall: (message) => post({ kind: 'call', text: jsonText(message) }),
      end: (message) => {
        this.over = true;
        post({ kind: 'end', text: jsonText(message) });
      },
    });
    this.pump.start(script, argsText);
  }

  private fault(fault: RunnerFault): void {
    if (this.over) return;
    this.over = true;
    post({
      kind: 'fault',
      words: RUNNER_FAULT_WORDS[fault.cause],
      log: this.pump?.pendingLog() ?? [],
      fault,
    });
  }
}

async function main(): Promise<void> {
  let module: QuickJSWASMModule;
  try {
    module = await newQuickJSWASMModuleFromVariant(
      newVariant(variant, { emscriptenModule }),
    );
  } catch {
    post({ kind: 'fault', words: QUICKJS_NOT_STARTED, log: [] });
    return;
  }
  const guest = new Guest(module);
  port?.on('message', (message: MainToGuest) => guest.receive(message));
  post({ kind: 'ready' });
}

void main();

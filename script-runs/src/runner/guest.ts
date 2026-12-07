/**
 * The runner's one worker (spec §3.3): QuickJS and the job pump run here,
 * on a native stack large enough that the guest's own stack limit is
 * reached first, so a recursion too deep is the guest's catchable
 * `InternalError: stack overflow`.
 *
 * The main thread validates the server's messages and keeps one call in
 * flight; this worker takes `start` and `answer`, and posts `call`, the
 * end, a fault of its own, or — from the interrupt handler, whose one
 * purpose is the parent check — that the server is gone.
 */

import { parentPort } from 'node:worker_threads';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { jsonText } from './json';
import { parentGone } from './parentCheck';
import { ScriptPump } from './pump';
import {
  GUEST_STACK_BYTES,
  type GuestToMain,
  type MainToGuest,
} from './threads';
import { QUICKJS_NOT_STARTED, RUNNER_FAULT } from './wire';

const port = parentPort;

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
        this.fault(RUNNER_FAULT);
      }
    } catch {
      // A host exception may have left QuickJS half-unwound: it is not
      // freed (its leak assertion would abort); the process exit frees it.
      this.fault(RUNNER_FAULT);
    }
  }

  private start(script: string, argsText: string, recordedPpid: number): void {
    const runtime = this.module.newRuntime();
    runtime.setMaxStackSize(GUEST_STACK_BYTES);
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

  private fault(words: string): void {
    if (this.over) return;
    this.over = true;
    post({ kind: 'fault', words, log: this.pump?.pendingLog() ?? [] });
  }
}

async function main(): Promise<void> {
  let module: QuickJSWASMModule;
  try {
    module = await newQuickJSWASMModuleFromVariant(variant);
  } catch {
    post({ kind: 'fault', words: QUICKJS_NOT_STARTED, log: [] });
    return;
  }
  const guest = new Guest(module);
  port?.on('message', (message: MainToGuest) => guest.receive(message));
  post({ kind: 'ready' });
}

void main();

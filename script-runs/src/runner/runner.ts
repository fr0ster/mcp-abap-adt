/**
 * The script runner: the child process a script run forks (spec §3).
 *
 * It loads QuickJS, says `ready`, takes one `start { script }`, and runs the
 * script with the job pump; its only ways out are `mcp.call` — a `call`
 * message, answered by the parent — and `console.log`, whose lines travel
 * with the next call and the end. It ends with `done` or `failed` and exits.
 *
 * Every message from the parent is read as data from outside the type
 * system; a malformed or unexpected one, or a fault of the runner itself,
 * sends `failed` with fixed words and exits.
 *
 * The parent's death ends the child in whichever state it is in: waiting,
 * through the IPC channel's `disconnect`; computing in QuickJS, through the
 * interrupt handler, whose one purpose is the parent check. No timer.
 */

import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { parentGone } from './parentCheck';
import { ScriptPump } from './pump';
import {
  type ChildToParent,
  MALFORMED_MESSAGE,
  QUICKJS_NOT_STARTED,
  RUNNER_FAULT,
  readParentMessage,
} from './wire';

/** The parent this runner was forked by, as recorded at start. */
const recordedPpid = process.ppid;

/** Sends `message`; `then` runs once it is handed over or cannot be. */
function send(message: ChildToParent, then?: () => void): void {
  const done = then ?? (() => undefined);
  if (process.send === undefined || !process.connected) {
    done();
    return;
  }
  try {
    process.send(message, undefined, {}, () => done());
  } catch {
    done();
  }
}

/** Sends the last message and exits with `code` once it is handed over. */
function finish(message: ChildToParent, code: number): void {
  send(message, () => process.exit(code));
}

/** One run's lifetime in this process. */
class Runner {
  private pump: ScriptPump | undefined;
  private over = false;

  constructor(private readonly module: QuickJSWASMModule) {}

  receive(raw: unknown): void {
    if (this.over) return;
    try {
      const message = readParentMessage(raw);
      if (message === undefined) {
        this.fault(MALFORMED_MESSAGE);
      } else if (message.type === 'start') {
        if (this.pump !== undefined) this.fault(MALFORMED_MESSAGE);
        else this.start(message.script);
      } else if (
        this.pump === undefined ||
        !this.pump.answer(message.id, message.result)
      ) {
        this.fault(MALFORMED_MESSAGE);
      }
    } catch {
      this.fault(RUNNER_FAULT);
    }
  }

  private start(script: string): void {
    const runtime = this.module.newRuntime();
    runtime.setInterruptHandler(() => {
      if (parentGone(recordedPpid)) process.exit(0);
      return false;
    });
    const context = runtime.newContext();
    this.pump = new ScriptPump(runtime, context, {
      sendCall: (message) => send(message),
      end: (message) => {
        this.over = true;
        finish(message, 0);
      },
    });
    this.pump.start(script);
  }

  /** Ends the run `failed` with fixed `words`, the lines logged so far kept. */
  private fault(words: string): void {
    if (this.over) return;
    this.over = true;
    const log = this.pump?.pendingLog() ?? [];
    try {
      this.pump?.dispose();
    } catch {
      // A run faulted half-way may hold handles already gone; the exit frees the rest.
    }
    finish({ type: 'failed', error: { message: words }, log }, 1);
  }
}

async function main(): Promise<void> {
  process.on('disconnect', () => process.exit(0));
  let module: QuickJSWASMModule;
  try {
    module = await newQuickJSWASMModuleFromVariant(variant);
  } catch {
    finish(
      { type: 'failed', error: { message: QUICKJS_NOT_STARTED }, log: [] },
      1,
    );
    return;
  }
  const runner = new Runner(module);
  process.on('message', (raw: unknown) => runner.receive(raw));
  send({ type: 'ready' });
}

void main();

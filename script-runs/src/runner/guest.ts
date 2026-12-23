/**
 * The runner's one worker (spec §3.3): QuickJS (quickjs-wasi) and the job
 * pump run here. The engine needs two things of its host, neither a limit
 * of the runner's (`threads.ts`): this worker's native stack
 * (`GUEST_NATIVE_STACK_MB`) and its own stack guard set to the binary's
 * maximum (`QUICKJS_STACK_BYTES`). With both, a recursion too deep is the
 * guest's catchable `RangeError: Maximum call stack size exceeded`.
 *
 * The main thread validates the server's messages and tracks the calls in
 * flight; this worker takes `start` and `answer`, and posts `call`, the
 * end, a fault of its own, or — from the interrupt handler, whose one
 * purpose is the parent check — that the server is gone.
 *
 * quickjs-wasi is an ES module and this runner CommonJS: the worker loads
 * it with `import()` and reads its `quickjs.wasm` by the path Node resolves
 * for it; the launch grants both (`launch.ts`).
 */

import { readFileSync } from 'node:fs';
import { parentPort } from 'node:worker_threads';
import type { QuickJS } from 'quickjs-wasi' with {
  'resolution-mode': 'import',
};
import { guestFault, ipcFault } from './faults';
import { jsonText } from './json';
import { parentGone } from './parentCheck';
import { ScriptPump } from './pump';
import type { Engine } from './realm';
import {
  type GuestToMain,
  type MainToGuest,
  QUICKJS_STACK_BYTES,
} from './threads';
import {
  QUICKJS_NOT_STARTED,
  RUNNER_FAULT_WORDS,
  type RunnerFault,
} from './wire';

const port = parentPort;

function post(message: GuestToMain): void {
  port?.postMessage(message);
}

class Guest {
  private pump: ScriptPump | undefined;
  private over = false;
  private parentReported = false;
  /** The server's pid, recorded by the main thread at its start. */
  private recordedPpid: number | undefined;

  constructor(
    private readonly vm: QuickJS,
    private readonly engine: Engine,
  ) {}

  receive(message: MainToGuest): void {
    if (this.over) return;
    try {
      if (message.kind === 'start') {
        this.start(
          message.script,
          message.argsText,
          message.parallelCalls,
          message.recordedPpid,
          message.rfcText,
          message.temporaryText,
          message.writes,
          message.capabilitiesText,
        );
      } else if (
        !this.pump?.answer(
          message.id,
          message.resultText,
          message.kind === 'rfc-answer' ? 'rfc' : 'call',
        )
      ) {
        this.fault({ cause: 'ipc' });
      }
    } catch (thrown) {
      // A host exception may have left QuickJS half-unwound: it is not
      // disposed; the process exit frees it.
      this.fault(guestFault(thrown));
    }
  }

  /**
   * The VM's interrupt handler, whose one purpose is the parent check:
   * `true` interrupts the guest code running once the server is gone
   * (reported once).
   */
  interrupt(): boolean {
    const recordedPpid = this.recordedPpid;
    if (recordedPpid === undefined || !parentGone(recordedPpid)) return false;
    if (!this.parentReported) {
      this.parentReported = true;
      post({ kind: 'parent-gone' });
    }
    return true;
  }

  private start(
    script: string,
    argsText: string,
    parallelCalls: number,
    recordedPpid: number,
    rfcText: string,
    temporaryText: string,
    writes: boolean,
    capabilitiesText: string,
  ): void {
    this.recordedPpid = recordedPpid;
    this.pump = new ScriptPump(
      this.vm,
      this.engine,
      {
        sendCall: (message) => {
          // A call that cannot be written or posted is the channel's: `ipc`.
          try {
            post({ kind: 'call', text: jsonText(message) });
          } catch (thrown) {
            this.fault(ipcFault(thrown));
          }
        },
        end: (message) => {
          // Written and posted before the run is over: a failure here (a
          // result whose text is longer than a string can be) is the run's
          // `failed`, never a worker that stays without a message.
          let text: string;
          try {
            text = jsonText(message);
            post({ kind: 'end', text });
          } catch (thrown) {
            this.fault(ipcFault(thrown));
            return;
          }
          this.over = true;
        },
        fault: (thrown) => this.fault(guestFault(thrown)),
        serverGone: () => this.parentReported,
      },
      parallelCalls,
    );
    this.pump.start(
      script,
      argsText,
      rfcText,
      temporaryText,
      writes,
      capabilitiesText,
    );
  }

  private fault(fault: RunnerFault): void {
    if (this.over) return;
    this.over = true;
    try {
      post({
        kind: 'fault',
        words: RUNNER_FAULT_WORDS[fault.cause],
        log: this.pump?.pendingLog() ?? [],
        fault,
      });
    } catch {
      // Not even the fault reaches the main thread: the worker ends, and
      // the main thread's handling of its exit ends the run (`worker-exit`).
      process.exit(1);
    }
  }
}

async function main(): Promise<void> {
  let guest: Guest | undefined;
  try {
    const engine = await import('quickjs-wasi');
    const vm = await engine.QuickJS.create({
      wasm: readFileSync(require.resolve('quickjs-wasi/quickjs.wasm')),
      maxStackSize: QUICKJS_STACK_BYTES,
      interruptHandler: () => guest?.interrupt() === true,
    });
    guest = new Guest(vm, { JSException: engine.JSException });
  } catch (thrown) {
    // The words stay the start's (QuickJS did not start); the cause is
    // what was thrown: a WebAssembly trap or abort, else the host's.
    post({
      kind: 'fault',
      words: QUICKJS_NOT_STARTED,
      log: [],
      fault: guestFault(thrown),
    });
    return;
  }
  const started = guest;
  port?.on('message', (message: MainToGuest) => started.receive(message));
  post({ kind: 'ready' });
}

void main();

/**
 * The script runner: the child process a script run forks (spec §3).
 *
 * The main thread keeps the IPC with the server: it says `ready` once the
 * guest's worker has loaded QuickJS, takes one `start { script }`, relays
 * each `call` the guest makes and its `answer` — up to the start's
 * `parallelCalls` in flight, each answer for one of them —, and ends
 * with the guest's `done` or `failed` and exits. The guest runs in the
 * runner's one worker (`guest.ts`), on the native stack the engine needs
 * (`GUEST_NATIVE_STACK_MB`, spec §3.3).
 *
 * Every message from the server is read as data from outside the type
 * system; a malformed or unexpected one, a message the channel cannot carry,
 * or a fault of the runner itself sends `failed` with fixed words and exits.
 *
 * The parent's death ends the child in whichever state it is in: the IPC
 * channel's `disconnect` reaches this thread, which is never the one
 * computing; the worker's interrupt handler checks the parent too. No timer.
 */

import * as path from 'node:path';
import { Worker } from 'node:worker_threads';
import {
  ipcFault,
  workerErrorFault,
  workerExitFault,
  workerStartFault,
} from './faults';
import { jsonText } from './json';
import {
  GUEST_NATIVE_STACK_MB,
  type GuestToMain,
  type MainToGuest,
} from './threads';
import {
  type ChildToParent,
  MALFORMED_MESSAGE,
  MESSAGE_NOT_SENT,
  NO_TEMPORARY_OBJECTS,
  QUICKJS_NOT_STARTED,
  RUNNER_FAULT_WORDS,
  type RunnerFault,
  readChildMessage,
  readParentMessage,
} from './wire';

/** The parent this runner was forked by, as recorded at start. */
const recordedPpid = process.ppid;

/**
 * Sends `message`; `then` runs once it is handed over or the channel is
 * gone. What was thrown when the message cannot be written at all — Node's
 * JSON serialisation of the IPC channel refuses it (on Node 22 and 24, a
 * value nested more than about four thousand levels deep) —, else
 * `undefined`.
 */
function send(
  message: ChildToParent,
  then?: () => void,
): { readonly thrown: unknown } | undefined {
  const done = then ?? (() => undefined);
  if (process.send === undefined || !process.connected) {
    done();
    return undefined;
  }
  try {
    process.send(message, undefined, {}, () => done());
    return undefined;
  } catch (thrown) {
    return { thrown };
  }
}

/**
 * Sends the last message and exits with `code` once it is handed over; a
 * message that cannot be written ends the run `failed` with fixed words,
 * its cause `ipc`.
 */
function finish(message: ChildToParent, code: number, log: string[]): void {
  const refused = send(message, () => process.exit(code));
  if (refused === undefined) return;
  const failed: ChildToParent = {
    type: 'failed',
    error: { message: MESSAGE_NOT_SENT },
    log,
    fault: ipcFault(refused.thrown),
  };
  if (send(failed, () => process.exit(1)) !== undefined) process.exit(1);
}

/** One run's lifetime in this process: the server's side of the worker. */
class Runner {
  private ready = false;
  private started = false;
  /** The calls in flight by id, each a tool call or an `rfc` one: the server answers each once, in its kind. */
  private readonly inFlight = new Map<number, 'call' | 'rfc'>();
  private over = false;

  constructor(private readonly guest: Worker) {
    guest.on('message', (message: GuestToMain) => this.fromGuest(message));
    // Before `ready` the words stay the start's (QuickJS did not start);
    // the cause is the worker's either way.
    guest.on('error', (error: Error) => {
      if (this.ready) this.faultOf(workerErrorFault(error));
      else this.fault(QUICKJS_NOT_STARTED, [], workerErrorFault(error));
    });
    guest.on('exit', (exitCode: number) => {
      if (this.ready) this.faultOf(workerExitFault(exitCode));
      else this.fault(QUICKJS_NOT_STARTED, [], workerExitFault(exitCode));
    });
  }

  /**
   * Writes and posts a message to the worker; a message that cannot be
   * written (its JSON text) or posted ends the run, cause `ipc`.
   */
  private toGuest(build: () => MainToGuest): void {
    try {
      this.guest.postMessage(build());
    } catch (thrown) {
      this.faultOf(ipcFault(thrown));
    }
  }

  /** A message of the server's. */
  receive(raw: unknown): void {
    if (this.over || !this.ready) return;
    const message = readParentMessage(raw);
    if (message === undefined) {
      this.fault(MALFORMED_MESSAGE);
    } else if (message.type === 'start') {
      if (this.started) {
        this.fault(MALFORMED_MESSAGE);
        return;
      }
      this.started = true;
      this.toGuest(() => ({
        kind: 'start',
        script: message.script,
        argsText: jsonText(message.args ?? {}),
        parallelCalls: message.parallelCalls,
        recordedPpid,
        rfcText: jsonText(message.rfc ?? { connected: false, modules: [] }),
        temporaryText: jsonText(
          message.temporaryObjects ?? NO_TEMPORARY_OBJECTS,
        ),
        writes: message.writes === true,
        capabilitiesText: jsonText(message.capabilities ?? {}),
      }));
    } else {
      // An answer: to a call in flight, of its own kind.
      const kind = this.inFlight.get(message.id);
      const expected = message.type === 'answer' ? 'call' : 'rfc';
      if (kind !== expected) {
        this.fault(MALFORMED_MESSAGE);
        return;
      }
      this.inFlight.delete(message.id);
      this.toGuest(() =>
        message.type === 'answer'
          ? {
              kind: 'answer',
              id: message.id,
              resultText: jsonText(message.result),
            }
          : {
              kind: 'rfc-answer',
              id: message.id,
              resultText: jsonText(message.answer),
            },
      );
    }
  }

  private fromGuest(message: GuestToMain): void {
    if (this.over) return;
    switch (message.kind) {
      case 'ready':
        this.ready = true;
        send({ type: 'ready' });
        return;
      case 'parent-gone':
        process.exit(0);
        return;
      case 'fault':
        this.fault(message.words, message.log, message.fault);
        return;
      case 'call':
      case 'end': {
        // The worker's JSON text, read as any message from outside the
        // type system is read.
        const parsed: unknown = JSON.parse(message.text);
        const read = readChildMessage(parsed);
        if (
          (read?.type === 'call' || read?.type === 'rfc') &&
          message.kind === 'call'
        ) {
          this.inFlight.set(read.id, read.type);
          const refused = send(read);
          if (refused !== undefined) {
            this.fault(MESSAGE_NOT_SENT, read.log, ipcFault(refused.thrown));
          }
        } else if (
          (read?.type === 'done' || read?.type === 'failed') &&
          message.kind === 'end'
        ) {
          this.over = true;
          finish(read, 0, read.log);
        } else {
          this.faultOf({ cause: 'ipc' });
        }
        return;
      }
    }
  }

  /**
   * Ends the run `failed` with fixed `words`. The worker is not asked to
   * free QuickJS first: it may be computing, and the process exit ends it.
   */
  private fault(words: string, log: string[] = [], fault?: RunnerFault): void {
    if (this.over) return;
    this.over = true;
    finish(
      fault === undefined
        ? { type: 'failed', error: { message: words }, log }
        : { type: 'failed', error: { message: words }, log, fault },
      1,
      log,
    );
  }

  /** Ends the run `failed` in the fixed words of `fault`'s cause, the cause on the message. */
  private faultOf(fault: RunnerFault): void {
    this.fault(RUNNER_FAULT_WORDS[fault.cause], [], fault);
  }
}

function main(): void {
  process.on('disconnect', () => process.exit(0));
  let guest: Worker;
  try {
    guest = new Worker(path.join(__dirname, 'guest.js'), {
      resourceLimits: { stackSizeMb: GUEST_NATIVE_STACK_MB },
    });
  } catch (thrown) {
    // Refused at creation — under `--permission` without `--allow-worker`,
    // say: the run ends `failed` in fixed words, never Node's stack trace;
    // the cause names the worker.
    finish(
      {
        type: 'failed',
        error: { message: QUICKJS_NOT_STARTED },
        log: [],
        fault: workerStartFault(thrown),
      },
      1,
      [],
    );
    return;
  }
  const runner = new Runner(guest);
  process.on('message', (raw: unknown) => runner.receive(raw));
}

main();

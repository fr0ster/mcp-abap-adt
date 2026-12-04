/**
 * The server's side of the runner's wire in the tests: the forked child's
 * messages and its exit, read in order (spec §3.4). Shared by the runner's
 * and the launch's suites.
 */

import type { ChildProcess } from 'node:child_process';

/** The child's messages and its exit, read in order. */
export class Inbox {
  private readonly queue: unknown[] = [];
  private waiting: ((message: unknown) => void) | undefined;
  private exitWaiting: ((message: unknown) => void) | undefined;
  readonly exited: Promise<number | null>;

  constructor(readonly child: ChildProcess) {
    child.on('message', (message: unknown) => {
      const waiting = this.waiting;
      this.waiting = undefined;
      if (waiting) waiting(message);
      else this.queue.push(message);
    });
    this.exited = new Promise((resolve) => {
      child.on('exit', (code) => {
        resolve(code);
        const waiting = this.waiting ?? this.exitWaiting;
        this.waiting = undefined;
        if (waiting) waiting({ type: 'exited', code });
      });
    });
  }

  /** The next message, or `{ type: 'exited' }` when the child exits first. */
  next(): Promise<unknown> {
    const queued = this.queue.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    if (this.child.exitCode !== null || this.child.signalCode !== null) {
      return Promise.resolve({ type: 'exited', code: this.child.exitCode });
    }
    return new Promise((resolve) => {
      this.waiting = resolve;
    });
  }

  /** Every message received and not yet read. */
  rest(): unknown[] {
    return this.queue.splice(0);
  }

  send(message: unknown): void {
    this.child.send(message as object);
  }
}

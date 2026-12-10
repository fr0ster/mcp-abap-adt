/**
 * The job pump (spec §3.3, §3.4, §7): one script run inside one QuickJS VM
 * (quickjs-wasi).
 *
 * The body is evaluated as an async function; the pump then runs the
 * pending jobs and reads the top-level promise after evaluation and after
 * each drain. The run ends at the top-level promise's settlement, whatever
 * jobs are still queued — they are dropped with the VM:
 * - the engine drains its jobs as a whole (it has no one-job step), so the
 *   pump cuts the drain itself: the VM's interrupt handler asks the pump,
 *   and once the top-level promise is settled the guest code running is
 *   interrupted at its next interrupt check, which stops the drain;
 * - from the settlement on, nothing the guest does leaves the run: a
 *   `console.log` line is dropped and a call is never sent;
 * - the settled value is read the moment the drain stops (the engine reads
 *   a settled promise's result without running guest code) and converted;
 *   a job queued before the settlement that ran up to its interrupt check
 *   may have changed it.
 * A tool answer resolves its call's deferred and pumps again. A promise
 * that stays pending with nothing queued and no call in flight waits:
 * nothing detects it.
 *
 * The program's global `args` is the start's JSON object (`{}` when the
 * start gave none), parsed in the guest realm before the body runs.
 *
 * `mcp.call(name, args)` converts `args` by the one JSON rule (a refusal
 * rejects with a TypeError naming the path, nothing sent; args omitted or
 * `undefined` at the top are `{}`) and queues the
 * call; calls go to the parent one at a time, in the order made, and only
 * while the script runs on — a call not yet sent when it ends is never
 * sent. `console.log` lines are buffered and travel with the next call and
 * with the end.
 */

import type { Deferred, QuickJS } from 'quickjs-wasi' with {
  'resolution-mode': 'import',
};
import { jsonText, toJsonValue } from './json';
import { type Engine, GuestRealm, type QuickJSHandle } from './realm';
import type { ChildToParent, JsonValue } from './wire';

type CallMessage = Extract<ChildToParent, { type: 'call' }>;
type EndMessage = Extract<ChildToParent, { type: 'done' | 'failed' }>;

/** What the pump hands its host: a call to send, the run's end, a fault. */
export interface PumpHost {
  sendCall(message: CallMessage): void;
  /** Called once; the VM is disposed before it. */
  end(message: EndMessage): void;
  /** A host exception while the settled value was read (outside a message). */
  fault(thrown: unknown): void;
  /** Whether the VM's interrupt handler found the server gone. */
  serverGone(): boolean;
}

interface QueuedCall {
  readonly name: string;
  readonly args: JsonValue;
  readonly deferred: Deferred;
}

/** One run: started once, answered a call at a time, ended once. */
export class ScriptPump {
  private readonly realm: GuestRealm;
  private readonly log: string[] = [];
  private readonly queue: QueuedCall[] = [];
  private inFlight:
    | { readonly id: number; readonly call: QueuedCall }
    | undefined;
  private calls = 0;
  private top: QuickJSHandle | undefined;
  /** The settled value is being read and converted: guest code runs for it. */
  private converting = false;
  /** The top-level promise was found settled: its value is being read. */
  private settling = false;
  private ended = false;
  /** Handles a host function returned: the guest holds its own reference. */
  private readonly returned: QuickJSHandle[] = [];

  constructor(
    private readonly vm: QuickJS,
    engine: Engine,
    private readonly host: PumpHost,
  ) {
    this.realm = GuestRealm.take(vm, engine);
    this.install();
  }

  /**
   * The VM's interrupt handler's question: whether the guest code running
   * now runs after the top-level promise settled (and not to read its
   * value), so that it is cut.
   */
  cutting(): boolean {
    return !this.converting && this.topSettled();
  }

  /** Whether the top-level promise is settled. */
  private topSettled(): boolean {
    return this.top !== undefined && this.top.promiseState !== 0;
  }

  /** The log lines not yet sent. */
  pendingLog(): string[] {
    return this.log.slice();
  }

  /**
   * Sets the global `args` — `argsText`, the start's JSON object, brought
   * in by the guest's own `JSON.parse` (a throw there fails the run with the
   * guest's error) —, then evaluates `script` as the body of an async
   * function, and pumps.
   */
  start(script: string, argsText: string): void {
    const text = this.vm.newString(argsText);
    const args = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in args) {
      this.fail(args.thrown);
      return;
    }
    this.vm.setProp(this.vm.global, 'args', args.value);
    args.value.dispose();
    const body = this.vm.newString(script);
    const started = this.realm.call('run', body);
    body.dispose();
    if ('thrown' in started) {
      this.fail(started.thrown);
      return;
    }
    this.top = started.value;
    this.pump();
  }

  /**
   * The answer to the call in flight, as JSON text: resolves its promise
   * and pumps. The guest's own `JSON.parse` brings it in; a throw there (a
   * result deeper than the guest's stack) rejects the call with the guest's
   * error. `false` when no call with `id` is in flight.
   */
  answer(id: number, resultText: string): boolean {
    const inFlight = this.inFlight;
    if (inFlight === undefined || inFlight.id !== id) return false;
    this.inFlight = undefined;
    const text = this.vm.newString(resultText);
    const parsed = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in parsed) {
      inFlight.call.deferred.reject(parsed.thrown);
      parsed.thrown.dispose();
    } else {
      inFlight.call.deferred.resolve(parsed.value);
      parsed.value.dispose();
    }
    // The host's own handle to the promise: kept, it would keep the answer
    // reachable for the rest of the run.
    inFlight.call.deferred.handle.dispose();
    this.pump();
    return true;
  }

  /** Disposes every handle and the VM. */
  dispose(): void {
    for (const queued of this.queue.splice(0)) queued.deferred.handle.dispose();
    this.inFlight?.call.deferred.handle.dispose();
    this.inFlight = undefined;
    this.top?.dispose();
    this.top = undefined;
    for (const handle of this.returned.splice(0)) handle.dispose();
    this.realm.dispose();
    this.vm.dispose();
  }

  /** `mcp.call` and `console.log`, the guest's only host API. */
  private install(): void {
    const { vm } = this;
    const mcp = vm.newObject();
    const call = vm.newFunction(
      'call',
      (name?: QuickJSHandle, args?: QuickJSHandle) => this.call(name, args),
    );
    vm.setProp(mcp, 'call', call);
    call.dispose();
    vm.setProp(vm.global, 'mcp', mcp);
    mcp.dispose();

    const console = vm.newObject();
    const log = vm.newFunction('log', (...values: QuickJSHandle[]) => {
      // A line logged after the settlement never leaves the run; one the
      // settled value's conversion logs does, as before the end.
      if (this.cutting()) return vm.undefined;
      this.log.push(values.map((value) => this.logText(value)).join(' '));
      return vm.undefined;
    });
    vm.setProp(console, 'log', log);
    log.dispose();
    vm.setProp(vm.global, 'console', console);
    console.dispose();
  }

  /** One `console.log` argument: a string as it is, else JSON, else `String(value)`. */
  private logText(value: QuickJSHandle): string {
    if (this.vm.typeof(value) === 'string') {
      return value.toString();
    }
    const converted = toJsonValue(this.realm, value);
    if (converted.ok && converted.value !== undefined) {
      return jsonText(converted.value);
    }
    return this.realm.text(value) ?? 'a value that cannot be shown';
  }

  /** `mcp.call(name, args)`: a promise of the tool's result. */
  private call(
    name: QuickJSHandle | undefined,
    args: QuickJSHandle | undefined,
  ): QuickJSHandle {
    const { vm } = this;
    if (name === undefined || vm.typeof(name) !== 'string') {
      return this.rejectType('mcp.call: the tool name must be a string');
    }
    // The conversion runs the script's getters and `toJSON`: one that calls
    // `mcp.call` queues its call before this one, which is queued only once
    // its arguments are converted.
    const converted =
      args === undefined
        ? ({ ok: true, value: undefined } as const)
        : toJsonValue(this.realm, args);
    if (!converted.ok) return this.rejectType(converted.error);
    const deferred = vm.newPromise();
    // Its host promise rejects when the VM is disposed with the call
    // unanswered: the run is over then, nothing waits on it.
    deferred.settled.catch(() => undefined);
    this.queue.push({
      name: name.toString(),
      // Args omitted, or `undefined` at the top: a tool called with no
      // arguments (the owner's ruling). A member holding `undefined` is left
      // out; an array element that is `undefined` stays refused.
      args: converted.value ?? {},
      deferred,
    });
    // The engine takes its own reference to what a host function returns;
    // the deferred's handle is the host's, disposed once it is settled.
    return deferred.handle;
  }

  /** A promise rejected with a guest `TypeError` of `words`. */
  private rejectType(words: string): QuickJSHandle {
    const message = this.vm.newString(words);
    const rejected = this.realm.call('rejectType', message);
    message.dispose();
    // Our own intrinsic over a string: a throw is the guest's, thrown on.
    if ('thrown' in rejected) this.realm.throwGuest(rejected.thrown);
    this.returned.push(rejected.value);
    return rejected.value;
  }

  /**
   * Drains the pending jobs until the run ends or waits. The drain stops at
   * the settlement's cut (see the file header), at the parent's end (the
   * interrupt handler reported it), or at a job's own uncatchable
   * exception, which fails the run.
   */
  private pump(): void {
    for (const handle of this.returned.splice(0)) handle.dispose();
    if (this.ended || this.settling || this.settle()) return;
    try {
      this.vm.executePendingJobs();
    } catch (thrown) {
      if (!this.realm.isGuestException(thrown)) throw thrown;
      if (!this.topSettled()) {
        if (this.host.serverGone()) {
          // The server is gone: the worker reported it, the process ends.
          thrown.dispose();
          return;
        }
        this.fail(thrown.handle);
        return;
      }
      thrown.dispose();
    }
    for (const handle of this.returned.splice(0)) handle.dispose();
    if (this.settle()) return;
    this.sendNext();
  }

  /** Sends the oldest queued call when none is in flight. */
  private sendNext(): void {
    if (this.inFlight !== undefined) return;
    const next = this.queue.shift();
    if (next === undefined) return;
    this.calls += 1;
    this.inFlight = { id: this.calls, call: next };
    this.host.sendCall({
      type: 'call',
      id: this.calls,
      name: next.name,
      args: next.args,
      log: this.log.splice(0),
    });
  }

  /**
   * Ends the run when the top-level promise is settled; `true` then. The
   * engine reads a settled promise's result without running guest code and
   * answers it through a host promise; nothing of the guest runs until it
   * is converted.
   */
  private settle(): boolean {
    const top = this.top;
    if (top === undefined || top.promiseState === 0) return false;
    this.settling = true;
    this.vm.resolvePromise(top).then(
      (settled) => {
        try {
          if ('error' in settled) this.fail(settled.error);
          else this.finish(settled.value);
        } catch (thrown) {
          this.host.fault(thrown);
        }
      },
      (thrown: unknown) => this.host.fault(thrown),
    );
    return true;
  }

  /** The settled value (disposed here), converted: the run's `done`. */
  private finish(value: QuickJSHandle): void {
    this.converting = true;
    const converted = toJsonValue(this.realm, value);
    value.dispose();
    if (!converted.ok) {
      this.end({
        type: 'failed',
        error: { message: converted.error },
        log: this.log.splice(0),
      });
    } else if (converted.value === undefined) {
      this.end({ type: 'done', log: this.log.splice(0) });
    } else {
      this.end({
        type: 'done',
        result: converted.value,
        log: this.log.splice(0),
      });
    }
  }

  /** Ends the run failed with what `thrown` (disposed here) says. */
  private fail(thrown: QuickJSHandle): void {
    const error = this.realm.describe(thrown);
    thrown.dispose();
    this.end({ type: 'failed', error, log: this.log.splice(0) });
  }

  private end(message: EndMessage): void {
    this.ended = true;
    this.dispose();
    this.host.end(message);
  }
}

/**
 * The job pump (spec §3.3, §3.4, §7): one script run inside one QuickJS VM
 * (quickjs-wasi).
 *
 * The result is the value the script returns once all of its work is
 * done. The runner never interrupts a script; only closing or stopping the
 * run does, and a stopped script has no result.
 *
 * The body is evaluated as an async function. The pump drains the pending
 * jobs (quickjs-wasi's `executePendingJobs()`), sends queued calls while
 * fewer than the run's bound (`parallelCalls`) are in flight, and pumps
 * again on each answer. The script's work is done when its top-level
 * promise has settled, no job is pending (the drain just ran) and no call
 * is queued or waiting for its answer: a job
 * queued before or after the settlement runs, an un-awaited call is sent
 * and answered. Only then is the value read (without running guest code)
 * and converted: the conversion runs the value's own `toJSON` and getters,
 * whose `console.log` lines are part of the run's log; a call they make is
 * never sent. A job's uncatchable exception (one thrown in a
 * `queueMicrotask` callback, say) fails the run with it. Work that never
 * completes — a promise pending forever, a loop of jobs — runs until the
 * run is stopped; nothing of the runner's detects or cuts it.
 *
 * The program's global `args` is the start's JSON object (`{}` when the
 * start gave none), parsed in the guest realm before the body runs.
 *
 * `mcp.call(name, args, options?)` converts `args` by the one JSON rule (a refusal
 * rejects with a TypeError naming the path, nothing sent; args omitted or
 * `undefined` at the top are `{}`) and queues the
 * call; calls go to the parent in the order made, up to the bound at once,
 * a call past it waiting in the queue; answers come in any order, each to
 * its own call.
 * `options` is `{ session: n }` (a whole number of at least 0, default 0):
 * the session the call runs on, sent with it. A malformed `options` is
 * answered at once as an `isError` result in fixed words, nothing sent.
 * `console.log` lines are buffered and travel with the next call and with
 * the end.
 */

import type { Deferred, QuickJS } from 'quickjs-wasi' with {
  'resolution-mode': 'import',
};
import { jsonText, toJsonValue } from './json';
import { type Engine, GuestRealm, type QuickJSHandle } from './realm';
import {
  CALL_OPTIONS_REFUSAL,
  type ChildToParent,
  isSession,
  type JsonValue,
  type McpResult,
} from './wire';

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
  readonly session: number;
  readonly deferred: Deferred;
}

/** One run: started once, its calls answered in any order, ended once. */
export class ScriptPump {
  private readonly realm: GuestRealm;
  private readonly log: string[] = [];
  private readonly queue: QueuedCall[] = [];
  /** The calls sent and not yet answered, by id. */
  private readonly inFlight = new Map<number, QueuedCall>();
  /** Promises of refused calls, already settled: disposed once the engine holds them. */
  private readonly refused: QuickJSHandle[] = [];
  private calls = 0;
  private top: QuickJSHandle | undefined;
  /** The top-level promise was found settled: its value is being read. */
  private settling = false;
  private ended = false;

  constructor(
    private readonly vm: QuickJS,
    engine: Engine,
    private readonly host: PumpHost,
    /** How many calls are in flight at most: a whole number, at least 1. */
    private readonly parallelCalls: number,
  ) {
    this.realm = GuestRealm.take(vm, engine);
    this.install();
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
   * The answer to the call in flight with `id`, as JSON text: resolves its
   * promise and pumps. The guest's own `JSON.parse` brings it in; a throw there (a
   * result deeper than the guest's stack) rejects the call with the guest's
   * error. `false` when no call with `id` is in flight.
   */
  answer(id: number, resultText: string): boolean {
    const call = this.inFlight.get(id);
    if (call === undefined) return false;
    this.inFlight.delete(id);
    const text = this.vm.newString(resultText);
    const parsed = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in parsed) {
      call.deferred.reject(parsed.thrown);
      parsed.thrown.dispose();
    } else {
      call.deferred.resolve(parsed.value);
      parsed.value.dispose();
    }
    // The host's own handle to the promise: kept, it would keep the answer
    // reachable for the rest of the run.
    call.deferred.handle.dispose();
    this.pump();
    return true;
  }

  /** Disposes every handle and the VM. */
  dispose(): void {
    for (const queued of this.queue.splice(0)) queued.deferred.handle.dispose();
    for (const call of this.inFlight.values()) call.deferred.handle.dispose();
    this.inFlight.clear();
    this.disposeRefused();
    this.top?.dispose();
    this.top = undefined;
    this.realm.dispose();
    this.vm.dispose();
  }

  /** `mcp.call` and `console.log`, the guest's only host API. */
  private install(): void {
    const { vm } = this;
    const mcp = vm.newObject();
    // The guest's `mcp.call` is the realm's wrapper around this host
    // function: a refusal thrown here becomes a promise the wrapper rejects
    // with a `TypeError` of its words, in the guest.
    const hostCall = vm.newFunction(
      'call',
      (name?: QuickJSHandle, args?: QuickJSHandle, options?: QuickJSHandle) =>
        this.call(name, args, options),
    );
    const call = this.realm.call('callOf', hostCall);
    hostCall.dispose();
    // Our own intrinsic over a function: a throw is the runner's.
    if ('thrown' in call) this.realm.throwGuest(call.thrown);
    vm.setProp(mcp, 'call', call.value);
    call.value.dispose();
    vm.setProp(vm.global, 'mcp', mcp);
    mcp.dispose();

    const console = vm.newObject();
    const log = vm.newFunction('log', (...values: QuickJSHandle[]) => {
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

  /**
   * `mcp.call(name, args)`: a promise of the tool's result, or a refusal
   * thrown as an `Error` of its words: the engine makes it a guest error,
   * whose message the guest's wrapper rejects its promise with, as a
   * `TypeError`; nothing else of the host error reaches the script. No
   * handle is kept for a refusal; a call keeps its own promise's.
   */
  private call(
    name: QuickJSHandle | undefined,
    args: QuickJSHandle | undefined,
    options: QuickJSHandle | undefined,
  ): QuickJSHandle {
    const { vm } = this;
    if (name === undefined || vm.typeof(name) !== 'string') {
      throw new Error('mcp.call: the tool name must be a string');
    }
    // The conversion runs the script's getters and `toJSON`: one that calls
    // `mcp.call` queues its call before this one, which is queued only once
    // its arguments are converted.
    const converted =
      args === undefined
        ? ({ ok: true, value: undefined } as const)
        : toJsonValue(this.realm, args);
    if (!converted.ok) throw new Error(converted.error);
    const session = this.readSession(options);
    const deferred = vm.newPromise();
    if (session === undefined) return this.refuse(deferred);
    this.queue.push({
      name: name.toString(),
      // Args omitted, or `undefined` at the top: a tool called with no
      // arguments (the owner's ruling). A member holding `undefined` is left
      // out; an array element that is `undefined` stays refused.
      args: converted.value ?? {},
      session,
      deferred,
    });
    // The engine takes its own reference to what a host function returns;
    // the deferred's handle is the host's, disposed once it is settled.
    return deferred.handle;
  }

  /**
   * The session `options` names: 0 when absent or `undefined`; `undefined`
   * when it is not an object `{ session?: n }` with n a whole number of at
   * least 0. The range against the bound is the server's.
   */
  private readSession(options: QuickJSHandle | undefined): number | undefined {
    if (options === undefined) return 0;
    const converted = toJsonValue(this.realm, options);
    if (!converted.ok) return undefined;
    const value = converted.value;
    if (value === undefined) return 0;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return undefined;
    }
    const keys = Object.keys(value);
    if (keys.length === 0) return 0;
    const session = value.session;
    if (keys.length !== 1 || !isSession(session)) return undefined;
    return session;
  }

  /** Settles `deferred` at once with the options refusal, as a tool's failure. */
  private refuse(deferred: Deferred): QuickJSHandle {
    const answer: McpResult = {
      content: [{ type: 'text', text: CALL_OPTIONS_REFUSAL }],
      isError: true,
    };
    const text = this.vm.newString(jsonText(answer));
    const parsed = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in parsed) {
      deferred.reject(parsed.thrown);
      parsed.thrown.dispose();
    } else {
      deferred.resolve(parsed.value);
      parsed.value.dispose();
    }
    // Returned to the engine below: disposed once it holds its own.
    this.refused.push(deferred.handle);
    return deferred.handle;
  }

  private disposeRefused(): void {
    for (const handle of this.refused.splice(0)) handle.dispose();
  }

  /**
   * Drains the pending jobs, sends the next call, and ends the run once the
   * script's work is done. A job's uncatchable exception fails the run;
   * once the server is gone (the interrupt handler reported it) the process
   * ends, nothing more is run.
   */
  private pump(): void {
    if (this.ended || this.settling) return;
    try {
      this.vm.executePendingJobs();
    } catch (thrown) {
      if (!this.realm.isGuestException(thrown)) throw thrown;
      if (this.host.serverGone()) {
        thrown.dispose();
        return;
      }
      // The engine's exception has read the error's `message`, `name` and
      // `stack` already (a primitive's text as its message): the failure is
      // built from those, so no getter of the guest's error runs twice.
      const { message, stack } = thrown;
      thrown.dispose();
      this.end({
        type: 'failed',
        error: stack === undefined ? { message } : { message, stack },
        log: this.log.splice(0),
      });
      return;
    }
    this.disposeRefused();
    this.sendNext();
    if (this.inFlight.size === 0 && this.queue.length === 0) this.settle();
  }

  /**
   * Sends the oldest queued calls while fewer than the bound are in flight.
   * The log lines not yet sent travel with the first of them.
   */
  private sendNext(): void {
    while (this.inFlight.size < this.parallelCalls) {
      const next = this.queue.shift();
      if (next === undefined) return;
      this.calls += 1;
      const id = this.calls;
      this.inFlight.set(id, next);
      this.host.sendCall({
        type: 'call',
        id,
        name: next.name,
        args: next.args,
        session: next.session,
        log: this.log.splice(0),
      });
    }
  }

  /**
   * Ends the run when the top-level promise is settled — called once no job
   * is pending and no call is queued or in flight; `true` then. The engine
   * reads a settled promise's result without running guest code and answers
   * it through a host promise; nothing of the guest runs until it is
   * converted.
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

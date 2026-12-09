/**
 * The job pump (spec §3.3, §3.4, §7): one script run inside one QuickJS
 * context.
 *
 * The body is evaluated as an async function; the pump then runs pending
 * jobs one at a time and reads the top-level promise after evaluation and
 * after each job. The moment it is settled the run ends, whatever jobs are
 * still queued — they are dropped with the context. A tool answer resolves
 * its call's deferred and pumps again. A promise that stays pending with
 * nothing queued and no call in flight waits: nothing detects it.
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

import type {
  QuickJSContext,
  QuickJSDeferredPromise,
  QuickJSHandle,
  QuickJSRuntime,
} from 'quickjs-emscripten-core';
import { jsonText, toJsonValue } from './json';
import { GuestRealm } from './realm';
import type { ChildToParent, JsonValue } from './wire';

type CallMessage = Extract<ChildToParent, { type: 'call' }>;
type EndMessage = Extract<ChildToParent, { type: 'done' | 'failed' }>;

/** What the pump hands its host: a call to send, and the run's end. */
export interface PumpHost {
  sendCall(message: CallMessage): void;
  /** Called once; the context is disposed before it. */
  end(message: EndMessage): void;
}

/** What a host function answers the guest: a value, or a throw. */
type GuestAnswer = QuickJSHandle | { error: QuickJSHandle };

interface QueuedCall {
  readonly name: string;
  readonly args: JsonValue;
  readonly deferred: QuickJSDeferredPromise;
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
  private ended = false;

  constructor(
    private readonly runtime: QuickJSRuntime,
    private readonly context: QuickJSContext,
    private readonly host: PumpHost,
  ) {
    this.realm = GuestRealm.take(context);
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
    const text = this.context.newString(argsText);
    const args = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in args) {
      this.fail(args.thrown);
      return;
    }
    this.context.setProp(this.context.global, 'args', args.value);
    args.value.dispose();
    const body = this.context.newString(script);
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
    const text = this.context.newString(resultText);
    const parsed = this.realm.call('parse', text);
    text.dispose();
    if ('thrown' in parsed) {
      inFlight.call.deferred.reject(parsed.thrown);
      parsed.thrown.dispose();
    } else {
      inFlight.call.deferred.resolve(parsed.value);
      parsed.value.dispose();
    }
    inFlight.call.deferred.dispose();
    this.pump();
    return true;
  }

  /** Disposes every handle, the context and the runtime. */
  dispose(): void {
    for (const queued of this.queue.splice(0)) queued.deferred.dispose();
    this.inFlight?.call.deferred.dispose();
    this.inFlight = undefined;
    this.top?.dispose();
    this.top = undefined;
    this.realm.dispose();
    this.context.dispose();
    this.runtime.dispose();
  }

  /** `mcp.call` and `console.log`, the guest's only host API. */
  private install(): void {
    const { context } = this;
    const mcp = context.newObject();
    const call = context.newFunction('call', (name, args) =>
      this.call(name, args),
    );
    context.setProp(mcp, 'call', call);
    call.dispose();
    context.setProp(context.global, 'mcp', mcp);
    mcp.dispose();

    const console = context.newObject();
    const log = context.newFunction('log', (...values) => {
      this.log.push(values.map((value) => this.logText(value)).join(' '));
    });
    context.setProp(console, 'log', log);
    log.dispose();
    context.setProp(context.global, 'console', console);
    console.dispose();
  }

  /** One `console.log` argument: a string as it is, else JSON, else `String(value)`. */
  private logText(value: QuickJSHandle): string {
    if (this.context.typeof(value) === 'string') {
      return this.context.getString(value);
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
  ): GuestAnswer {
    const { context } = this;
    if (name === undefined || context.typeof(name) !== 'string') {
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
    const deferred = context.newPromise();
    this.queue.push({
      name: context.getString(name),
      // Args omitted, or `undefined` at the top: a tool called with no
      // arguments (the owner's ruling). A member holding `undefined` is left
      // out; an array element that is `undefined` stays refused.
      args: converted.value ?? {},
      deferred,
    });
    // The library disposes what a host function returns; the deferred keeps its own.
    return deferred.handle.dup();
  }

  /** A promise rejected with a guest `TypeError` of `words`. */
  private rejectType(words: string): GuestAnswer {
    const message = this.context.newString(words);
    const rejected = this.realm.call('rejectType', message);
    message.dispose();
    return 'thrown' in rejected ? { error: rejected.thrown } : rejected.value;
  }

  /** Runs jobs one at a time until the run ends or waits. */
  private pump(): void {
    for (;;) {
      if (this.ended || this.settle()) return;
      if (!this.runtime.hasPendingJob()) break;
      const ran = this.runtime.executePendingJobs(1);
      if (ran.error !== undefined) {
        this.fail(ran.error);
        return;
      }
    }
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

  /** Ends the run when the top-level promise is settled; `true` then. */
  private settle(): boolean {
    if (this.top === undefined) return false;
    const state = this.context.getPromiseState(this.top);
    if (state.type === 'pending') return false;
    if (state.type === 'rejected') {
      this.fail(state.error);
      return true;
    }
    const converted = toJsonValue(this.realm, state.value);
    state.value.dispose();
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
    return true;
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

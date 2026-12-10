/**
 * The guest realm's own intrinsics, taken before any script code runs.
 *
 * The runner reads guest values through these functions, called with
 * `callFunction`, never through a global the script could have replaced:
 * a property read that runs a getter, a `toJSON` call, `Object.keys`,
 * `Array.isArray`, the primitive a wrapper object holds, `String(value)`,
 * `JSON.parse` of a tool's result, the async function the script's body
 * becomes, a `Set` the JSON walk keeps its open containers in, and
 * `Object.is` — QuickJS's own equality is not exposed by every engine build
 * (quickjs-ng's answers only a handle compared with itself). A guest
 * exception in any of them comes back as a thrown handle, never as a host
 * exception.
 */

import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';

/**
 * Evaluated once, first: plain indexed loops, no iteration protocol, so a
 * script patching a prototype later changes nothing here.
 */
const INTRINSICS = `(() => {
  'use strict';
  const apply = Reflect.apply;
  const isArray = Array.isArray;
  const keys = Object.keys;
  const parse = JSON.parse;
  const text = String;
  const AsyncFunction = (async () => {}).constructor;
  const unboxers = [
    Number.prototype.valueOf,
    String.prototype.valueOf,
    Boolean.prototype.valueOf,
    BigInt.prototype.valueOf,
  ];
  const TypeErrorOf = TypeError;
  const reject = Promise.reject.bind(Promise);
  const SetOf = Set;
  const setHas = Set.prototype.has;
  const setAdd = Set.prototype.add;
  const setDelete = Set.prototype.delete;
  const objectIs = Object.is;
  return {
    get: (o, k) => o[k],
    invoke: (f, self, key) => apply(f, self, [key]),
    keys: (o) => keys(o),
    isArray: (v) => isArray(v),
    unbox: (v) => {
      for (let i = 0; i < unboxers.length; i += 1) {
        try { return apply(unboxers[i], v, []); } catch {}
      }
      return v;
    },
    text: (v) => text(v),
    toNumber: (v) => +v,
    parse: (s) => parse(s),
    rejectType: (m) => reject(new TypeErrorOf(m)),
    run: (body) => new AsyncFunction(body)(),
    newSet: () => new SetOf(),
    setHas: (s, v) => apply(setHas, s, [v]),
    setAdd: (s, v) => { apply(setAdd, s, [v]); },
    setDelete: (s, v) => { apply(setDelete, s, [v]); },
    is: (a, b) => (objectIs(a, b) ? 1 : 0),
  };
})()`;

const NAMES = [
  'get',
  'invoke',
  'keys',
  'isArray',
  'unbox',
  'text',
  'toNumber',
  'parse',
  'rejectType',
  'run',
  'newSet',
  'setHas',
  'setAdd',
  'setDelete',
  'is',
] as const;

type Name = (typeof NAMES)[number];

/** A guest call's answer: its value, or what it threw. Both are the caller's to dispose. */
export type GuestCall = { value: QuickJSHandle } | { thrown: QuickJSHandle };

/** The realm's intrinsics, callable from the host. */
export class GuestRealm {
  private readonly functions: Record<Name, QuickJSHandle>;

  private constructor(
    readonly context: QuickJSContext,
    functions: Record<Name, QuickJSHandle>,
  ) {
    this.functions = functions;
  }

  /** Takes the intrinsics of `context`; call before any script code runs. */
  static take(context: QuickJSContext): GuestRealm {
    const evaluated = context.evalCode(INTRINSICS, 'runner-intrinsics.js');
    // Our own code over a fresh context: a failure here is the runner's.
    const table = context.unwrapResult(evaluated);
    const read = (name: Name): QuickJSHandle => context.getProp(table, name);
    const functions: Record<Name, QuickJSHandle> = {
      get: read('get'),
      invoke: read('invoke'),
      keys: read('keys'),
      isArray: read('isArray'),
      unbox: read('unbox'),
      text: read('text'),
      toNumber: read('toNumber'),
      parse: read('parse'),
      rejectType: read('rejectType'),
      run: read('run'),
      newSet: read('newSet'),
      setHas: read('setHas'),
      setAdd: read('setAdd'),
      setDelete: read('setDelete'),
      is: read('is'),
    };
    table.dispose();
    return new GuestRealm(context, functions);
  }

  /** Calls the intrinsic `name` with `args`. */
  call(name: Name, ...args: QuickJSHandle[]): GuestCall {
    const result = this.context.callFunction(
      this.functions[name],
      this.context.undefined,
      ...args,
    );
    return result.error !== undefined
      ? { thrown: result.error }
      : { value: result.value };
  }

  /**
   * `Object.is(a, b)` in the guest, as the intrinsic taken before any script
   * code ran: the engine's own SameValue, which a script replacing
   * `Object.is` cannot change. Its answer is a number (1 or 0), read
   * without comparing guest values on the host.
   */
  same(a: QuickJSHandle, b: QuickJSHandle): boolean {
    const answer = this.call('is', a, b);
    if ('thrown' in answer) {
      // `Object.is` does not throw; a throw here is no equality.
      answer.thrown.dispose();
      return false;
    }
    const same = this.context.getNumber(answer.value) === 1;
    answer.value.dispose();
    return same;
  }

  /** `String(value)`, or `undefined` when that throws. */
  text(value: QuickJSHandle): string | undefined {
    const answer = this.call('text', value);
    if ('thrown' in answer) {
      answer.thrown.dispose();
      return undefined;
    }
    const words = this.context.getString(answer.value);
    answer.value.dispose();
    return words;
  }

  /** A string property of `value` read through the intrinsic, else `undefined`. */
  stringProperty(value: QuickJSHandle, key: string): string | undefined {
    const name = this.context.newString(key);
    const answer = this.call('get', value, name);
    name.dispose();
    if ('thrown' in answer) {
      answer.thrown.dispose();
      return undefined;
    }
    const words =
      this.context.typeof(answer.value) === 'string'
        ? this.context.getString(answer.value)
        : undefined;
    answer.value.dispose();
    return words;
  }

  /** What a thrown or rejected value says: an error's `message` and `stack`, else its text. */
  describe(thrown: QuickJSHandle): { message: string; stack?: string } {
    const kind = this.context.typeof(thrown);
    if (kind === 'object' || kind === 'function') {
      const message = this.stringProperty(thrown, 'message');
      const stack = this.stringProperty(thrown, 'stack');
      if (message !== undefined) {
        return stack === undefined ? { message } : { message, stack };
      }
    }
    return { message: this.text(thrown) ?? 'a value that cannot be shown' };
  }

  dispose(): void {
    for (const name of NAMES) this.functions[name].dispose();
  }
}

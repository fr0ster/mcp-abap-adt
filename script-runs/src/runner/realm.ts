/**
 * The guest realm's own intrinsics, taken before any script code runs.
 *
 * The runner reads guest values through these functions, called with
 * `callFunction`, never through a global the script could have replaced:
 * a property read that runs a getter, a `toJSON` call, `Object.keys`,
 * `Array.isArray`, the primitive a wrapper object holds, `String(value)`,
 * `JSON.parse` of a tool's result, the async function the script's body
 * becomes, a `Set` the JSON walk keeps its open containers in, and
 * `Object.is` — the engine's own SameValue, which quickjs-wasi does not
 * offer the host. A guest exception in any of them comes back as a thrown
 * handle, never as a host exception.
 */

import type { JSException, JSValueHandle, QuickJS } from 'quickjs-wasi' with {
  'resolution-mode': 'import',
};

/**
 * What the realm needs of quickjs-wasi as the worker loaded it (`import()`:
 * the package is an ES module, the runner CommonJS): its exception class.
 */
export interface Engine {
  readonly JSException: typeof JSException;
}

/** A guest value as the runner holds it: owned, disposed by its holder. */
export type QuickJSHandle = JSValueHandle;

/**
 * The engine calls the runner makes on guest values, over one quickjs-wasi
 * VM. Reading a string or a number never runs guest code: a string is read
 * only when its `typeof` is `string`, a number only from a number.
 */
export class GuestContext {
  constructor(readonly vm: QuickJS) {}

  get true(): QuickJSHandle {
    return this.vm.true;
  }

  get null(): QuickJSHandle {
    return this.vm.null;
  }

  get undefined(): QuickJSHandle {
    return this.vm.undefined;
  }

  get global(): QuickJSHandle {
    return this.vm.global;
  }

  newString(text: string): QuickJSHandle {
    return this.vm.newString(text);
  }

  newNumber(value: number): QuickJSHandle {
    return this.vm.newNumber(value);
  }

  typeof(value: QuickJSHandle): string {
    return this.vm.typeof(value);
  }

  /** The text of a string value (its `typeof` checked first by the caller). */
  getString(value: QuickJSHandle): string {
    return value.toString();
  }

  /** The number of a number value. */
  getNumber(value: QuickJSHandle): number {
    return value.toNumber();
  }
}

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
  const freeze = Object.freeze;
  const ErrorOf = Error;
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
    callOf: (hostCall) => (name, args, options) => {
      try { return hostCall(name, args, options); }
      catch (e) { return reject(new TypeErrorOf(e.message)); }
    },
    run: (body) => new AsyncFunction(body)(),
    newSet: () => new SetOf(),
    setHas: (s, v) => apply(setHas, s, [v]),
    setAdd: (s, v) => { apply(setAdd, s, [v]); },
    setDelete: (s, v) => { apply(setDelete, s, [v]); },
    is: (a, b) => (objectIs(a, b) ? 1 : 0),
    capabilitiesOf: (s) => () => parse(s),
    rfcStatus: (s) => {
      const status = parse(s);
      freeze(status.modules);
      return freeze(status);
    },
    rfcAnswer: (s) => {
      const answer = parse(s);
      if (answer.error === undefined) return answer.outputs;
      const failure = answer.error;
      const error = new ErrorOf(failure.message);
      const names = keys(failure);
      for (let i = 0; i < names.length; i += 1) {
        if (names[i] !== 'message') error[names[i]] = failure[names[i]];
      }
      throw error;
    },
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
  'callOf',
  'run',
  'newSet',
  'setHas',
  'setAdd',
  'setDelete',
  'is',
  'capabilitiesOf',
  'rfcStatus',
  'rfcAnswer',
] as const;

type Name = (typeof NAMES)[number];

/** A guest call's answer: its value, or what it threw. Both are the caller's to dispose. */
export type GuestCall = { value: QuickJSHandle } | { thrown: QuickJSHandle };

/** The realm's intrinsics, callable from the host. */
export class GuestRealm {
  private readonly functions: Record<Name, QuickJSHandle>;

  private constructor(
    readonly context: GuestContext,
    private readonly guestException: typeof JSException,
    functions: Record<Name, QuickJSHandle>,
  ) {
    this.functions = functions;
  }

  /** Throws `thrown` (a guest value) into the guest, from a host function. */
  throwGuest(thrown: QuickJSHandle): never {
    throw new this.guestException(thrown);
  }

  /** Whether `thrown` is a guest exception (the engine's `JSException`). */
  isGuestException(thrown: unknown): thrown is JSException {
    return thrown instanceof this.guestException;
  }

  /** Takes the intrinsics of `vm`; call before any script code runs. */
  static take(vm: QuickJS, engine: Engine): GuestRealm {
    // Our own code over a fresh VM: a throw here is the runner's.
    const table = vm.evalCode(INTRINSICS, 'runner-intrinsics.js');
    const read = (name: Name): QuickJSHandle => table.getProp(name);
    const functions: Record<Name, QuickJSHandle> = {
      get: read('get'),
      invoke: read('invoke'),
      keys: read('keys'),
      isArray: read('isArray'),
      unbox: read('unbox'),
      text: read('text'),
      toNumber: read('toNumber'),
      parse: read('parse'),
      callOf: read('callOf'),
      run: read('run'),
      newSet: read('newSet'),
      setHas: read('setHas'),
      setAdd: read('setAdd'),
      setDelete: read('setDelete'),
      is: read('is'),
      capabilitiesOf: read('capabilitiesOf'),
      rfcStatus: read('rfcStatus'),
      rfcAnswer: read('rfcAnswer'),
    };
    table.dispose();
    return new GuestRealm(new GuestContext(vm), engine.JSException, functions);
  }

  /**
   * Calls the intrinsic `name` with `args`. A guest exception comes back as
   * its thrown handle (the caller's to dispose); a host exception — the
   * worker's own stack exhausted, the VM gone — is thrown on.
   */
  call(name: Name, ...args: QuickJSHandle[]): GuestCall {
    const { vm } = this.context;
    try {
      return {
        value: vm.callFunction(this.functions[name], vm.undefined, ...args),
      };
    } catch (thrown) {
      if (this.isGuestException(thrown)) return { thrown: thrown.handle };
      throw thrown;
    }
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

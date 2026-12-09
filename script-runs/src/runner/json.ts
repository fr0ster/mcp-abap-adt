/**
 * The one JSON rule (spec §3.4), over guest handles: a value crosses as
 * JSON.stringify then JSON.parse would carry it — a `toJSON` honoured, a
 * wrapper object unwrapped, an array's `length` read with ToLength, an
 * object's own enumerable string keys in their order. An object's member
 * whose value is `undefined` is left out, as JSON.stringify leaves it out
 * (the owner's ruling, issue #460): to every JS consumer an absent key and a
 * key holding `undefined` are the same. Every other value JSON cannot
 * represent as it is (`undefined` as an array element, a function, a symbol,
 * a bigint, NaN, ±Infinity, a cycle) is an error naming its path
 * (`$.items[3].size`), never dropped or changed. A top-level `undefined`
 * converts to no value; the caller decides what that means.
 *
 * The walk reads the guest value itself, through the realm's intrinsics; it
 * never dumps it. It is iterative (spec §3.3): an explicit stack of the
 * containers being converted, so a value of any depth converts without
 * growing the host's call stack. `jsonText` writes a converted value the
 * same way.
 */

import type { QuickJSHandle } from 'quickjs-emscripten-core';
import type { GuestRealm } from './realm';
import type { JsonValue } from './wire';

/** A conversion: the value (`undefined` for a top-level `undefined`), or an error naming its path. */
export type Converted =
  | { readonly ok: true; readonly value: JsonValue | undefined }
  | { readonly ok: false; readonly error: string };

/** Whether `key` reads as an identifier, so its path is `.key`. */
function isIdentifier(key: string): boolean {
  if (key.length === 0) return false;
  for (let i = 0; i < key.length; i += 1) {
    const c = key[i] ?? '';
    const letter =
      (c >= 'a' && c <= 'z') ||
      (c >= 'A' && c <= 'Z') ||
      c === '_' ||
      c === '$';
    if (!letter && (i === 0 || c < '0' || c > '9')) return false;
  }
  return true;
}

/** The path of property `key` below `path`. */
export function propertyPath(path: string, key: string): string {
  return isIdentifier(key)
    ? `${path}.${key}`
    : `${path}[${JSON.stringify(key)}]`;
}

const refusal = (path: string, what: string): string =>
  `${path} is ${what}, which JSON cannot represent`;

/** ToLength: an integer in [0, 2^53 - 1]; NaN is 0. */
function toLength(length: number): number {
  if (Number.isNaN(length) || length <= 0) return 0;
  return Math.min(Math.floor(length), Number.MAX_SAFE_INTEGER);
}

/** A container being converted: its handles, its place, what is built so far. */
interface Frame {
  /** The container's value, after `toJSON` and unboxing. */
  readonly value: QuickJSHandle;
  /** Every handle this frame holds, `value` among them. */
  readonly owned: QuickJSHandle[];
  readonly path: string;
  /** The array's items, or `undefined` for an object. */
  readonly items: JsonValue[] | undefined;
  /** The object's keys, in order; empty for an array. */
  readonly keys: string[];
  readonly entries: Array<[string, JsonValue]>;
  readonly count: number;
  next: number;
}

/** A value prepared for the walk: a leaf converted, a container to enter, or an error. */
type Prepared =
  | { readonly leaf: JsonValue | undefined }
  | { readonly frame: Frame }
  | { readonly error: string };

/** The conversion of `value` (owned by the caller) under the one JSON rule. */
export function toJsonValue(
  realm: GuestRealm,
  value: QuickJSHandle,
  path = '$',
): Converted {
  return new Walk(realm).run(value, path);
}

class Walk {
  /** The containers being converted, outermost first. */
  private readonly stack: Frame[] = [];
  /** The same containers in a guest `Set`: a repeat is a cycle, found in constant time. */
  private open: QuickJSHandle | undefined;

  constructor(private readonly realm: GuestRealm) {}

  /** Enters `frame`: on the stack and in the open set. */
  private push(frame: Frame): void {
    this.stack.push(frame);
    if (this.open !== undefined) this.mark('setAdd', frame.value);
  }

  /** Leaves the innermost frame. */
  private pop(): void {
    const frame = this.stack.pop();
    if (frame === undefined) return;
    if (this.open !== undefined) this.mark('setDelete', frame.value);
    for (const each of frame.owned) each.dispose();
  }

  private mark(name: 'setAdd' | 'setDelete', value: QuickJSHandle): void {
    if (this.open === undefined) return;
    const done = this.realm.call(name, this.open, value);
    // Our own Set over an object: it does not throw.
    if ('thrown' in done) done.thrown.dispose();
    else done.value.dispose();
  }

  /** Whether `value` is a container already open on the path from the root. */
  private isOpen(value: QuickJSHandle): boolean {
    if (this.open === undefined) {
      const created = this.realm.call('newSet');
      if ('thrown' in created) {
        created.thrown.dispose();
        return false;
      }
      // Created at the first container, before any frame is entered.
      this.open = created.value;
    }
    const found = this.realm.call('setHas', this.open, value);
    if ('thrown' in found) {
      found.thrown.dispose();
      return false;
    }
    const open = this.realm.context.sameValue(
      found.value,
      this.realm.context.true,
    );
    found.value.dispose();
    return open;
  }

  run(root: QuickJSHandle, path: string): Converted {
    try {
      // The root handle is the caller's: the walk does not own it.
      const first = this.prepare(root, [], path, '');
      if ('error' in first) return { ok: false, error: first.error };
      if ('leaf' in first) return { ok: true, value: first.leaf };
      this.push(first.frame);
      for (;;) {
        const frame = this.stack[this.stack.length - 1];
        if (frame === undefined) return { ok: false, error: path };
        if (frame.next >= frame.count) {
          this.pop();
          const built: JsonValue =
            frame.items ?? Object.fromEntries(frame.entries);
          const parent = this.stack[this.stack.length - 1];
          if (parent === undefined) return { ok: true, value: built };
          this.attach(parent, built);
          continue;
        }
        const child = this.child(frame);
        if ('error' in child) return { ok: false, error: child.error };
        if ('frame' in child) {
          this.push(child.frame);
          continue;
        }
        if (child.leaf === undefined) {
          // An object's member holding `undefined` is left out.
          if (frame.items === undefined) {
            frame.next += 1;
            continue;
          }
          return {
            ok: false,
            error: refusal(this.childPath(frame), 'undefined'),
          };
        }
        this.attach(frame, child.leaf);
      }
    } finally {
      while (this.stack.length > 0) this.pop();
      this.open?.dispose();
    }
  }

  /** Adds `value` as `frame`'s next member. */
  private attach(frame: Frame, value: JsonValue): void {
    if (frame.items !== undefined) frame.items.push(value);
    else frame.entries.push([frame.keys[frame.next] ?? '', value]);
    frame.next += 1;
  }

  private childKey(frame: Frame): string {
    return frame.items !== undefined
      ? String(frame.next)
      : (frame.keys[frame.next] ?? '');
  }

  private childPath(frame: Frame): string {
    return frame.items !== undefined
      ? `${frame.path}[${frame.next}]`
      : propertyPath(frame.path, this.childKey(frame));
  }

  /** Reads `frame`'s next member and prepares it. */
  private child(frame: Frame): Prepared {
    const { context } = this.realm;
    const key = this.childKey(frame);
    const path = this.childPath(frame);
    const keyHandle =
      frame.items !== undefined
        ? context.newNumber(frame.next)
        : context.newString(key);
    const read = this.realm.call('get', frame.value, keyHandle);
    keyHandle.dispose();
    if ('thrown' in read) return this.threw(path, read.thrown);
    return this.prepare(read.value, [read.value], path, key);
  }

  private threw(path: string, thrown: QuickJSHandle): Prepared {
    const { message } = this.realm.describe(thrown);
    thrown.dispose();
    return { error: `${path} could not be read: ${message}` };
  }

  /**
   * `toJSON`, unboxing, then the value's kind. `owned` holds the handles
   * the walk owns for this value; a leaf or an error disposes them, a
   * container's frame takes them.
   */
  private prepare(
    handle: QuickJSHandle,
    owned: QuickJSHandle[],
    path: string,
    key: string,
  ): Prepared {
    let kept = false;
    try {
      const prepared = this.prepareOwned(handle, owned, path, key);
      kept = 'frame' in prepared;
      return prepared;
    } finally {
      if (!kept) for (const each of owned) each.dispose();
    }
  }

  private prepareOwned(
    handle: QuickJSHandle,
    owned: QuickJSHandle[],
    path: string,
    key: string,
  ): Prepared {
    const { context } = this.realm;
    let value = handle;
    const isObject = (h: QuickJSHandle): boolean =>
      context.typeof(h) === 'object' && !context.sameValue(h, context.null);

    // toJSON, as JSON.stringify asks it: of an object or a bigint.
    if (isObject(value) || context.typeof(value) === 'bigint') {
      const name = context.newString('toJSON');
      const toJSON = this.realm.call('get', value, name);
      name.dispose();
      if ('thrown' in toJSON) return this.threw(path, toJSON.thrown);
      owned.push(toJSON.value);
      if (context.typeof(toJSON.value) === 'function') {
        const keyHandle = context.newString(key);
        const called = this.realm.call(
          'invoke',
          toJSON.value,
          value,
          keyHandle,
        );
        keyHandle.dispose();
        if ('thrown' in called) return this.threw(path, called.thrown);
        owned.push(called.value);
        value = called.value;
      }
    }
    // A Number, String, Boolean or BigInt object is its primitive.
    if (isObject(value)) {
      const unboxed = this.realm.call('unbox', value);
      if ('thrown' in unboxed) return this.threw(path, unboxed.thrown);
      owned.push(unboxed.value);
      value = unboxed.value;
    }

    switch (context.typeof(value)) {
      case 'undefined':
        // The caller decides: the root converts to no value, an object's
        // member is left out, an array's element is refused.
        return { leaf: undefined };
      case 'function':
        return { error: refusal(path, 'a function') };
      case 'symbol':
        return { error: refusal(path, 'a symbol') };
      case 'bigint':
        return { error: refusal(path, 'a bigint') };
      case 'string':
        return { leaf: context.getString(value) };
      case 'boolean':
        return { leaf: context.sameValue(value, context.true) };
      case 'number': {
        const number = context.getNumber(value);
        if (Number.isNaN(number)) return { error: refusal(path, 'NaN') };
        if (number === Number.POSITIVE_INFINITY) {
          return { error: refusal(path, 'Infinity') };
        }
        if (number === Number.NEGATIVE_INFINITY) {
          return { error: refusal(path, '-Infinity') };
        }
        return { leaf: number };
      }
      case 'object':
        if (context.sameValue(value, context.null)) return { leaf: null };
        return this.container(value, owned, path);
      default:
        return {
          error: refusal(path, `a value of type ${context.typeof(value)}`),
        };
    }
  }

  /** An array or an object, entered once on the path from the root. */
  private container(
    value: QuickJSHandle,
    owned: QuickJSHandle[],
    path: string,
  ): Prepared {
    const { context } = this.realm;
    if (this.isOpen(value)) {
      return { error: refusal(path, 'a cycle') };
    }
    const isArray = this.realm.call('isArray', value);
    if ('thrown' in isArray) return this.threw(path, isArray.thrown);
    const array = context.sameValue(isArray.value, context.true);
    isArray.value.dispose();
    if (array) {
      const length = this.length(value, path);
      if (typeof length !== 'number') return length;
      return {
        frame: {
          value,
          owned,
          path,
          items: [],
          keys: [],
          entries: [],
          count: toLength(length),
          next: 0,
        },
      };
    }
    const keys = this.keys(value, path);
    if (!Array.isArray(keys)) return keys;
    return {
      frame: {
        value,
        owned,
        path,
        items: undefined,
        keys,
        entries: [],
        count: keys.length,
        next: 0,
      },
    };
  }

  /** `value.length` through ToNumber, as ToLength asks it. */
  private length(value: QuickJSHandle, path: string): number | Prepared {
    const { context } = this.realm;
    const name = context.newString('length');
    const read = this.realm.call('get', value, name);
    name.dispose();
    if ('thrown' in read) return this.threw(path, read.thrown);
    const number = this.realm.call('toNumber', read.value);
    read.value.dispose();
    if ('thrown' in number) return this.threw(path, number.thrown);
    const length = context.getNumber(number.value);
    number.value.dispose();
    return length;
  }

  /** `Object.keys(value)` as host strings. */
  private keys(value: QuickJSHandle, path: string): string[] | Prepared {
    const { context } = this.realm;
    const keys = this.realm.call('keys', value);
    if ('thrown' in keys) return this.threw(path, keys.thrown);
    try {
      const count = this.length(keys.value, path);
      if (typeof count !== 'number') return count;
      const names: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const index = context.newNumber(i);
        const read = this.realm.call('get', keys.value, index);
        index.dispose();
        if ('thrown' in read) return this.threw(path, read.thrown);
        names.push(context.getString(read.value));
        read.value.dispose();
      }
      return names;
    } finally {
      keys.value.dispose();
    }
  }
}

/**
 * Plain JSON data as the runner writes it: a converted value or one of the
 * wire's messages. A member that is `undefined` is left out, as
 * JSON.stringify leaves it out.
 */
export type JsonData =
  | null
  | boolean
  | number
  | string
  | readonly JsonData[]
  | { readonly [key: string]: JsonData | undefined };

/**
 * `JSON.stringify(value)` for plain JSON data, written without recursion:
 * a value of any depth is written without growing the host's call stack.
 */
export function jsonText(value: JsonData): string {
  const parts: string[] = [];
  // Each entry: a value to write, or a literal piece of text.
  const work: Array<{ value: JsonData } | { text: string }> = [{ value }];
  for (;;) {
    const item = work.pop();
    if (item === undefined) return parts.join('');
    if ('text' in item) {
      parts.push(item.text);
      continue;
    }
    const current = item.value;
    if (current === null || typeof current !== 'object') {
      parts.push(JSON.stringify(current));
      continue;
    }
    // Pushed in reverse, so they pop in order.
    if (isList(current)) {
      work.push({ text: ']' });
      for (let i = current.length - 1; i >= 0; i -= 1) {
        work.push({ value: current[i] ?? null });
        if (i > 0) work.push({ text: ',' });
      }
      work.push({ text: '[' });
      continue;
    }
    const members: Array<[string, JsonData]> = [];
    for (const key of Object.keys(current)) {
      const member = current[key];
      if (member !== undefined) members.push([key, member]);
    }
    work.push({ text: '}' });
    for (let i = members.length - 1; i >= 0; i -= 1) {
      const [key, member] = members[i] ?? ['', null];
      work.push({ value: member });
      work.push({ text: `${JSON.stringify(key)}:` });
      if (i > 0) work.push({ text: ',' });
    }
    work.push({ text: '{' });
  }
}

function isList(
  value: Exclude<JsonData, null | boolean | number | string>,
): value is readonly JsonData[] {
  return Array.isArray(value);
}

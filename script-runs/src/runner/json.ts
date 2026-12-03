/**
 * The one JSON rule (spec §3.4), over guest handles: a value crosses as
 * JSON.stringify then JSON.parse would carry it — a `toJSON` honoured, a
 * wrapper object unwrapped, an object's own enumerable string keys in their
 * order — and every value JSON cannot represent as it is (`undefined` inside
 * an object or array, a function, a symbol, a bigint, NaN, ±Infinity, a
 * cycle) is an error naming its path (`$.items[3].size`), never dropped or
 * changed. A top-level `undefined` converts to no value; the caller decides
 * what that means.
 *
 * The walk reads the guest value itself, through the realm's intrinsics; it
 * never dumps it.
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

const refused = (path: string, what: string): Converted => ({
  ok: false,
  error: `${path} is ${what}, which JSON cannot represent`,
});

/** The conversion of `value` (owned by the caller) under the one JSON rule. */
export function toJsonValue(
  realm: GuestRealm,
  value: QuickJSHandle,
  path = '$',
): Converted {
  return new Walk(realm).convert(value, path, '');
}

class Walk {
  /** The objects being converted, outermost first: a repeat is a cycle. */
  private readonly ancestors: QuickJSHandle[] = [];

  constructor(private readonly realm: GuestRealm) {}

  convert(handle: QuickJSHandle, path: string, key: string): Converted {
    const owned: QuickJSHandle[] = [];
    try {
      return this.convertOwned(handle, path, key, owned);
    } finally {
      for (const each of owned) each.dispose();
    }
  }

  private threw(path: string, thrown: QuickJSHandle): Converted {
    const { message } = this.realm.describe(thrown);
    thrown.dispose();
    return { ok: false, error: `${path} could not be read: ${message}` };
  }

  private convertOwned(
    handle: QuickJSHandle,
    path: string,
    key: string,
    owned: QuickJSHandle[],
  ): Converted {
    const { context } = this.realm;
    let value = handle;
    const isObject = (h: QuickJSHandle): boolean =>
      context.typeof(h) === 'object' && !context.sameValue(h, context.null);

    // toJSON, as JSON.stringify asks it: of an object or a bigint.
    if (isObject(value) || context.typeof(value) === 'bigint') {
      const name = context.newString('toJSON');
      owned.push(name);
      const toJSON = this.realm.call('get', value, name);
      if ('thrown' in toJSON) return this.threw(path, toJSON.thrown);
      owned.push(toJSON.value);
      if (context.typeof(toJSON.value) === 'function') {
        const keyHandle = context.newString(key);
        owned.push(keyHandle);
        const called = this.realm.call(
          'invoke',
          toJSON.value,
          value,
          keyHandle,
        );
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
        // Only the root, entered with no ancestor, may be undefined.
        return this.ancestors.length === 0
          ? { ok: true, value: undefined }
          : refused(path, 'undefined');
      case 'function':
        return refused(path, 'a function');
      case 'symbol':
        return refused(path, 'a symbol');
      case 'bigint':
        return refused(path, 'a bigint');
      case 'string':
        return { ok: true, value: context.getString(value) };
      case 'boolean':
        return { ok: true, value: context.sameValue(value, context.true) };
      case 'number': {
        const number = context.getNumber(value);
        if (Number.isNaN(number)) return refused(path, 'NaN');
        if (number === Number.POSITIVE_INFINITY) {
          return refused(path, 'Infinity');
        }
        if (number === Number.NEGATIVE_INFINITY) {
          return refused(path, '-Infinity');
        }
        return { ok: true, value: number };
      }
      case 'object':
        if (context.sameValue(value, context.null)) {
          return { ok: true, value: null };
        }
        return this.container(value, path);
      default:
        return refused(path, `a value of type ${context.typeof(value)}`);
    }
  }

  /** An array or an object, entered once on the path from the root. */
  private container(value: QuickJSHandle, path: string): Converted {
    const { context } = this.realm;
    if (this.ancestors.some((each) => context.sameValue(each, value))) {
      return refused(path, 'a cycle');
    }
    this.ancestors.push(value);
    try {
      const isArray = this.realm.call('isArray', value);
      if ('thrown' in isArray) return this.threw(path, isArray.thrown);
      const array = context.sameValue(isArray.value, context.true);
      isArray.value.dispose();
      return array ? this.array(value, path) : this.object(value, path);
    } finally {
      this.ancestors.pop();
    }
  }

  /** `value[key]` through the intrinsic, then converted at `path`. */
  private member(
    value: QuickJSHandle,
    key: string,
    keyHandle: QuickJSHandle,
    path: string,
  ): Converted {
    const read = this.realm.call('get', value, keyHandle);
    if ('thrown' in read) return this.threw(path, read.thrown);
    try {
      return this.convert(read.value, path, key);
    } finally {
      read.value.dispose();
    }
  }

  private array(value: QuickJSHandle, path: string): Converted {
    const { context } = this.realm;
    const lengthKey = context.newString('length');
    const length = this.realm.call('get', value, lengthKey);
    lengthKey.dispose();
    if ('thrown' in length) return this.threw(path, length.thrown);
    const count =
      context.typeof(length.value) === 'number'
        ? context.getNumber(length.value)
        : 0;
    length.value.dispose();
    const items: JsonValue[] = [];
    for (let i = 0; i < count; i += 1) {
      const index = context.newNumber(i);
      const item = this.member(value, String(i), index, `${path}[${i}]`);
      index.dispose();
      if (!item.ok) return item;
      if (item.value === undefined)
        return refused(`${path}[${i}]`, 'undefined');
      items.push(item.value);
    }
    return { ok: true, value: items };
  }

  private object(value: QuickJSHandle, path: string): Converted {
    const { context } = this.realm;
    const keys = this.realm.call('keys', value);
    if ('thrown' in keys) return this.threw(path, keys.thrown);
    try {
      const lengthKey = context.newString('length');
      const length = this.realm.call('get', keys.value, lengthKey);
      lengthKey.dispose();
      if ('thrown' in length) return this.threw(path, length.thrown);
      const count = context.getNumber(length.value);
      length.value.dispose();
      const entries: Array<[string, JsonValue]> = [];
      for (let i = 0; i < count; i += 1) {
        const index = context.newNumber(i);
        const keyRead = this.realm.call('get', keys.value, index);
        index.dispose();
        if ('thrown' in keyRead) return this.threw(path, keyRead.thrown);
        const key = context.getString(keyRead.value);
        const where = propertyPath(path, key);
        const member = this.member(value, key, keyRead.value, where);
        keyRead.value.dispose();
        if (!member.ok) return member;
        if (member.value === undefined) return refused(where, 'undefined');
        entries.push([key, member.value]);
      }
      return { ok: true, value: Object.fromEntries(entries) };
    } finally {
      keys.value.dispose();
    }
  }
}

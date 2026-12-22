/**
 * The assertions the moved tests use beside `node:assert/strict` (spec §6.2),
 * each checking the property the Jest matcher it replaces checked, never
 * looser. Runner-neutral: it imports only `node:assert` and `node:util`, and
 * a failure is an `AssertionError`, which Jest reports as a failure too.
 *
 * Each clause is proven by a case of its own in
 * `unit/helpers/assertions.test.ts`.
 *
 * A value a Jest matcher accepted untyped is `unknown` here, as Jest took it.
 */
import assert from 'node:assert/strict';
import { inspect } from 'node:util';

/** What a thrown value is checked against. */
export type ThrowExpectation =
  | string
  | RegExp
  | (abstract new (
      ...a: never[]
    ) => unknown)
  | Error;

/** A value's text in a failure message. */
const shown = (value: unknown): string => inspect(value, { depth: 4 });

function fail(
  message: string,
  actual: unknown,
  expected: unknown,
  operator: string,
): never {
  throw new assert.AssertionError({ message, actual, expected, operator });
}

// ---------------------------------------------------------------------------
// Asymmetric matchers (Jest's expect.objectContaining & co.)

const ASYMMETRIC = Symbol('assertions: asymmetric matcher');

/** A value that matches by its own rule wherever an expected value is compared. */
export interface Asymmetric {
  readonly [ASYMMETRIC]: true;
  readonly name: string;
  /** `lenient`: Jest's own equality inside, as a negation compares (lenientEquals). */
  matches(actual: unknown, lenient?: boolean): boolean;
}

function asymmetric(
  name: string,
  matches: (actual: unknown, lenient?: boolean) => boolean,
): Asymmetric {
  return {
    [ASYMMETRIC]: true,
    name,
    matches,
    [inspect.custom]: () => name,
  } as Asymmetric;
}

function isAsymmetric(value: unknown): value is Asymmetric {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<symbol, unknown>)[ASYMMETRIC] === true
  );
}

/** Jest's `expect.objectContaining(o)`: every property of `o` present and equal. */
export function objectContaining(expected: object): Asymmetric {
  return asymmetric(
    `objectContaining(${shown(expected)})`,
    (actual, lenient = false) => {
      if (typeof actual !== 'object' || actual === null) return false;
      const same = lenient ? lenientEquals : equals;
      for (const key of Reflect.ownKeys(expected)) {
        if (!Object.prototype.propertyIsEnumerable.call(expected, key))
          continue;
        // Jest's objectContaining reads the whole prototype chain,
        // Object.prototype included.
        if (!(key in Object(actual))) return false;
        if (!same(Reflect.get(actual, key), Reflect.get(expected, key)))
          return false;
      }
      return true;
    },
  );
}

/** Jest's `expect.arrayContaining(a)`: every element of `a` has an equal element. */
export function arrayContaining(expected: readonly unknown[]): Asymmetric {
  return asymmetric(
    `arrayContaining(${shown(expected)})`,
    (actual, lenient = false) => {
      if (!Array.isArray(actual)) return false;
      const same = lenient ? lenientEquals : equals;
      return expected.every((want) => actual.some((got) => same(got, want)));
    },
  );
}

/** Jest's `expect.stringContaining(s)`. */
export function stringContaining(expected: string): Asymmetric {
  return asymmetric(
    `stringContaining(${shown(expected)})`,
    (actual) => typeof actual === 'string' && actual.includes(expected),
  );
}

/** Jest's `expect.stringMatching(re | s)`. */
export function stringMatching(expected: RegExp | string): Asymmetric {
  const re = typeof expected === 'string' ? new RegExp(expected) : expected;
  return asymmetric(
    `stringMatching(${shown(expected)})`,
    (actual) => typeof actual === 'string' && re.test(actual),
  );
}

/**
 * Jest's `expect.any(C)`: `typeof` for the primitive wrappers (`String`,
 * `Number`, `Boolean`, `Function`, `Symbol`, `BigInt`, `Object` for any
 * object), `instanceof` otherwise.
 */
export function any(
  expected: abstract new (...a: never[]) => unknown,
): Asymmetric {
  return asymmetric(`any(${expected.name})`, (actual) => {
    if (expected === (String as unknown))
      return typeof actual === 'string' || actual instanceof String;
    if (expected === (Number as unknown))
      return typeof actual === 'number' || actual instanceof Number;
    if (expected === (Boolean as unknown))
      return typeof actual === 'boolean' || actual instanceof Boolean;
    if (expected === (Function as unknown))
      return typeof actual === 'function' || actual instanceof Function;
    if (expected === (Symbol as unknown))
      return typeof actual === 'symbol' || actual instanceof Symbol;
    if (expected === (BigInt as unknown))
      return typeof actual === 'bigint' || actual instanceof BigInt;
    if (expected === (Object as unknown))
      return typeof actual === 'object' && actual !== null;
    return actual instanceof expected;
  });
}

/** Jest's `expect.anything()`: anything but `null` and `undefined`. */
export function anything(): Asymmetric {
  return asymmetric(
    'anything()',
    (actual) => actual !== null && actual !== undefined,
  );
}

// ---------------------------------------------------------------------------
// Jest's recursive equality (toEqual)

/**
 * toMatchObject's lookup: whether `key` is a property of `value`, own or
 * inherited, as Jest's `hasPropertyInObject` — the prototype chain up to,
 * not including, `Object.prototype` (objectContaining reads the whole chain).
 */
function hasProperty(value: unknown, key: string | symbol): boolean {
  if (value === null || value === undefined) return false;
  for (
    let o: object | null = Object(value) as object;
    o !== null && o !== Object.prototype;
    o = Object.getPrototypeOf(o)
  ) {
    if (Object.hasOwn(o, key)) return true;
  }
  return false;
}

/** Own enumerable string keys and enumerable symbols whose value is not undefined. */
function definedKeys(value: object): Array<string | symbol> {
  const keys: Array<string | symbol> = Object.keys(value);
  for (const s of Object.getOwnPropertySymbols(value)) {
    if (Object.prototype.propertyIsEnumerable.call(value, s)) keys.push(s);
  }
  return keys.filter((k) => Reflect.get(value, k) !== undefined);
}

const tag = (value: unknown): string => Object.prototype.toString.call(value);

function isIterableObject(value: unknown): value is Iterable<unknown> & object {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] ===
      'function'
  );
}

function iterableEquals(
  a: Iterable<unknown> & object,
  b: Iterable<unknown> & object,
  seen: Array<[unknown, unknown]>,
  lenient: boolean,
): boolean {
  if (a.constructor !== b.constructor) return false;
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const x of a) {
      if (b.has(x)) continue;
      let found = false;
      for (const y of b) {
        if (equalsAt(x, y, seen, lenient)) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
      if (b.has(k) && equalsAt(v, b.get(k), seen, lenient)) continue;
      let found = false;
      for (const [k2, v2] of b) {
        if (equalsAt(k, k2, seen, lenient) && equalsAt(v, v2, seen, lenient)) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    return true;
  }
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const na = ia.next();
    const nb = ib.next();
    if (na.done || nb.done) return na.done === nb.done;
    if (!equalsAt(na.value, nb.value, seen, lenient)) return false;
  }
}

function equalsAt(
  a: unknown,
  b: unknown,
  seen: Array<[unknown, unknown]>,
  lenient: boolean,
): boolean {
  if (isAsymmetric(b)) return b.matches(a, lenient);
  if (isAsymmetric(a)) return a.matches(b, lenient);
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    if (typeof a === 'function' || typeof b === 'function') return false;
    return false;
  }
  const ta = tag(a);
  if (ta !== tag(b)) return false;
  switch (ta) {
    case '[object Boolean]':
    case '[object String]':
    case '[object Number]':
      return Object.is((a as object).valueOf(), (b as object).valueOf());
    case '[object Date]': {
      const x = (a as Date).getTime();
      const y = (b as Date).getTime();
      return Object.is(x, y);
    }
    case '[object RegExp]':
      return (
        (a as RegExp).source === (b as RegExp).source &&
        (a as RegExp).flags === (b as RegExp).flags
      );
  }
  if (a instanceof Error && b instanceof Error) return a.message === b.message;
  for (const [x, y] of seen) {
    if (x === a) return y === b;
  }
  const next: Array<[unknown, unknown]> = [...seen, [a, b]];
  if (isIterableObject(a) && isIterableObject(b))
    return iterableEquals(a, b, next, lenient);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  // Stricter than Jest, which ignores an array's undefined tail: the
  // positive form compares lengths; the lenient one (every negation) does not.
  if (!lenient && Array.isArray(a) && Array.isArray(b) && a.length !== b.length)
    return false;
  // The same own keys, each defined value equal: an inherited property does
  // not stand in for an own one.
  const ka = definedKeys(a);
  const kb = new Set(definedKeys(b));
  if (ka.length !== kb.size) return false;
  for (const k of ka) {
    if (!kb.has(k)) return false;
    if (!equalsAt(Reflect.get(a, k), Reflect.get(b, k), next, lenient))
      return false;
  }
  return true;
}

/**
 * Jest's `equals` as `toEqual` uses it: recursive, ignoring properties whose
 * value is `undefined` and prototypes (a class instance equals a plain object
 * with its fields), comparing boxed primitives, `Date` and `RegExp` by value,
 * an `Error` by its message, `Set` and `Map` by their members in any order,
 * other iterables element by element, and honouring asymmetric matchers.
 */
export function equals(a: unknown, b: unknown): boolean {
  return equalsAt(a, b, [], false);
}

/**
 * Jest's `equals` itself, which an array's undefined tail does not change
 * (`[1]` equals `[1, undefined]`). Every negation uses it, so a negation is
 * never looser than Jest's: what Jest calls equal, a `not` form refuses.
 */
function lenientEquals(a: unknown, b: unknown): boolean {
  return equalsAt(a, b, [], true);
}

/** Jest's `expect(actual).toEqual(expected)`. */
export function assertEqual(actual: unknown, expected: unknown): void {
  if (!equals(actual, expected)) {
    fail(
      `expected ${shown(actual)} to equal ${shown(expected)}`,
      actual,
      expected,
      'toEqual',
    );
  }
}

/** Jest's `expect(actual).not.toEqual(expected)`. */
export function assertNotEqual(actual: unknown, expected: unknown): void {
  if (lenientEquals(actual, expected)) {
    fail(
      `expected ${shown(actual)} not to equal ${shown(expected)}`,
      actual,
      expected,
      'not.toEqual',
    );
  }
}

// ---------------------------------------------------------------------------
// assertMatchObject (Jest's toMatchObject)

function isPlainName(key: string): boolean {
  if (key === '') return false;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    const letter =
      (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
    const digit = c >= 48 && c <= 57;
    if (!letter && !(i > 0 && digit)) return false;
  }
  return true;
}

function memberPath(path: string, key: string | symbol): string {
  if (typeof key === 'symbol') return `${path}[${String(key)}]`;
  return isPlainName(key)
    ? `${path}.${key}`
    : `${path}[${JSON.stringify(key)}]`;
}

function mismatch(path: string, actual: unknown, expected: unknown): never {
  return fail(
    `${path}: expected ${shown(expected)}, received ${shown(actual)}`,
    actual,
    expected,
    'toMatchObject',
  );
}

/** The subset rule, answering the first mismatch's path or undefined. */
function subsetAt(
  path: string,
  actual: unknown,
  expected: unknown,
  lenient = false,
): void {
  const same = lenient ? lenientEquals : equals;
  if (isAsymmetric(expected)) {
    if (!expected.matches(actual, lenient)) mismatch(path, actual, expected);
    return;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length)
      mismatch(path, actual, expected);
    for (let i = 0; i < expected.length; i += 1)
      subsetAt(`${path}[${i}]`, actual[i], expected[i], lenient);
    return;
  }
  if (typeof expected === 'object' && expected !== null) {
    if (
      expected instanceof Date ||
      expected instanceof RegExp ||
      expected instanceof Error
    ) {
      if (!same(actual, expected)) mismatch(path, actual, expected);
      return;
    }
    if (isIterableObject(expected)) {
      if (!same(actual, expected)) mismatch(path, actual, expected);
      return;
    }
    if (typeof actual !== 'object' || actual === null)
      mismatch(path, actual, expected);
    for (const key of Reflect.ownKeys(expected)) {
      if (!Object.prototype.propertyIsEnumerable.call(expected, key)) continue;
      const at = memberPath(path, key);
      if (!hasProperty(actual, key)) {
        fail(
          `${at}: expected key missing (expected ${shown(Reflect.get(expected, key))}), in ${shown(actual)}`,
          actual,
          expected,
          'toMatchObject',
        );
      }
      subsetAt(
        at,
        Reflect.get(actual, key),
        Reflect.get(expected, key),
        lenient,
      );
    }
    return;
  }
  if (!Object.is(actual, expected)) mismatch(path, actual, expected);
}

/**
 * Jest's `toMatchObject`: every own enumerable key of `expected` is present
 * in `actual` (the prototype chain included) and matches recursively, other
 * keys of `actual` ignored; an array matches an array of the same length
 * element by element; `Date`, `RegExp`, `Error` and iterables by `equals`;
 * a primitive by `Object.is`. A failure names the path (`$.a[2].b`).
 */
export function assertMatchObject(actual: unknown, expected: unknown): void {
  subsetAt('$', actual, expected);
}

/** Jest's `not.toMatchObject`. */
export function assertNotMatchObject(actual: unknown, expected: unknown): void {
  try {
    subsetAt('$', actual, expected, true);
  } catch (error) {
    if (error instanceof assert.AssertionError) return;
    throw error;
  }
  fail(
    `expected ${shown(actual)} not to match ${shown(expected)}`,
    actual,
    expected,
    'not.toMatchObject',
  );
}

// ---------------------------------------------------------------------------
// Containment, length, order, closeness, type, text

function contains(actual: unknown, item: unknown): boolean {
  if (typeof actual === 'string')
    return typeof item === 'string' && actual.includes(item);
  if (
    actual !== null &&
    actual !== undefined &&
    typeof (actual as Iterable<unknown>)[Symbol.iterator] === 'function'
  ) {
    for (const x of actual as Iterable<unknown>) if (x === item) return true;
    return false;
  }
  return fail(
    `${shown(actual)} is neither a string nor iterable`,
    actual,
    item,
    'toContain',
  );
}

/** Jest's `toContain`: a substring of a string, an element (`===`) of an iterable. */
export function assertContains(actual: unknown, item: unknown): void {
  if (!contains(actual, item))
    fail(
      `expected ${shown(actual)} to contain ${shown(item)}`,
      actual,
      item,
      'toContain',
    );
}

/** Jest's `not.toContain`. */
export function assertNotContains(actual: unknown, item: unknown): void {
  if (contains(actual, item))
    fail(
      `expected ${shown(actual)} not to contain ${shown(item)}`,
      actual,
      item,
      'not.toContain',
    );
}

function containsEqual(
  actual: unknown,
  item: unknown,
  lenient = false,
): boolean {
  if (
    actual === null ||
    actual === undefined ||
    typeof (actual as Iterable<unknown>)[Symbol.iterator] !== 'function'
  ) {
    return fail(
      `${shown(actual)} is not iterable`,
      actual,
      item,
      'toContainEqual',
    );
  }
  for (const x of actual as Iterable<unknown>)
    if ((lenient ? lenientEquals : equals)(x, item)) return true;
  return false;
}

/** Jest's `toContainEqual`: an element `equals` to `item`. */
export function assertContainsEqual(actual: unknown, item: unknown): void {
  if (!containsEqual(actual, item))
    fail(
      `expected ${shown(actual)} to contain an element equal to ${shown(item)}`,
      actual,
      item,
      'toContainEqual',
    );
}

/** Jest's `not.toContainEqual`. */
export function assertNotContainsEqual(actual: unknown, item: unknown): void {
  if (containsEqual(actual, item, true))
    fail(
      `expected ${shown(actual)} to contain no element equal to ${shown(item)}`,
      actual,
      item,
      'not.toContainEqual',
    );
}

function lengthOf(actual: unknown): number {
  const length =
    actual === null || actual === undefined
      ? undefined
      : (actual as { length?: unknown }).length;
  if (typeof length !== 'number')
    return fail(
      `${shown(actual)} has no length`,
      actual,
      undefined,
      'toHaveLength',
    );
  return length;
}

/** Jest's `toHaveLength(n)`. */
export function assertLength(actual: unknown, expected: number): void {
  assert.equal(lengthOf(actual), expected);
}

/** Jest's `not.toHaveLength(n)`. */
export function assertNotLength(actual: unknown, expected: number): void {
  assert.notEqual(lengthOf(actual), expected);
}

/** Jest's `toBeGreaterThan` & co: both numbers or both bigints, as Jest requires. */
export function assertCompare(
  actual: unknown,
  op: '>' | '>=' | '<' | '<=',
  expected: number | bigint,
): void {
  const ok =
    (typeof actual === 'number' || typeof actual === 'bigint') &&
    (op === '>'
      ? actual > expected
      : op === '>='
        ? actual >= expected
        : op === '<'
          ? actual < expected
          : actual <= expected);
  if (!ok)
    fail(
      `expected ${shown(actual)} ${op} ${shown(expected)}`,
      actual,
      expected,
      op,
    );
}

/** Jest's `toBeCloseTo(x, digits = 2)`: `|x - v| < 10^-digits / 2`; Infinity equal to itself. */
export function assertCloseTo(
  actual: unknown,
  expected: number,
  digits = 2,
): void {
  if (typeof actual !== 'number')
    fail(`${shown(actual)} is not a number`, actual, expected, 'toBeCloseTo');
  const pass =
    (actual === Number.POSITIVE_INFINITY &&
      expected === Number.POSITIVE_INFINITY) ||
    (actual === Number.NEGATIVE_INFINITY &&
      expected === Number.NEGATIVE_INFINITY) ||
    Math.abs(expected - actual) < 10 ** -digits / 2;
  if (!pass)
    fail(
      `expected ${shown(actual)} to be close to ${shown(expected)} (${digits} digits)`,
      actual,
      expected,
      'toBeCloseTo',
    );
}

/** Jest's `toBeInstanceOf(C)`. */
export function assertInstanceOf(
  actual: unknown,
  expected: abstract new (...a: never[]) => unknown,
): void {
  if (!(actual instanceof expected))
    fail(
      `expected ${shown(actual)} to be an instance of ${expected.name}`,
      actual,
      expected,
      'toBeInstanceOf',
    );
}

/** Jest's `not.toBeInstanceOf(C)`. */
export function assertNotInstanceOf(
  actual: unknown,
  expected: abstract new (...a: never[]) => unknown,
): void {
  if (actual instanceof expected)
    fail(
      `expected ${shown(actual)} not to be an instance of ${expected.name}`,
      actual,
      expected,
      'not.toBeInstanceOf',
    );
}

function text(actual: unknown, operator: string): string {
  if (typeof actual !== 'string')
    return fail(
      `${shown(actual)} is not a string`,
      actual,
      undefined,
      operator,
    );
  return actual;
}

/** Jest's `toMatch`: a RegExp tested, a string included. */
export function assertMatch(actual: unknown, expected: RegExp | string): void {
  const s = text(actual, 'toMatch');
  if (typeof expected === 'string') {
    if (!s.includes(expected))
      fail(
        `expected ${shown(s)} to include ${shown(expected)}`,
        s,
        expected,
        'toMatch',
      );
  } else assert.match(s, expected);
}

/** Jest's `not.toMatch`. */
export function assertNotMatch(
  actual: unknown,
  expected: RegExp | string,
): void {
  const s = text(actual, 'not.toMatch');
  if (typeof expected === 'string') {
    if (s.includes(expected))
      fail(
        `expected ${shown(s)} not to include ${shown(expected)}`,
        s,
        expected,
        'not.toMatch',
      );
  } else assert.doesNotMatch(s, expected);
}

// ---------------------------------------------------------------------------
// Properties

/**
 * A path as the property assertions read it: an array as given; a string cut
 * into its names at dots and brackets (`a[0].b` is `a`, `0`, `b`). A string
 * with an empty name anywhere — a leading or trailing dot, `..`, an empty
 * string, an empty `[]` — is refused ("unsupported property path"): the test
 * fails loudly rather than reading it some way that could be looser. Plain
 * string code.
 */
function pathOf(
  path: string | readonly (string | number)[],
): Array<string | number> {
  if (Array.isArray(path)) return [...path];
  const text = path as string;
  const unsupported = (): never => {
    throw new Error(`unsupported property path ${JSON.stringify(text)}`);
  };
  if (text === '') unsupported();
  const out: string[] = [];
  let current = '';
  // `.` and `[` end a name; `]` ends a bracket name. A name may be empty only
  // where a bracket just closed (`a[0].b`: the `.` after `]`).
  let afterBracket = false;
  for (const c of text) {
    if (c === '.' || c === '[' || c === ']') {
      if (current === '' && !(afterBracket && c !== ']')) unsupported();
      if (current !== '') out.push(current);
      current = '';
      afterBracket = c === ']';
    } else {
      current += c;
      afterBracket = false;
    }
  }
  if (current === '' && !afterBracket) unsupported();
  if (current !== '') out.push(current);
  return out;
}

function resolve(
  value: unknown,
  path: string | readonly (string | number)[],
): { found: boolean; value: unknown } {
  let current = value;
  for (const step of pathOf(path)) {
    if (current === null || current === undefined)
      return { found: false, value: undefined };
    const key = String(step);
    const boxed = Object(current) as object;
    const present =
      typeof current === 'object' || typeof current === 'function'
        ? key in boxed
        : Reflect.get(boxed, key) !== undefined;
    if (!present) return { found: false, value: undefined };
    current = Reflect.get(boxed, key);
  }
  return { found: true, value: current };
}

/**
 * Jest's `toHaveProperty(path[, value])`: the path (dotted, or an array)
 * resolves through own and inherited properties; with a value, the property
 * `equals` it.
 */
export function assertHasProperty(
  actual: unknown,
  path: string | readonly (string | number)[],
  ...value: [unknown?]
): void {
  const r = resolve(actual, path);
  if (!r.found)
    fail(
      `expected ${shown(actual)} to have the property ${shown(path)}`,
      actual,
      path,
      'toHaveProperty',
    );
  if (value.length > 0 && !equals(r.value, value[0])) {
    fail(
      `property ${shown(path)}: expected ${shown(value[0])}, received ${shown(r.value)}`,
      r.value,
      value[0],
      'toHaveProperty',
    );
  }
}

/** Jest's `not.toHaveProperty(path[, value])`. */
export function assertNoProperty(
  actual: unknown,
  path: string | readonly (string | number)[],
  ...value: [unknown?]
): void {
  if (actual === undefined || actual === null) {
    fail(
      `expected a value without the property ${shown(path)}, received ${shown(actual)}`,
      actual,
      path,
      'not.toHaveProperty',
    );
  }
  const r = resolve(actual, path);
  if (!r.found) return;
  if (value.length > 0 && !lenientEquals(r.value, value[0])) return;
  fail(
    `expected no property ${shown(path)}${value.length > 0 ? ` equal to ${shown(value[0])}` : ''}, received ${shown(actual)}`,
    actual,
    path,
    'not.toHaveProperty',
  );
}

// ---------------------------------------------------------------------------
// Throws and rejections (mcp-abap-adt's contracts)

/** The message of a thrown value: its `message` when a string, else `String(value)`. */
export function messageOf(value: unknown): string {
  if (
    (typeof value === 'object' && value !== null) ||
    typeof value === 'function'
  ) {
    if ('message' in value && typeof value.message === 'string')
      return value.message;
  }
  return String(value);
}

function looksLikeError(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof value.message === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'stack' in value &&
    typeof value.stack === 'string'
  );
}

const isObject = (value: unknown): value is object =>
  value !== null && value !== undefined && typeof value === 'object';

function serializeError(error: unknown): unknown {
  if (!isObject(error)) return error;
  const result: Record<string, unknown> = {};
  for (const name of Object.getOwnPropertyNames(error).sort()) {
    if (name === 'stack' || name === 'fileName' || name === 'lineNumber')
      continue;
    const value: unknown = Reflect.get(error, name);
    result[name] = name === 'cause' ? serializeError(value) : value;
  }
  return result;
}

function messageAndCause(error: unknown): unknown {
  if (!isObject(error)) return undefined;
  const cause: unknown = Reflect.get(error, 'cause');
  if (cause) {
    const seen = new WeakSet<object>();
    return JSON.stringify(serializeError(error), (_key, value: unknown) => {
      if (isObject(value)) {
        if (seen.has(value)) return undefined;
        seen.add(value);
      }
      if (typeof value === 'bigint' || value === undefined)
        return String(value);
      return value;
    });
  }
  return Reflect.get(error, 'message');
}

/** Whether `value` satisfies `expected` as Jest's toThrow(expected) checks it. */
function thrownMatches(value: unknown, expected: ThrowExpectation): boolean {
  const message = messageOf(value);
  if (typeof expected === 'string') return message.includes(expected);
  if (typeof expected === 'function') return value instanceof expected;
  if (expected instanceof RegExp) return expected.test(message);
  if (message !== expected.message) return false;
  if (messageAndCause(value) !== messageAndCause(expected)) return false;
  const custom = expected.constructor.name !== Error.name;
  return !(
    looksLikeError(value) &&
    custom &&
    !(value instanceof expected.constructor)
  );
}

function checkThrown(
  value: unknown,
  expected: ThrowExpectation | undefined,
  what: string,
): void {
  if (expected === undefined) return;
  if (!thrownMatches(value, expected)) {
    fail(
      `${what} ${shown(value)}, which does not satisfy ${shown(expected)}`,
      value,
      expected,
      'toThrow',
    );
  }
}

/**
 * Jest's `toThrow(expected?)`: calls `fn`, fails when it does not throw,
 * checks the thrown value and returns it. A string — the message includes
 * it; a RegExp — it matches the message; a class — `instanceof`; an `Error`
 * — equal messages, equal message and cause, and for a constructor not
 * named `Error`, an instance of it.
 */
export function assertThrows(
  fn: () => unknown,
  expected?: ThrowExpectation,
): unknown {
  let threw = false;
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    threw = true;
    thrown = error;
  }
  if (!threw)
    fail('the function did not throw', undefined, expected, 'toThrow');
  checkThrown(thrown, expected, 'the function threw');
  return thrown;
}

/** Jest's `not.toThrow(expected)`: no throw, or a throw that does not satisfy `expected`. */
export function assertNotThrows(
  fn: () => unknown,
  expected: ThrowExpectation,
): void {
  try {
    fn();
  } catch (error) {
    if (thrownMatches(error, expected)) {
      fail(
        `the function threw ${shown(error)}, which satisfies ${shown(expected)}`,
        error,
        expected,
        'not.toThrow',
      );
    }
  }
}

function isErrorValue(value: unknown): value is Error {
  switch (Object.prototype.toString.call(value)) {
    case '[object Error]':
    case '[object Exception]':
    case '[object DOMException]':
      return true;
    default:
      return value instanceof Error;
  }
}

async function outcomeOf(
  promise: unknown,
): Promise<
  { rejected: true; reason: unknown } | { rejected: false; value: unknown }
> {
  try {
    return { rejected: false, value: await promise };
  } catch (reason) {
    return { rejected: true, reason };
  }
}

/** Jest's bare `.rejects`: the reason, whatever it is; a fulfilment fails. */
export async function rejectionOf(promise: unknown): Promise<unknown> {
  const outcome = await outcomeOf(promise);
  if (!outcome.rejected)
    fail(
      `the promise fulfilled with ${shown(outcome.value)}`,
      outcome.value,
      undefined,
      'rejects',
    );
  return outcome.reason;
}

/**
 * Jest's `.rejects.toThrow(expected?)`: a fulfilment fails, a reason that is
 * not an `Error` fails, and the reason is checked as `assertThrows` checks a
 * thrown value; returns the reason.
 */
export async function assertRejects(
  promise: unknown,
  expected?: ThrowExpectation,
): Promise<Error> {
  const reason = await rejectionOf(promise);
  if (!isErrorValue(reason))
    fail(
      `the promise rejected with ${shown(reason)}, not an Error`,
      reason,
      expected,
      'rejects',
    );
  checkThrown(reason, expected, 'the promise rejected with');
  return reason;
}

/**
 * Jest's `.rejects.not.toThrow(expected?)`: the promise rejects, and the
 * reason does not satisfy `expected` (with none: is not an `Error`).
 */
export async function assertRejectsNotThrow(
  promise: unknown,
  expected?: ThrowExpectation,
): Promise<unknown> {
  const reason = await rejectionOf(promise);
  if (expected === undefined) {
    if (isErrorValue(reason))
      fail(
        `the promise rejected with the error ${shown(reason)}`,
        reason,
        undefined,
        'rejects.not.toThrow',
      );
  } else if (isErrorValue(reason) && thrownMatches(reason, expected)) {
    fail(
      `the promise rejected with ${shown(reason)}, which satisfies ${shown(expected)}`,
      reason,
      expected,
      'rejects.not.toThrow',
    );
  }
  return reason;
}

// ---------------------------------------------------------------------------
// Calls of a mock function (node:test `mock.fn`)

/** A node:test mock function, as far as these checks read it. */
interface MockLike {
  mock: {
    calls: ReadonlyArray<{ arguments: readonly unknown[] }>;
    callCount(): number;
  };
}

/**
 * The mock behind `m`. Jest's call matchers took any value and refused one
 * that is not a mock at run time; so do these: a member typed by its
 * interface (`connection.makeAdtRequest`) is a mock only at run time.
 */
function mockOf(m: unknown): MockLike {
  const ctx =
    typeof m === 'function' ? (m as { mock?: unknown }).mock : undefined;
  if (
    typeof ctx !== 'object' ||
    ctx === null ||
    !Array.isArray((ctx as { calls?: unknown }).calls) ||
    typeof (ctx as { callCount?: unknown }).callCount !== 'function'
  ) {
    return fail(`${shown(m)} is not a mock function`, m, undefined, 'mock');
  }
  return m as MockLike;
}

const argsOf = (m: unknown): unknown[][] =>
  mockOf(m).mock.calls.map((c) => [...c.arguments]);
const callCount = (m: unknown): number => mockOf(m).mock.callCount();

/** Jest's `toHaveBeenCalled()`. */
export function assertCalled(m: unknown): void {
  if (callCount(m) === 0)
    fail('expected the mock to have been called', 0, '>0', 'toHaveBeenCalled');
}

/** Jest's `not.toHaveBeenCalled()`. */
export function assertNotCalled(m: unknown): void {
  if (callCount(m) !== 0)
    fail(
      `expected no call, received ${shown(argsOf(m))}`,
      callCount(m),
      0,
      'not.toHaveBeenCalled',
    );
}

/** Jest's `toHaveBeenCalledTimes(n)`. */
export function assertCalledTimes(m: unknown, n: number): void {
  assert.equal(callCount(m), n);
}

const sameArgs = (got: readonly unknown[], want: readonly unknown[]): boolean =>
  got.length === want.length && equals(got, want);

/** The negation's sameness: Jest's equality, never stricter (see lenientEquals). */
const sameArgsLenient = (
  got: readonly unknown[],
  want: readonly unknown[],
): boolean => lenientEquals(got, want);

/** Jest's `toHaveBeenCalledWith(...args)`: some call's arguments equal `args`. */
export function assertCalledWith(m: unknown, ...args: unknown[]): void {
  if (!argsOf(m).some((got) => sameArgs(got, args))) {
    fail(
      `no call with ${shown(args)}; calls: ${shown(argsOf(m))}`,
      argsOf(m),
      args,
      'toHaveBeenCalledWith',
    );
  }
}

/** Jest's `not.toHaveBeenCalledWith(...args)`. */
export function assertNotCalledWith(m: unknown, ...args: unknown[]): void {
  if (argsOf(m).some((got) => sameArgsLenient(got, args))) {
    fail(
      `a call with ${shown(args)}`,
      argsOf(m),
      args,
      'not.toHaveBeenCalledWith',
    );
  }
}

/** Jest's `toHaveBeenNthCalledWith(n, ...args)`, `n` counted from 1. */
export function assertNthCalledWith(
  m: unknown,
  n: number,
  ...args: unknown[]
): void {
  const got = argsOf(m)[n - 1];
  if (got === undefined || !sameArgs(got, args)) {
    fail(
      `call ${n}: expected ${shown(args)}, received ${shown(got)}`,
      got,
      args,
      'toHaveBeenNthCalledWith',
    );
  }
}

/** Jest's `toHaveBeenLastCalledWith(...args)`. */
export function assertLastCalledWith(m: unknown, ...args: unknown[]): void {
  const calls = argsOf(m);
  const got = calls[calls.length - 1];
  if (got === undefined || !sameArgs(got, args)) {
    fail(
      `last call: expected ${shown(args)}, received ${shown(got)}`,
      got,
      args,
      'toHaveBeenLastCalledWith',
    );
  }
}

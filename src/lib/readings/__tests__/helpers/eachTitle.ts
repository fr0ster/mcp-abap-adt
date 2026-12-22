/**
 * Jest's `.each` tables as plain loops (spec §6.1): `eachArgs(table)` gives
 * each row's arguments as Jest passes them, and `eachTitle(title, args)` the
 * title Jest prints for that row, so a moved table keeps every test name.
 *
 *     for (const args of eachArgs(TABLE)) it(eachTitle('reads %s', args), () => fn(...args));
 *
 * As jest-each does: a table whose rows are all arrays passes each row
 * spread; any other table passes each row as one argument. The title's
 * `%s %d %i %f %j %o %O` go through Node's `util.format` (what jest-each
 * calls), `%p` through Jest's pretty format (minimal, depth 1), `%#` is the
 * row's index and `%%` a percent; with one object argument and no `%`
 * placeholder, `$key` and `$key.path` are its values: a string as it is, any
 * other value in the pretty format.
 */
import { format } from 'node:util';

/** Each row's arguments: a row of an all-array table spread, any other row alone. */
export function eachArgs<T>(table: readonly T[]): unknown[][] {
  const arrays = table.every((row) => Array.isArray(row));
  return table.map((row) =>
    arrays ? [...(row as unknown as unknown[])] : [row],
  );
}

const PLACEHOLDER = /%[sdifjoOp]/;

/** pretty-format with `{ maxDepth: 1, min: true }`, for the forms a title shows. */
export function pretty(value: unknown, depth = 0): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number')
    return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function')
    return `[Function ${value.name || 'anonymous'}]`;
  if (value instanceof RegExp) return String(value);
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? 'Date { NaN }' : value.toISOString();
  if (value instanceof Error) return `[${value.toString()}]`;
  if (Array.isArray(value)) {
    if (depth >= 1) return '[Array]';
    return `[${value.map((v) => pretty(v, depth + 1)).join(', ')}]`;
  }
  const name = (value as object).constructor?.name;
  if (depth >= 1) return `[${name && name !== 'Object' ? name : 'Object'}]`;
  const body = Object.keys(value as object)
    .sort()
    .map(
      (k) =>
        `${JSON.stringify(k)}: ${pretty(Reflect.get(value as object, k), depth + 1)}`,
    )
    .join(', ');
  return `${name && name !== 'Object' ? `${name} ` : ''}{${body}}`;
}

function interpolateKeys(title: string, row: object): string {
  return title.replace(
    /\$([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/g,
    (whole, path: string) => {
      const [key, ...rest] = path.split('.');
      if (key === undefined || !Object.hasOwn(row, key)) return whole;
      // jest-each's getPath: a step the value does not own ends the walk at
      // that value, and the rest of the path is consumed with it.
      let current: unknown = Reflect.get(row, key);
      for (const step of rest) {
        if (current === null || current === undefined) break;
        if (!Object.hasOwn(Object(current), step)) break;
        current = Reflect.get(Object(current), step);
      }
      if (current === null) return 'null';
      if (current === undefined) return 'undefined';
      return typeof current === 'string' ? current : pretty(current);
    },
  );
}

/**
 * The title Jest prints for a row (`index` counted from 0), as jest-each
 * builds it: `%#` and `%$` first, then for each argument in turn its first
 * placeholder — `%p` replaced by the pretty format, any other through
 * `util.format` over the whole title.
 */
export function eachTitle(
  title: string,
  args: readonly unknown[],
  index = 0,
): string {
  let t = title
    .replace(/%#/g, String(index))
    .replace(/%\$/g, String(index + 1));
  const [only] = args;
  if (
    args.length === 1 &&
    typeof only === 'object' &&
    only !== null &&
    !Array.isArray(only) &&
    !PLACEHOLDER.test(t)
  ) {
    return interpolateKeys(t, only);
  }
  for (const value of args) {
    const m = t.match(PLACEHOLDER);
    if (!m) break;
    t = m[0] === '%p' ? t.replace('%p', pretty(value)) : format(t, value);
  }
  return t;
}

type Register = (name: string, fn: () => void | Promise<void>) => unknown;

/** The callback's arguments for a table of readonly tuples, as @types/jest types them. */
type ExtractEachCallbackArgs<T extends ReadonlyArray<unknown>> = {
  1: [T[0]];
  2: [T[0], T[1]];
  3: [T[0], T[1], T[2]];
  4: [T[0], T[1], T[2], T[3]];
  5: [T[0], T[1], T[2], T[3], T[4]];
  6: [T[0], T[1], T[2], T[3], T[4], T[5]];
  7: [T[0], T[1], T[2], T[3], T[4], T[5], T[6]];
  8: [T[0], T[1], T[2], T[3], T[4], T[5], T[6], T[7]];
  9: [T[0], T[1], T[2], T[3], T[4], T[5], T[6], T[7], T[8]];
  10: [T[0], T[1], T[2], T[3], T[4], T[5], T[6], T[7], T[8], T[9]];
  fallback: Array<T extends ReadonlyArray<infer U> ? U : unknown>;
}[T extends Readonly<[unknown]>
  ? 1
  : T extends Readonly<[unknown, unknown]>
    ? 2
    : T extends Readonly<[unknown, unknown, unknown]>
      ? 3
      : T extends Readonly<[unknown, unknown, unknown, unknown]>
        ? 4
        : T extends Readonly<[unknown, unknown, unknown, unknown, unknown]>
          ? 5
          : T extends Readonly<
                [unknown, unknown, unknown, unknown, unknown, unknown]
              >
            ? 6
            : T extends Readonly<
                  [
                    unknown,
                    unknown,
                    unknown,
                    unknown,
                    unknown,
                    unknown,
                    unknown,
                  ]
                >
              ? 7
              : T extends Readonly<
                    [
                      unknown,
                      unknown,
                      unknown,
                      unknown,
                      unknown,
                      unknown,
                      unknown,
                      unknown,
                    ]
                  >
                ? 8
                : T extends Readonly<
                      [
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                        unknown,
                      ]
                    >
                  ? 9
                  : T extends Readonly<
                        [
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                          unknown,
                        ]
                      >
                    ? 10
                    : 'fallback'];

/**
 * Jest's `fn.each(table)(title, cb)` over node:test's `it` / `describe` /
 * `test` (`register`), with @types/jest's overloads, so each callback keeps
 * its parameter types: a row of an all-array table spread into `cb`, any
 * other row passed alone.
 */
export function each<T extends unknown[] | [unknown]>(
  register: Register,
  table: ReadonlyArray<T>,
): (title: string, cb: (...args: T) => void | Promise<void>) => void;
export function each<T extends ReadonlyArray<unknown>>(
  register: Register,
  table: ReadonlyArray<T>,
): (
  title: string,
  cb: (...args: ExtractEachCallbackArgs<T>) => void | Promise<void>,
) => void;
export function each<T>(
  register: Register,
  table: ReadonlyArray<T>,
): (title: string, cb: (arg: T) => void | Promise<void>) => void;
export function each(
  register: Register,
  table: readonly unknown[],
): (title: string, cb: (...args: unknown[]) => void | Promise<void>) => void {
  return (title, cb) => {
    for (const [index, args] of eachArgs(table).entries()) {
      register(eachTitle(title, args, index), () => cb(...args));
    }
  };
}

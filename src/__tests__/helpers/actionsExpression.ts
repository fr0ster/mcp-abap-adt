/**
 * A GitHub Actions expression (`$` + `{{ … }}`), evaluated against a given
 * context — the subset the workflows here write: string, number and boolean
 * literals, context paths (`github.event.action`, `matrix.node-version`),
 * `!`, `==`, `!=`, `&&`, `||`, parentheses and `format(...)`. `&&` and `||`
 * return an operand, as GitHub's do; `==` compares strings without case.
 * Anything else is refused, so a workflow written outside the subset fails
 * the test that reads it rather than being misread.
 *
 * Plain code: a character scanner and a recursive-descent parser.
 */

export type Value = string | number | boolean | null;
export interface Context {
  [key: string]: Value | Context;
}

type Token =
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'name'; value: string }
  | { kind: 'op'; value: string };

const NAME_START = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
const NAME_PART = `${NAME_START}0123456789-.`;
const DIGITS = '0123456789';

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < source.length) {
    const char = source[at] ?? '';
    if (char === ' ') {
      at++;
    } else if (char === "'") {
      let value = '';
      at++;
      for (;;) {
        const next = source[at];
        if (next === undefined) throw new Error(`unclosed string: ${source}`);
        if (next === "'") {
          if (source[at + 1] === "'") {
            value += "'";
            at += 2;
            continue;
          }
          at++;
          break;
        }
        value += next;
        at++;
      }
      tokens.push({ kind: 'string', value });
    } else if (DIGITS.includes(char)) {
      let text = '';
      while (DIGITS.includes(source[at] ?? 'x')) text += source[at++];
      tokens.push({ kind: 'number', value: Number(text) });
    } else if (NAME_START.includes(char)) {
      let text = '';
      while (NAME_PART.includes(source[at] ?? ' ')) text += source[at++];
      tokens.push({ kind: 'name', value: text });
    } else {
      const two = source.slice(at, at + 2);
      if (['==', '!=', '&&', '||'].includes(two)) {
        tokens.push({ kind: 'op', value: two });
        at += 2;
      } else if ('!(),'.includes(char)) {
        tokens.push({ kind: 'op', value: char });
        at++;
      } else {
        throw new Error(`unknown character ${char} in ${source}`);
      }
    }
  }
  return tokens;
}

const truthy = (value: Value): boolean =>
  value !== null && value !== false && value !== 0 && value !== '';

function equal(left: Value, right: Value): boolean {
  if (typeof left === 'string' && typeof right === 'string')
    return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

function lookup(path: string, context: Context): Value {
  let current: Value | Context = context;
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null) return null;
    current = current[key] ?? null;
  }
  if (typeof current === 'object' && current !== null)
    throw new Error(`${path} is an object`);
  return current;
}

/** Evaluates the inner text of one `$` + `{{ … }}`. */
export function evaluate(source: string, context: Context): Value {
  const tokens = tokenize(source);
  let at = 0;
  const peek = (): Token | undefined => tokens[at];
  const isOp = (value: string): boolean => {
    const token = peek();
    return token?.kind === 'op' && token.value === value;
  };
  const expect = (value: string): void => {
    if (!isOp(value)) throw new Error(`expected ${value} in ${source}`);
    at++;
  };

  const primary = (): Value => {
    const token = tokens[at++];
    if (token === undefined) throw new Error(`unexpected end: ${source}`);
    if (token.kind === 'string' || token.kind === 'number') return token.value;
    if (token.kind === 'op' && token.value === '(') {
      const value = or();
      expect(')');
      return value;
    }
    if (token.kind === 'op' && token.value === '!') return !truthy(primary());
    if (token.kind === 'name') {
      if (token.value === 'true') return true;
      if (token.value === 'false') return false;
      if (token.value === 'null') return null;
      if (token.value === 'format' && isOp('(')) {
        at++;
        const args: Value[] = [or()];
        while (isOp(',')) {
          at++;
          args.push(or());
        }
        expect(')');
        const [template, ...rest] = args;
        if (typeof template !== 'string')
          throw new Error(`format needs a string: ${source}`);
        let out = template;
        rest.forEach((arg, index) => {
          out = out.split(`{${index}}`).join(String(arg));
        });
        return out;
      }
      return lookup(token.value, context);
    }
    throw new Error(`unexpected ${token.value} in ${source}`);
  };
  const comparison = (): Value => {
    let left = primary();
    while (isOp('==') || isOp('!=')) {
      const negate = peek()?.value === '!=';
      at++;
      const result = equal(left, primary());
      left = negate ? !result : result;
    }
    return left;
  };
  const and = (): Value => {
    let left = comparison();
    while (isOp('&&')) {
      at++;
      const right = comparison();
      left = truthy(left) ? right : left;
    }
    return left;
  };
  function or(): Value {
    let left = and();
    while (isOp('||')) {
      at++;
      const right = and();
      left = truthy(left) ? left : right;
    }
    return left;
  }

  const value = or();
  if (at !== tokens.length) throw new Error(`trailing tokens in ${source}`);
  return value;
}

/** A workflow value that is exactly one `$` + `{{ … }}`: its inner text. */
export function innerOf(value: string): string {
  const open = ['$', '{{ '].join('');
  if (!value.startsWith(open) || !value.endsWith(' }}'))
    throw new Error(`not one expression: ${value}`);
  return value.slice(open.length, -' }}'.length);
}

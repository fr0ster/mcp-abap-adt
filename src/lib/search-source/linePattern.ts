/**
 * A search text read as a regular expression (`regex`): the platform's own
 * engine, matched line by line. That engine backtracks, so the shapes known
 * to make it run without end are refused before it runs. What they leave in
 * is a known limit: several unbounded repeats one after another (`.*.*.*.*`)
 * still cost seconds on one long line that does not match (measured,
 * 2027-01-02), and the process waits.
 */

/** The longest expression taken. */
const LONGEST_PATTERN = 512;

/** How much of a line an expression is matched against. */
const LONGEST_LINE = 1000;

/** Whether the repeat standing at `at` can run on without a small limit: `*`, `+` or `{…}`. */
function repeats(pattern: string, at: number): boolean {
  const mark = pattern[at];
  if (mark === '*' || mark === '+') return true;
  const next = pattern[at + 1] ?? '';
  return mark === '{' && next >= '0' && next <= '9';
}

/** The expression, in either case: the one place a text becomes one. */
const compiled = (pattern: string): RegExp => new RegExp(pattern, 'i');

/** Why `pattern` is not run; undefined when it is. */
export function patternRefusal(pattern: string): string | undefined {
  if (pattern.length > LONGEST_PATTERN) {
    return `it has ${pattern.length} characters, at most ${LONGEST_PATTERN} are taken`;
  }
  /** For each open group, whether it holds a repeat or alternatives. */
  const open: { varies: boolean }[] = [];
  let inClass = false;
  for (let at = 0; at < pattern.length; at++) {
    const mark = pattern[at] ?? '';
    if (mark === '\\') {
      const next = pattern[at + 1] ?? '';
      if (!inClass && ((next >= '1' && next <= '9') || next === 'k')) {
        return 'a back reference is not taken';
      }
      at++;
      continue;
    }
    if (inClass) {
      if (mark === ']') inClass = false;
      continue;
    }
    const within = open.at(-1);
    if (mark === '[') inClass = true;
    else if (mark === '(') {
      const kind = pattern.slice(at, at + 4);
      if (
        kind.startsWith('(?=') ||
        kind.startsWith('(?!') ||
        kind === '(?<=' ||
        kind === '(?<!'
      ) {
        return 'a lookahead or lookbehind is not taken';
      }
      open.push({ varies: false });
    } else if (mark === ')') {
      const closed = open.pop();
      const repeated = repeats(pattern, at + 1);
      if (closed?.varies === true && repeated) {
        return 'a repeated group that itself holds a repeat or alternatives is not taken';
      }
      const around = open.at(-1);
      if (around !== undefined && (closed?.varies === true || repeated)) {
        around.varies = true;
      }
    } else if (within !== undefined && (mark === '|' || repeats(pattern, at))) {
      within.varies = true;
    }
  }
  try {
    compiled(pattern);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Where a line matches `pattern`, in either case; -1 when it does not. A line
 * holding the expression's own text matches too, so a text with a mark left
 * unescaped is found.
 */
export function patternFinder(pattern: string): (line: string) => number {
  const expression = compiled(pattern);
  const literal = pattern.toLowerCase();
  return (line) => {
    const found = expression.exec(line.slice(0, LONGEST_LINE));
    return found === null ? line.toLowerCase().indexOf(literal) : found.index;
  };
}

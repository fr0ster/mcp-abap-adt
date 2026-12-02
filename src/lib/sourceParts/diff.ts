/**
 * The unified diff parser (spec §5.1): hunks only, plain string code, no
 * regular expression, no I/O. A refusal names its hunk where it has one; the
 * edit's index is added by the caller.
 */

export type HunkLine = { kind: ' ' | '-' | '+'; text: string };

export interface Hunk {
  /** First old line; for `b = 0` the line after which lines are added. */
  a: number;
  b: number;
  c: number;
  d: number;
  lines: HunkLine[];
  /** `\ No newline at end of file`, on the side of the line it follows. */
  noNewline?: { side: 'old' | 'new' };
}

export type DiffRefusal =
  | {
      code: 'diff_malformed';
      hunk?: number;
      reason:
        | 'empty'
        | 'header'
        | 'hunk_header'
        | 'line_prefix'
        | 'counts'
        | 'new_start'
        | 'no_newline_marker';
    }
  | { code: 'hunks_order' | 'hunks_overlap'; hunks: [number, number] };

const NO_NEWLINE = '\\ No newline at end of file';
const MAX_DIGITS = 15;

type Reason = Extract<DiffRefusal, { code: 'diff_malformed' }>['reason'];

function malformed(reason: Reason, hunk?: number): DiffRefusal {
  return hunk === undefined
    ? { code: 'diff_malformed', reason }
    : { code: 'diff_malformed', hunk, reason };
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

/** Split on LF or CRLF; one trailing line end does not make a line. */
function splitLines(text: string): string[] {
  const parts = text
    .split('\n')
    .map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

/** Digits from `at`: no sign, no leading zero (`0` alone). */
function readInt(
  s: string,
  at: number,
): { value: number; next: number } | null {
  let i = at;
  while (isDigit(s[i])) i += 1;
  const len = i - at;
  if (len === 0 || len > MAX_DIGITS) return null;
  if (len > 1 && s[at] === '0') return null;
  return { value: Number(s.slice(at, i)), next: i };
}

/** Reads `<sign>a,b ` style pairs: `-a,b`, `+c,d`. */
function readRange(
  s: string,
  at: number,
  sign: '-' | '+',
): { first: number; count: number; next: number } | null {
  if (s[at] !== sign) return null;
  const first = readInt(s, at + 1);
  if (first === null || s[first.next] !== ',') return null;
  const count = readInt(s, first.next + 1);
  if (count === null) return null;
  return { first: first.value, count: count.value, next: count.next };
}

function readHunkHeader(
  line: string,
): { a: number; b: number; c: number; d: number } | null {
  if (!line.startsWith('@@ ')) return null;
  const old = readRange(line, 3, '-');
  if (old === null || line[old.next] !== ' ') return null;
  const neu = readRange(line, old.next + 1, '+');
  if (neu === null) return null;
  if (line.slice(neu.next, neu.next + 3) !== ' @@') return null;
  const rest = line.slice(neu.next + 3);
  if (rest !== '' && !rest.startsWith(' ')) return null;
  return { a: old.first, b: old.count, c: neu.first, d: neu.count };
}

/** Positions on a doubled axis: a range covers lines, a point sits between. */
function span(h: Hunk): { start: number; end: number } {
  return h.b > 0
    ? { start: 2 * h.a, end: 2 * (h.a + h.b - 1) }
    : { start: 2 * h.a + 1, end: 2 * h.a + 1 };
}

export function parseDiff(
  text: string,
  relativeTo: 'part' | 'include',
): Hunk[] | DiffRefusal {
  const lines = splitLines(text);
  if (lines.every((l) => l === '')) return malformed('empty');
  if (!(lines[0] ?? '').startsWith('@@')) return malformed('header');

  const hunks: Hunk[] = [];
  let delta = 0;
  let i = 0;
  while (i < lines.length) {
    const index = hunks.length;
    const head = readHunkHeader(lines[i] ?? '');
    if (head === null) return malformed('hunk_header', index);
    i += 1;

    const body: HunkLine[] = [];
    let noNewline: Hunk['noNewline'];
    let old = 0;
    let neu = 0;
    while (i < lines.length && !(lines[i] ?? '').startsWith('@@')) {
      const line = lines[i] ?? '';
      if (line === NO_NEWLINE) {
        const prev = body[body.length - 1];
        const atEnd = i === lines.length - 1;
        if (
          relativeTo !== 'include' ||
          !atEnd ||
          noNewline !== undefined ||
          prev === undefined ||
          prev.kind === ' '
        ) {
          return malformed('no_newline_marker', index);
        }
        noNewline = { side: prev.kind === '-' ? 'old' : 'new' };
        i += 1;
        continue;
      }
      const kind = line[0];
      if (kind !== ' ' && kind !== '-' && kind !== '+') {
        return malformed('line_prefix', index);
      }
      if (kind !== '+') old += 1;
      if (kind !== '-') neu += 1;
      body.push({ kind, text: line.slice(1) });
      i += 1;
    }

    if (old !== head.b || neu !== head.d || (head.b === 0 && head.d === 0)) {
      return malformed('counts', index);
    }
    const expected =
      head.a +
      delta +
      (head.b === 0 && head.d > 0 ? 1 : 0) -
      (head.d === 0 && head.b > 0 ? 1 : 0);
    if (head.c !== expected) return malformed('new_start', index);

    const hunk: Hunk = { ...head, lines: body };
    if (noNewline !== undefined) hunk.noNewline = noNewline;

    const before = hunks[index - 1];
    if (before !== undefined) {
      const was = span(before);
      const now = span(hunk);
      if (now.start < was.start) {
        return { code: 'hunks_order', hunks: [index - 1, index] };
      }
      if (now.start <= was.end) {
        return { code: 'hunks_overlap', hunks: [index - 1, index] };
      }
    }
    delta += head.d - head.b;
    hunks.push(hunk);
  }
  return hunks;
}

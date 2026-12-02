/**
 * The merge (spec §5.2): the parsed edits applied to the include text T, read
 * under the lock. Plain string code, no regular expression, no I/O. Every edit
 * is validated before anything is applied; a refusal names its edit (and hunk).
 */

import type { Hunk } from './diff';

export type ParsedEdit =
  | {
      relativeTo: 'part';
      firstLine: number;
      lastLine: number;
      hunks: Hunk[];
    }
  | { relativeTo: 'include'; hunks: Hunk[] };

export type MergeRefusal =
  | { code: 'part_outside'; edit: number; lines: number }
  | { code: 'hunk_outside'; edit: number; hunk: number }
  | {
      code: 'hunk_mismatch';
      edit: number;
      hunk: number;
      line: number;
      expected: string;
    }
  | { code: 'edits_overlap'; edits: [number, number] }
  /** Two hunks of one edit share the include's end (spec §5.2). */
  | { code: 'hunks_overlap'; edit: number; hunks: [number, number] };

export interface Merged {
  text: string;
  ranges: { first_line: number; last_line: number }[];
}

interface Line {
  text: string;
  eol: string;
}

/** Split keeping each line end; the last line may have none. */
function splitKeeping(text: string): Line[] {
  const out: Line[] = [];
  let from = 0;
  while (from < text.length) {
    const lf = text.indexOf('\n', from);
    if (lf < 0) {
      out.push({ text: text.slice(from), eol: '' });
      break;
    }
    const cr = lf > from && text[lf - 1] === '\r';
    out.push({
      text: text.slice(from, cr ? lf - 1 : lf),
      eol: cr ? '\r\n' : '\n',
    });
    from = lf + 1;
  }
  return out;
}

/** A hunk in T's own numbers. */
interface Placed {
  edit: number;
  /** The hunk's index in its edit. */
  index: number;
  hunk: Hunk;
  /** First old line (b > 0) or the line after which lines are added (b = 0). */
  at: number;
  /** Position on a doubled axis: a range covers lines, a point sits between. */
  key: number;
}

function place(edit: number, index: number, hunk: Hunk, shift: number): Placed {
  const at = hunk.a + shift;
  return { edit, index, hunk, at, key: hunk.b > 0 ? 2 * at : 2 * at + 1 };
}

function validate(lines: Line[], edits: ParsedEdit[]): MergeRefusal | Placed[] {
  const n = lines.length;
  const placed: Placed[] = [];
  for (let e = 0; e < edits.length; e += 1) {
    const edit = edits[e];
    if (edit === undefined) continue;
    let shift = 0;
    let low = 1;
    let high = n;
    let inPart = false;
    if (edit.relativeTo === 'part') {
      if (
        edit.firstLine < 1 ||
        edit.firstLine > edit.lastLine ||
        edit.lastLine > n
      ) {
        return { code: 'part_outside', edit: e, lines: n };
      }
      shift = edit.firstLine - 1;
      low = 1;
      high = edit.lastLine - edit.firstLine + 1;
      inPart = true;
    }
    for (let h = 0; h < edit.hunks.length; h += 1) {
      const hunk = edit.hunks[h];
      if (hunk === undefined) continue;
      const outside =
        hunk.b > 0
          ? hunk.a < low || hunk.a + hunk.b - 1 > high
          : inPart
            ? hunk.a < 1 || hunk.a >= high
            : hunk.a < 0 || hunk.a > high;
      if (outside) return { code: 'hunk_outside', edit: e, hunk: h };
      const p = place(e, h, hunk, shift);
      let line = p.at;
      for (const l of hunk.lines) {
        if (l.kind === '+') continue;
        const have = lines[line - 1];
        if (have === undefined || have.text !== l.text) {
          return {
            code: 'hunk_mismatch',
            edit: e,
            hunk: h,
            line,
            expected: l.text,
          };
        }
        line += 1;
      }
      placed.push(p);
    }
    const refusal = checkMarker(lines, edit, e, placed);
    if (refusal !== null) return refusal;
  }
  return placed;
}

/**
 * Whether an include edit's last hunk touches T's last line: a range ending
 * at line n, or an addition after it — into an empty include, the addition
 * at 0.
 */
function touchesLast(p: Placed, n: number): boolean {
  return p.hunk.b > 0 ? p.at + p.hunk.b - 1 === n : p.at === n;
}

/**
 * The marker statements of an include edit's last hunk must hold for T. Only
 * a stated marker is checked: SAP stores every include without a final line
 * end (docs/architecture/SOURCE_PARTS.md §2), so a diff that does not mention
 * it is read against an unterminated T as it stands; an old-side marker on a
 * T that ends with a line end, or a new-side marker on a hunk that does not
 * end the include, contradicts T.
 */
function checkMarker(
  lines: Line[],
  edit: ParsedEdit,
  e: number,
  placed: Placed[],
): MergeRefusal | null {
  if (edit.relativeTo !== 'include') return null;
  const last = edit.hunks.length - 1;
  const hunk = edit.hunks[last];
  const p = placed[placed.length - 1];
  if (hunk === undefined || p === undefined) return null;
  const n = lines.length;
  const touches = touchesLast(p, n);
  const tNoEnd = touches && lines[n - 1]?.eol === '';
  const bad =
    (hunk.noNewline?.old === true && !tNoEnd) ||
    (hunk.noNewline?.new === true && !touches);
  if (!bad) return null;
  const expected =
    [...hunk.lines].reverse().find((l) => l.kind !== '+')?.text ?? '';
  const line = hunk.b > 0 ? p.at + hunk.b - 1 : p.at;
  return { code: 'hunk_mismatch', edit: e, hunk: last, line, expected };
}

/**
 * No two edits touch the same line or point, and the end of the include
 * (the point after line n) belongs to the hunk touching line n — whether the
 * other hunk adding there is of another edit (`edits_overlap`) or of the
 * same one (`hunks_overlap`).
 */
function overlap(placed: Placed[], n: number): MergeRefusal | null {
  const owner = new Map<number, Placed>();
  for (const p of placed) {
    const keys: number[] = [];
    if (p.hunk.b > 0) {
      for (let i = 0; i < p.hunk.b; i += 1) keys.push(2 * (p.at + i));
      // the points between the lines of the range are inside it
      for (let i = 0; i < p.hunk.b - 1; i += 1) keys.push(2 * (p.at + i) + 1);
      // the hunk touching the last line owns what comes after it
      if (p.at + p.hunk.b - 1 === n) keys.push(2 * n + 1);
    } else {
      keys.push(p.key);
    }
    for (const k of keys) {
      const other = owner.get(k);
      if (other !== undefined && other.edit !== p.edit) {
        return {
          code: 'edits_overlap',
          edits: [Math.min(other.edit, p.edit), Math.max(other.edit, p.edit)],
        };
      }
      if (other !== undefined && other.index !== p.index) {
        return {
          code: 'hunks_overlap',
          edit: p.edit,
          hunks: [
            Math.min(other.index, p.index),
            Math.max(other.index, p.index),
          ],
        };
      }
      owner.set(k, p);
    }
  }
  return null;
}

/** Another edit's hunk across a part's edge makes the part's range ambiguous. */
function crossing(placed: Placed[], edits: ParsedEdit[]): MergeRefusal | null {
  for (let e = 0; e < edits.length; e += 1) {
    const edit = edits[e];
    if (edit === undefined || edit.relativeTo !== 'part') continue;
    for (const p of placed) {
      if (p.edit === e || p.hunk.b === 0) continue;
      const from = p.at;
      const to = p.at + p.hunk.b - 1;
      const meets = to >= edit.firstLine && from <= edit.lastLine;
      const within = from >= edit.firstLine && to <= edit.lastLine;
      if (meets && !within) {
        return {
          code: 'edits_overlap',
          edits: [Math.min(e, p.edit), Math.max(e, p.edit)],
        };
      }
    }
  }
  return null;
}

/** The line end an added run takes: see spec §5.2. */
function inheritedEol(
  lines: Line[],
  from: number | null,
  before: number,
): string {
  if (from !== null) {
    const own = lines[from - 1]?.eol;
    if (own !== undefined && own !== '') return own;
  }
  for (let i = before; i >= 1; i -= 1) {
    const own = lines[i - 1]?.eol;
    if (own !== undefined && own !== '') return own;
  }
  const first = lines[0]?.eol;
  return first !== undefined && first !== '' ? first : '\n';
}

export function applyEdits(
  text: string,
  edits: ParsedEdit[],
): Merged | MergeRefusal {
  const lines = splitKeeping(text);
  const n = lines.length;
  const placed = validate(lines, edits);
  if (!Array.isArray(placed)) return placed;
  const refusal = overlap(placed, n) ?? crossing(placed, edits);
  if (refusal !== null) return refusal;

  placed.sort((x, y) => x.key - y.key);

  // The final state: kept unless an include edit's last hunk touches T's last
  // line and states a marker; its new side then says it.
  let noEnd = n > 0 && lines[n - 1]?.eol === '';
  for (const edit of edits) {
    if (edit.relativeTo !== 'include') continue;
    const hunk = edit.hunks[edit.hunks.length - 1];
    const p = placed.find((q) => q.hunk === hunk);
    const stated =
      hunk?.noNewline?.old === true || hunk?.noNewline?.new === true;
    if (hunk !== undefined && p !== undefined && stated && touchesLast(p, n)) {
      noEnd = hunk.noNewline?.new === true;
    }
  }

  // Build the result forward, noting where each hunk's lines land.
  const result: Line[] = [];
  const landed = new Map<
    Hunk,
    {
      start: number;
      end: number;
      changed: [number, number] | null;
      cut: number | null;
    }
  >();
  let next = 1; // next line of T to copy
  for (const p of placed) {
    const stop = p.hunk.b > 0 ? p.at : p.at + 1;
    if (next > stop) throw new Error('merge: hunks overlap');
    for (; next < stop; next += 1) {
      const l = lines[next - 1];
      if (l !== undefined) result.push(l);
    }
    const start = result.length + 1;
    let changed: [number, number] | null = null;
    let cut: number | null = null;
    let old = p.hunk.b > 0 ? p.at : p.at + 1;
    let i = 0;
    const body = p.hunk.lines;
    while (i < body.length) {
      const l = body[i];
      if (l === undefined) break;
      if (l.kind === ' ') {
        const t = lines[old - 1];
        if (t !== undefined) result.push(t);
        old += 1;
        i += 1;
      } else if (l.kind === '-') {
        if (cut === null) cut = result.length + 1;
        const first = old;
        while (body[i]?.kind === '-') {
          old += 1;
          i += 1;
        }
        let eol: string | null = null;
        while (body[i]?.kind === '+') {
          eol ??= inheritedEol(lines, first, first - 1);
          const t = body[i]?.text ?? '';
          result.push({ text: t, eol });
          const at = result.length;
          changed = changed === null ? [at, at] : [changed[0], at];
          i += 1;
        }
      } else {
        const eol = inheritedEol(lines, null, old - 1);
        while (body[i]?.kind === '+') {
          result.push({ text: body[i]?.text ?? '', eol });
          const at = result.length;
          changed = changed === null ? [at, at] : [changed[0], at];
          i += 1;
        }
      }
    }
    next = old;
    landed.set(p.hunk, { start, end: result.length, changed, cut });
  }
  for (; next <= n; next += 1) {
    const l = lines[next - 1];
    if (l !== undefined) result.push(l);
  }

  // T's unterminated last line followed by other lines takes a line end.
  for (let i = 0; i < result.length - 1; i += 1) {
    const l = result[i];
    if (l !== undefined && l.eol === '') {
      result[i] = { text: l.text, eol: inheritedEol(lines, null, n - 1) };
    }
  }

  const lastLine = result[result.length - 1];
  if (lastLine !== undefined) {
    result[result.length - 1] = {
      text: lastLine.text,
      eol: noEnd
        ? ''
        : lastLine.eol !== ''
          ? lastLine.eol
          : inheritedEol(lines, null, n - 1),
    };
  }

  // Ranges on the result.
  const ranges: Merged['ranges'] = [];
  for (const edit of edits) {
    if (edit.relativeTo === 'part') {
      const net = placed
        .filter((p) => p.key < 2 * edit.firstLine)
        .reduce((s, p) => s + p.hunk.d - p.hunk.b, 0);
      const inside = placed
        .filter(
          (p) => p.key >= 2 * edit.firstLine && p.key <= 2 * edit.lastLine,
        )
        .reduce((s, p) => s + p.hunk.d - p.hunk.b, 0);
      const first = edit.firstLine + net;
      const size = edit.lastLine - edit.firstLine + 1 + inside;
      ranges.push(
        size > 0
          ? { first_line: first, last_line: first + size - 1 }
          : { first_line: first, last_line: first - 1 },
      );
      continue;
    }
    // Every hunk's place in the result: its added lines, and where a
    // deletion stood (the line that now stands there).
    let first: number | null = null;
    let last: number | null = null;
    let added = false;
    const take = (lo: number, hi: number) => {
      first = first === null ? lo : Math.min(first, lo);
      last = last === null ? hi : Math.max(last, hi);
    };
    for (const h of edit.hunks) {
      const at = landed.get(h);
      if (at === undefined) continue;
      if (at.changed !== null) {
        added = true;
        take(at.changed[0], at.changed[1]);
      }
      if (at.cut !== null) take(at.cut, at.cut);
    }
    if (first === null || last === null) {
      // a no-op edit: the lines its hunks name
      for (const h of edit.hunks) {
        const at = landed.get(h);
        if (at !== undefined) take(at.start, at.end);
      }
    }
    if (first === null || last === null) continue;
    ranges.push(
      !added && first === last
        ? { first_line: first, last_line: first - 1 }
        : { first_line: first, last_line: last },
    );
  }

  return {
    text: result.map((l) => l.text + l.eol).join(''),
    ranges,
  };
}

/**
 * `applyEdits` (spec §5.2, ranges of §2.2): the diffs come from `parseDiff`,
 * as the tool will pass them.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDiff } from '../../../lib/sourceParts/diff';
import {
  applyEdits,
  type Merged,
  type MergeRefusal,
  type ParsedEdit,
} from '../../../lib/sourceParts/merge';

function hunks(diff: string, rel: 'part' | 'include') {
  const h = parseDiff(diff, rel);
  assert.ok(Array.isArray(h), JSON.stringify(h));
  return h;
}
const part = (first: number, last: number, diff: string): ParsedEdit => ({
  relativeTo: 'part',
  firstLine: first,
  lastLine: last,
  hunks: hunks(diff, 'part'),
});
const inc = (diff: string): ParsedEdit => ({
  relativeTo: 'include',
  hunks: hunks(diff, 'include'),
});
const merged = (t: string, e: ParsedEdit[]): Merged => {
  const r = applyEdits(t, e);
  assert.ok('text' in r, JSON.stringify(r));
  return r;
};
const refused = (t: string, e: ParsedEdit[]): MergeRefusal => {
  const r = applyEdits(t, e);
  assert.ok('code' in r, JSON.stringify(r));
  return r;
};

const T = 'l1\nl2\nl3\nl4\nl5\n';

describe('applyEdits: part edits', () => {
  it('shifts the hunks by firstLine', () => {
    const r = merged(T, [part(3, 5, '@@ -2,2 +2,2 @@\n l4\n-l5\n+X\n')]);
    assert.equal(r.text, 'l1\nl2\nl3\nl4\nX\n');
    assert.deepEqual(r.ranges, [{ first_line: 3, last_line: 5 }]);
  });
  it('part_outside', () => {
    assert.deepEqual(refused(T, [part(4, 6, '@@ -1,1 +1,1 @@\n-a\n+b\n')]), {
      code: 'part_outside',
      edit: 0,
      lines: 5,
    });
    assert.equal(
      refused(T, [part(0, 2, '@@ -1,1 +1,1 @@\n-a\n+b\n')]).code,
      'part_outside',
    );
    assert.equal(
      refused(T, [part(3, 2, '@@ -1,1 +1,1 @@\n-a\n+b\n')]).code,
      'part_outside',
    );
  });
  it('hunk_outside: a context line past n, though its text matches', () => {
    // part 2..3 (n = 2); line 3 of the part is T line 4 = l4
    assert.deepEqual(
      refused(T, [part(2, 3, '@@ -2,2 +2,2 @@\n l3\n-l4\n+X\n')]),
      { code: 'hunk_outside', edit: 0, hunk: 0 },
    );
  });
  it('hunk_outside: an addition at 0 and at n, accepted at 1 <= k < n', () => {
    assert.equal(
      refused(T, [part(2, 4, '@@ -0,0 +1,1 @@\n+X\n')]).code,
      'hunk_outside',
    );
    assert.equal(
      refused(T, [part(2, 4, '@@ -3,0 +4,1 @@\n+X\n')]).code,
      'hunk_outside',
    );
    const r = merged(T, [part(2, 4, '@@ -1,0 +2,1 @@\n+X\n')]);
    assert.equal(r.text, 'l1\nl2\nX\nl3\nl4\nl5\n');
    assert.deepEqual(r.ranges, [{ first_line: 2, last_line: 5 }]);
  });
  it('adjacent parts are accepted', () => {
    const r = merged(T, [
      part(1, 2, '@@ -1,2 +1,2 @@\n-l1\n-l2\n+A\n+B\n'),
      part(3, 4, '@@ -1,1 +1,2 @@\n-l3\n+C\n+D\n'),
    ]);
    assert.equal(r.text, 'A\nB\nC\nD\nl4\nl5\n');
    assert.deepEqual(r.ranges, [
      { first_line: 1, last_line: 2 },
      { first_line: 3, last_line: 5 },
    ]);
  });
});

describe('applyEdits: include edits', () => {
  it('bounds: lines within 1..n, additions after 0..n', () => {
    assert.equal(
      refused(T, [inc('@@ -5,2 +5,1 @@\n-l5\n-l6\n+X\n')]).code,
      'hunk_outside',
    );
    assert.equal(
      refused(T, [inc('@@ -6,0 +7,1 @@\n+X\n')]).code,
      'hunk_outside',
    );
    assert.equal(merged(T, [inc('@@ -0,0 +1,1 @@\n+X\n')]).text, `X\n${T}`);
    assert.equal(merged(T, [inc('@@ -5,0 +6,1 @@\n+X\n')]).text, `${T}X\n`);
  });
  it('hunk_mismatch names the T line and the expected text', () => {
    assert.deepEqual(refused(T, [inc('@@ -2,2 +2,2 @@\n l2\n-wrong\n+X\n')]), {
      code: 'hunk_mismatch',
      edit: 0,
      hunk: 0,
      line: 3,
      expected: 'wrong',
    });
  });
  it('a multi-hunk edit: range from first changed to last changed line', () => {
    const r = merged(T, [
      inc('@@ -1,1 +1,1 @@\n-l1\n+A\n@@ -4,2 +4,3 @@\n-l4\n+B\n+C\n l5\n'),
    ]);
    assert.equal(r.text, 'A\nl2\nl3\nB\nC\nl5\n');
    assert.deepEqual(r.ranges, [{ first_line: 1, last_line: 5 }]);
  });
  it('a full deletion: last_line = first_line - 1', () => {
    const r = merged(T, [inc('@@ -3,2 +2,0 @@\n-l3\n-l4\n')]);
    assert.equal(r.text, 'l1\nl2\nl5\n');
    assert.deepEqual(r.ranges, [{ first_line: 3, last_line: 2 }]);
    const s = merged(T, [inc('@@ -1,1 +0,0 @@\n-l1\n')]);
    assert.deepEqual(s.ranges, [{ first_line: 1, last_line: 0 }]);
    const e = merged(T, [inc('@@ -4,2 +3,0 @@\n-l4\n-l5\n')]);
    assert.deepEqual(e.ranges, [{ first_line: 4, last_line: 3 }]);
    const p = merged(T, [part(2, 3, '@@ -1,2 +0,0 @@\n-l2\n-l3\n')]);
    assert.deepEqual(p.ranges, [{ first_line: 2, last_line: 1 }]);
  });
});

describe('applyEdits: include span with deletions', () => {
  it('a deletion hunk after the addition hunk', () => {
    const r = merged(T, [inc('@@ -0,0 +1,1 @@\n+A\n@@ -4,1 +4,0 @@\n-l4\n')]);
    assert.equal(r.text, 'A\nl1\nl2\nl3\nl5\n');
    assert.deepEqual(r.ranges, [{ first_line: 1, last_line: 5 }]);
  });
  it('a deletion hunk before the addition hunk', () => {
    const r = merged(T, [inc('@@ -1,1 +0,0 @@\n-l1\n@@ -4,0 +4,1 @@\n+A\n')]);
    assert.equal(r.text, 'l2\nl3\nl4\nA\nl5\n');
    assert.deepEqual(r.ranges, [{ first_line: 1, last_line: 4 }]);
  });
});

describe('applyEdits: review fixes', () => {
  const overlapping = { code: 'edits_overlap', edits: [0, 1] };
  it('an addition point inside another edit range replaced is edits_overlap', () => {
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,2 +2,1 @@\n-l2\n-l3\n+X\n'),
        inc('@@ -2,0 +3,1 @@\n+Y\n'),
      ]),
      overlapping,
    );
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,2 +2,2 @@\n-l2\n+X\n l3\n'),
        inc('@@ -2,0 +3,1 @@\n+Y\n'),
      ]),
      overlapping,
    );
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,0 +3,1 @@\n+Y\n'),
        inc('@@ -2,2 +2,1 @@\n-l2\n-l3\n+X\n'),
      ]),
      overlapping,
    );
  });
  it('an addition at the border of a range is accepted', () => {
    const r = merged(T, [
      inc('@@ -2,2 +2,1 @@\n-l2\n-l3\n+X\n'),
      inc('@@ -3,0 +4,1 @@\n+Y\n'),
    ]);
    assert.equal(r.text, 'l1\nX\nY\nl4\nl5\n');
  });
  it('an old marker anywhere but at T last line is hunk_mismatch', () => {
    assert.equal(
      refused(T, [
        inc('@@ -2,1 +2,1 @@\n-l2\n\\ No newline at end of file\n+B\n'),
      ]).code,
      'hunk_mismatch',
    );
  });
  it('a new marker on a hunk not ending the include is hunk_mismatch', () => {
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,1 +2,1 @@\n-l2\n+B\n\\ No newline at end of file\n'),
      ]),
      { code: 'hunk_mismatch', edit: 0, hunk: 0, line: 2, expected: 'l2' },
    );
  });
  it('a context-only edit answers its lines, ranges stay in call order', () => {
    const r = merged(T, [
      inc('@@ -2,2 +2,2 @@\n l2\n l3\n'),
      inc('@@ -4,1 +4,1 @@\n-l4\n+Z\n'),
    ]);
    assert.equal(r.ranges.length, 2);
    assert.deepEqual(r.ranges, [
      { first_line: 2, last_line: 3 },
      { first_line: 4, last_line: 4 },
    ]);
    const q = merged(T, [part(2, 3, '@@ -1,1 +1,1 @@\n l2\n')]);
    assert.deepEqual(q.ranges, [{ first_line: 2, last_line: 3 }]);
  });
  it('a part range counts other edits changes inside it', () => {
    const r = merged(T, [
      part(1, 5, '@@ -1,1 +1,1 @@\n-l1\n+A\n'),
      inc('@@ -4,1 +3,0 @@\n-l4\n'),
    ]);
    assert.equal(r.text, 'A\nl2\nl3\nl5\n');
    assert.deepEqual(r.ranges[0], { first_line: 1, last_line: 4 });
  });
  it('T is not mutated by the final line end', () => {
    const r = merged('a\nb\n', [
      inc('@@ -2,1 +2,1 @@\n-b\n+B\n\\ No newline at end of file\n'),
    ]);
    const again = merged('a\nb\n', [inc('@@ -1,1 +1,1 @@\n-a\n+A\n')]);
    assert.equal(r.text, 'a\nB');
    assert.equal(again.text, 'A\nb\n');
  });
});

describe('applyEdits: the include end and part edges', () => {
  const A = '@@ -5,1 +5,1 @@\n-l5\n+E\n\\ No newline at end of file\n';
  const B = '@@ -5,0 +6,1 @@\n+Y\n';
  const overlapping = { code: 'edits_overlap', edits: [0, 1] };
  it('an addition after the line the last-line hunk touches: edits_overlap, both orders', () => {
    assert.deepEqual(refused(T, [inc(A), inc(B)]), overlapping);
    assert.deepEqual(refused(T, [inc(B), inc(A)]), overlapping);
    const Bm = '@@ -5,0 +6,1 @@\n+Y\n\\ No newline at end of file\n';
    assert.deepEqual(
      refused(T, [inc(Bm), inc('@@ -5,1 +5,1 @@\n-l5\n+E\n')]),
      overlapping,
    );
    assert.deepEqual(
      refused(T, [inc('@@ -5,1 +5,1 @@\n-l5\n+E\n'), inc(Bm)]),
      overlapping,
    );
    assert.deepEqual(
      refused(T, [part(4, 5, '@@ -2,1 +2,1 @@\n-l5\n+E\n'), inc(B)]),
      overlapping,
    );
  });
  it('the same within one edit: hunks_overlap, naming the edit and both hunks', () => {
    // a hunk ending at line n and a hunk adding after it, in one diff
    assert.deepEqual(
      refused(T, [inc('@@ -5,1 +5,1 @@\n-l5\n+E\n@@ -5,0 +6,1 @@\n+Y\n')]),
      { code: 'hunks_overlap', edit: 0, hunks: [0, 1] },
    );
    assert.deepEqual(
      refused(T, [
        inc('@@ -1,1 +1,1 @@\n-l1\n+A\n'),
        inc(
          '@@ -4,2 +4,2 @@\n l4\n-l5\n+E\n@@ -5,0 +6,1 @@\n+Y\n\\ No newline at end of file\n',
        ),
      ]),
      { code: 'hunks_overlap', edit: 1, hunks: [0, 1] },
    );
    // one edit adding after n, with no hunk touching line n: legal
    assert.equal(
      merged(T, [inc('@@ -1,1 +1,1 @@\n-l1\n+A\n@@ -5,0 +6,1 @@\n+Y\n')]).text,
      'A\nl2\nl3\nl4\nl5\nY\n',
    );
  });
  it('without a hunk touching line n an addition after n is legal and may end the result', () => {
    const r = merged(T, [
      inc('@@ -1,1 +1,1 @@\n-l1\n+A\n'),
      inc('@@ -5,0 +6,1 @@\n+Y\n\\ No newline at end of file\n'),
    ]);
    assert.equal(r.text, 'A\nl2\nl3\nl4\nl5\nY');
  });
  it('a hunk crossing a part edge is edits_overlap; inside or outside is fine', () => {
    assert.deepEqual(
      refused(T, [
        part(1, 3, '@@ -1,1 +1,1 @@\n-l1\n+A\n'),
        inc('@@ -3,2 +2,0 @@\n-l3\n-l4\n'),
      ]),
      overlapping,
    );
    assert.equal(
      merged(T, [
        part(1, 3, '@@ -1,1 +1,1 @@\n-l1\n+A\n'),
        inc('@@ -4,2 +3,0 @@\n-l4\n-l5\n'),
      ]).text,
      'A\nl2\nl3\n',
    );
  });
});

describe('applyEdits: several edits', () => {
  it('bottom-up, both numbered on T; ranges follow call order', () => {
    const r = merged(T, [
      part(4, 5, '@@ -1,1 +1,2 @@\n-l4\n+X\n+Y\n'),
      part(1, 2, '@@ -1,1 +1,1 @@\n-l1\n+Z\n'),
    ]);
    assert.equal(r.text, 'Z\nl2\nl3\nX\nY\nl5\n');
    assert.deepEqual(r.ranges, [
      { first_line: 4, last_line: 6 },
      { first_line: 1, last_line: 2 },
    ]);
  });
  it('edits_overlap: a shared line, the same addition point', () => {
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,2 +2,1 @@\n-l2\n-l3\n+X\n'),
        part(3, 4, '@@ -1,1 +1,1 @@\n-l3\n+Y\n'),
      ]),
      { code: 'edits_overlap', edits: [0, 1] },
    );
    assert.deepEqual(
      refused(T, [
        inc('@@ -2,0 +3,1 @@\n+X\n'),
        part(1, 3, '@@ -2,0 +3,1 @@\n+Y\n'),
      ]),
      { code: 'edits_overlap', edits: [0, 1] },
    );
  });
  it('no partial application: a late refusal returns no text', () => {
    assert.equal(
      refused(T, [
        part(1, 1, '@@ -1,1 +1,1 @@\n-l1\n+A\n'),
        part(2, 2, '@@ -1,1 +1,1 @@\n-nope\n+B\n'),
      ]).code,
      'hunk_mismatch',
    );
  });
});

describe('applyEdits: line ends', () => {
  it('mixed line ends are kept', () => {
    const t = 'a\r\nb\nc\r\nd\n';
    const r = merged(t, [part(2, 2, '@@ -1,1 +1,1 @@\n-b\n+B\n')]);
    assert.equal(r.text, 'a\r\nB\nc\r\nd\n');
  });
  it('crlf include, lf diff: added lines take the replaced line end', () => {
    const t = 'a\r\nb\r\nc\r\n';
    const r = merged(t, [inc('@@ -2,1 +2,2 @@\n-b\n+x\n+y\n')]);
    assert.equal(r.text, 'a\r\nx\r\ny\r\nc\r\n');
  });
  it('a pure addition takes the preceding line end, else the first line', () => {
    assert.equal(
      merged('a\r\nb\n', [inc('@@ -1,0 +2,1 @@\n+x\n')]).text,
      'a\r\nx\r\nb\n',
    );
    assert.equal(
      merged('a\r\nb\n', [inc('@@ -0,0 +1,1 @@\n+x\n')]).text,
      'x\r\na\r\nb\n',
    );
    assert.equal(merged('', [inc('@@ -0,0 +1,1 @@\n+x\n')]).text, 'x\n');
  });
  it('no final line end is kept', () => {
    const t = 'a\nb\nc';
    const r = merged(t, [part(1, 1, '@@ -1,1 +1,1 @@\n-a\n+A\n')]);
    assert.equal(r.text, 'A\nb\nc');
    const s = merged(t, [part(2, 3, '@@ -1,2 +1,1 @@\n-b\n-c\n+Z\n')]);
    assert.equal(s.text, 'a\nZ');
  });
  it('the marker removes the final line end', () => {
    const r = merged('a\nb\n', [
      inc('@@ -2,1 +2,1 @@\n-b\n+B\n\\ No newline at end of file\n'),
    ]);
    assert.equal(r.text, 'a\nB');
  });
  it('the marker adds the final line end', () => {
    const r = merged('a\nb', [
      inc('@@ -2,1 +2,1 @@\n-b\n\\ No newline at end of file\n+B\n'),
    ]);
    assert.equal(r.text, 'a\nB\n');
  });
  it('both sides: a context last line without a line end stays so', () => {
    const r = merged('a\nb', [
      inc('@@ -1,2 +1,2 @@\n-a\n+A\n b\n\\ No newline at end of file\n'),
    ]);
    assert.equal(r.text, 'A\nb');
  });
  it('an old-side statement that T contradicts is hunk_mismatch', () => {
    // says T has no final line end, T has one
    assert.equal(
      refused('a\nb\n', [
        inc('@@ -2,1 +2,1 @@\n-b\n\\ No newline at end of file\n+B\n'),
      ]).code,
      'hunk_mismatch',
    );
  });
  it('a missing old-side marker on an unterminated T is accepted (SAP stores none)', () => {
    // T has none, the diff touching its last line does not say so
    assert.equal(
      merged('a\nb', [inc('@@ -2,1 +2,1 @@\n-b\n+B\n')]).text,
      'a\nB',
    );
  });
  it('an include edit adding a method before ENDCLASS. with three context lines', () => {
    const t =
      'CLASS lcl IMPLEMENTATION.\n  METHOD a.\n  ENDMETHOD.\n' +
      '  METHOD b.\n  ENDMETHOD.\nENDCLASS.';
    const r = merged(t, [
      inc(
        '@@ -3,4 +3,6 @@\n   ENDMETHOD.\n   METHOD b.\n   ENDMETHOD.\n' +
          '+  METHOD c.\n+  ENDMETHOD.\n ENDCLASS.\n',
      ),
    ]);
    assert.equal(
      r.text,
      'CLASS lcl IMPLEMENTATION.\n  METHOD a.\n  ENDMETHOD.\n' +
        '  METHOD b.\n  ENDMETHOD.\n  METHOD c.\n  ENDMETHOD.\nENDCLASS.',
    );
    assert.deepEqual(r.ranges, [{ first_line: 6, last_line: 7 }]);
  });
  it('an append after the last line of an unterminated T keeps no final line end', () => {
    const r = merged('a\nb', [inc('@@ -2,0 +3,2 @@\n+X\n+Y\n')]);
    assert.equal(r.text, 'a\nb\nX\nY');
    assert.deepEqual(r.ranges, [{ first_line: 3, last_line: 4 }]);
    // crlf: the appended lines and the old last line take T's line end
    assert.equal(
      merged('a\r\nb', [inc('@@ -2,0 +3,1 @@\n+X\n')]).text,
      'a\r\nb\r\nX',
    );
  });
  it('an empty include: the addition at 0 reaches its end, the new-side marker decides', () => {
    const r = merged('', [
      inc('@@ -0,0 +1,2 @@\n+x\n+y\n\\ No newline at end of file\n'),
    ]);
    assert.equal(r.text, 'x\ny');
    assert.deepEqual(r.ranges, [{ first_line: 1, last_line: 2 }]);
    assert.equal(merged('', [inc('@@ -0,0 +1,2 @@\n+x\n+y\n')]).text, 'x\ny\n');
  });
  it('a hunk not touching the last line needs no statement', () => {
    assert.equal(
      merged('a\nb\nc', [inc('@@ -1,1 +1,1 @@\n-a\n+A\n')]).text,
      'A\nb\nc',
    );
  });
});

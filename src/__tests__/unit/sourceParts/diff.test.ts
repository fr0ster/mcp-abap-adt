/**
 * `parseDiff` (spec §5.1): one case per rule, asserting the hunks or the
 * exact refusal.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDiff } from '../../../lib/sourceParts/diff';

const malformed = (reason: string, hunk?: number) =>
  hunk === undefined
    ? { code: 'diff_malformed', reason }
    : { code: 'diff_malformed', hunk, reason };

describe('parseDiff', () => {
  it('a plain hunk', () => {
    assert.deepEqual(parseDiff('@@ -2,2 +2,2 @@\n a\n-b\n+c\n', 'part'), [
      {
        a: 2,
        b: 2,
        c: 2,
        d: 2,
        lines: [
          { kind: ' ', text: 'a' },
          { kind: '-', text: 'b' },
          { kind: '+', text: 'c' },
        ],
      },
    ]);
  });

  it('trailing line end gives exactly one removed and one added line', () => {
    const r = parseDiff('@@ -1,1 +1,1 @@\n-a\n+b\n', 'part');
    assert.ok(Array.isArray(r));
    assert.deepEqual(r[0]?.lines, [
      { kind: '-', text: 'a' },
      { kind: '+', text: 'b' },
    ]);
  });

  it('no trailing line end is the same', () => {
    assert.deepEqual(
      parseDiff('@@ -1,1 +1,1 @@\n-a\n+b', 'part'),
      parseDiff('@@ -1,1 +1,1 @@\n-a\n+b\n', 'part'),
    );
  });

  it('a diff split on CRLF', () => {
    const r = parseDiff('@@ -1,1 +1,1 @@\r\n-a\r\n+b\r\n', 'part');
    assert.ok(Array.isArray(r));
    assert.deepEqual(r[0]?.lines, [
      { kind: '-', text: 'a' },
      { kind: '+', text: 'b' },
    ]);
  });

  it('a blank context line is a single space', () => {
    const r = parseDiff('@@ -1,2 +1,2 @@\n \n-a\n+b', 'part');
    assert.ok(Array.isArray(r));
    assert.deepEqual(r[0]?.lines[0], { kind: ' ', text: '' });
  });

  it('text after the header is allowed', () => {
    assert.ok(
      Array.isArray(parseDiff('@@ -1,1 +1,1 @@ some text\n-a\n+b', 'part')),
    );
  });

  it('empty', () => {
    assert.deepEqual(parseDiff('', 'part'), malformed('empty'));
    assert.deepEqual(parseDiff('\n', 'part'), malformed('empty'));
  });

  it('a line before @@ is a header', () => {
    assert.deepEqual(
      parseDiff('hello\n@@ -1,1 +1,1 @@\n-a\n+b', 'part'),
      malformed('header'),
    );
  });

  it('--- and +++ file headers are a header', () => {
    assert.deepEqual(
      parseDiff('--- a\n+++ b\n@@ -1,1 +1,1 @@\n-a\n+b', 'part'),
      malformed('header'),
    );
  });

  it('a leading blank line is a header', () => {
    assert.deepEqual(
      parseDiff('\n@@ -1,1 +1,1 @@\n-a\n+b', 'part'),
      malformed('header'),
    );
  });

  for (const h of [
    '@@ -01,2 +1,2 @@',
    '@@ -1 +1 @@',
    '@@ -1,2 +1,2',
    '@@ -1,2 +1,2 @@x',
    '@@ -+1,2 +1,2 @@',
    '@@ -1,2 +1,02 @@',
    '@@ -1,2 +1, @@',
    '@@ -1,2 1,2 @@',
    '@@ -a,2 +1,2 @@',
  ]) {
    it(`hunk header ${h}`, () => {
      assert.deepEqual(
        parseDiff(`${h}\n a\n b`, 'part'),
        malformed('hunk_header', 0),
      );
    });
  }

  it('a zero count alone is allowed', () => {
    assert.ok(Array.isArray(parseDiff('@@ -3,0 +4,1 @@\n+x', 'part')));
  });

  it('a line starting with x is line_prefix', () => {
    assert.deepEqual(
      parseDiff('@@ -1,1 +1,1 @@\nxa\n+b', 'part'),
      malformed('line_prefix', 0),
    );
  });

  it('an empty line inside a hunk is line_prefix', () => {
    assert.deepEqual(
      parseDiff('@@ -1,2 +1,2 @@\n-a\n\n+b', 'part'),
      malformed('line_prefix', 0),
    );
  });

  it('too few lines for the counts', () => {
    assert.deepEqual(
      parseDiff('@@ -1,2 +1,2 @@\n a', 'part'),
      malformed('counts', 0),
    );
  });

  it('too many lines for the counts', () => {
    assert.deepEqual(
      parseDiff('@@ -1,1 +1,1 @@\n-a\n+b\n c', 'part'),
      malformed('counts', 0),
    );
  });

  it('b = 0 and d = 0', () => {
    assert.deepEqual(
      parseDiff('@@ -1,0 +1,0 @@', 'part'),
      malformed('counts', 0),
    );
  });

  it('counts are reported with the hunk index', () => {
    assert.deepEqual(
      parseDiff('@@ -1,1 +1,1 @@\n-a\n+b\n@@ -5,2 +5,1 @@\n-x', 'part'),
      malformed('counts', 1),
    );
  });

  describe('new_start', () => {
    it('right for a change', () => {
      assert.ok(Array.isArray(parseDiff('@@ -4,1 +4,1 @@\n-a\n+b', 'part')));
    });
    it('wrong for a change', () => {
      assert.deepEqual(
        parseDiff('@@ -4,1 +5,1 @@\n-a\n+b', 'part'),
        malformed('new_start', 0),
      );
    });
    it('pure addition right', () => {
      assert.ok(Array.isArray(parseDiff('@@ -3,0 +4,2 @@\n+a\n+b', 'part')));
    });
    it('pure addition wrong', () => {
      assert.deepEqual(
        parseDiff('@@ -3,0 +3,2 @@\n+a\n+b', 'part'),
        malformed('new_start', 0),
      );
    });
    it('pure addition at the start (0 = before line 1)', () => {
      assert.ok(Array.isArray(parseDiff('@@ -0,0 +1,1 @@\n+a', 'include')));
    });
    it('pure deletion right', () => {
      assert.ok(Array.isArray(parseDiff('@@ -5,1 +4,0 @@\n-a', 'part')));
    });
    it('pure deletion wrong', () => {
      assert.deepEqual(
        parseDiff('@@ -5,1 +5,0 @@\n-a', 'part'),
        malformed('new_start', 0),
      );
    });
    it('after a hunk adding 2 (right and wrong)', () => {
      const first = '@@ -1,1 +1,3 @@\n a\n+b\n+c\n';
      assert.ok(
        Array.isArray(parseDiff(`${first}@@ -5,1 +7,1 @@\n-x\n+y`, 'part')),
      );
      assert.deepEqual(
        parseDiff(`${first}@@ -5,1 +5,1 @@\n-x\n+y`, 'part'),
        malformed('new_start', 1),
      );
    });
    it('after a hunk removing 1 (right and wrong)', () => {
      const first = '@@ -1,2 +1,1 @@\n a\n-b\n';
      assert.ok(
        Array.isArray(parseDiff(`${first}@@ -5,1 +4,1 @@\n-x\n+y`, 'part')),
      );
      assert.deepEqual(
        parseDiff(`${first}@@ -5,1 +5,1 @@\n-x\n+y`, 'part'),
        malformed('new_start', 1),
      );
    });
  });

  describe('order and overlap', () => {
    it('hunks_order', () => {
      assert.deepEqual(
        parseDiff('@@ -5,1 +5,1 @@\n-a\n+b\n@@ -2,1 +2,1 @@\n-c\n+d', 'part'),
        { code: 'hunks_order', hunks: [0, 1] },
      );
    });
    it('hunks_overlap on old ranges', () => {
      assert.deepEqual(
        parseDiff(
          '@@ -2,3 +2,3 @@\n-a\n-b\n-c\n+d\n+e\n+f\n@@ -4,1 +4,1 @@\n-x\n+y',
          'part',
        ),
        { code: 'hunks_overlap', hunks: [0, 1] },
      );
    });
    it('hunks_overlap on two additions at one point', () => {
      assert.deepEqual(
        parseDiff('@@ -3,0 +4,1 @@\n+a\n@@ -3,0 +5,1 @@\n+b', 'part'),
        { code: 'hunks_overlap', hunks: [0, 1] },
      );
    });
    it('adjacent ranges are disjoint', () => {
      assert.ok(
        Array.isArray(
          parseDiff('@@ -2,1 +2,1 @@\n-a\n+b\n@@ -3,1 +3,1 @@\n-c\n+d', 'part'),
        ),
      );
    });
    it('an addition then a removal of the next line is disjoint', () => {
      assert.ok(
        Array.isArray(
          parseDiff('@@ -2,0 +3,1 @@\n+a\n@@ -3,1 +3,0 @@\n-c', 'part'),
        ),
      );
    });
  });

  describe('no newline marker', () => {
    const marker = '\\ No newline at end of file';
    it('git output for changing an unterminated last line', () => {
      const r = parseDiff(
        `@@ -3,1 +3,1 @@\n-old\n${marker}\n+new\n${marker}\n`,
        'include',
      );
      assert.ok(Array.isArray(r));
      assert.deepEqual(r[0]?.noNewline, { old: true, new: true });
      assert.equal(r[0]?.lines.length, 2);
    });
    it('old side only: the last line is removed', () => {
      const r = parseDiff(`@@ -1,2 +1,1 @@\n a\n-b\n${marker}`, 'include');
      assert.ok(Array.isArray(r));
      assert.deepEqual(r[0]?.noNewline, { old: true });
    });
    it('new side only: the last line is added', () => {
      const r = parseDiff(`@@ -1,1 +1,2 @@\n a\n+b\n${marker}\n`, 'include');
      assert.ok(Array.isArray(r));
      assert.deepEqual(r[0]?.noNewline, { new: true });
    });
    it('a trailing context line states both sides', () => {
      const r = parseDiff(`@@ -2,2 +2,3 @@\n+x\n a\n b\n${marker}`, 'include');
      assert.ok(Array.isArray(r));
      assert.deepEqual(r[0]?.noNewline, { old: true, new: true });
      assert.equal(r[0]?.lines.length, 3);
    });
    it('in the last hunk after earlier hunks', () => {
      const r = parseDiff(
        `@@ -1,1 +1,1 @@\n-a\n+b\n@@ -3,1 +3,1 @@\n-c\n${marker}\n+d`,
        'include',
      );
      assert.ok(Array.isArray(r));
      assert.equal(r[0]?.noNewline, undefined);
      assert.deepEqual(r[1]?.noNewline, { old: true });
    });
    it('the old marker before more removed lines', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,2 +1,1 @@\n-a\n${marker}\n-b\n+c`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('the old marker before a context line', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,2 +1,1 @@\n-a\n${marker}\n b`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('the new marker before more lines', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,3 @@\n+a\n${marker}\n+b\n c`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('the new marker mid-hunk', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,2 +1,2 @@\n+a\n${marker}\n b\n-c`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('in a part diff', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,1 @@\n-a\n+b\n${marker}`, 'part'),
        malformed('no_newline_marker', 0),
      );
    });
    it('mid-hunk', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,2 @@\n+a\n${marker}\n b`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('after a non-last hunk', () => {
      assert.deepEqual(
        parseDiff(
          `@@ -1,1 +1,1 @@\n-a\n+b\n${marker}\n@@ -3,1 +3,1 @@\n-c\n+d`,
          'include',
        ),
        malformed('no_newline_marker', 0),
      );
    });
    it('after a context line', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,2 +1,2 @@\n c\n${marker}\n-a\n+b`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('a second marker on the new side', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,1 @@\n-a\n+b\n${marker}\n${marker}`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('a second marker on the old side (a context marker after an old one)', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,1 @@\n a\n${marker}\n${marker}`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('old marker twice at legal places', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,1 @@\n-a\n${marker}\n${marker}\n+b`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
    it('first in a hunk', () => {
      assert.deepEqual(
        parseDiff(`@@ -1,1 +1,1 @@\n${marker}\n-a\n+b`, 'include'),
        malformed('no_newline_marker', 0),
      );
    });
  });
});

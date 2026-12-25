import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScanInput } from '../../../lib/search-source/lineMatch';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';

/** Today's `scanLines` cases, run against the shipped strategy unchanged. */
const scanLines = (lines: readonly string[], input: ScanInput) =>
  substringLineMatch.match(lines, input);

describe("the shipped line match (substringLineMatch) keeps today's match", () => {
  it('matches a single query and returns 1-based line + snippet', () => {
    const lines = ['DATA lv_foo TYPE i.', 'WRITE lv_foo.', 'ENDFORM.'];
    const r = scanLines(lines, { query: 'lv_foo', max_hits: 10 });
    assert.deepStrictEqual(r.hits, [
      { line: 1, snippet: 'DATA lv_foo TYPE i.' },
      { line: 2, snippet: 'WRITE lv_foo.' },
    ]);
    assert.equal(r.capped, false);
  });

  it('AND-matches query and query2 — both must appear on the same line', () => {
    const lines = ['CALL FUNCTION foo', 'CALL METHOD foo', 'CALL FUNCTION bar'];
    const r = scanLines(lines, {
      query: 'CALL',
      query2: 'FUNCTION',
      max_hits: 10,
    });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1, 3],
    );
  });

  it('drops a candidate match when any exclude is contained in the line', () => {
    const lines = [
      'WRITE foo.',
      'WRITE foo. " keep this',
      'WRITE foo. " drop_this_marker',
    ];
    const r = scanLines(lines, {
      query: 'foo',
      exclude: ['drop_this_marker'],
      max_hits: 10,
    });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1, 2],
    );
  });

  it('searches comments by default — matches inside col-1 `*` and full-line `"` are returned', () => {
    const lines = [
      '* TODO: handle marker_X',
      '  " marker_X again, full-line "',
      'WRITE marker_X.',
    ];
    const r = scanLines(lines, { query: 'marker_X', max_hits: 10 });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1, 2, 3],
    );
  });

  it('exclude_comments=true skips col-1 `*` and full-line `"`, keeps ws-prefixed `*` and inline `" comment`', () => {
    const lines = [
      '* col1 marker',
      '  " ws-prefixed full-line comment marker',
      '   * not a comment, just statement starting with * marker',
      'WRITE x. " inline marker',
    ];
    const r = scanLines(lines, {
      query: 'marker',
      exclude_comments: true,
      max_hits: 10,
    });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [3, 4],
    );
  });

  it('max_hits caps the result and reports capped: true', () => {
    const lines = ['foo a', 'foo b', 'foo c'];
    const r = scanLines(lines, { query: 'foo', max_hits: 1 });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1],
    );
    assert.equal(r.capped, true);
  });

  it('does not report capped when the hit count exactly equals max_hits with no omitted match', () => {
    const lines = ['foo a', 'bar b', 'baz c'];
    const r = scanLines(lines, { query: 'foo', max_hits: 1 });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1],
    );
    assert.equal(r.capped, false);
  });

  it('matches are case-insensitive for query, query2, and exclude', () => {
    const lines = ['CALL Function FOO', 'call function bar'];
    const r = scanLines(lines, {
      query: 'CALL',
      query2: 'function',
      exclude: ['BAR'],
      max_hits: 10,
    });
    assert.deepStrictEqual(
      r.hits.map((h) => h.line),
      [1],
    );
  });

  it('a snippet is the whole line, however long: no cut of the server’s own', () => {
    const long = 'WRITE ' + 'X'.repeat(400);
    const r = scanLines([long], { query: 'write', max_hits: 10 });
    assert.equal(r.hits.length, 1);
    assert.equal(r.hits[0].snippet, long);
  });

  it('a snippet carries its statement to the period, comments inside left out', () => {
    const r = scanLines(
      [
        'PARAMETERS bilavers LIKE rf011p-versn " the version',
        '* a comment in between',
        "           OBLIGATORY DEFAULT 'X.Y'. \"the period in a literal does not end it",
        'WRITE bilavers. "ends here',
        '* bilavers in a comment line',
      ],
      { query: 'bilavers', max_hits: 10, abap_statements: true },
    );
    assert.deepStrictEqual(r.hits, [
      {
        line: 1,
        snippet:
          "PARAMETERS bilavers LIKE rf011p-versn OBLIGATORY DEFAULT 'X.Y'.",
      },
      { line: 4, snippet: 'WRITE bilavers. "ends here' },
      { line: 5, snippet: '* bilavers in a comment line' },
    ]);
  });

  it('a hit in a chain carries to the end of its own element, not the whole chain', () => {
    const r = scanLines(
      [
        'PARAMETERS: p_a TYPE c,',
        '            bilavers LIKE rf011p-versn',
        '              OBLIGATORY,',
        '            p_c TYPE c.',
      ],
      { query: 'bilavers', max_hits: 10, abap_statements: true },
    );
    assert.deepStrictEqual(r.hits, [
      {
        line: 2,
        snippet: '            bilavers LIKE rf011p-versn OBLIGATORY,',
      },
    ]);
  });

  it('a hit in a later element that goes on past its line carries that element on', () => {
    const r = scanLines(
      [
        'DATA: a TYPE i, bilavers TYPE',
        '        c.',
        'DATA: x TYPE i, y TYPE i.',
      ],
      { query: 'bilavers', max_hits: 10, abap_statements: true },
    );
    assert.deepStrictEqual(r.hits, [
      { line: 1, snippet: 'DATA: a TYPE i, bilavers TYPE c.' },
    ]);
    // An element that closes on the hit's line: the line alone.
    const closed = scanLines(['DATA: a TYPE i, y TYPE i,', '  z TYPE i.'], {
      query: 'y type',
      max_hits: 10,
      abap_statements: true,
    });
    assert.deepStrictEqual(closed.hits, [
      { line: 1, snippet: 'DATA: a TYPE i, y TYPE i,' },
    ]);
  });

  it('a period or comma inside a backtick or template literal ends nothing', () => {
    const r = scanLines(
      ['DATA(s) = `a. b, c` &&', '  |x. { y }, z|', '  && `end`.', 'WRITE s.'],
      { query: 'data(s)', max_hits: 10, abap_statements: true },
    );
    assert.deepStrictEqual(r.hits, [
      { line: 1, snippet: 'DATA(s) = `a. b, c` && |x. { y }, z| && `end`.' },
    ]);
  });

  it('a source of another language is answered by line: no period ends its statements', () => {
    const r = scanLines(
      [
        'define view entity ZI_DEMO',
        '  as select from zdemo {',
        '  key id',
        '}',
      ],
      { query: 'zdemo', max_hits: 10 },
    );
    assert.deepStrictEqual(r.hits, [
      { line: 2, snippet: '  as select from zdemo {' },
    ]);
  });
});

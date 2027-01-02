/** A search text read as a regular expression: what it matches, and what is refused. Pure reading, runs anywhere. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleSearchSource,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleSearchSource';
import { patternRefusal } from '../../../lib/search-source/linePattern';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import { declareSystemKind } from '../../../lib/systemKind';
import { contextOn, standOn, textOf } from '../../helpers/searchSourceStand';

const SOURCE = [
  "CALL FUNCTION 'ZFX_GRID_CREATE'.",
  "call function 'ZFX_TREE_CREATE'.",
  "CALL FUNCTION 'ZFX_OTHER'.",
  'DATA grid TYPE i.',
  'x = lines( tab ).',
];

const linesOf = (query: string, more: object = {}) =>
  substringLineMatch
    .match(SOURCE, { query, regex: true, ...more })
    .hits.map(({ line }) => line);

describe('a search text as a regular expression', () => {
  it('matches line by line, in either case', () => {
    assert.deepStrictEqual(linesOf("CALL FUNCTION '[^']*(GRID|TREE)"), [1, 2]);
    assert.deepStrictEqual(linesOf('grid|other'), [1, 3, 4]);
  });

  it('without regex the same text is a substring', () => {
    assert.deepStrictEqual(linesOf('grid|other', { regex: false }), []);
  });

  it('a line holding the text itself matches too', () => {
    assert.deepStrictEqual(linesOf('lines( tab )'), [5]);
  });

  it('or_queries are expressions as well; query2 and exclude stay substrings', () => {
    assert.deepStrictEqual(
      linesOf('^DATA', { or_queries: ['other.\\.$'] }),
      [3, 4],
    );
    assert.deepStrictEqual(
      linesOf('GRID|TREE', { query2: 'call', exclude: ['tree'] }),
      [1],
    );
  });
});

describe('the expressions refused', () => {
  for (const [pattern, words] of [
    ['(a+)+', 'repeated group'],
    ['(a|b)*', 'repeated group'],
    ['((a+)b)*', 'repeated group'],
    ['(a{1,9}){9}', 'repeated group'],
    ['(a)\\1', 'back reference'],
    ['a(?=b)', 'lookahead'],
    ['(?<!a)b', 'lookbehind'],
    ['a'.repeat(513), '513 characters'],
    ['(GRID', 'nvalid regular expression'],
  ] as const) {
    it(`${pattern.slice(0, 20)}: ${words}`, () => {
      assert.ok(patternRefusal(pattern)?.includes(words));
    });
  }

  it('takes the ordinary ones', () => {
    for (const pattern of [
      'ALV|GRID|SLIS',
      "CALL FUNCTION '[^']*(ALV|DISPLAY)",
      '-(no_out|outputlen)\\s*=',
      '[(+]*x',
      '\\(a+\\)+',
      '(a+)?',
      '(ab)+',
    ]) {
      assert.equal(patternRefusal(pattern), undefined, pattern);
    }
  });
});

describe('SearchSource with regex', () => {
  const search = async (args: object) => {
    const context = contextOn(
      standOn({
        nodes: {},
        sources: { 'PROGRAM ZREP': SOURCE.join('\n') },
        fugrChildren: {},
        masks: {},
      }),
    );
    declareSystemKind(context.connection, 'onprem');
    return handleSearchSource(
      context,
      TOOL_DEFINITION.inputSchema.parse({
        objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
        lines_before: 0,
        lines_after: 0,
        regex: true,
        ...args,
      }),
    );
  };

  it('answers the matching lines, max_hits reached by an expression too', async () => {
    const answer = textOf(
      await search({ query: "FUNCTION '.*(GRID|TREE)", max_hits: 1 }),
    );
    assert.deepStrictEqual(
      answer.split('\n').filter((row) => row.startsWith('ZREP\t')),
      ["ZREP\t1\tCALL FUNCTION 'ZFX_GRID_CREATE'."],
    );
  });

  it('refuses an expression it does not run, naming it, before any read', async () => {
    const answer = await search({ query: 'grid', or_queries: ['(a+)+'] });
    assert.equal(answer.isError, true);
    assert.ok(
      textOf(answer).includes('(a+)+ is not searched as a regular expression'),
    );
  });
});

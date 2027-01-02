/** The lines shown beside a hit, and the texts searched together: pure reading, runs anywhere. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleSearchSource,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleSearchSource';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import {
  lineByLine,
  withLinesBeside,
} from '../../../lib/search-source/linesBeside';
import { declareSystemKind } from '../../../lib/systemKind';
import { contextOn, standOn, textOf } from '../../helpers/searchSourceStand';

const SOURCE = [
  'REPORT zrep.',
  'DATA grid TYPE i.',
  'one = 1.',
  'CALL METHOD tree->show EXPORTING',
  '  a = 1.',
  'two = 2.',
  'three = 3.',
  'WRITE grid.',
];

const shown = (asked: { lines_before?: number; lines_after?: number }) =>
  withLinesBeside(
    SOURCE,
    substringLineMatch.match(SOURCE, { query: 'grid', or_queries: ['tree'] })
      .hits,
    asked,
  ).map((hit) => [
    hit.line,
    lineByLine(hit)
      .filter(({ beside }) => beside === true)
      .map(({ line, snippet }) => {
        assert.equal(snippet, SOURCE[line - 1]);
        return line;
      }),
  ]);

describe('several texts in one search', () => {
  it('a line holding any of them is a hit, once', () => {
    const lines = ['grid and tree', 'GRID', 'Tree', 'neither'];
    assert.deepStrictEqual(
      substringLineMatch
        .match(lines, { query: 'grid', or_queries: ['tree'] })
        .hits.map(({ line }) => line),
      [1, 2, 3],
    );
  });

  it('query2 and exclude hold for each of them', () => {
    const lines = ['grid on', 'tree on', 'tree off', 'tree on, no'];
    assert.deepStrictEqual(
      substringLineMatch
        .match(lines, {
          query: 'grid',
          or_queries: ['tree'],
          query2: 'on',
          exclude: ['no'],
        })
        .hits.map(({ line }) => line),
      [1, 2],
    );
  });
});

describe('the lines beside a hit', () => {
  it('each line once, no hit among them, none past the source', () => {
    assert.deepStrictEqual(shown({}), [
      [2, []],
      [4, []],
      [8, []],
    ]);
    assert.deepStrictEqual(shown({ lines_before: 2, lines_after: 2 }), [
      [2, [1, 3]],
      [4, [5, 6]],
      [8, [7]],
    ]);
    assert.deepStrictEqual(shown({ lines_before: 9 }), [
      [2, [1]],
      [4, [3]],
      [8, [5, 6, 7]],
    ]);
  });
});

describe('SearchSource with several texts and lines beside', () => {
  const objects = [{ object_type: 'PROG/P' as const, object_name: 'ZREP' }];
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
    return textOf(
      await handleSearchSource(
        context,
        TOOL_DEFINITION.inputSchema.parse({ query: 'tree', objects, ...args }),
      ),
    );
  };
  const rowsOf = (text: string) =>
    text.split('\n').filter((row) => row.startsWith('ZREP\t'));

  it('marks a line beside a match, and shows the matching line as it is', async () => {
    assert.deepStrictEqual(
      rowsOf(await search({ lines_before: 1, lines_after: 1 })),
      [
        'ZREP\t3-\tone = 1.',
        'ZREP\t4\tCALL METHOD tree->show EXPORTING',
        'ZREP\t5-\t  a = 1.',
      ],
    );
  });

  it('with no number given shows three lines on each side', async () => {
    assert.deepStrictEqual(rowsOf(await search({})), [
      'ZREP\t1-\tREPORT zrep.',
      'ZREP\t2-\tDATA grid TYPE i.',
      'ZREP\t3-\tone = 1.',
      'ZREP\t4\tCALL METHOD tree->show EXPORTING',
      'ZREP\t5-\t  a = 1.',
      'ZREP\t6-\ttwo = 2.',
      'ZREP\t7-\tthree = 3.',
    ]);
  });

  it('counts no line beside a match, and shows none where no text is answered', async () => {
    assert.deepStrictEqual(rowsOf(await search({ answer: 'objects' })), [
      'ZREP\t1',
    ]);
    assert.deepStrictEqual(rowsOf(await search({ answer: 'lines' })), [
      'ZREP\t4',
    ]);
  });

  it('with 0 asked shows the statement alone, joined to its end', async () => {
    const none = { lines_before: 0, lines_after: 0 };
    assert.deepStrictEqual(rowsOf(await search(none)), [
      'ZREP\t4\tCALL METHOD tree->show EXPORTING a = 1.',
    ]);
  });

  it('no limit counts the lines beside, and max_hits is reached by any of the texts', async () => {
    assert.deepStrictEqual(
      rowsOf(
        await search({
          query: 'absent',
          or_queries: ['grid'],
          lines_before: 0,
          lines_after: 1,
          max_hits: 1,
        }),
      ),
      ['ZREP\t2\tDATA grid TYPE i.', 'ZREP\t3-\tone = 1.'],
    );
  });

  it('medium and full hold the lines beside in the match, its object named once', async () => {
    for (const detail of ['medium', 'full']) {
      const answer: { results: object[] } = JSON.parse(
        await search({ lines_before: 2, lines_after: 1, detail }),
      );
      assert.deepStrictEqual(answer.results, [
        {
          devclass: '',
          object_type: 'PROG',
          object_name: 'ZREP',
          include: 'ZREP',
          line: 4,
          snippet: 'CALL METHOD tree->show EXPORTING',
          before: 'DATA grid TYPE i.\none = 1.',
          after: '  a = 1.',
        },
      ]);
    }
  });

  it('an empty line beside a match is a line', () => {
    const [hit] = withLinesBeside(
      ['', 'grid', ''],
      [{ line: 2, snippet: 'grid' }],
      {
        lines_before: 1,
        lines_after: 1,
      },
    );
    assert.ok(hit);
    assert.deepStrictEqual(
      lineByLine(hit).map(({ line, snippet }) => [line, snippet]),
      [
        [1, ''],
        [2, 'grid'],
        [3, ''],
      ],
    );
  });

  it('refuses lines beside where no source line is answered', () => {
    for (const answer of ['lines', 'objects']) {
      for (const asked of [{ lines_before: 1 }, { lines_after: 1 }]) {
        assert.equal(
          TOOL_DEFINITION.inputSchema.safeParse({
            query: 'x',
            objects,
            answer,
            ...asked,
          }).success,
          false,
        );
      }
    }
  });
});

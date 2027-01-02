/**
 * SearchSource at each `detail` (terse answers, step 3), and the type node
 * SAP could not load.
 *
 * - **terse** (default): TSV — `# matches` (and `# truncated` when it is
 *   so), `# not loaded by SAP` per node the walk could not read, then the
 *   hits under `# object PACKAGE TYPE NAME` group lines, one row per hit:
 *   `include\tline\tsnippet` (an `answer` given: `include\tline` at lines,
 *   `include\thits` at objects). A hit of a function module or include names
 *   its group in the include column.
 * - **medium**, **full**: the answer before `detail`.
 * - Snippets are the default at every level, whatever the number of hits.
 * - A type node SAP could not load in a scanned package is named in every
 *   answer (`not_loaded`), not dropped.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleSearchSource,
  searchSourceRows,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleSearchSource';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import { runSearchSource } from '../../../lib/search-source/orchestrator';
import { skipSapAnswers } from '../../../lib/search-source/readFailure';
import { declareSystemKind } from '../../../lib/systemKind';
import { contextOn, standOn, textOf } from '../../helpers/searchSourceStand';
import {
  exactPackages,
  listing,
  sourcesFrom,
} from '../../helpers/sourceReaderFake';

async function scanned(answer: 'objects' | 'lines' | 'snippets') {
  return runSearchSource(
    {
      lineMatch: substringLineMatch,
      sapAnswers: skipSapAnswers,
      fetchPackageContents: async (name) =>
        listing(name, [
          {
            name: 'not loaded by SAP',
            type: 'CLAS/OC',
            packageName: 'ZPKG',
            isPackage: false,
            notLoaded: true,
          },
          {
            name: 'ZPROG',
            type: 'PROG/P',
            packageName: 'ZPKG',
            isPackage: false,
          },
        ]),
      sourceReader: sourcesFrom({ 'PROG:ZPROG': 'one hit\nnone\nhit two' }),
      resolvePackages: exactPackages,
    },
    { query: 'hit', packages: ['ZPKG'], answer },
  );
}

describe('SearchSource detail', () => {
  it('a type node SAP could not load is named, not dropped', async () => {
    const result = await scanned('snippets');
    assert.deepStrictEqual(result.not_loaded, [
      { package: 'ZPKG', type: 'CLAS/OC' },
    ]);
  });

  it("with no answer asked, terse gives each hit's whole line, however many hits; lines gives the numbers alone", async () => {
    const long = `marker ${'x'.repeat(400)}`;
    const context = contextOn(
      standOn({
        nodes: {},
        sources: {
          'PROGRAM ZREP': Array.from({ length: 200 }, () => long).join('\n'),
        },
        fugrChildren: {},
        masks: {},
      }),
    );
    declareSystemKind(context.connection, 'onprem');
    const search = async (args: { answer?: 'lines' }) => {
      const answer = textOf(
        await handleSearchSource(context, {
          query: 'marker',
          objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
          ...args,
        }),
      );
      return answer.split('\n');
    };
    const [, header, , ...hits] = await search({});
    assert.equal(header, 'include\tline\tsnippet');
    assert.deepStrictEqual(
      hits,
      Array.from({ length: 200 }, (_, at) => `ZREP\t${at + 1}\t${long}`),
    );
    const bare = await search({ answer: 'lines' });
    assert.equal(bare[1], 'include\tline');
    assert.equal(bare[3], 'ZREP\t1');
  });

  it('terse at lines: the hits under their object, include and line', async () => {
    assert.equal(
      searchSourceRows(await scanned('lines'), 'lines', 'hit').answer,
      [
        '# matches 2 lines in 1 of 1 sources, 1 of 1 objects, for hit',
        '# not loaded by SAP\tZPKG\tCLAS/OC',
        'include\tline',
        '# object ZPKG PROG ZPROG',
        'ZPROG\t1',
        'ZPROG\t3',
      ].join('\n'),
    );
  });

  it('terse at snippets: a snippet column', async () => {
    const rows = searchSourceRows(
      await scanned('snippets'),
      'snippets',
      'hit',
    ).answer.split('\n');
    assert.equal(rows[2], 'include\tline\tsnippet');
    assert.equal(rows[4], 'ZPROG\t1\tone hit');
  });

  it('terse at objects: the hits counted per object and include', async () => {
    const rows = searchSourceRows(
      await scanned('objects'),
      'objects',
      'hit',
    ).answer.split('\n');
    assert.equal(rows[2], 'include\thits');
    assert.equal(rows[4], 'ZPROG\t2');
  });
});

describe('SearchSource and an object SAP lists without a name', () => {
  it('is never scanned, and is listed as incomplete in every answer', async () => {
    const asked: string[] = [];
    const result = await runSearchSource(
      {
        lineMatch: substringLineMatch,
        sapAnswers: skipSapAnswers,
        fetchPackageContents: async (name) =>
          listing(name, [
            {
              name: '',
              type: 'PROG/P',
              packageName: 'ZPKG',
              isPackage: false,
              uri: '/sap/bc/adt/programs/programs/znameless',
            },
            {
              name: 'ZPROG',
              type: 'PROG/P',
              packageName: 'ZPKG',
              isPackage: false,
            },
          ]),
        sourceReader: sourcesFrom({ 'PROG:ZPROG': 'hit' }, (read) =>
          asked.push(JSON.stringify(read)),
        ),
        resolvePackages: exactPackages,
      },
      { query: 'hit', packages: ['ZPKG'], answer: 'lines' },
    );
    assert.equal(asked.length, 1);
    assert.ok(asked[0]?.includes('ZPROG'), asked.join(', '));
    assert.deepStrictEqual(result.incomplete, [
      {
        package: 'ZPKG',
        type: 'PROG/P',
        uri: '/sap/bc/adt/programs/programs/znameless',
      },
    ]);
    assert.ok(
      searchSourceRows(result, 'lines', 'hit')
        .answer.split('\n')
        .includes(
          '# incomplete\tZPKG\tPROG/P\turi=/sap/bc/adt/programs/programs/znameless',
        ),
    );
  });
});

describe('SearchSource: what makes an answer partial comes first', () => {
  it('keys unread, incomplete, not_loaded, truncated, scanned, results in that order', async () => {
    const result = await runSearchSource(
      {
        lineMatch: substringLineMatch,
        sapAnswers: skipSapAnswers,
        fetchPackageContents: async (name) =>
          listing(name, [
            {
              name: 'not loaded by SAP',
              type: 'CLAS/OC',
              packageName: 'ZPKG',
              isPackage: false,
              notLoaded: true,
            },
            {
              name: '',
              type: 'PROG/P',
              packageName: 'ZPKG',
              isPackage: false,
              uri: '/sap/bc/adt/programs/programs/znameless',
            },
            {
              name: 'ZPROG',
              type: 'PROG/P',
              packageName: 'ZPKG',
              isPackage: false,
            },
            {
              name: 'ZGONE',
              type: 'PROG/P',
              packageName: 'ZPKG',
              isPackage: false,
            },
          ]),
        sourceReader: sourcesFrom({ 'PROG:ZPROG': 'hit' }),
        resolvePackages: exactPackages,
      },
      { query: 'hit', packages: ['ZPKG'], answer: 'lines' },
    );
    assert.deepStrictEqual(Object.keys(result), [
      'unread',
      'incomplete',
      'not_loaded',
      'truncated',
      'scanned',
      'results',
    ]);
    assert.equal(result.truncated.by_unread, true);
  });
});

describe('SearchSource terse: what was searched for, and how much holds it', () => {
  const first = async (args: object) => {
    const context = contextOn(
      standOn({
        nodes: {},
        sources: {
          'PROGRAM ZREP': 'INCLUDE zrep_a.\nINCLUDE zrep_b.\none\ntwo\none',
          'INCLUDE ZREP_A': 'two',
          'INCLUDE ZREP_B': 'three',
        },
        fugrChildren: {},
        masks: {},
      }),
    );
    declareSystemKind(context.connection, 'onprem');
    const answer = textOf(
      await handleSearchSource(
        context,
        TOOL_DEFINITION.inputSchema.parse({
          objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
          ...args,
        }),
      ),
    );
    return answer.split('\n')[0];
  };

  it('at every answer level, the lines beside a match not counted', async () => {
    for (const answer of ['snippets', 'lines', 'objects']) {
      assert.equal(
        await first({ query: 'one|two', regex: true, answer }),
        '# matches 4 lines in 2 of 3 sources, 1 of 1 objects, for one|two',
      );
    }
  });

  it('a text no source holds is named with no line', async () => {
    assert.equal(
      await first({ query: 'four' }),
      '# matches 0 lines in 0 of 3 sources, 0 of 1 objects, for four',
    );
  });
});

describe('SearchSource terse with no hit: the header of the level asked', () => {
  const nothing = {
    results: [],
    scanned: { objects: 1, sources: 1, objects_with_hits: 0 },
    truncated: { by_object_cap: false },
  };
  for (const [answer, header] of [
    ['lines', 'include\tline'],
    ['snippets', 'include\tline\tsnippet'],
    ['objects', 'include\thits'],
  ] as const) {
    it(`${answer}: ${header.split('\t').join(', ')}`, () => {
      assert.equal(
        searchSourceRows(nothing, answer, 'hit').answer,
        `# matches 0 lines in 0 of 1 sources, 0 of 1 objects, for hit\n${header}`,
      );
    });
  }
});

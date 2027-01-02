/**
 * `SearchSource` over the objects named (`objects`), not packages: a program
 * or an include with every include its source names, a function group with
 * its sources, a class with its local includes; no package walked. A source
 * that could not be read is named (`unread`), in both modes. Runs anywhere:
 * the reads answer from fakes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import {
  handleSearchSource,
  TOOL_DEFINITION,
} from '../../../handlers/system/readonly/handleSearchSource';
import { substringLineMatch } from '../../../lib/search-source/lineScanner';
import {
  type OrchestratorDeps,
  runSearchSource,
  runSearchSourceWithContext,
} from '../../../lib/search-source/orchestrator';
import { skipSapAnswers } from '../../../lib/search-source/readFailure';
import {
  includeNameOf,
  includeStatementsOf,
} from '../../../lib/strategies/abapIncludeStatement';
import {
  contextOn,
  nodeKey,
  type Repository,
  sentUrls,
  standOn,
  textOf,
} from '../../helpers/searchSourceStand';
import { sourcesFrom } from '../../helpers/sourceReaderFake';

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** Deps that walk no package: a walk or a resolution fails the test. */
function objectDeps(
  sources: Readonly<Record<string, string>>,
): OrchestratorDeps {
  return {
    lineMatch: substringLineMatch,
    sapAnswers: skipSapAnswers,
    sourceReader: sourcesFrom(sources),
    fetchPackageContents: async () => {
      throw new Error('no package is walked for objects');
    },
    resolvePackages: async () => {
      throw new Error('no package is resolved for objects');
    },
  };
}

/** A hit as `include:line`. */
const hitsOf = (results: ReadonlyArray<object>): string[] =>
  results.map((hit) =>
    'include' in hit && 'line' in hit
      ? `${String(hit.include)}:${String(hit.line)}`
      : JSON.stringify(hit),
  );

describe('runSearchSource — objects: a program with all its includes', () => {
  it('reads the includes its source names, down to the last, each once, every hit under the program', async () => {
    const result = await runSearchSource(
      objectDeps({
        'PROG:ZREP':
          'REPORT zrep.\nINCLUDE zrep_top.\nmarker main.\nINCLUDE zrep_f01.',
        'INC:ZREP_TOP': 'marker top.\nINCLUDE zrep_deep.',
        // A cycle back to the program and a second naming of an include.
        'INC:ZREP_DEEP': 'INCLUDE zrep.\nINCLUDE zrep_top.\nmarker deep.',
        'INC:ZREP_F01': 'INCLUDE zrep_deep.\nno hit',
      }),
      {
        query: 'marker',
        objects: [{ object_type: 'PROG/P', object_name: 'zrep' }],
      },
    );
    assert.deepStrictEqual(hitsOf(result.results), [
      'ZREP:3',
      'ZREP_DEEP:3',
      'ZREP_TOP:1',
    ]);
    for (const hit of result.results) {
      assert.equal(hit.object_name, 'ZREP');
      assert.equal(hit.object_type, 'PROG');
      assert.equal(hit.devclass, '');
    }
    assert.deepStrictEqual(result.scanned, {
      objects: 1,
      sources: 4,
      objects_with_hits: 1,
    });
    assert.equal(result.unread, undefined);
  });

  it('reads an include named with `&`, as standard reports name them', async () => {
    assert.equal(includeNameOf('  INCLUDE bila&i01.   "SCRIPT'), 'BILA&I01');
    const result = await runSearchSource(
      objectDeps({
        'PROG:ZREP': 'INCLUDE zrep&i01.',
        'INC:ZREP&I01': 'marker',
      }),
      {
        query: 'marker',
        objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
      },
    );
    assert.deepStrictEqual(hitsOf(result.results), ['ZREP&I01:1']);
  });

  it('walks INCLUDE as a statement: chained, split over lines, after another statement on its line', () => {
    assert.deepStrictEqual(
      includeStatementsOf(
        [
          'INCLUDE: zinc_a, zinc_b.',
          'INCLUDE',
          '  zinc_c.',
          "WRITE 'x'. INCLUDE zinc_d.",
          'INCLUDE: zinc_e,',
          '  " a comment between',
          '  zinc_f IF FOUND.',
          '* INCLUDE zinc_commented.',
          "WRITE 'INCLUDE zinc_literal.'.",
          'INCLUDE STRUCTURE zstruct.',
        ].join('\n'),
      ),
      ['ZINC_A', 'ZINC_B', 'ZINC_C', 'ZINC_D', 'ZINC_E', 'ZINC_F'],
    );
  });

  it('a partial answer says so first: unread before the counters and the hits', async () => {
    const result = await runSearchSource(
      objectDeps({ 'PROG:ZREP': 'INCLUDE zrep_gone.\nmarker' }),
      {
        query: 'marker',
        objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
      },
    );
    assert.deepStrictEqual(Object.keys(result), [
      'unread',
      'truncated',
      'scanned',
      'results',
    ]);
    assert.equal(result.truncated.by_unread, true);
  });

  it('names an include that could not be read, and searches the rest', async () => {
    const result = await runSearchSource(
      objectDeps({
        'PROG:ZREP': 'INCLUDE zrep_gone.\nINCLUDE zrep_f01.',
        'INC:ZREP_F01': 'marker',
      }),
      {
        query: 'marker',
        objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
      },
    );
    assert.deepStrictEqual(hitsOf(result.results), ['ZREP_F01:1']);
    assert.deepStrictEqual(result.unread, [
      {
        object_type: 'PROG',
        object_name: 'ZREP',
        uri: '/sap/bc/adt/programs/includes/zrep_gone/source/main',
        why: 'SAP answered 404: status 404',
      },
    ]);
  });

  it('a class with its local includes, a function group with its sources, an include on its own', async () => {
    const result = await runSearchSource(
      objectDeps({
        'CLAS:ZCL_A': 'marker main',
        'CLASINC:ZCL_A/implementations': 'x\nmarker local',
        'FUGRSTR:ZFG': 'FUGR/FF|Z_FM',
        'FM:ZFG/Z_FM': 'marker fm',
        'INC:ZINC': 'marker inc.\nINCLUDE zinc_sub.',
        'INC:ZINC_SUB': 'marker sub',
      }),
      {
        query: 'marker',
        objects: [
          { object_type: 'CLAS', object_name: 'ZCL_A' },
          { object_type: 'FUGR/F', object_name: 'ZFG' },
          { object_type: 'PROG/I', object_name: 'ZINC' },
        ],
      },
    );
    assert.deepStrictEqual(
      result.results.map(
        (hit) =>
          `${hit.object_type} ${hit.object_name} ${'include' in hit ? hit.include : hit.function_group_name}`,
      ),
      [
        'CLAS ZCL_A ZCL_A',
        'CLAS ZCL_A implementations',
        'PROG/I ZINC ZINC',
        'PROG/I ZINC ZINC_SUB',
        'FUGR/FF Z_FM ZFG',
      ],
    );
  });

  it('refuses packages and objects together, and neither', async () => {
    await assert.rejects(
      runSearchSource(objectDeps({}), {
        query: 'marker',
        packages: ['ZPKG'],
        objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
      }),
      /packages or objects/,
    );
    await assert.rejects(
      runSearchSource(objectDeps({}), { query: 'marker' }),
      /packages or objects/,
    );
  });
});

describe('runSearchSourceWithContext — objects walk no package', () => {
  const REPO: Repository = {
    nodes: {},
    sources: {
      'PROGRAM ZREP': 'INCLUDE zrep_top.\nmarker main',
      'INCLUDE ZREP_TOP': 'INCLUDE zrep_deep.',
      'INCLUDE ZREP_DEEP': 'marker deep',
    },
    fugrChildren: {
      // A program include the group names carries `?context=` (measured).
      ZFG: [
        [
          'FUGR/PX',
          'ZFG_EXT',
          '/sap/bc/adt/programs/includes/zfg_ext?context=%2fsap%2fbc%2fadt%2ffunctions%2fgroups%2fzfg',
        ],
      ],
    },
    masks: {},
  };
  REPO.sources['INCLUDE ZFG_EXT'] = 'marker ext';

  for (const batch of ['served', 'absent'] as const) {
    it(
      format(
        'the program and its includes, level by level, and a group include addressed with a query (%s)',
        batch,
      ),
      async () => {
        const fake = standOn(REPO);
        const result = await runSearchSourceWithContext(
          contextOn(fake, batch),
          {
            query: 'marker',
            objects: [
              { object_type: 'PROG/P', object_name: 'ZREP' },
              { object_type: 'FUGR', object_name: 'ZFG' },
            ],
          },
          { lineMatch: substringLineMatch, sapAnswers: skipSapAnswers },
        );
        assert.deepStrictEqual(
          result.results.map(
            (hit) =>
              `${hit.object_name} ${'include' in hit ? hit.include : ''}:${'line' in hit ? hit.line : ''}`,
          ),
          ['ZFG_EXT ZFG_EXT:1', 'ZREP ZREP:2', 'ZREP ZREP_DEEP:1'],
        );
        assert.equal(result.unread, undefined);
        assert.ok(
          !sentUrls(fake).some((url) => url.includes('/nodestructure')),
          'no package is walked',
        );
      },
    );
  }
});

describe('runSearchSourceWithContext — an include two named programs share', () => {
  for (const batch of ['served', 'absent'] as const) {
    it(
      format('is read once, its hits under each program (%s)', batch),
      async () => {
        const fake = standOn({
          nodes: {},
          sources: {
            'PROGRAM ZREP_A': 'INCLUDE zshared.',
            'PROGRAM ZREP_B': 'INCLUDE zshared.',
            'INCLUDE ZSHARED': 'marker',
          },
          fugrChildren: {},
          masks: {},
        });
        const result = await runSearchSourceWithContext(
          contextOn(fake, batch),
          {
            query: 'marker',
            objects: [
              { object_type: 'PROG/P', object_name: 'ZREP_A' },
              { object_type: 'PROG/P', object_name: 'ZREP_B' },
            ],
          },
          { lineMatch: substringLineMatch, sapAnswers: skipSapAnswers },
        );
        assert.equal(
          sentUrls(fake).filter((url) => url.includes('/zshared/')).length,
          1,
        );
        assert.deepStrictEqual(
          result.results.map((hit) => hit.object_name),
          ['ZREP_A', 'ZREP_B'],
        );
      },
    );

    it(
      format(
        'that cannot be read is named for each program that names it (%s)',
        batch,
      ),
      async () => {
        const fake = standOn({
          nodes: {},
          sources: {
            'PROGRAM ZREP_A': 'INCLUDE zshared.',
            'PROGRAM ZREP_B': 'INCLUDE zshared.',
          },
          fugrChildren: {},
          masks: {},
        });
        const result = await runSearchSourceWithContext(
          contextOn(fake, batch),
          {
            query: 'marker',
            objects: [
              { object_type: 'PROG/P', object_name: 'ZREP_A' },
              { object_type: 'PROG/P', object_name: 'ZREP_B' },
            ],
          },
          { lineMatch: substringLineMatch, sapAnswers: skipSapAnswers },
        );
        assert.deepStrictEqual(
          (result.unread ?? []).map((source) => source.object_name),
          ['ZREP_A', 'ZREP_B'],
        );
      },
    );

    it(
      format(
        'reads an include named with `&` at its encoded address (%s)',
        batch,
      ),
      async () => {
        const fake = standOn({
          nodes: {},
          sources: {
            'PROGRAM ZREP': 'INCLUDE zrep&i01.',
            'INCLUDE ZREP&I01': 'marker',
          },
          fugrChildren: {},
          masks: {},
        });
        const result = await runSearchSourceWithContext(
          contextOn(fake, batch),
          {
            query: 'marker',
            objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
          },
          { lineMatch: substringLineMatch, sapAnswers: skipSapAnswers },
        );
        assert.ok(
          sentUrls(fake).some((url) =>
            url.includes('/programs/includes/zrep%26i01/source/main'),
          ),
          sentUrls(fake).join('\n'),
        );
        assert.deepStrictEqual(hitsOf(result.results), ['ZREP&I01:1']);
      },
    );
  }
});

describe('SearchSource — objects in the tool', () => {
  const schema = TOOL_DEFINITION.inputSchema;

  it('takes packages or objects, exactly one; objects without the package options', () => {
    const object = { object_type: 'PROG/P', object_name: 'ZREP' };
    assert.equal(
      schema.safeParse({ query: 'x', objects: [object] }).success,
      true,
    );
    assert.equal(
      schema.safeParse({ query: 'x', packages: ['Z'] }).success,
      true,
    );
    assert.equal(schema.safeParse({ query: 'x' }).success, false);
    assert.equal(
      schema.safeParse({ query: 'x', packages: ['Z'], objects: [object] })
        .success,
      false,
    );
    for (const option of [
      { include_subpackages: false },
      { object_filter: 'Z*' },
      { object_types: ['PROG'] },
    ]) {
      assert.equal(
        schema.safeParse({ query: 'x', objects: [object], ...option }).success,
        false,
        JSON.stringify(option),
      );
    }
    // PROG alone is a program; an include is PROG/I.
    assert.equal(
      schema.safeParse({
        query: 'x',
        objects: [{ object_type: 'PROG', object_name: 'ZREP' }],
      }).success,
      true,
    );
  });

  it('answers terse: the unread source first, each object by type and name, no package', async () => {
    const fake = standOn({
      nodes: {},
      sources: { 'PROGRAM ZREP': 'INCLUDE zrep_gone.\nmarker main' },
      fugrChildren: {},
      masks: {},
    });
    const answer = await handleSearchSource(contextOn(fake, 'absent'), {
      query: 'marker',
      objects: [{ object_type: 'PROG/P', object_name: 'ZREP' }],
    });
    assert.equal(
      textOf(answer),
      [
        '# not read PROG ZREP /sap/bc/adt/programs/includes/zrep_gone/source/main: SAP answered 404: Request failed with status code 404',
        '# matches 1 lines in 1 of 1 sources, 1 of 1 objects, for marker',
        '# truncated by_unread',
        'include\tline\tsnippet',
        '# object PROG ZREP',
        'ZREP\t1-\tINCLUDE zrep_gone.\nZREP\t2\tmarker main',
      ].join('\n'),
    );
  });
});

describe('SearchSource says what gave no source to search', () => {
  const GONE =
    '<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">Resource PROGRAM ZGONE does not exist.</message><properties/></exc:exception>';
  const REPO: Repository = {
    nodes: {
      [nodeKey('ZFULL')]: { objects: [{ type: 'PROG/P', name: 'ZREP' }] },
      [nodeKey('ZHOLLOW')]: {},
      [nodeKey('ZHOLLOW_A')]: {},
      [nodeKey('ZHOLLOW_B')]: {},
    },
    sources: { 'PROGRAM ZREP': 'REPORT zrep.\nmarker.' },
    fugrChildren: { ZSCREENS: [['FUGR/PS', '0100', '/sap/bc/adt/vit/wb/x']] },
    masks: { 'ZHOLLOW_*': ['ZHOLLOW_A', 'ZHOLLOW_B'] },
  };
  const NOTHING =
    'no source was read, so this answer does not say whether the text is there';
  const NO_MEMBER =
    'SAP lists no function module and no include of it; a group that does not exist is answered the same';
  const model = {
    refuse: { [nodeKey('ZLOCKED')]: 403 },
    refuseWith: { 'PROGRAM ZGONE': { status: 404, body: GONE } },
  };
  const search = async (
    batch: 'served' | 'absent',
    scope: Pick<
      Parameters<typeof runSearchSource>[1],
      'packages' | 'objects' | 'object_filter' | 'max_hits'
    >,
  ) =>
    runSearchSourceWithContext(
      contextOn(standOn(REPO, model), batch),
      { query: 'marker', ...scope },
      { lineMatch: substringLineMatch, sapAnswers: skipSapAnswers },
    );

  for (const batch of ['served', 'absent'] as const) {
    it(
      format('a group with no source alone: said first (%s)', batch),
      async () => {
        const result = await search(batch, {
          objects: [{ object_type: 'FUGR/F', object_name: 'ZEMPTY' }],
        });
        assert.deepStrictEqual(Object.keys(result).slice(0, 2), [
          'nothing_searched',
          'not_searched',
        ]);
        assert.equal(result.nothing_searched, NOTHING);
        assert.deepStrictEqual(result.not_searched, [
          { what: 'FUGR ZEMPTY', why: NO_MEMBER },
        ]);
      },
    );

    it(
      format(
        'a group with no source among objects that have one is named; the sum does not hide it (%s)',
        batch,
      ),
      async () => {
        for (const max_hits of [undefined, 5]) {
          const result = await search(batch, {
            objects: [
              { object_type: 'PROG/P', object_name: 'ZREP' },
              { object_type: 'FUGR/F', object_name: 'ZSCREENS' },
            ],
            max_hits,
          });
          assert.equal(result.nothing_searched, undefined);
          assert.deepStrictEqual(result.not_searched, [
            { what: 'FUGR ZSCREENS', why: NO_MEMBER },
          ]);
          assert.equal(result.results.length, 1);
        }
      },
    );

    it(
      format("a program SAP refuses is named with SAP's words (%s)", batch),
      async () => {
        const result = await search(batch, {
          objects: [{ object_type: 'PROG/P', object_name: 'ZGONE' }],
        });
        assert.equal(result.nothing_searched, NOTHING);
        assert.deepStrictEqual(result.unread, [
          {
            object_type: 'PROG',
            object_name: 'ZGONE',
            uri: '/sap/bc/adt/programs/programs/zgone/source/main',
            why: 'SAP answered 404: Resource PROGRAM ZGONE does not exist.',
          },
        ]);
      },
    );

    it(
      format(
        'each package and mask that gave no object is named, among one that did (%s)',
        batch,
      ),
      async () => {
        const result = await search(batch, {
          packages: ['ZFULL', 'ZHOLLOW', 'ZLOCKED', 'ZNONE*', 'ZHOLLOW_*'],
        });
        assert.equal(result.nothing_searched, undefined);
        assert.equal(result.results.length, 1);
        const [locked, ...others] = result.not_searched ?? [];
        assert.equal(locked?.what, 'package ZLOCKED');
        assert.match(locked?.why ?? '', /^SAP answered 403/);
        assert.deepStrictEqual(others, [
          {
            what: 'package ZHOLLOW',
            why: 'SAP lists no object of the types searched in it; a package that does not exist is answered the same',
          },
          { what: 'packages ZNONE*', why: 'no package matches it' },
          {
            what: 'packages ZHOLLOW_*',
            why: '2 matched: SAP lists no object of the types searched in it',
          },
        ]);
      },
    );

    it(
      format('a filter that leaves nothing is said to be why (%s)', batch),
      async () => {
        const result = await search(batch, {
          packages: ['ZFULL'],
          object_filter: 'NOPE*',
        });
        assert.equal(result.nothing_searched, NOTHING);
        assert.deepStrictEqual(result.not_searched, [
          {
            what: 'package ZFULL',
            why: 'none of its objects of the types searched matches object_filter',
          },
        ]);
      },
    );
  }

  it('the terse answer opens with it', async () => {
    const answered = await handleSearchSource(
      contextOn(standOn(REPO, model)),
      TOOL_DEFINITION.inputSchema.parse({
        query: 'marker',
        objects: [
          { object_type: 'FUGR/F', object_name: 'ZEMPTY' },
          { object_type: 'PROG/P', object_name: 'ZGONE' },
        ],
      }),
    );
    assert.deepStrictEqual(textOf(answered).split('\n').slice(0, 4), [
      `# nothing searched ${NOTHING}`,
      `# not searched FUGR ZEMPTY: ${NO_MEMBER}`,
      '# not read PROG ZGONE /sap/bc/adt/programs/programs/zgone/source/main: SAP answered 404: Resource PROGRAM ZGONE does not exist.',
      '# matches 0 lines in 0 of 0 sources, 0 of 0 objects, for marker',
    ]);
  });
});

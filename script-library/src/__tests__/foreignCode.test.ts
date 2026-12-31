/**
 * Code in a source that is no ABAP, in both families: the body of a method
 * written in the language of the database, and native SQL. None of it is a
 * fact or an edge, whatever its comments hold, and the code after it is read
 * as always — also where the analyzer refuses the class's methods and one
 * unit holds them all.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the objects played
 * from their sources; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { type WorldObject, WorldServer } from './fixtures/sourceWorld';
import { listOf, objectOf } from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

/** The bodies: comments with an apostrophe, full stops and words of ABAP, quoted types, a block. */
const PROCEDURE: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_AMDP',
  sources: [
    {
      text: [
        'CLASS zcl_amdp DEFINITION PUBLIC.',
        '  PUBLIC SECTION.',
        '    INTERFACES if_amdp_marker_hdb.',
        '    CLASS-METHODS one.',
        '    CLASS-METHODS two.',
        '    CLASS-METHODS three.',
        'ENDCLASS.',
        'CLASS zcl_amdp IMPLEMENTATION.',
        '  METHOD one BY DATABASE PROCEDURE FOR HDB LANGUAGE SQLSCRIPT',
        '    OPTIONS READ-ONLY USING zt_used zcl_other=>rates. " the tables',
        '    DECLARE lv_langu "$ABAP.type( SYLANGU )";   -- Declare language variable',
        "    -- don't stop. CALL FUNCTION 'Z_FALSE'. PERFORM false. ENDMETHOD. SELECT * FROM zt_false.",
        '    if EXISTS ( select t.f1 from zt_used as t where zcl_false=>go( ) = 1 ) THEN',
        '      lt = select * from "ZCL_FALSE=>RATES"( );',
        '    end if;',
        '  ENDMETHOD.',
        '  METHOD two.',
        "    CALL FUNCTION 'Z_AFTER'.",
        '    SELECT * FROM zt_after INTO TABLE @DATA(lt).',
        '  endmethod.',
        '  METHOD three BY DATABASE FUNCTION FOR HDB LANGUAGE SQLSCRIPT.',
        "    return select * from zt_false; -- stop. CALL FUNCTION lv_false. That's all.",
        '  ENDMETHOD.',
        'ENDCLASS.',
      ].join('\n'),
    },
  ],
};

/**
 * {@link PROCEDURE} with lines opening with ENDMETHOD in its last body: in a
 * comment, a literal and a quoted name, each followed by ABAP words. The
 * methods are one unit, so the scripts alone find where the body ends.
 */
const HIDDEN_ENDS: WorldObject = {
  ...PROCEDURE,
  methodsRefused: true,
  sources: PROCEDURE.sources.map((source) => {
    const lines = source.text.split('\n');
    const end = lines.lastIndexOf('  ENDMETHOD.');
    return {
      ...source,
      text: [
        ...lines.slice(0, end),
        '    /* a note',
        'ENDMETHOD.',
        "    CALL FUNCTION 'Z_BOGUS'. */",
        "    lv = 'a literal",
        'ENDMETHOD.',
        "PERFORM bogus.';",
        '    lt = select * from "A NAME',
        'ENDMETHOD.',
        'SUBMIT zbogus.";',
        ...lines.slice(end),
      ].join('\n'),
    };
  }),
};

const NATIVE: WorldObject = {
  type: 'PROG/P',
  name: 'ZNATIVE',
  sources: [
    {
      text: [
        'REPORT znative.',
        'START-OF-SELECTION.',
        '  EXEC SQL PERFORMING each.',
        "    SELECT x INTO :a FROM zt_false -- don't. CALL FUNCTION 'Z_FALSE'.",
        '  ENDEXEC.',
        "  CALL FUNCTION 'Z_AFTER'.",
        '  EXEC SQL. COMMIT WORK ENDEXEC.',
        "  CALL FUNCTION 'Z_LAST'.",
      ].join('\n'),
    },
  ],
};

async function readOf(set: SetName, object: WorldObject) {
  const server = new WorldServer([object]);
  const run = async (name: string, args: JsonObject) => {
    const script = shippedLibrary().scripts.find(
      (each) =>
        each.group === 'analysis' && each.set === set && each.name === name,
    );
    assert.ok(script !== undefined, name);
    return summaryOf(await runScript(script.code, args, server));
  };
  const stored = (uri: unknown) =>
    objectOf(JSON.parse(server.resources.get(String(uri))?.text ?? 'null'));
  const corpus = await run('corpus', {
    objects: [{ type: object.type.slice(0, 4), name: object.name }],
  });
  const index = String(corpus.index_uri);
  const calls = stored((await run('call-graph', { index })).graph_uri);
  const uses = stored((await run('dependency-graph', { index })).graph_uri);
  const facts = stored((await run('code-facts', { index })).facts_uri);
  const tables = objectOf(facts.tables);
  const rows = (name: string) =>
    tables[name] === undefined
      ? []
      : listOf(stored(objectOf(tables[name]).uri).rows).map(objectOf);
  return {
    candidates: corpus.candidates,
    corpus: stored(index),
    calls: listOf(calls.edges).map((edge) => objectOf(edge).to),
    uses: listOf(uses.edges)
      .map((edge) => objectOf(edge).to)
      .sort(),
    data: rows('data').map(({ line, access, table }) => [line, access, table]),
    functions: rows('function_calls').map(({ line, name }) => [line, name]),
  };
}

for (const set of SETS) {
  describe(`analysis/${set}: the code in a source that is no ABAP`, () => {
    for (const methodsRefused of [false, true]) {
      it(`a method in the language of the database: its body gives nothing, the methods after it are read${methodsRefused ? ', one unit holding them all' : ''}`, async () => {
        const read = await readOf(set, { ...PROCEDURE, methodsRefused });
        assert.equal(read.candidates, 0);
        assert.deepEqual(read.calls, ['function Z_AFTER']);
        // What its header names after USING is ABAP: a method of another class is a use of it.
        assert.deepEqual(read.uses, [
          'FUNC Z_AFTER',
          'INTF IF_AMDP_MARKER_HDB',
          'ZCL_OTHER',
        ]);
        assert.deepEqual(read.data, [
          [9, 'native SQL', null],
          [19, 'read', 'ZT_AFTER'],
          [21, 'native SQL', null],
        ]);
        assert.deepEqual(read.functions, [[18, 'Z_AFTER']]);
      });
    }

    it('a line opening with ENDMETHOD in a comment, a literal or a quoted name of the body ends nothing', async () => {
      const read = await readOf(set, HIDDEN_ENDS);
      assert.deepEqual(read.calls, ['function Z_AFTER']);
      assert.deepEqual(read.uses, [
        'FUNC Z_AFTER',
        'INTF IF_AMDP_MARKER_HDB',
        'ZCL_OTHER',
      ]);
      assert.deepEqual(read.functions, [[18, 'Z_AFTER']]);
    });

    it('methods the analyzer refuses: each gap says it is no unit and where its code is', async () => {
      const { corpus } = await readOf(set, {
        ...PROCEDURE,
        methodsRefused: true,
      });
      assert.deepEqual(
        listOf(corpus.gaps)
          .map(objectOf)
          .map(({ part, code, message }) => [part, code, message]),
        ['ONE', 'TWO', 'THREE'].map((name) => [
          name,
          'bad_nesting',
          'METHOD is not permitted where it stands; it is no unit of its own: its code is in CLAS ZCL_AMDP / declarations ZCL_AMDP',
        ]),
      );
    });

    it('native SQL: its words give nothing, the code after it is read, a block closed on its own line too', async () => {
      const read = await readOf(set, NATIVE);
      assert.deepEqual(read.calls, ['function Z_AFTER', 'function Z_LAST']);
      assert.deepEqual(read.uses, ['FUNC Z_AFTER', 'FUNC Z_LAST']);
      assert.deepEqual(read.data, [
        [3, 'native SQL', null],
        [7, 'native SQL', null],
      ]);
      assert.deepEqual(read.functions, [
        [6, 'Z_AFTER'],
        [8, 'Z_LAST'],
      ]);
    });
  });
}

it('every script that reads statements holds the same copy of the functions that tell ABAP from other code', () => {
  const from = '/**\n * The word that ends the code after the statement';
  const to = '/**\n * A statement of `tokens`';
  const copies = shippedLibrary()
    .scripts.filter((script) => script.code.includes('function tokensOf('))
    .map(({ code }) => code.slice(code.indexOf(from), code.indexOf(to)));
  assert.equal(copies.length, 8);
  assert.equal(new Set(copies).size, 1);
  assert.ok(copies[0]?.includes('function foreignUpTo('));
});

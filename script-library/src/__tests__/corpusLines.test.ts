/**
 * What `analysis/corpus.js` keeps of each object it reads whole, in both
 * families: every line of every source in exactly one unit, whatever the
 * object is made of; each source read once; and what the graphs and the facts
 * make of the code outside the units.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played from the
 * sources (`fixtures/sourceWorld.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import {
  faultsOf,
  type WorldObject,
  WorldServer,
} from './fixtures/sourceWorld';
import {
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import {
  canonicalResources,
  dataRowsOf,
  runScript,
  summaryOf,
} from './quickjsRun';

const abap = (...lines: string[]): string => `${lines.join('\n')}\n`;

const SHARED = {
  name: 'ZSHARED',
  text: abap('* shared', 'FORM shared.', "  WRITE 's'.", 'ENDFORM.', '* end'),
};

const REPORT: WorldObject = {
  type: 'PROG/P',
  name: 'ZREP',
  database: 'ZLDB',
  sources: [
    {
      text: abap(
        'REPORT zrep MESSAGE-ID zm.',
        'INCLUDE zreptop.',
        'INCLUDE zrep_sel.',
        'INCLUDE zlost.',
        'INCLUDE zempty.',
        'INCLUDE zmaybe IF FOUND.',
        'INCLUDE zab&01.',
        '',
        'START-OF-SELECTION.',
        '  PERFORM out.',
        'GET znode.',
        '  MESSAGE e001.',
        'END-OF-SELECTION.',
        '  PERFORM shared.',
        '* the forms',
        'INCLUDE zrep_f01.',
        'INCLUDE zshared.',
        '* the last line',
      ),
    },
    { name: 'ZREPTOP', text: abap('TABLES znode.', 'DATA gv TYPE i.') },
    {
      name: 'ZREP_SEL',
      text: abap('* selection', 'PARAMETERS p_run TYPE c.'),
    },
    { name: 'ZLOST', text: 'not answered', refused: 403 },
    { name: 'ZEMPTY', text: '' },
    { name: 'ZAB&01', text: abap('CONSTANTS gc TYPE i VALUE 1.') },
    {
      name: 'ZREP_F01',
      text: abap(
        '* before',
        'FORM out.',
        "  WRITE 'x'.",
        'ENDFORM.',
        '',
        'DATA gv_between TYPE i.',
        'FORM two.',
        'ENDFORM.',
      ),
    },
    SHARED,
  ],
};

const LOCAL_CLASSES: WorldObject = {
  type: 'PROG/P',
  name: 'ZLOC',
  sources: [
    {
      text: abap(
        'REPORT zloc.',
        'CLASS lcl_main DEFINITION.',
        '  PUBLIC SECTION.',
        '    METHODS run IMPORTING iv TYPE i.',
        'ENDCLASS.',
        'INCLUDE zloc_c01.',
        'CLASS lcl_main IMPLEMENTATION.',
        '  METHOD run.',
        '    lcl_inc=>go( ).',
        '  ENDMETHOD.',
        'ENDCLASS.',
        'START-OF-SELECTION.',
        '  NEW lcl_main( )->run( 1 ).',
        '  INCLUDE zloc_lost.',
      ),
    },
    { name: 'ZLOC_LOST', text: 'not answered', refused: 403 },
    {
      name: 'ZLOC_C01',
      text: abap(
        'CLASS lcl_inc DEFINITION.',
        '  PUBLIC SECTION.',
        '    CLASS-METHODS go.',
        'ENDCLASS.',
        'CLASS lcl_inc IMPLEMENTATION.',
        '  METHOD go.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
  ],
};

const MODULE_POOL: WorldObject = {
  type: 'PROG/P',
  name: 'SAPMZPOOL',
  sources: [
    { text: abap('INCLUDE mzpooltop.', 'INCLUDE mzpoolo01.') },
    {
      name: 'MZPOOLTOP',
      text: abap(
        'PROGRAM sapmzpool.',
        'DATA ok TYPE sy-ucomm.',
        'LOAD-OF-PROGRAM.',
        '  CLEAR ok.',
      ),
    },
    {
      name: 'MZPOOLO01',
      text: abap(
        '* PBO',
        'MODULE status_0100 OUTPUT.',
        'ENDMODULE.',
        'MODULE user_0100 INPUT.',
        'ENDMODULE.',
      ),
    },
  ],
};

/** Code before the first event, macros among it, and an include only the code names. */
const BEFORE: WorldObject = {
  type: 'PROG/P',
  name: 'ZBEFORE',
  sources: [
    {
      text: abap(
        'REPORT zbefore.',
        'DEFINE call_it.',
        "  CALL FUNCTION '&1'.",
        '  PERFORM do_&1.',
        '  zcl_&1=>run( ).',
        'END-OF-DEFINITION.',
        'TYPES: BEGIN OF ty_row,',
        '         a TYPE i,',
        '       END OF ty_row.',
        'DATA gr_row TYPE REF TO ty_row.',
        "CALL FUNCTION 'Z_EARLY'.",
        'CALL FUNCTION gv_name.',
        'INCLUDE zshared.',
        'INCLUDE zbefore_x.',
        'START-OF-SELECTION.',
        '  CALL FUNCTION gv_name.',
      ),
    },
    { ...SHARED },
    {
      name: 'ZBEFORE_X',
      unlisted: true,
      text: abap('INCLUDE zbefore_y.', 'DATA gx TYPE i.'),
    },
    {
      name: 'ZBEFORE_Y',
      unlisted: true,
      text: 'DEFINE inc.\n  INCLUDE &1.\nEND-OF-DEFINITION.\nDATA gy TYPE i.',
    },
  ],
};

const NO_EVENT: WorldObject = {
  type: 'PROG/P',
  name: 'ZNOEVENT',
  sources: [{ text: "REPORT znoevent.\nPARAMETERS p TYPE i.\nWRITE 'x'." }],
};

const GROUP: WorldObject = {
  type: 'FUGR/F',
  name: 'ZFG',
  sources: [
    {
      text: abap(
        'INCLUDE lzfgtop.',
        'INCLUDE lzfguxx.',
        'INCLUDE lzfgf01.',
        'INCLUDE lzfgd01.',
        'INCLUDE lzfgut1.',
      ),
    },
    {
      name: 'LZFGTOP',
      text: abap('FUNCTION-POOL zfg MESSAGE-ID zm.', 'DATA gt TYPE i.'),
    },
    { name: 'LZFGUXX', text: abap('INCLUDE lzfgu01.') },
    {
      name: 'LZFGU01',
      module: true,
      text: abap('FUNCTION lzfgu01.', '  PERFORM f.', 'ENDFUNCTION.'),
    },
    { name: 'LZFGF01', text: abap('FORM f.', 'ENDFORM.', '* between') },
    // Named like a module's include, and the group's own.
    { name: 'LZFGUT1', text: abap('DATA gv_own TYPE i.') },
    {
      name: 'LZFGD01',
      text: abap(
        'CLASS lcl DEFINITION.',
        '  PUBLIC SECTION.',
        '    METHODS m.',
        'ENDCLASS.',
        'CLASS lcl IMPLEMENTATION.',
        '  METHOD m.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
  ],
};

const CLASS: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_ALL',
  sources: [
    {
      text: abap(
        'CLASS zcl_all DEFINITION PUBLIC INHERITING FROM zcl_up.',
        '  PUBLIC SECTION.',
        '    INTERFACES zif_all.',
        '    METHODS open IMPORTING iv_open TYPE i.',
        '  PROTECTED SECTION.',
        '    METHODS guarded IMPORTING iv_guarded TYPE i.',
        '  PRIVATE SECTION.',
        '    METHODS hidden IMPORTING iv_hidden TYPE i.',
        '    DATA mo_local TYPE REF TO lcl_only.',
        '    DATA mo_other TYPE REF TO zcl_other.',
        'ENDCLASS.',
        '',
        'CLASS zcl_all IMPLEMENTATION.',
        '  METHOD open.',
        '  ENDMETHOD.',
        '* between',
        '  METHOD guarded.',
        '  ENDMETHOD.',
        '  METHOD hidden.',
        '  ENDMETHOD.',
        '  METHOD zif_all~act.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
    {
      name: 'definitions',
      text: abap(
        'TYPES ty_l TYPE i.',
        'CLASS lcl_only DEFINITION INHERITING FROM cx_static_check.',
        'ENDCLASS.',
        'CLASS lcl_help DEFINITION.',
        '  PUBLIC SECTION.',
        '    METHODS h IMPORTING iv_local TYPE i.',
        'ENDCLASS.',
      ),
    },
    {
      name: 'implementations',
      text: abap(
        'CLASS lcl_help IMPLEMENTATION.',
        '  METHOD h.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
    {
      name: 'macros',
      text: abap('DEFINE m.', '  &1 = 1.', 'END-OF-DEFINITION.'),
    },
    {
      name: 'testclasses',
      text: abap(
        'CLASS ltc DEFINITION FOR TESTING.',
        '  PRIVATE SECTION.',
        '    METHODS t FOR TESTING.',
        'ENDCLASS.',
        'CLASS ltc IMPLEMENTATION.',
        '  METHOD t.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
  ],
};

const INTERFACE: WorldObject = {
  type: 'INTF/OI',
  name: 'ZIF_ALL',
  sources: [
    {
      text: abap(
        'INTERFACE zif_all PUBLIC.',
        '  CONSTANTS gc TYPE i VALUE 1.',
        '  METHODS act IMPORTING iv_act TYPE i.',
        'ENDINTERFACE.',
      ),
    },
  ],
};

const BADI: WorldObject = {
  type: 'CLAS/OC',
  name: 'ZCL_BADI',
  sources: [
    {
      text: abap(
        'CLASS zcl_badi DEFINITION PUBLIC.',
        '  PUBLIC SECTION.',
        '    INTERFACES if_badi_interface.',
        '    INTERFACES zif_badi.',
        '  PRIVATE SECTION.',
        '    METHODS own IMPORTING iv_own TYPE i.',
        'ENDCLASS.',
        'CLASS zcl_badi IMPLEMENTATION.',
        '  METHOD zif_badi~change.',
        '    own( 1 ).',
        '  ENDMETHOD.',
        '  METHOD own.',
        '  ENDMETHOD.',
        'ENDCLASS.',
      ),
    },
    { name: 'macros', text: 'not answered', refused: 500 },
  ],
};

const BADI_INTERFACE: WorldObject = {
  type: 'INTF/OI',
  name: 'ZIF_BADI',
  sources: [
    {
      text: abap(
        'INTERFACE zif_badi PUBLIC.',
        '  INTERFACES if_badi_interface.',
        '  METHODS change IMPORTING iv_change TYPE i.',
        'ENDINTERFACE.',
      ),
    },
  ],
};

const NAMESPACE: readonly WorldObject[] = [
  {
    type: 'PROG/P',
    name: '/NS/REP',
    sources: [
      {
        text: abap(
          'REPORT /ns/rep.',
          'INCLUDE /ns/rep_f01.',
          'START-OF-SELECTION.',
          '  WRITE 1.',
        ),
      },
      {
        name: '/NS/REP_F01',
        text: abap('DATA g TYPE i.', 'FORM a.', 'ENDFORM.'),
      },
    ],
  },
  {
    type: 'CLAS/OC',
    name: '/NS/CL',
    sources: [
      {
        text: abap(
          'CLASS /ns/cl DEFINITION PUBLIC.',
          '  PUBLIC SECTION.',
          '    METHODS m.',
          'ENDCLASS.',
          'CLASS /ns/cl IMPLEMENTATION.',
          '  METHOD m.',
          '  ENDMETHOD.',
          'ENDCLASS.',
        ),
      },
    ],
  },
  {
    type: 'FUGR/F',
    name: '/NS/FG',
    sources: [
      { text: abap('INCLUDE /ns/lfgtop.', 'INCLUDE /ns/lfguxx.') },
      { name: '/NS/LFGTOP', text: abap('FUNCTION-POOL /ns/fg.') },
      { name: '/NS/LFGUXX', text: abap('INCLUDE /ns/lfgu01.') },
      {
        name: '/NS/LFGU01',
        module: true,
        text: abap('FUNCTION /ns/lfgu01.', 'ENDFUNCTION.'),
      },
    ],
  },
];

const WORLD: readonly WorldObject[] = [
  REPORT,
  LOCAL_CLASSES,
  MODULE_POOL,
  BEFORE,
  NO_EVENT,
  GROUP,
  CLASS,
  INTERFACE,
  BADI,
  BADI_INTERFACE,
  ...NAMESPACE,
];

/** More objects than a run has keys: what is read before them is read together. */
const CROWD: readonly WorldObject[] = Array.from({ length: 20 }, (_, at) => ({
  type: 'PROG/P',
  name: `ZCROWD${at}`,
  sources: [
    { text: abap(`REPORT zcrowd${at}.`, 'INCLUDE zshared.') },
    { ...SHARED },
  ],
}));

async function corpusOf(
  set: SetName,
  world: readonly WorldObject[],
  carries = false,
) {
  const server = new WorldServer(world);
  server.carries = carries;
  const answer = summaryOf(
    await runScript(
      codeOf(set, 'corpus'),
      { objects: world.map(({ type, name }) => ({ type, name })) },
      server,
    ),
  );
  const index = resourceOf(server, answer, 'index_uri');
  const objects = new Map(
    listOf(index.objects)
      .map(objectOf)
      .map((entry) => [
        String(entry.object_name),
        resourceOf(server, entry, 'uri'),
      ]),
  );
  const unitsOf = (name: string): JsonObject[] =>
    listOf(objects.get(name)?.units).map(objectOf);
  const textOf = (unit: JsonObject): string =>
    server.resources.get(String(unit.uri))?.text ?? '';
  return { server, answer, index, objects, unitsOf, textOf };
}

const linesIn = (unit: JsonObject | undefined): JsonValue[][] =>
  listOf(unit?.segments)
    .map(objectOf)
    .map((each) => [each.first_line ?? null, each.last_line ?? null]);

/** Code that looks like the numbers and the headings of its own resource. */
const TRICKY: WorldObject = {
  type: 'PROG/P',
  name: 'ZTRICKY',
  sources: [
    {
      text: abap(
        'REPORT ztricky.',
        '## ZNOT_AN_INCLUDE',
        'INCLUDE ztricky_i.',
        '',
        '12: no number',
        'START-OF-SELECTION.',
        '  PERFORM f. " seen: here',
      ),
    },
    {
      name: 'ZTRICKY_I',
      text: abap(
        'FORM f.',
        '196: text',
        '?: text',
        '## ZTRICKY',
        '',
        '  CALL FUNCTION lv_name.',
        ': ',
        'ENDFORM.',
      ),
    },
  ],
};

/** The objects of the world made of includes too: the plug-ins hooked into those are not read. */
const WITH_INCLUDES = [
  'ZREP',
  'ZLOC',
  'SAPMZPOOL',
  'ZBEFORE',
  'ZFG',
  '/NS/REP',
  '/NS/FG',
];

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: the lines of what it reads`, () => {
    it('every line of every source is in exactly one unit', async () => {
      const { server, index, unitsOf, textOf } = await corpusOf(set, WORLD);
      for (const object of WORLD) {
        assert.ok(unitsOf(object.name).length > 0, object.name);
        assert.deepEqual(
          faultsOf(object, unitsOf(object.name), textOf),
          [],
          object.name,
        );
        // An include is named where it begins, and not again until another one.
        for (const unit of unitsOf(object.name)) {
          const named = textOf(unit)
            .split('\n')
            .filter((line) => line.startsWith('## '));
          const again = named.filter((line, at) => line === named[at - 1]);
          assert.deepEqual(again, [], String(unit.unit));
        }
      }
      assert.deepEqual(
        listOf(index.gaps)
          .map(objectOf)
          .map((gap) => [gap.object_name, gap.part, gap.code]),
        [
          ['ZREP', 'ZLOST', 'read_failed'],
          ['ZLOC', 'START-OF-SELECTION', 'ExceptionResourceNotFound'],
          ['ZCL_BADI', 'macros', 'read_failed'],
          ...WITH_INCLUDES.map((name) => [
            name,
            undefined,
            'include_enhancements_unread',
          ]),
        ],
      );
      // One include of two programs, and each source, once.
      const reads = [...server.asked].filter(([, times]) => times !== 1);
      assert.deepEqual(reads, []);
      assert.ok(server.asked.has('include ZSHARED'));
      // An include a unit's read was refused is not asked for again.
      assert.equal(server.asked.has('include ZLOC_LOST'), false);
      // A module's code is its function's unit: its include is not asked for.
      assert.equal(server.asked.has('include LZFGU01'), false);
      assert.ok(server.asked.has('include LZFGUT1'));
    });

    it('so it is for more objects than the run has keys, an include of all read once', async () => {
      const { server, unitsOf, textOf } = await corpusOf(set, CROWD);
      for (const object of CROWD) {
        assert.deepEqual(faultsOf(object, unitsOf(object.name), textOf), []);
      }
      assert.equal(server.asked.get('include ZSHARED'), 1);
    });

    it('a class or program source the units outline carried is not read again, and what is stored is the same', async () => {
      const carried = await corpusOf(set, [CLASS, TRICKY], true);
      const read = await corpusOf(set, [CLASS, TRICKY]);
      const sources = (server: WorldServer) =>
        [...server.asked.keys()]
          .filter((key) => key.startsWith('source '))
          .sort();
      // The outline carries the main source, the local implementations and
      // the test classes, whose units it was read from; the definitions and
      // the macros hold none and are read. The program's own source and its
      // include hold units: neither is read.
      assert.deepEqual(sources(carried.server), [
        'source ZCL_ALL definitions',
        'source ZCL_ALL macros',
      ]);
      assert.deepEqual(sources(read.server), [
        'source ZCL_ALL',
        'source ZCL_ALL definitions',
        'source ZCL_ALL implementations',
        'source ZCL_ALL macros',
        'source ZCL_ALL testclasses',
        'source ZTRICKY',
      ]);
      assert.deepEqual(
        canonicalResources(carried.server.resources),
        canonicalResources(read.server.resources),
      );
    });

    it('the code outside the other units is one unit a source, at its own lines', async () => {
      const { unitsOf, objects } = await corpusOf(set, WORLD);
      const declarations = (name: string) =>
        unitsOf(name)
          .filter((unit) => unit.level === 'declarations')
          .map((unit) => [unit.unit, linesIn(unit)]);
      assert.deepEqual(declarations('ZREP'), [
        ['PROG ZREP / declarations ZREPTOP', [[1, 2]]],
        [
          'PROG ZREP / declarations ZREP',
          [
            [1, 8],
            [17, 18],
          ],
        ],
        ['PROG ZREP / declarations ZREP_SEL', [[1, 2]]],
        ['PROG ZREP / declarations ZAB&01', [[1, 1]]],
        ['PROG ZREP / declarations ZREP_F01', [[5, 6]]],
        [
          'PROG ZREP / declarations ZSHARED',
          [
            [1, 1],
            [5, 5],
          ],
        ],
      ]);
      assert.deepEqual(declarations('SAPMZPOOL')[0], [
        'PROG SAPMZPOOL / declarations MZPOOLTOP',
        [[1, 2]],
      ]);
      assert.deepEqual(
        declarations('ZFG').map(([unit]) => unit),
        ['LZFGTOP', 'SAPLZFG', 'LZFGUXX', 'LZFGF01', 'LZFGD01', 'LZFGUT1'].map(
          (name) => `FUGR ZFG / declarations ${name}`,
        ),
      );
      assert.deepEqual(declarations('ZCL_ALL'), [
        [
          'CLAS ZCL_ALL / declarations ZCL_ALL',
          [
            [1, 13],
            [16, 16],
            [23, 23],
          ],
        ],
        ['CLAS ZCL_ALL / declarations definitions', [[1, 7]]],
        [
          'CLAS ZCL_ALL / declarations implementations',
          [
            [1, 1],
            [4, 4],
          ],
        ],
        ['CLAS ZCL_ALL / declarations macros', [[1, 3]]],
        [
          'CLAS ZCL_ALL / declarations testclasses',
          [
            [1, 5],
            [8, 8],
          ],
        ],
      ]);
      assert.deepEqual(declarations('ZIF_ALL'), [
        ['INTF ZIF_ALL / declarations ZIF_ALL', [[1, 4]]],
      ]);
      assert.deepEqual(
        unitsOf('ZCL_BADI').map((unit) => unit.unit),
        [
          'CLAS ZCL_BADI / method ZIF_BADI~CHANGE',
          'CLAS ZCL_BADI / method OWN',
          'CLAS ZCL_BADI / declarations ZCL_BADI',
        ],
      );
      // The sources read, each with its lines: an empty one has no unit.
      assert.deepEqual(
        listOf(objects.get('ZREP')?.sources)
          .map(objectOf)
          .find((each) => each.name === 'ZEMPTY'),
        { name: 'ZEMPTY', lines: 0 },
      );
    });

    it('a walk from a root looks for no type or class the code declares itself', async () => {
      const server = new WorldServer(WORLD);
      for (const [type, name, own] of [
        ['PROG', 'ZBEFORE', 'TY_ROW'],
        ['CLAS', 'ZCL_ALL', 'LCL_ONLY'],
      ] as const) {
        const answer = summaryOf(
          await runScript(
            codeOf(set, 'corpus'),
            { root: { type, name }, namespace: 'Z', depth: 1 },
            server,
          ),
        );
        const missed = listOf(
          resourceOf(server, answer, 'index_uri').not_followed,
        ).map((each) => String(objectOf(each).name));
        assert.equal(missed.includes(own), false, missed.join());
        assert.ok(missed.length > 0);
      }
    });

    it('the graphs gain the true uses of that code and no false one', async () => {
      const { server, answer } = await corpusOf(set, WORLD);
      const graph = async (name: string) => {
        const built = summaryOf(
          await runScript(
            codeOf(set, name),
            { index: answer.index_uri ?? '' },
            server,
          ),
        );
        return listOf(resourceOf(server, built, 'graph_uri').edges).map(
          objectOf,
        );
      };
      const calls = await graph('call-graph');
      assert.deepEqual(
        calls
          .filter((edge) => String(edge.from).includes(' / declarations '))
          .map((edge) => [edge.from, edge.to]),
        [['PROG ZBEFORE / declarations ZBEFORE', 'function Z_EARLY']],
      );
      const uses = await graph('dependency-graph');
      const from = (id: string) =>
        uses
          .filter((edge) => edge.from === id)
          .map((edge) => [
            edge.to,
            listOf(edge.kinds).join(),
            listOf(edge.sites).length,
          ]);
      assert.deepEqual(from('CLAS ZCL_ALL'), [
        ['CLAS ZCL_UP', 'inherits', 1],
        ['INTF ZIF_ALL', 'interface', 1],
        ['ZCL_OTHER', 'type-ref', 1],
        ['CLAS CX_STATIC_CHECK', 'inherits', 1],
      ]);
      assert.deepEqual(from('PROG ZBEFORE'), [
        ['FUNC Z_EARLY', 'function', 1],
        ['PROG ZSHARED', 'include', 1],
        ['PROG ZBEFORE_X', 'include', 1],
        ['PROG ZBEFORE_Y', 'include', 1],
      ]);
      assert.ok(from('PROG ZREP').some(([to]) => to === 'PROG ZAB&01'));
      // A function group's own includes; not those SAP writes for its modules.
      assert.deepEqual(
        from('FUGR ZFG').map(([to]) => to),
        ['LZFGTOP', 'LZFGUXX', 'LZFGF01', 'LZFGD01', 'LZFGUT1'].map(
          (name) => `PROG ${name}`,
        ),
      );
      // Each dynamic call once, in the unit that holds it; a macro's is one.
      const candidates = listOf(
        resourceOf(server, answer, 'candidates_uri').candidates,
      ).map(objectOf);
      assert.deepEqual(
        candidates.map((each) => [each.unit, each.include_line]),
        [
          ['PROG ZBEFORE / event START-OF-SELECTION', 16],
          ['PROG ZBEFORE / declarations ZBEFORE', 12],
        ],
      );
    });

    it('a resource holds each line behind its number, the include named at each change; excerpt and the graphs give the code back as it was', async () => {
      const { server, answer, unitsOf, textOf } = await corpusOf(set, [TRICKY]);
      assert.deepEqual(faultsOf(TRICKY, unitsOf('ZTRICKY'), textOf), []);
      const form = unitsOf('ZTRICKY').find((unit) => unit.level === 'form');
      assert.ok(form !== undefined);
      assert.equal(
        textOf(form),
        [
          '## ZTRICKY_I',
          '1: FORM f.',
          '2: 196: text',
          '3: ?: text',
          '4: ## ZTRICKY',
          '5: ',
          '6:   CALL FUNCTION lv_name.',
          '7: : ',
          '8: ENDFORM.',
        ].join('\n'),
      );
      const taken = summaryOf(
        await runScript(
          codeOf(set, 'excerpt'),
          {
            index: answer.index_uri ?? '',
            take: [
              { include: 'ZTRICKY_I' },
              { include: 'ZTRICKY', from: 1, to: 5 },
            ],
            format: 'lines',
          },
          server,
        ),
      );
      const excerpt = server.resources.get(String(taken.excerpts_uri))?.text;
      const main = TRICKY.sources[0]?.text.split('\n') ?? [];
      const include = TRICKY.sources[1]?.text.split('\n') ?? [];
      /** The lines the excerpts give under an include's name. */
      const under = (name: string): string[] => {
        let current = '';
        const lines: string[] = [];
        for (const each of excerpt?.split('\n') ?? []) {
          if (each.startsWith('## ')) current = each.slice(3);
          else if (current === name) lines.push(each);
        }
        return lines;
      };
      for (const [at, line] of include.slice(0, 8).entries()) {
        assert.ok(under('ZTRICKY_I').includes(`${at + 1}: ${line}`), line);
      }
      for (const [at, line] of main.slice(0, 5).entries()) {
        assert.ok(under('ZTRICKY').includes(`${at + 1}: ${line}`), line);
      }
      const graph = summaryOf(
        await runScript(
          codeOf(set, 'call-graph'),
          { index: answer.index_uri ?? '' },
          server,
        ),
      );
      const [edge] = listOf(resourceOf(server, graph, 'graph_uri').edges).map(
        objectOf,
      );
      const [site] = listOf(edge?.sites).map(objectOf);
      assert.deepEqual(
        [edge?.to, site?.include_line],
        ['PROG ZTRICKY / form F', 7],
      );
    });

    it('the facts come from that code: the fields, the message class, the visibility; no gap but what is missing', async () => {
      const { server, answer } = await corpusOf(set, WORLD);
      const facts = await runScript(
        codeOf(set, 'code-facts'),
        { index: answer.index_uri ?? '' },
        server,
      );
      const built = summaryOf(facts);
      const rows = (name: string) => dataRowsOf(facts, name);
      assert.deepEqual(
        rows('inputs').map((row) => [
          row.object,
          row.include,
          row.line,
          row.name,
          row.of ?? null,
          row.visibility ?? null,
        ]),
        [
          ['PROG ZREP', 'ZREP_SEL', 2, 'P_RUN', null, null],
          ['PROG ZLOC', 'ZLOC', 4, 'IV', 'LCL_MAIN=>RUN', 'public'],
          ['PROG ZNOEVENT', 'ZNOEVENT', 2, 'P', null, null],
          ['CLAS ZCL_ALL', 'ZCL_ALL', 4, 'IV_OPEN', 'OPEN', 'public'],
          [
            'CLAS ZCL_ALL',
            'definitions',
            6,
            'IV_LOCAL',
            'LCL_HELP=>H',
            'public',
          ],
          ['INTF ZIF_ALL', 'ZIF_ALL', 3, 'IV_ACT', 'ACT', 'public'],
          ['INTF ZIF_BADI', 'ZIF_BADI', 3, 'IV_CHANGE', 'CHANGE', 'public'],
        ],
      );
      assert.equal(rows('messages')[0]?.class, 'ZM');
      // The texts this world has none of are codeFactsTexts.test.ts's.
      const gaps = listOf(resourceOf(server, built, 'gaps_uri').gaps)
        .map(objectOf)
        .filter((gap) => !String(gap.code).startsWith('text'))
        // Nor are the calls whose outputs are not known: codeFactsControls.test.ts's.
        .filter((gap) => gap.code !== 'outputs_not_followed')
        // Nor the macros of the logical database, whose include this world has not: codeFactsTexts.test.ts's.
        .filter((gap) => gap.code !== 'macros_unread');
      assert.deepEqual(
        gaps.map((gap) => [gap.code, gap.includes_without_a_unit ?? null]),
        [
          ['read_failed', null],
          ['ExceptionResourceNotFound', null],
          ['read_failed', null],
          ...WITH_INCLUDES.map(() => ['include_enhancements_unread', null]),
          ['code_outside_units', ['ZLOST']],
          ['code_outside_units', ['ZLOC_LOST']],
        ],
      );
    });
  });
}

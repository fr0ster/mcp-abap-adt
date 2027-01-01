/**
 * The source code plug-ins in the objects `analysis/corpus.js` reads whole,
 * in both families: each a unit of its own with its name and its place, none
 * in the code of its host; whose it is; and what the facts and the graphs make
 * of its code.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played from the
 * sources (`fixtures/sourceWorld.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import {
  faultsOf,
  type WorldObject,
  type WorldPlugin,
  WorldServer,
} from './fixtures/sourceWorld';
import { bareText } from './fixtures/storedCode';
import {
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { dataRowsOf, runScript, summaryOf } from './quickjsRun';

const abap = (...lines: string[]): string => `${lines.join('\n')}\n`;

const plugin = (
  name: string,
  option: string,
  line: number,
  text: string,
  more: Partial<WorldPlugin> = {},
): WorldPlugin => ({
  name,
  option,
  line,
  text,
  mode: 'static',
  replacing: false,
  ...more,
});

const REPORT: WorldObject = {
  type: 'PROG/P',
  name: 'ZHOST',
  sources: [
    {
      text: abap(
        'REPORT zhost MESSAGE-ID zm.',
        'CLASS lcl_own DEFINITION.',
        '  PUBLIC SECTION.',
        '    CLASS-METHODS go.',
        'ENDCLASS.',
        'DATA gt_rows TYPE STANDARD TABLE OF i.',
        'DATA go_badi TYPE REF TO zbadi_def.',
        'INCLUDE zhost_f01.',
        'CLASS lcl_own IMPLEMENTATION.',
        '  METHOD go.',
        '  ENDMETHOD.',
        'ENDCLASS.',
        'START-OF-SELECTION.',
        '  PERFORM out.',
      ),
    },
    {
      name: 'ZHOST_F01',
      text: abap('FORM out.', "  WRITE 'x'.", 'ENDFORM.'),
    },
  ],
  plugins: [
    plugin(
      'ZENH_MAIN',
      'PR:ZHOST:SO:EI',
      14,
      abap(
        'ENHANCEMENT 1 zenh_main.',
        '  PERFORM out.',
        '  lcl_own=>go( ).',
        "  CALL FUNCTION 'Z_FROM_PLUGIN'.",
        '  CALL FUNCTION gv_dynamic.',
        '  MESSAGE e007.',
        '  INSERT 1 INTO gt_rows.',
        '  CALL BADI go_badi->run.',
        'ENDENHANCEMENT.',
      ),
      { mode: 'dynamic', replacing: true },
    ),
    plugin('ZENH_TWICE', 'PR:ZHOST:A:EI', 2, "  WRITE 'one'."),
    plugin('ZENH_TWICE', 'PR:ZHOST:B:EI', 9, "  WRITE 'two'."),
    // The same code at two places: one unit.
    plugin('ZENH_SAME', 'PR:ZHOST:C:EI', 3, "  WRITE 'same'."),
    plugin('ZENH_SAME', 'PR:ZHOST:D:EI', 5, "  WRITE 'same'."),
    plugin('ZENH_BOTH', 'PR:ZHOST:E:EI', 8, "  WRITE 'both'."),
    plugin('ZENH_BYNAME', 'PR:ZHOST:F:EI', 3, "  WRITE 'by name'.", {
      unlistedSource: true,
    }),
    plugin('ZENH_GONE', 'PR:ZHOST:G:EI', 3, '', { lost: true }),
    // In an include: no list is asked for it.
    plugin('ZENH_FORM', 'FO:OUT:EI', 1, "  WRITE 'form'.", {
      include: 'ZHOST_F01',
    }),
  ],
};

/** A second program with the include of the first, and a plug-in of it. */
const SECOND: WorldObject = {
  type: 'PROG/P',
  name: 'ZHOST2',
  sources: [
    { text: abap('REPORT zhost2.', 'INCLUDE zhost_f01.') },
    { ...(REPORT.sources[1] ?? { text: '' }) },
  ],
  plugins: [plugin('ZENH_BOTH', 'PR:ZHOST2:A:EI', 2, "  WRITE 'both'.")],
};

const GROUP: WorldObject = {
  type: 'FUGR/F',
  name: 'ZHG',
  sources: [
    { text: abap('INCLUDE lzhgtop.', 'INCLUDE lzhguxx.') },
    { name: 'LZHGTOP', text: abap('FUNCTION-POOL zhg.') },
    { name: 'LZHGUXX', text: abap('INCLUDE lzhgu01.') },
    {
      name: 'LZHGU01',
      module: true,
      text: abap('FUNCTION lzhgu01.', 'ENDFUNCTION.'),
    },
  ],
  plugins: [
    plugin('ZENH_GROUP', 'PR:SAPLZHG:A:EI', 2, "  WRITE 'group'."),
    plugin('ZENH_MODULE', 'FU:LZHGU01:SE:EI', 1, "  WRITE 'module'.", {
      include: 'LZHGU01',
    }),
  ],
};

/** A program whose list of enhancements SAP refuses. */
const REFUSED: WorldObject = {
  type: 'PROG/P',
  name: 'ZREFUSED',
  sources: [
    { text: abap('REPORT zrefused.', 'INCLUDE zrefused_i01.') },
    { name: 'ZREFUSED_I01', text: abap('DATA g TYPE i.') },
  ],
};

const WORLD = [REPORT, SECOND, GROUP, REFUSED];

async function corpusOf(
  set: SetName,
  world: readonly WorldObject[] = WORLD,
  refused: { lists?: boolean; places?: string } = {},
) {
  const server = new WorldServer(world);
  server.listsRefused = refused.lists === true;
  server.placesRefused = refused.places ?? '';
  const answer = summaryOf(
    await runScript(
      codeOf(set, 'corpus'),
      { objects: world.map(({ type, name }) => ({ type, name })) },
      server,
    ),
  );
  const index = resourceOf(server, answer, 'index_uri');
  const entries = listOf(index.objects).map(objectOf);
  const unitsOf = (name: string): JsonObject[] =>
    entries
      .filter((entry) => entry.object_name === name)
      .flatMap((entry) =>
        listOf(resourceOf(server, entry, 'uri').units).map(objectOf),
      );
  const textOf = (unit: JsonObject | undefined): string =>
    server.resources.get(String(unit?.uri))?.text ?? '';
  const codeOfUnit = (unit: JsonObject | undefined): string =>
    bareText(textOf(unit));
  const run = (name: string) =>
    runScript(codeOf(set, name), { index: answer.index_uri ?? '' }, server);
  const script = async (name: string) => summaryOf(await run(name));
  return {
    server,
    answer,
    index,
    entries,
    unitsOf,
    textOf,
    codeOfUnit,
    run,
    script,
  };
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: the source code plug-ins of what it reads whole`, () => {
    it('each is a unit of its own, by its name, its code whole; the code of the host is as it was', async () => {
      const { entries, unitsOf, textOf, codeOfUnit } = await corpusOf(set);
      for (const object of WORLD) {
        assert.deepEqual(faultsOf(object, unitsOf(object.name), textOf), []);
      }
      assert.deepEqual(
        entries
          .filter((entry) => entry.kind === 'enhancement')
          .map((entry) => [entry.object_name, entry.changes, entry.units]),
        [
          ['ZENH_MAIN', 'PROG/P ZHOST', 1],
          ['ZENH_TWICE', 'PROG/P ZHOST', 1],
          ['ZENH_TWICE', 'PROG/P ZHOST', 1],
          ['ZENH_SAME', 'PROG/P ZHOST', 1],
          // It hooks two programs: the code is kept once.
          ['ZENH_BOTH', 'PROG/P ZHOST', 1],
          ['ZENH_BOTH', 'PROG/P ZHOST2', 0],
          ['ZENH_BYNAME', 'PROG/P ZHOST', 1],
          ['ZENH_GONE', 'PROG/P ZHOST', 0],
          ['ZENH_GROUP', 'FUGR/F ZHG', 1],
        ],
      );
      const [unit] = unitsOf('ZENH_MAIN');
      assert.equal(codeOfUnit(unit), REPORT.plugins?.[0]?.text);
      assert.deepEqual(
        [unit?.unit, unit?.level, unit?.enhancement],
        ['ENHO ZENH_MAIN / enhancement ZENH_MAIN', 'enhancement', 'ZENH_MAIN'],
      );
      assert.deepEqual(unitsOf('ZENH_TWICE').map(codeOfUnit), [
        "  WRITE 'one'.",
        "  WRITE 'two'.",
      ]);
      assert.equal(codeOfUnit(unitsOf('ZENH_BYNAME')[0]), "  WRITE 'by name'.");
    });

    it('its place: the object and the include; the line, the option, the mode and replacing', async () => {
      const { index, unitsOf } = await corpusOf(set);
      const hooks = (name: string) =>
        unitsOf(name).map((unit) => listOf(unit.hooks));
      const at = (
        object: string,
        include: string,
        line: number,
        option: string,
        mode = 'static',
        replacing = false,
      ) => [{ object, include, line, option, mode, replacing }];
      assert.deepEqual(hooks('ZENH_MAIN'), [
        at('PROG/P ZHOST', 'ZHOST', 14, 'PR:ZHOST:SO:EI', 'dynamic', true),
      ]);
      assert.deepEqual(hooks('ZENH_TWICE'), [
        at('PROG/P ZHOST', 'ZHOST', 2, 'PR:ZHOST:A:EI'),
        at('PROG/P ZHOST', 'ZHOST', 9, 'PR:ZHOST:B:EI'),
      ]);
      assert.deepEqual(hooks('ZENH_SAME'), [
        [
          ...at('PROG/P ZHOST', 'ZHOST', 3, 'PR:ZHOST:C:EI'),
          ...at('PROG/P ZHOST', 'ZHOST', 5, 'PR:ZHOST:D:EI'),
        ],
      ]);
      assert.deepEqual(hooks('ZENH_BYNAME'), [
        at('PROG/P ZHOST', 'ZHOST', 3, 'PR:ZHOST:F:EI'),
      ]);
      assert.deepEqual(hooks('ZENH_BOTH'), [
        [
          ...at('PROG/P ZHOST', 'ZHOST', 8, 'PR:ZHOST:E:EI'),
          ...at('PROG/P ZHOST2', 'ZHOST2', 2, 'PR:ZHOST2:A:EI'),
        ],
      ]);
      const gaps = listOf(index.gaps).map(objectOf);
      assert.deepEqual(
        gaps.map((gap) => [
          gap.code,
          gap.object_name ?? null,
          gap.includes ?? null,
        ]),
        [
          // One gap for all the includes of an object.
          ['include_enhancements_unread', 'ZHOST', 1],
          ['include_enhancements_unread', 'ZHOST2', 1],
          ['include_enhancements_unread', 'ZHG', 3],
          ['enhancements_unread', 'ZREFUSED', null],
          ['include_enhancements_unread', 'ZREFUSED', 1],
          ['enhancement_unread', 'ZENH_GONE', null],
        ],
      );
      const [unread] = gaps;
      assert.ok(
        String(unread?.message).startsWith(
          'whether source code plug-ins hook into its includes, and which, is not known',
        ),
      );
    });

    it('asks for the main source of every object once, all in one call, for no include, and for nothing else', async () => {
      const { server } = await corpusOf(set);
      const lists = server.calls.filter(
        (call) =>
          (call.name === 'GetEnhancements' ||
            objectOf(call.args).part === 'enhancements') &&
          objectOf(call.args).objects !== undefined,
      );
      assert.equal(lists.length, 1);
      assert.deepEqual(
        listOf(objectOf(lists[0]?.args ?? null).objects)
          .map(objectOf)
          .map((host) => host.object_name),
        ['ZHOST', 'ZHOST2', 'ZHG', 'ZREFUSED'],
      );
      const reads = [...server.asked].filter(([read]) =>
        ['enhancements', 'plug-in'].includes(read.split(' ')[0] ?? ''),
      );
      assert.deepEqual(
        reads.filter(([, times]) => times !== 1),
        [],
      );
      assert.deepEqual(
        reads.flatMap(([read]) => (read.startsWith('plug-in ') ? [read] : [])),
        ['plug-in ZENH_BYNAME', 'plug-in ZENH_GONE'],
      );
    });

    it('a place with no position keeps its option and its mode, and is a gap', async () => {
      const host: WorldObject = {
        ...SECOND,
        plugins: [
          plugin('ZENH_BOTH', 'PR:ZHOST2:A:EI', 2, "  WRITE 'both'.", {
            mode: 'dynamic',
            placeless: true,
          }),
        ],
      };
      const { index, unitsOf } = await corpusOf(set, [host]);
      const [hook] = listOf(unitsOf('ZENH_BOTH')[0]?.hooks).map(objectOf);
      assert.deepEqual(
        [hook?.line, hook?.option, hook?.mode],
        [null, 'PR:ZHOST2:A:EI', 'dynamic'],
      );
      const [gap, ...more] = listOf(index.gaps)
        .map(objectOf)
        .filter((each) => each.code === 'enhancement_places_unread');
      assert.deepEqual(more, []);
      assert.equal(gap?.object_name, 'ZHOST2');
      assert.ok(String(gap?.message).includes('no position'));
    });

    it('a refused call is a gap of each object; the code is kept', async () => {
      const { index, unitsOf, textOf } = await corpusOf(set, WORLD, {
        lists: true,
      });
      assert.deepEqual(
        listOf(index.gaps)
          .map(objectOf)
          .filter((gap) => gap.code === 'enhancements_unread')
          .map((gap) => gap.object_name),
        WORLD.map(({ name }) => name),
      );
      assert.deepEqual(faultsOf(REPORT, unitsOf('ZHOST'), textOf), []);
    });

    it('a host whose list names no place is a gap; its plug-ins keep their code and the include', async () => {
      const { index, unitsOf, codeOfUnit } = await corpusOf(set, WORLD, {
        places: 'ZHG',
      });
      const [unit] = unitsOf('ZENH_GROUP');
      assert.equal(codeOfUnit(unit), "  WRITE 'group'.");
      assert.deepEqual(listOf(unit?.hooks), [
        {
          object: 'FUGR/F ZHG',
          include: 'SAPLZHG',
          line: null,
          option: null,
          mode: null,
          replacing: null,
        },
      ]);
      assert.deepEqual(
        listOf(index.gaps)
          .map(objectOf)
          .filter((gap) => gap.code === 'enhancement_places_unread')
          .map((gap) => gap.object_name ?? null),
        ['ZHG'],
      );
    });

    it('a list of objects does not tell whose a plug-in is; no read asks', async () => {
      const { server, entries, unitsOf } = await corpusOf(set);
      const main = entries.find((entry) => entry.object_name === 'ZENH_MAIN');
      assert.deepEqual([main?.in_development, main?.package], [null, null]);
      assert.equal(unitsOf('ZENH_MAIN')[0]?.in_development, null);
      assert.equal(
        server.calls.some((call) =>
          JSON.stringify(call.args).includes('"ZENH_MAIN"'),
        ),
        false,
      );
    });

    it('its facts are rows with the name of the enhancement; the class of messages, the variables and the handles of the program are its own', async () => {
      const { server, run } = await corpusOf(set);
      const facts = await run('code-facts');
      const built = summaryOf(facts);
      const rows = (name: string) => dataRowsOf(facts, name);
      assert.deepEqual(
        rows('function_calls').map((row) => [
          row.object,
          row.enhancement,
          row.include,
          row.line,
          row.name,
        ]),
        [
          ['ENHO ZENH_MAIN', 'ZENH_MAIN', 'ZENH_MAIN', 4, 'Z_FROM_PLUGIN'],
          ['ENHO ZENH_MAIN', 'ZENH_MAIN', 'ZENH_MAIN', 5, null],
        ],
      );
      const tables = objectOf(resourceOf(server, built, 'facts_uri').tables);
      const stored = String(objectOf(tables.function_calls).uri);
      assert.match(
        server.resources.get(stored)?.text ?? '',
        /^# rows 2.*; different function modules 1; in enhancements 2$/mu,
      );
      assert.deepEqual(
        rows('messages').map((row) => [row.enhancement, row.class, row.number]),
        [['ZENH_MAIN', 'ZM', '007']],
      );
      assert.deepEqual(
        rows('enhancement_calls').map((row) => [row.enhancement, row.badi]),
        [['ZENH_MAIN', 'ZBADI_DEF']],
      );
      // An internal table of the program is no table of the database.
      assert.deepEqual(rows('data'), []);
      // The rows of the host have no such field.
      const own = rows('outputs').filter((row) => row.object === 'PROG ZHOST');
      assert.equal(own.length, 1);
      assert.ok(own.every((row) => !('enhancement' in row)));
    });

    it('the edges of its calls start at the plug-in, and find the forms and the local classes of its host', async () => {
      const { server, script, index } = await corpusOf(set);
      const edges = async (name: string) =>
        listOf(resourceOf(server, await script(name), 'graph_uri').edges).map(
          objectOf,
        );
      const calls = (await edges('call-graph')).map((edge) => [
        edge.from,
        edge.to,
      ]);
      const plugged = 'ENHO ZENH_MAIN / enhancement ZENH_MAIN';
      assert.deepEqual(calls, [
        ['PROG ZHOST / event START-OF-SELECTION', 'PROG ZHOST / form OUT'],
        [plugged, 'PROG ZHOST / form OUT'],
        [plugged, 'PROG ZHOST / method LCL_OWN=>GO'],
        [plugged, 'function Z_FROM_PLUGIN'],
      ]);
      const uses = await edges('dependency-graph');
      assert.deepEqual(
        uses
          .filter((edge) => edge.from === 'ENHO ZENH_MAIN')
          .map((edge) => [edge.to, listOf(edge.kinds).join()]),
        [
          ['FUNC Z_FROM_PLUGIN', 'function'],
          ['PROG ZHOST', 'enhancement'],
        ],
      );
      assert.equal(
        uses.some(
          (edge) =>
            edge.from === 'PROG ZHOST' && edge.to === 'FUNC Z_FROM_PLUGIN',
        ),
        false,
      );
      // A dynamic call in it is a candidate, in its unit.
      assert.deepEqual(
        listOf(resourceOf(server, index, 'candidates_uri').candidates)
          .map(objectOf)
          .map((each) => [each.unit, each.include, each.include_line]),
        [[plugged, 'ZENH_MAIN', 5]],
      );
    });
  });
}

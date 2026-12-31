/**
 * The graphs and the excerpts over a corpus written by hand: what a corpus
 * could not read carried on, each call with its include and line, a
 * namespace's function groups and includes, the owner of a function module
 * outside the development, and an object that uses another in more than one
 * way. `analysisScripts.test.ts` runs the same scripts over the corpus
 * script's own resources.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the store a fake in
 * this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { storedCode } from './fixtures/storedCode';
import { runScript, summaryOf } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const MAIN = '/sap/bc/adt/programs/programs/zg_main/source/main';
const INC = '/sap/bc/adt/programs/includes/%2fabc%2finc/source/main';
const GROUP_FORMS =
  '/sap/bc/adt/functions/groups/%2fabc%2ffoo/includes/%2fabc%2flfoof01/source/main';
const GROUP_MAIN = '/sap/bc/adt/functions/groups/%2fabc%2ffoo/source/main';
const NAMED_AS_GROUP = '/sap/bc/adt/programs/includes/%2fabc%2ffoo/source/main';
const LOCAL = '/sap/bc/adt/oo/classes/zcl_l/includes/definitions';

/** What the corpus could not read, in the form its index lists it. */
const GAPS: JsonValue = [
  {
    object_type: 'PROG/P',
    object_name: 'ZG_LOST',
    code: 'read_failed',
    message: 'no authorization',
  },
  {
    object_type: 'PROG/P',
    object_name: 'ZG_MAIN',
    part: 'START-OF-SELECTION',
    code: 'ExceptionResourceNotFound',
    message: 'the include does not exist',
    include: MAIN,
    line: 9,
  },
];

interface Unit {
  readonly level: string;
  readonly part: string;
  readonly text: readonly string[];
  readonly segments: readonly JsonObject[];
}

interface Entry {
  readonly type: string;
  readonly name: string;
  readonly units: readonly Unit[];
  readonly elements?: readonly JsonObject[];
  readonly index?: JsonObject;
}

const whole = (include: string, lines: number): JsonObject[] => [
  { include, first_line: 1, last_line: lines, unit_line: 1 },
];

const CORPUS: readonly Entry[] = [
  {
    type: 'PROG/P',
    name: 'ZG_MAIN',
    units: [
      {
        level: 'event',
        part: 'START-OF-SELECTION',
        text: [
          'START-OF-SELECTION.',
          '  PERFORM run IN PROGRAM /abc/saplfoo.',
          "  CALL FUNCTION '/ABC/OUT_FM'.",
          '  lo_x->go( ).',
          '  PERFORM run IN PROGRAM /abc/saplfoo.',
        ],
        segments: [
          { include: MAIN, first_line: 4, last_line: 5, unit_line: 1 },
          { include: INC, first_line: 1, last_line: 3, unit_line: 3 },
        ],
      },
    ],
  },
  {
    type: 'FUGR/F',
    name: '/ABC/FOO',
    units: [
      {
        level: 'form',
        part: 'RUN',
        text: ['FORM run.', 'ENDFORM.'],
        segments: whole(GROUP_FORMS, 2),
      },
    ],
  },
  {
    type: 'FUGR/F',
    name: '/ABC/OUT',
    units: [],
    elements: [{ type: 'FUGR/FF', name: '/ABC/OUT_FM', scope: ['/ABC/OUT'] }],
    index: { boundary: true, in_development: false },
  },
  {
    type: 'CLAS/OC',
    name: 'ZCL_L',
    units: [
      {
        level: 'local class',
        part: 'LCL',
        text: ['CLASS lcl DEFINITION.', 'ENDCLASS.'],
        segments: whole(LOCAL, 2),
      },
    ],
  },
  {
    type: 'ENHO/XHH',
    name: 'ZENH',
    units: [
      {
        level: 'enhancement',
        part: 'ZENH',
        text: ['PERFORM x IN PROGRAM zg_main.', 'zcl_l=>go( ).'],
        segments: whole('ZENH', 2),
      },
    ],
    index: {
      kind: 'enhancement',
      changes: 'PROG/P ZG_MAIN',
      implementation: ['CLAS/OC ZCL_L'],
    },
  },
];

/** The corpus above in the store of `server`: the URI of its index. */
function seeded(
  server: FixtureServer,
  gaps: JsonValue = GAPS,
  corpus: readonly Entry[] = CORPUS,
): string {
  const put = (uri: string, text: string): string => {
    server.resources.set(uri, {
      uri,
      text,
      description: undefined,
      mimeType: undefined,
    });
    return uri;
  };
  const objects = corpus.map((entry, at): JsonValue => {
    const units = entry.units.map((unit, place): JsonValue => {
      const id = `${entry.type.slice(0, 4)} ${entry.name} / ${unit.level} ${unit.part}`;
      return {
        uri: put(
          `mcp-abap://resource/unit-${at}-${place}`,
          storedCode(unit.text, unit.segments),
        ),
        unit: id,
        description: `${id}: full code`,
        object_type: entry.type,
        object_name: entry.name,
        level: unit.level,
        part: unit.part,
        name: unit.part,
        complete: true,
        ...(unit.level === 'method' ? { class: entry.name } : {}),
        ...(entry.index?.kind === 'modification'
          ? { in_development: true }
          : {}),
        segments: [...unit.segments],
      };
    });
    return {
      object_type: entry.type,
      object_name: entry.name,
      uri: put(
        `mcp-abap://resource/object-${at}`,
        JSON.stringify({
          elements: entry.elements ?? [],
          declarations: [],
          units,
        }),
      ),
      units: units.length,
      in_development: true,
      boundary: false,
      ...entry.index,
    };
  });
  return put(
    'mcp-abap://resource/index',
    JSON.stringify({ corpus: 'DEVC ZG', objects, gaps }),
  );
}

function codeOf(set: SetName, name: string): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `analysis/${set}/${name}.js is shipped`);
  return script.code;
}

function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    `an object: ${JSON.stringify(value)}`,
  );
  return value;
}

function listOf(value: JsonValue | undefined): JsonObject[] {
  assert.ok(Array.isArray(value), `a list: ${JSON.stringify(value)}`);
  return value.map(objectOf);
}

/** The JSON of the resource the server holds at `uri`. */
function held(server: FixtureServer, uri: JsonValue | undefined): JsonObject {
  const stored = server.resources.get(String(uri));
  assert.ok(stored !== undefined, `${String(uri)} is written`);
  return objectOf(JSON.parse(stored.text));
}

/** The graph `name` writes over the corpus above, and its answer. */
async function graphOf(
  set: SetName,
  name: string,
  gaps: JsonValue = GAPS,
  corpus: readonly Entry[] = CORPUS,
): Promise<{ graph: JsonObject; answer: JsonObject; server: FixtureServer }> {
  const server = new FixtureServer();
  const index = seeded(server, gaps, corpus);
  const answer = summaryOf(
    await runScript(codeOf(set, name), { index }, server),
  );
  return { graph: held(server, answer.graph_uri), answer, server };
}

/** A class that calls what the corpus could not read, and what lies outside it. */
const CALLER: readonly Entry[] = [
  {
    type: 'CLAS/OC',
    name: 'ZCL_C',
    elements: [
      { type: 'CLAS/OM', name: 'LOST', scope: [] },
      { type: 'CLAS/OLD', name: 'LOST_TOO', scope: ['LCL'] },
    ],
    units: [
      {
        level: 'method',
        part: 'RUN',
        text: [
          'METHOD run.',
          '  zcl_gone=>run( ).',
          '  PERFORM f IN PROGRAM zprog_gone.',
          '  PERFORM f IN PROGRAM /abc/saplgone.',
          "  CALL FUNCTION 'Z_UNFOUND'.",
          '  zcl_unfound=>run( ).',
          '  zcl_c=>lost( ).',
          '  me->lost( ).',
          '  lost( ).',
          '  lcl=>lost_too( ).',
          '  zcl_elsewhere=>run( ).',
          'ENDMETHOD.',
        ],
        segments: whole('/sap/bc/adt/oo/classes/zcl_c/source/main', 12),
      },
    ],
  },
];
const failed = (type: string, name: string): JsonObject => ({
  object_type: type,
  object_name: name,
  code: 'read_failed',
  message: 'no authorization',
});
const CALLER_GAPS: JsonObject[] = [
  failed('CLAS/OC', 'ZCL_GONE'),
  failed('PROG/P', 'ZPROG_GONE'),
  failed('FUGR/F', '/ABC/GONE'),
  { name: 'Z_UNFOUND', code: 'search_failed', message: 'timeout' },
  { name: 'ZCL_UNFOUND', code: 'search_failed', message: 'timeout' },
  { ...failed('CLAS/OC', 'ZCL_C'), part: 'LOST', code: 'not_read' },
  { ...failed('CLAS/OC', 'ZCL_C'), part: 'LOST_TOO', code: 'not_read' },
];

const edgeTo = (graph: JsonObject, from: string, to: string) =>
  listOf(graph.edges).find((edge) => edge.from === from && edge.to === to);

/** ZCL_LOW inherits from ZCL_MID, which the corpus holds and whose superclass it does not. */
const HEIRS: readonly Entry[] = [
  {
    type: 'PROG/P',
    name: 'ZG_MAIN',
    units: [
      {
        level: 'event',
        part: 'START-OF-SELECTION',
        text: [
          'START-OF-SELECTION.',
          '  zcl_low=>held( ).',
          '  zcl_low=>above( ).',
          '  zcl_top=>lost( ).',
        ],
        segments: whole(MAIN, 4),
      },
    ],
  },
  ...(
    [
      ['ZCL_LOW', ' INHERITING FROM zcl_mid'],
      ['ZCL_MID', ' INHERITING FROM zcl_far'],
      ['ZCL_TOP', ''],
    ] as const
  ).map(
    ([name, from]): Entry => ({
      type: 'CLAS/OC',
      name,
      units: [
        {
          level: 'declarations',
          part: name,
          text: [`CLASS ${name.toLowerCase()} DEFINITION${from}.`, 'ENDCLASS.'],
          segments: whole(
            `/sap/bc/adt/oo/classes/${name.toLowerCase()}/source/main`,
            2,
          ),
        },
        ...(name === 'ZCL_MID'
          ? [
              {
                level: 'method',
                part: 'HELD',
                text: ['METHOD held.', 'ENDMETHOD.'],
                segments: [
                  {
                    include: '/sap/bc/adt/oo/classes/zcl_mid/source/main',
                    first_line: 4,
                    last_line: 5,
                    unit_line: 1,
                  },
                ],
              },
            ]
          : []),
      ],
    }),
  ),
];

for (const set of SETS) {
  describe(`analysis/${set}: the graphs over a corpus's index`, () => {
    it('a modification is the development’s beside the outline of its object, which is not', async () => {
      const standard = { type: 'PROG/P', name: 'RSTD' };
      const corpus: readonly Entry[] = [
        {
          ...standard,
          units: [],
          index: { boundary: true, in_development: false },
        },
        {
          ...standard,
          units: [
            {
              level: 'modification',
              part: '5',
              text: ["CALL FUNCTION 'Z_X'."],
              segments: whole('RSTD', 1),
            },
          ],
          index: {
            kind: 'modification',
            boundary: true,
            modifications: [],
          },
        },
      ];
      const own = async (name: string) =>
        listOf((await graphOf(set, name, [], corpus)).graph.nodes)
          .filter((node) => String(node.id).startsWith('PROG RSTD'))
          .map((node) => node.in_development);
      assert.deepEqual(await own('call-graph'), [true]);
      assert.deepEqual(await own('dependency-graph'), [false]);
    });

    it('call-graph: an inherited static method is its superclass’s; where the chain leaves the corpus its implementation is not known', async () => {
      const { graph } = await graphOf(set, 'call-graph', [], HEIRS);
      assert.deepEqual(
        listOf(graph.edges).map((edge) => edge.to),
        [
          'CLAS ZCL_MID / method HELD',
          'ZCL_LOW / method ABOVE',
          'ZCL_TOP / method LOST',
        ],
      );
      assert.deepEqual(
        listOf(graph.nodes)
          .filter((node) => node.implementation === null)
          .map((node) => [node.id, node.searched_to]),
        [
          ['ZCL_LOW / method ABOVE', 'ZCL_FAR'],
          ['ZCL_TOP / method LOST', 'ZCL_TOP'],
        ],
      );
    });

    for (const name of ['call-graph', 'dependency-graph']) {
      it(`${name} carries on the gaps of the corpus unchanged, and counts them`, async () => {
        const { graph, answer } = await graphOf(set, name);
        assert.deepEqual(graph.gaps, GAPS);
        assert.equal(answer.gaps, 2);
        assert.ok(
          listOf(answer.resources).some((each) =>
            String(each.holds).includes('the 2 gaps of the corpus'),
          ),
        );
      });
    }

    it('call-graph marks a target the corpus could not read unread, not outside: its node, the overview, the slices', async () => {
      const { graph, answer, server } = await graphOf(
        set,
        'call-graph',
        CALLER_GAPS,
        CALLER,
      );
      const targets = listOf(graph.nodes).filter(
        (node) => node.in_corpus === false,
      );
      assert.deepEqual(
        targets.map((node) => [node.id, node.unread ?? false]),
        [
          ['CLAS ZCL_GONE / method RUN', true],
          ['PROG ZPROG_GONE / form F', true],
          ['FUGR /ABC/GONE / form F', true],
          ['function Z_UNFOUND', true],
          ['ZCL_UNFOUND / method RUN', true],
          ['CLAS ZCL_C / method LOST', true],
          ['CLAS ZCL_C / method LCL=>LOST_TOO', true],
          ['ZCL_ELSEWHERE / method RUN', false],
        ],
      );
      assert.deepEqual(
        listOf(
          edgeTo(graph, 'CLAS ZCL_C / method RUN', 'CLAS ZCL_C / method LOST')
            ?.sites,
        ).map((site) => site.line),
        [7, 8, 9],
      );
      assert.deepEqual(graph.unresolved, []);
      const overview = held(server, answer.overview_uri);
      assert.deepEqual(
        listOf(overview.objects).map((each) => [each.object, each.gaps]),
        [['CLAS ZCL_C', 2]],
      );
      assert.deepEqual(
        listOf(overview.unread).map((each) => [
          each.object,
          each.called_by,
          listOf(each.gaps).map((gap) => gap.message),
        ]),
        [
          ['CLAS ZCL_GONE', 1, ['no authorization']],
          ['PROG ZPROG_GONE', 1, ['no authorization']],
          ['FUGR /ABC/GONE', 1, ['no authorization']],
          ['function Z_UNFOUND', 1, ['timeout']],
          ['ZCL_UNFOUND', 1, ['timeout']],
        ],
      );
      assert.deepEqual(
        listOf(held(server, overview.outside_uri).objects).map(
          (each) => each.object,
        ),
        ['ZCL_ELSEWHERE'],
      );
      // The slice of the unread object, and the caller's.
      const gone = held(server, listOf(overview.unread)[0]?.uri);
      assert.equal(gone.unread, true);
      assert.deepEqual(gone.gaps, [CALLER_GAPS[0] ?? null]);
      const caller = held(server, listOf(overview.objects)[0]?.uri);
      assert.equal(caller.unread, undefined);
      assert.deepEqual(caller.gaps, CALLER_GAPS);
      assert.deepEqual(
        listOf(caller.calls).map((each) => each.unread ?? false),
        [true, true, true, true, true, true, true, false],
      );
    });

    it('dependency-graph marks a target the corpus could not read unread, not outside', async () => {
      const { graph } = await graphOf(
        set,
        'dependency-graph',
        CALLER_GAPS,
        CALLER,
      );
      assert.deepEqual(
        listOf(graph.nodes)
          .filter((node) => node.in_corpus === false)
          .map((node) => [node.id, node.type, node.unread ?? false]),
        [
          ['CLAS ZCL_GONE', 'CLAS', true],
          ['PROG ZPROG_GONE', 'PROG', true],
          ['FUGR /ABC/GONE', 'FUGR', true],
          ['FUNC Z_UNFOUND', 'FUNC', true],
          ['ZCL_UNFOUND', null, true],
          ['ZCL_ELSEWHERE', null, false],
        ],
      );
    });

    it('dependency-graph marks what an enhancement changes or is implemented by unread where it was not read', async () => {
      const { graph } = await graphOf(
        set,
        'dependency-graph',
        [failed('PROG/P', 'ZG_MAIN'), failed('CLAS/OC', 'ZCL_L')],
        CORPUS.filter((entry) => entry.name === 'ZENH').map((entry) => ({
          ...entry,
          units: [],
        })),
      );
      assert.deepEqual(
        listOf(graph.nodes).map((node) => [node.id, node.unread ?? false]),
        [
          ['ENHO ZENH', false],
          ['PROG ZG_MAIN', true],
          ['CLAS ZCL_L', true],
        ],
      );
    });

    it('call-graph gives each call its line, its include and the line there, an unresolved one too', async () => {
      const { graph } = await graphOf(set, 'call-graph');
      const start = 'PROG ZG_MAIN / event START-OF-SELECTION';
      assert.deepEqual(
        edgeTo(graph, start, 'FUGR /ABC/FOO / form RUN')?.sites,
        [
          { line: 2, include: MAIN, include_line: 5 },
          { line: 5, include: INC, include_line: 3 },
        ],
      );
      assert.deepEqual(graph.unresolved, [
        {
          from: start,
          call: 'lo_x->go',
          line: 4,
          include: INC,
          include_line: 2,
          reason: 'an instance reference: its class is known at run time',
        },
      ]);
    });

    it('dependency-graph finds a namespace’s function group by its main program, and a function module’s group by its outline', async () => {
      const { graph } = await graphOf(set, 'dependency-graph');
      assert.deepEqual(edgeTo(graph, 'PROG ZG_MAIN', 'FUGR /ABC/FOO')?.kinds, [
        'perform',
      ]);
      assert.deepEqual(edgeTo(graph, 'PROG ZG_MAIN', 'FUGR /ABC/OUT')?.kinds, [
        'function',
      ]);
      assert.deepEqual(
        listOf(graph.nodes).filter((node) => node.in_corpus === false),
        [],
      );
    });

    it('dependency-graph keeps the uses of an object an enhancement also changes or is implemented by', async () => {
      const { graph } = await graphOf(set, 'dependency-graph');
      const hooked = edgeTo(graph, 'ENHO ZENH', 'PROG ZG_MAIN');
      assert.deepEqual(hooked?.kinds, ['perform', 'enhancement']);
      assert.deepEqual(hooked?.sites, [
        {
          unit: 'ENHO ZENH / enhancement ZENH',
          line: 1,
          include: 'ZENH',
          include_line: 1,
        },
      ]);
      const implementing = edgeTo(graph, 'ENHO ZENH', 'CLAS ZCL_L');
      assert.deepEqual(implementing?.kinds, ['static', 'implementation']);
      assert.equal(listOf(implementing?.sites).length, 1);
    });
  });

  describe(`analysis/${set}/excerpt.js: the includes a take names`, () => {
    for (const [include, unit, count] of [
      ['/ABC/INC', 'PROG ZG_MAIN / event START-OF-SELECTION', 3],
      ['/abc/inc', 'PROG ZG_MAIN / event START-OF-SELECTION', 3],
      [
        '/sap/bc/adt/programs/includes/%2Fabc%2Finc/source/main',
        'PROG ZG_MAIN / event START-OF-SELECTION',
        3,
      ],
      ['/ABC/LFOOF01', 'FUGR /ABC/FOO / form RUN', 2],
      ['definitions', 'CLAS ZCL_L / local class LCL', 2],
      [LOCAL, 'CLAS ZCL_L / local class LCL', 2],
      ['ZENH', 'ENHO ZENH / enhancement ZENH', 2],
    ] as const) {
      it(`takes the lines of ${include}`, async () => {
        const server = new FixtureServer();
        const index = seeded(server);
        const answer = summaryOf(
          await runScript(
            codeOf(set, 'excerpt'),
            { index, take: [{ include }] },
            server,
          ),
        );
        const excerpts = listOf(held(server, answer.excerpts_uri).excerpts);
        assert.deepEqual(
          excerpts.map((each) => [each.unit, listOf(each.lines).length]),
          [[unit, count]],
        );
      });
    }

    it('an include is named by its own name, never by its group’s or class’s', async () => {
      const server = new FixtureServer();
      const unit = (part: string, include: string): Unit => ({
        level: 'form',
        part,
        text: [`FORM ${part}.`, 'ENDFORM.'],
        segments: whole(include, 2),
      });
      const index = seeded(
        server,
        [],
        [
          {
            type: 'FUGR/F',
            name: '/ABC/FOO',
            units: [
              unit('IN_INCLUDE', GROUP_FORMS),
              unit('IN_MAIN', GROUP_MAIN),
              unit('IN_PROGRAM', NAMED_AS_GROUP),
              unit('IN_CLASS', LOCAL),
              unit('IN_BARE', '/ABC/BARE'),
            ],
          },
        ],
      );
      const found = async (include: string) => {
        const answer = summaryOf(
          await runScript(
            codeOf(set, 'excerpt'),
            { index, take: [{ include }] },
            server,
          ),
        );
        return listOf(held(server, answer.excerpts_uri).excerpts).map((each) =>
          String(each.unit).split(' ').at(-1),
        );
      };
      assert.deepEqual(await found('/ABC/FOO'), ['IN_PROGRAM']);
      assert.deepEqual(await found('/ABC/SAPLFOO'), ['IN_MAIN']);
      assert.deepEqual(await found(GROUP_MAIN), ['IN_MAIN']);
      assert.deepEqual(await found('ZCL_L'), []);
      assert.deepEqual(await found('definitions'), ['IN_CLASS']);
      assert.deepEqual(await found('/abc/bare'), ['IN_BARE']);
      assert.deepEqual(await found('bare'), []);
    });

    it('no include is named by a word every address holds', async () => {
      const server = new FixtureServer();
      const index = seeded(server);
      const answer = summaryOf(
        await runScript(
          codeOf(set, 'excerpt'),
          { index, take: [{ include: 'main' }, { include: '%' }] },
          server,
        ),
      );
      assert.equal(answer.lines, 0);
    });
  });
}

/**
 * `analysis/code-facts.js`, in both families, over a corpus written by hand:
 * each table's statements, what is no fact (a keyword in a literal, a comment
 * or a template, an internal table), a macro's facts, the places in the
 * includes, and what the corpus does not hold named as a gap.
 *
 * Runs in the unit suite: the script in a real QuickJS, the store a fake in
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
import { runScript } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

const MAIN = '/sap/bc/adt/programs/programs/zcf_main/source/main';
const INC = '/sap/bc/adt/programs/includes/zcf_inc/source/main';

interface Unit {
  readonly level: string;
  readonly part: string;
  readonly text: readonly string[];
  /** Absent: the whole text from line 1 of the main program. */
  readonly segments?: readonly JsonObject[];
}

interface Entry {
  readonly type: string;
  readonly name: string;
  readonly units: readonly Unit[];
  readonly elements?: readonly JsonObject[];
  readonly declarations?: readonly JsonObject[];
  readonly index?: JsonObject;
  /** More of the object's resource: its sources with their lines. */
  readonly more?: JsonObject;
}

/** `corpus` in the store of `server`: the URI of its index. */
function seeded(
  server: FixtureServer,
  corpus: readonly Entry[],
  gaps: JsonValue,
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
      const segments = unit.segments ?? [
        {
          include: MAIN,
          first_line: 1,
          last_line: unit.text.length,
          unit_line: 1,
        },
      ];
      return {
        uri: put(
          `mcp-abap://resource/unit-${at}-${place}`,
          storedCode(unit.text, segments),
        ),
        unit: `${entry.type.slice(0, 4)} ${entry.name} / ${unit.level} ${unit.part}`,
        object_type: entry.type,
        object_name: entry.name,
        level: unit.level,
        part: unit.part,
        name: unit.part,
        complete: true,
        segments: [...segments],
      };
    });
    return {
      object_type: entry.type,
      object_name: entry.name,
      uri: put(
        `mcp-abap://resource/object-${at}`,
        JSON.stringify({
          elements: entry.elements ?? [],
          declarations: entry.declarations ?? [],
          units,
          ...entry.more,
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
    JSON.stringify({ corpus: 'DEVC ZCF', objects, gaps }),
  );
}

type Row = { readonly [column: string]: JsonValue };

interface Facts {
  readonly answer: Row;
  readonly rows: (table: string) => readonly Row[];
  readonly table: (table: string) => Row;
  readonly gaps: readonly Row[];
  readonly overview: Row;
  readonly server: FixtureServer;
}

function codeOf(set: SetName): string {
  const found = shippedLibrary().scripts.find(
    (script) =>
      script.group === 'analysis' &&
      script.set === set &&
      script.name === 'code-facts',
  );
  assert.ok(found !== undefined, `${set}: code-facts.js ships`);
  return found.code;
}

async function factsOf(
  set: SetName,
  corpus: readonly Entry[],
  gaps: JsonValue = [],
  server: FixtureServer = new FixtureServer(),
): Promise<Facts> {
  const index = seeded(server, corpus, gaps);
  const answer = (await runScript(codeOf(set), { index }, server)) as Row;
  const stored = (uri: JsonValue | undefined): Row => {
    const text = server.resources.get(String(uri))?.text;
    assert.ok(text !== undefined, `${String(uri)} is stored`);
    return JSON.parse(text) as Row;
  };
  const tables = stored(answer.facts_uri).tables as {
    readonly [name: string]: Row;
  };
  const table = (name: string): Row => {
    const uri = tables[name]?.uri;
    return uri === undefined || uri === null ? { rows: [] } : stored(uri);
  };
  return {
    answer,
    table,
    rows: (name) => table(name).rows as readonly Row[],
    gaps:
      answer.gaps_uri === undefined
        ? []
        : (stored(answer.gaps_uri).gaps as readonly Row[]),
    overview: stored(answer.overview_uri),
    server,
  };
}

/** A program whose whole code is one unit, read from line 1. */
const program = (...text: string[]): Entry[] => [
  {
    type: 'PROG/P',
    name: 'ZCF_MAIN',
    units: [{ level: 'declarations', part: 'ZCF_MAIN', text }],
  },
];

/** The named columns of each row; a column a row lacks is left out. */
const pick = (rows: readonly Row[], ...columns: string[]): Row[] =>
  rows.map((row) =>
    Object.fromEntries(
      columns.flatMap((column) => {
        const value = row[column];
        return value === undefined ? [] : [[column, value]];
      }),
    ),
  );

/** What an event of the flow calls. */
const callsOf = (event: Row | undefined): readonly Row[] => {
  assert.ok(event !== undefined, 'the event has its row');
  return event.calls as readonly Row[];
};

/** A test in both families. */
function inBoth(name: string, work: (set: SetName) => Promise<void>): void {
  for (const set of SETS) it(`${set}: ${name}`, () => work(set));
}

describe('code-facts.js: the inputs', () => {
  inBoth(
    'a chain gives a row per part, each with its own line',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'PARAMETERS: p_a TYPE i OBLIGATORY,',
          "            p_b(4) LIKE sy-uname DEFAULT 'X' NO-DISPLAY.",
          'PARAMETER p_c AS CHECKBOX.',
          'SELECT-OPTIONS s_d FOR t001-bukrs NO-EXTENSION.',
          'PARAMETERS p_e TYPE abap_bool RADIOBUTTON GROUP g1.',
        ),
      );
      assert.deepEqual(rows('inputs'), [
        {
          object: 'PROG ZCF_MAIN',
          unit: 'declarations ZCF_MAIN',
          include: 'ZCF_MAIN',
          line: 2,
          code: 'PARAMETERS p_a TYPE i OBLIGATORY',
          kind: 'parameter',
          name: 'P_A',
          type: 'TYPE i',
          obligatory: true,
        },
        {
          object: 'PROG ZCF_MAIN',
          unit: 'declarations ZCF_MAIN',
          include: 'ZCF_MAIN',
          line: 3,
          code: "PARAMETERS p_b(4) LIKE sy-uname DEFAULT 'X' NO-DISPLAY",
          kind: 'parameter',
          name: 'P_B',
          type: 'LIKE sy-uname',
          default: "'X'",
          no_display: true,
        },
        {
          object: 'PROG ZCF_MAIN',
          unit: 'declarations ZCF_MAIN',
          include: 'ZCF_MAIN',
          line: 4,
          code: 'PARAMETER p_c AS CHECKBOX',
          kind: 'parameter',
          name: 'P_C',
          type: null,
          shown_as: 'checkbox',
        },
        {
          object: 'PROG ZCF_MAIN',
          unit: 'declarations ZCF_MAIN',
          include: 'ZCF_MAIN',
          line: 5,
          code: 'SELECT-OPTIONS s_d FOR t001-bukrs NO-EXTENSION',
          kind: 'select-option',
          name: 'S_D',
          type: 'FOR t001-bukrs',
        },
        {
          object: 'PROG ZCF_MAIN',
          unit: 'declarations ZCF_MAIN',
          include: 'ZCF_MAIN',
          line: 6,
          code: 'PARAMETERS p_e TYPE abap_bool RADIOBUTTON GROUP g1',
          kind: 'parameter',
          name: 'P_E',
          type: 'TYPE abap_bool',
          shown_as: 'radio button of group g1',
        },
      ]);
    },
  );

  inBoth('a variable named as a keyword is none', async (set) => {
    const { rows, answer } = await factsOf(
      set,
      program(
        'REPORT zcf_main MESSAGE-ID zc.',
        "parameters = value #( ( name = 'A' ) ).",
        'parameters->add( 1 ).',
        'message = `x`.',
        'message->send( ).',
        'check += 1.',
        'check( 1 ).',
        'insert( wa ).',
      ),
    );
    assert.deepEqual(rows('inputs'), []);
    assert.deepEqual(answer.counts, {
      inputs: 0,
      data: 0,
      messages: 0,
      authorizations: 0,
      external_calls: 0,
      function_calls: 0,
      enhancement_calls: 0,
      outputs: 0,
      flow: 0,
      conditions: 0,
      screens: 0,
    });
  });

  inBoth(
    'a keyword in a literal, a comment or a template is none',
    async (set) => {
      const { answer } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          '* PARAMETERS p_a TYPE i.',
          "x = 'PARAMETERS p_a. MESSAGE e001(zc). SELECT * FROM t001.'. \" CHECK a = b.",
          'y = |SELECT * FROM t001. { z } MESSAGE e001(zc).|.',
          'y = `IF a = b.`.',
        ),
      );
      const counts = answer.counts as Row;
      assert.deepEqual(
        Object.values(counts).every((count) => count === 0),
        true,
        JSON.stringify(counts),
      );
    },
  );

  inBoth(
    'the parameters of a function module, each on its line',
    async (set) => {
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'FUGR/F',
          name: 'ZCF_G',
          units: [
            {
              level: 'function',
              part: 'Z_CF_FM',
              text: [
                'FUNCTION z_cf_fm',
                '  IMPORTING',
                '    VALUE(iv_a) TYPE bukrs DEFAULT 1000',
                '    !iv_b TYPE REF TO zcl_x OPTIONAL',
                '  EXPORTING ev_c LIKE sy-subrc',
                '  TABLES tt_d STRUCTURE bapiret2',
                '  EXCEPTIONS not_found.',
                'ENDFUNCTION.',
              ],
              segments: [
                {
                  include:
                    '/sap/bc/adt/functions/groups/zcf_g/fmodules/z_cf_fm/source/main',
                  first_line: 1,
                  last_line: 8,
                  unit_line: 1,
                },
              ],
            },
            {
              level: 'function',
              part: 'Z_CF_OLD',
              text: [
                'FUNCTION z_cf_old.',
                '*"  IMPORTING',
                '*"     IV_X TYPE I',
                'ENDFUNCTION.',
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(
          rows('inputs'),
          'unit',
          'include',
          'line',
          'of',
          'name',
          'direction',
          'type',
          'optional',
          'default',
        ),
        [
          {
            unit: 'function Z_CF_FM',
            include: 'Z_CF_FM',
            line: 3,
            of: 'Z_CF_FM',
            name: 'IV_A',
            direction: 'importing',
            type: 'TYPE bukrs',
            default: '1000',
          },
          {
            unit: 'function Z_CF_FM',
            include: 'Z_CF_FM',
            line: 4,
            of: 'Z_CF_FM',
            name: 'IV_B',
            direction: 'importing',
            type: 'TYPE REF TO zcl_x',
            optional: true,
          },
          {
            unit: 'function Z_CF_FM',
            include: 'Z_CF_FM',
            line: 5,
            of: 'Z_CF_FM',
            name: 'EV_C',
            direction: 'exporting',
            type: 'LIKE sy-subrc',
          },
          {
            unit: 'function Z_CF_FM',
            include: 'Z_CF_FM',
            line: 6,
            of: 'Z_CF_FM',
            name: 'TT_D',
            direction: 'tables',
            type: 'STRUCTURE bapiret2',
          },
        ],
      );
      assert.deepEqual(
        pick(
          gaps.filter((gap) => gap.code === 'signature_in_comments'),
          'unit',
        ),
        [{ unit: 'function Z_CF_OLD' }],
      );
    },
  );

  inBoth(
    'the parameters of public methods, from the declarations',
    async (set) => {
      const CLAS = '/sap/bc/adt/oo/classes/zcl_cf/source/main';
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'CLAS/OC',
          name: 'ZCL_CF',
          units: [],
          declarations: [
            {
              include: CLAS,
              first_line: 7,
              text: '    METHODS run IMPORTING !iv_a TYPE i RETURNING VALUE(rv_b) TYPE string.',
            },
            {
              include: '/sap/bc/adt/oo/classes/zcl_cf/includes/definitions',
              first_line: 1,
              text: [
                'CLASS lcl DEFINITION.',
                '  PUBLIC SECTION.',
                '    METHODS: one, two',
                '      IMPORTING iv_c TYPE STANDARD TABLE iv_d TYPE zif=>ty.',
                '  PRIVATE SECTION.',
                '    METHODS three IMPORTING iv_e TYPE i.',
                'ENDCLASS.',
              ].join('\n'),
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(
          rows('inputs'),
          'unit',
          'include',
          'line',
          'name',
          'direction',
          'type',
          'visibility',
        ),
        [
          {
            unit: null,
            include: 'ZCL_CF',
            line: 7,
            name: 'IV_A',
            direction: 'importing',
            type: 'TYPE i',
            visibility: null,
          },
          {
            unit: null,
            include: 'ZCL_CF',
            line: 7,
            name: 'RV_B',
            direction: 'returning',
            type: 'TYPE string',
            visibility: null,
          },
          {
            unit: null,
            include: 'definitions',
            line: 4,
            name: 'IV_C',
            direction: 'importing',
            type: 'TYPE STANDARD TABLE',
            visibility: 'public',
          },
          {
            unit: null,
            include: 'definitions',
            line: 4,
            name: 'IV_D',
            direction: 'importing',
            type: 'TYPE zif=>ty',
            visibility: 'public',
          },
        ],
      );
      assert.deepEqual(
        gaps.map((gap) => [gap.code, gap.objects]),
        [['visibility_unknown', ['CLAS ZCL_CF']]],
      );
    },
  );
});

describe('code-facts.js: the data', () => {
  inBoth(
    'the tables after FROM and every JOIN, in subqueries too',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'SELECT SINGLE * FROM t001 WHERE bukrs = p_a.',
          'SELECT a~x, b~y FROM ( zt_a AS a INNER JOIN zt_b AS b ON a~k = b~k )',
          '  LEFT OUTER JOIN zt_c AS c ON c~k = a~k',
          '  WHERE EXISTS ( SELECT k FROM zt_d WHERE k = a~k ) INTO TABLE @DATA(lt_x).',
          'SELECT * FROM (lv_name) INTO TABLE lt_y.',
          "SELECT * FROM ('ZT_E') INTO TABLE lt_y.",
          'SELECT * FROM @lt_x AS x INTO TABLE @lt_y.',
          'OPEN CURSOR c FOR SELECT * FROM zt_f.',
          'WITH +q AS ( SELECT k FROM zt_g ) SELECT * FROM +q UNION SELECT k FROM zt_h INTO TABLE @lt_y.',
          'UPDATE zt_i SET x = 1 WHERE k IN ( SELECT k FROM zt_j ).',
        ),
      );
      assert.deepEqual(
        rows('data').map((row) => [
          row.line,
          row.access,
          row.table,
          row.dynamic ?? false,
        ]),
        [
          [2, 'read', 'T001', false],
          [3, 'read', 'ZT_A', false],
          [3, 'read', 'ZT_B', false],
          [3, 'read', 'ZT_C', false],
          [3, 'read', 'ZT_D', false],
          [6, 'read', null, true],
          [7, 'read', 'ZT_E', false],
          [9, 'read', 'ZT_F', false],
          [10, 'read', 'ZT_G', false],
          [10, 'read', 'ZT_H', false],
          [11, 'read', 'ZT_J', false],
          [11, 'update', 'ZT_I', false],
        ],
      );
    },
  );

  inBoth(
    'a write to an internal table is none, MODIFY SCREEN neither',
    async (set) => {
      const { rows, gaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'DATA lt_a TYPE TABLE OF t001 WITH HEADER LINE.',
          'INSERT wa INTO TABLE lt_a.',
          'INSERT wa INTO lt_a INDEX 1.',
          'INSERT LINES OF lt_b INTO TABLE lt_a.',
          'MODIFY lt_a FROM wa INDEX 1.',
          'MODIFY lt_a FROM wa.',
          'MODIFY TABLE lt_a FROM wa.',
          'MODIFY <lt> FROM wa.',
          'MODIFY me->mt_a FROM wa.',
          'DELETE lt_a WHERE x = 1.',
          'DELETE lt_a.',
          'DELETE lt_a FROM 5.',
          'DELETE ADJACENT DUPLICATES FROM lt_a.',
          'DELETE TABLE lt_a FROM wa.',
          'DELETE FROM MEMORY ID x.',
          'DELETE DATASET lv_f.',
          'MODIFY SCREEN.',
          'MODIFY LINE 3.',
          'LOOP AT lt_c INTO wa.',
          '  MODIFY lt_c FROM wa.',
          'ENDLOOP.',
          'MODIFY mt_d FROM wa INDEX 1.',
          'DELETE mt_d WHERE x = 1.',
        ),
      );
      assert.deepEqual(rows('data'), []);
      assert.deepEqual(gaps, []);
    },
  );

  inBoth(
    'a write to the database by its access; one the code cannot prove is marked and a gap',
    async (set) => {
      const { rows, gaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'TABLES zt_w.',
          'INSERT zt_a FROM wa.',
          'INSERT INTO zt_b VALUES wa.',
          'INSERT (lv_t) FROM TABLE lt.',
          'UPDATE zt_c FROM TABLE lt.',
          'MODIFY zt_d FROM TABLE lt.',
          'MODIFY zt_e FROM @wa.',
          'DELETE FROM zt_f WHERE k = 1.',
          'DELETE zt_g FROM TABLE lt.',
          'MODIFY zt_w.',
          'MODIFY zt_h FROM wa.',
          'DELETE zt_i FROM wa.',
          "EXPORT a = b TO DATABASE indx(zz) ID 'K'.",
          "IMPORT a = b FROM DATABASE indx(zz) ID 'K'.",
          'EXPORT a = b TO MEMORY ID x.',
        ),
      );
      assert.deepEqual(
        rows('data').map((row) => [
          row.line,
          row.access,
          row.table,
          row.unproven ?? row.dynamic ?? row.cluster ?? false,
        ]),
        [
          [3, 'insert', 'ZT_A', false],
          [4, 'insert', 'ZT_B', false],
          [5, 'insert', null, true],
          [6, 'update', 'ZT_C', false],
          [7, 'modify', 'ZT_D', false],
          [8, 'modify', 'ZT_E', false],
          [9, 'delete', 'ZT_F', false],
          [10, 'delete', 'ZT_G', false],
          [11, 'modify', 'ZT_W', false],
          [12, 'modify', 'ZT_H', true],
          [13, 'delete', 'ZT_I', true],
          [14, 'modify', 'INDX', true],
          [15, 'read', 'INDX', true],
        ],
      );
      assert.deepEqual(
        gaps.map((gap) => [gap.code, gap.line]),
        [
          ['write_unproven', 12],
          ['write_unproven', 13],
        ],
      );
    },
  );

  inBoth('a name one FORM declares proves nothing of another', async (set) => {
    const { rows } = await factsOf(set, [
      {
        type: 'PROG/P',
        name: 'ZCF_MAIN',
        units: [
          {
            level: 'form',
            part: 'A',
            text: ['FORM a TABLES zt_x.', 'MODIFY zt_x FROM wa.', 'ENDFORM.'],
          },
          {
            level: 'form',
            part: 'B',
            text: ['FORM b.', 'MODIFY zt_x FROM wa.', 'ENDFORM.'],
            segments: [
              { include: MAIN, first_line: 4, last_line: 6, unit_line: 1 },
            ],
          },
        ],
      },
    ]);
    assert.deepEqual(pick(rows('data'), 'unit', 'line', 'table'), [
      { unit: 'form B', line: 5, table: 'ZT_X' },
    ]);
  });

  inBoth('native SQL is a gap, its words no facts', async (set) => {
    const { rows, gaps } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        'EXEC SQL.',
        '  SELECT x INTO :a FROM zt_n WHERE y = 1',
        'ENDEXEC.',
        'SELECT * FROM zt_o.',
      ),
    );
    assert.deepEqual(pick(rows('data'), 'line', 'access', 'table'), [
      { line: 2, access: 'native SQL', table: null },
      { line: 5, access: 'read', table: 'ZT_O' },
    ]);
    assert.deepEqual(
      gaps.map((gap) => gap.code),
      ['native_sql'],
    );
  });
});

describe('code-facts.js: the messages and the checks', () => {
  inBoth(
    'each form of MESSAGE, the class of the report where none is named',
    async (set) => {
      const { rows, gaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main MESSAGE-ID zc LINE-SIZE 100.',
          'MESSAGE e714(fe) WITH p_a.',
          'MESSAGE w012.',
          "MESSAGE ID 'KX' TYPE 'E' NUMBER '809'.",
          "MESSAGE ID 'KX' TYPE 'S' NUMBER 009 INTO lv_d.",
          'MESSAGE ID sy-msgid TYPE sy-msgty NUMBER sy-msgno WITH sy-msgv1.',
          "MESSAGE ID 'FR' TYPE lv_t NUMBER 595.",
          "MESSAGE 'Done' TYPE 'S'.",
          "MESSAGE lo_error TYPE 'E'.",
          'RAISE EXCEPTION TYPE zcx MESSAGE e002(zd).',
          'MESSAGE: i001(za), i002(za).',
          "MESSAGE |{ type }| TYPE 'I'.",
        ),
      );
      assert.deepEqual(
        pick(
          rows('messages'),
          'line',
          'class',
          'type',
          'number',
          'class_from',
          'free_text',
          'dynamic',
        ),
        [
          { line: 2, class: 'FE', type: 'E', number: '714' },
          {
            line: 3,
            class: 'ZC',
            type: 'W',
            number: '012',
            class_from: 'MESSAGE-ID of the program',
          },
          { line: 4, class: 'KX', type: 'E', number: '809' },
          { line: 5, class: 'KX', type: 'S', number: '009' },
          { line: 6, class: null, type: null, number: null, dynamic: true },
          { line: 7, class: 'FR', type: null, number: '595', dynamic: true },
          {
            line: 8,
            class: null,
            type: 'S',
            number: null,
            free_text: "'Done'",
          },
          {
            line: 9,
            class: null,
            type: 'E',
            number: null,
            free_text: 'lo_error',
            dynamic: true,
          },
          { line: 10, class: 'ZD', type: 'E', number: '002' },
          { line: 11, class: 'ZA', type: 'I', number: '001' },
          { line: 11, class: 'ZA', type: 'I', number: '002' },
          {
            line: 12,
            class: null,
            type: 'I',
            number: null,
            free_text: '|{ type }|',
          },
        ],
      );
      assert.deepEqual(gaps, []);
    },
  );

  inBoth(
    'AUTHORITY-CHECK with every ID and FIELD pair and DUMMY',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          "AUTHORITY-CHECK OBJECT 'F_T011' ID 'VERSN' FIELD p_v",
          "  ID 'ACTVT' FIELD '03' ID 'BRGRU' DUMMY.",
          "AUTHORITY-CHECK OBJECT lv_o FOR USER lv_u ID 'ACTVT' FIELD id.",
        ),
      );
      assert.deepEqual(
        pick(
          rows('authorizations'),
          'line',
          'authorization_object',
          'for_user',
          'fields',
          'dynamic',
        ),
        [
          {
            line: 2,
            authorization_object: 'F_T011',
            fields: [
              { id: 'VERSN', field: 'p_v' },
              { id: 'ACTVT', field: "'03'" },
              { id: 'BRGRU', dummy: true },
            ],
          },
          {
            line: 4,
            authorization_object: null,
            for_user: 'lv_u',
            fields: [{ id: 'ACTVT', field: 'id' }],
            dynamic: true,
          },
        ],
      );
    },
  );

  inBoth('every IF, ELSEIF, CASE and CHECK', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        'IF a = b.',
        'ELSEIF a = c.',
        'ENDIF.',
        'CASE a.',
        'ENDCASE.',
        'CHECK: a = 1,',
        '       b = 2.',
      ),
    );
    assert.deepEqual(pick(rows('conditions'), 'line', 'kind', 'code'), [
      { line: 2, kind: 'IF', code: 'IF a = b' },
      { line: 3, kind: 'ELSEIF', code: 'ELSEIF a = c' },
      { line: 5, kind: 'CASE', code: 'CASE a' },
      { line: 7, kind: 'CHECK', code: 'CHECK a = 1' },
      { line: 8, kind: 'CHECK', code: 'CHECK b = 2' },
    ]);
  });
});

describe('code-facts.js: the calls outside, the outputs, the screens', () => {
  inBoth('RFC, update task, SUBMIT and transactions', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        "CALL FUNCTION 'Z_A' DESTINATION 'PRD' EXPORTING x = 1.",
        "CALL FUNCTION 'Z_B' STARTING NEW TASK 't' DESTINATION lv_d.",
        "CALL FUNCTION 'Z_C' IN UPDATE TASK.",
        "CALL FUNCTION 'Z_D' EXPORTING destination = x.",
        'SUBMIT zrep WITH p = 1 AND RETURN.',
        'SUBMIT (lv_rep).',
        "CALL TRANSACTION 'FB03' AND SKIP FIRST SCREEN.",
        'LEAVE TO TRANSACTION lv_tcode.',
      ),
    );
    assert.deepEqual(
      pick(
        rows('external_calls'),
        'line',
        'kind',
        'target',
        'destination',
        'destination_from',
        'dynamic',
      ),
      [
        { line: 2, kind: 'RFC', target: 'Z_A', destination: 'PRD' },
        {
          line: 3,
          kind: 'asynchronous RFC',
          target: 'Z_B',
          destination: null,
          destination_from: 'lv_d',
          dynamic: true,
        },
        { line: 4, kind: 'update task', target: 'Z_C' },
        { line: 6, kind: 'submit', target: 'ZREP' },
        { line: 7, kind: 'submit', target: null, dynamic: true },
        { line: 8, kind: 'transaction', target: 'FB03' },
        { line: 9, kind: 'transaction', target: null, dynamic: true },
      ],
    );
  });

  const ENHANCED = [
    'kind',
    'badi',
    'interface',
    'handle',
    'method',
    'number',
    'filters',
    'filter_table',
    'context',
    'badi_from',
    'dynamic',
  ];

  inBoth(
    'the calls into enhancements, each BAdI by the declaration of its handle',
    async (set) => {
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'declarations',
              part: 'ZCF_MAIN',
              text: ['DATA gr_tax TYPE REF TO zbadi_tax.'],
            },
            {
              level: 'form',
              part: 'A',
              text: [
                'FORM a USING pr_price TYPE REF TO zbadi_price.',
                'DATA: lv_a TYPE i, lr_ship TYPE REF TO zbadi_ship.',
                'GET BADI: gr_tax,',
                '  lr_ship',
                '    FILTERS country = lv_c',
                '            plant = ls-plant',
                '    CONTEXT me.',
                'GET BADI pr_price FILTER-TABLE lt_f.',
                'CALL BADI gr_tax->rate',
                '  EXPORTING x = 1.',
                'CALL BADI lr_ship->(lv_method) PARAMETER-TABLE lt_p.',
                "CALL CUSTOMER-FUNCTION '003' EXPORTING x = lo->m( 1 ).",
                "x = 'GET BADI gr_tax'. \" CALL BADI gr_tax->rate.",
                'ENDFORM.',
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(pick(rows('enhancement_calls'), 'line', ...ENHANCED), [
        { line: 3, kind: 'get badi', badi: 'ZBADI_TAX', handle: 'GR_TAX' },
        {
          line: 4,
          kind: 'get badi',
          badi: 'ZBADI_SHIP',
          handle: 'LR_SHIP',
          filters: [
            { filter: 'COUNTRY', value: 'lv_c' },
            { filter: 'PLANT', value: 'ls-plant' },
          ],
          context: 'me',
        },
        {
          line: 8,
          kind: 'get badi',
          badi: 'ZBADI_PRICE',
          handle: 'PR_PRICE',
          filter_table: 'lt_f',
        },
        {
          line: 9,
          kind: 'call badi',
          badi: 'ZBADI_TAX',
          handle: 'GR_TAX',
          method: 'RATE',
        },
        {
          line: 11,
          kind: 'call badi',
          badi: 'ZBADI_SHIP',
          handle: 'LR_SHIP',
          method: null,
          dynamic: true,
        },
        { line: 12, kind: 'customer function', number: '003' },
      ]);
      assert.deepEqual(gaps, []);
    },
  );

  inBoth(
    'a BAdI the code does not name is null and a gap, one in a variable is dynamic',
    async (set) => {
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'declarations',
              part: 'ZCF_MAIN',
              text: [
                'DATA gr_tax TYPE REF TO zbadi_tax.',
                'DATA gr_any TYPE REF TO cl_badi_base.',
                'DATA: BEGIN OF gs, gr_in TYPE REF TO zbadi_in, END OF gs.',
                'DATA gr_two TYPE REF TO zbadi_one.',
                'DATA gr_two TYPE REF TO zbadi_two.',
                'DATA gr_after TYPE REF TO zbadi_after.',
              ],
            },
            {
              level: 'form',
              part: 'A',
              text: [
                'FORM a.',
                'DATA gr_tax TYPE ty_tax.',
                'GET BADI gr_tax.',
                'GET BADI gr_none.',
                'GET BADI gr_in.',
                'GET BADI gs-gr_in.',
                "GET BADI gr_any TYPE ('ZBADI_LIT').",
                'GET BADI gr_any TYPE (lv_badi) FILTERS f = 1.',
                'CALL BADI gr_any->run.',
                'GET BADI gr_two.',
                'GET BADI gr_after.',
                'ENDFORM.',
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(rows('enhancement_calls'), 'line', 'badi', 'handle', 'dynamic'),
        [
          { line: 3, badi: null, handle: 'GR_TAX' },
          { line: 4, badi: null, handle: 'GR_NONE' },
          { line: 5, badi: null, handle: 'GR_IN' },
          { line: 6, badi: 'ZBADI_IN', handle: 'GS-GR_IN' },
          { line: 7, badi: 'ZBADI_LIT', handle: 'GR_ANY' },
          { line: 8, badi: null, handle: 'GR_ANY', dynamic: true },
          { line: 9, badi: null, handle: 'GR_ANY' },
          { line: 10, badi: null, handle: 'GR_TWO' },
          { line: 11, badi: 'ZBADI_AFTER', handle: 'GR_AFTER' },
        ],
      );
      assert.deepEqual(
        gaps.map((gap) => [gap.code, gap.line]),
        [3, 4, 5, 9, 10].map((line) => ['badi_unknown', line]),
      );
    },
  );

  inBoth(
    'a classic BAdI by its EXIT_NAME, and the methods called through its instance',
    async (set) => {
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'declarations',
              part: 'ZCF_MAIN',
              text: [
                'DATA: go_exit TYPE REF TO if_ex_zold, go_x TYPE REF TO zcl.',
              ],
            },
            {
              level: 'form',
              part: 'A',
              text: [
                'FORM a.',
                'DATA: lo_a TYPE REF TO if_ex_za, lo_b TYPE REF TO if_ex_zb.',
                'CALL METHOD cl_exithandler=>get_instance',
                "  EXPORTING exit_name = 'ZOLD' null_instance_accepted = 'X'",
                '  CHANGING instance = go_exit.',
                'cl_exithandler=>get_instance( EXPORTING exit_name = lv_exit',
                '  CHANGING instance = lo_a ).',
                'cl_exithandler=>get_instance( CHANGING instance = lo_b ).',
                'go_x->run( ).',
                'ENDFORM.',
              ],
            },
            {
              level: 'form',
              part: 'B',
              text: [
                'FORM b.',
                'CALL METHOD go_exit->change EXPORTING a = 1.',
                'IF go_exit->check( ) = abap_true.',
                'ENDIF.',
                'lo_a->run( ).',
                'ENDFORM.',
              ],
              segments: [
                { include: INC, first_line: 1, last_line: 6, unit_line: 1 },
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(rows('enhancement_calls'), 'include', 'line', ...ENHANCED),
        [
          {
            include: 'ZCF_MAIN',
            line: 3,
            kind: 'classic badi',
            badi: 'ZOLD',
            interface: 'IF_EX_ZOLD',
            handle: 'GO_EXIT',
          },
          {
            include: 'ZCF_MAIN',
            line: 6,
            kind: 'classic badi',
            badi: null,
            interface: 'IF_EX_ZA',
            handle: 'LO_A',
            badi_from: 'lv_exit',
            dynamic: true,
          },
          {
            include: 'ZCF_MAIN',
            line: 8,
            kind: 'classic badi',
            badi: null,
            interface: 'IF_EX_ZB',
            handle: 'LO_B',
          },
          {
            include: 'ZCF_INC',
            line: 2,
            kind: 'classic badi call',
            badi: 'ZOLD',
            interface: 'IF_EX_ZOLD',
            handle: 'GO_EXIT',
            method: 'CHANGE',
          },
          {
            include: 'ZCF_INC',
            line: 3,
            kind: 'classic badi call',
            badi: 'ZOLD',
            interface: 'IF_EX_ZOLD',
            handle: 'GO_EXIT',
            method: 'CHECK',
          },
        ],
      );
      assert.deepEqual(
        gaps.map((gap) => [gap.code, gap.line]),
        [['badi_unknown', 8]],
      );
    },
  );

  inBoth(
    'a handle in a method is its own variable, its parameter, an attribute of its class or the program’s',
    async (set) => {
      const { rows } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'declarations',
              part: 'ZCF_MAIN',
              text: [
                'DATA go_h TYPE REF TO zbadi_global.',
                'CLASS lcl_up DEFINITION.',
                'PROTECTED SECTION.',
                'DATA mo_up TYPE REF TO zbadi_up.',
                'ENDCLASS.',
                'CLASS lcl DEFINITION INHERITING FROM lcl_up.',
                'PUBLIC SECTION.',
                'METHODS run IMPORTING io_p TYPE REF TO zbadi_p.',
                'CLASS-DATA go_s TYPE REF TO zbadi_static.',
                'DATA mo TYPE REF TO zbadi_own.',
                'ENDCLASS.',
                'CLASS lcl_far DEFINITION INHERITING FROM cl_elsewhere.',
                'ENDCLASS.',
              ],
            },
            {
              level: 'method',
              part: 'LCL=>RUN',
              text: [
                'METHOD run.',
                'GET BADI io_p.',
                'GET BADI me->mo.',
                'GET BADI mo_up.',
                'GET BADI lcl=>go_s.',
                'GET BADI go_h.',
                'CALL BADI me->mo->go.',
                'ENDMETHOD.',
              ],
              segments: [
                { include: INC, first_line: 1, last_line: 8, unit_line: 1 },
              ],
            },
            {
              level: 'method',
              part: 'LCL_FAR=>RUN',
              text: ['METHOD run.', 'GET BADI go_h.', 'ENDMETHOD.'],
              segments: [
                { include: INC, first_line: 11, last_line: 13, unit_line: 1 },
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(rows('enhancement_calls'), 'line', 'badi', 'handle', 'method'),
        [
          { line: 2, badi: 'ZBADI_P', handle: 'IO_P' },
          { line: 3, badi: 'ZBADI_OWN', handle: 'ME->MO' },
          { line: 4, badi: 'ZBADI_UP', handle: 'MO_UP' },
          { line: 5, badi: 'ZBADI_STATIC', handle: 'LCL=>GO_S' },
          { line: 6, badi: 'ZBADI_GLOBAL', handle: 'GO_H' },
          { line: 7, badi: 'ZBADI_OWN', handle: 'ME->MO', method: 'GO' },
          // What its superclass outside the corpus declares is not known.
          { line: 12, badi: null, handle: 'GO_H' },
        ],
      );
    },
  );

  inBoth(
    'every call of a function module, its destination and its mode',
    async (set) => {
      const { rows } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'form',
              part: 'A',
              text: [
                'FORM a.',
                "CALL FUNCTION 'Z_A' EXPORTING destination = x mode = 'IN UPDATE TASK'.",
                "call function 'z_b' IN UPDATE TASK TABLES t = lt.",
                "CALL FUNCTION 'Z_C' DESTINATION 'PRD'.",
                "CALL FUNCTION 'Z_D' STARTING NEW TASK 't' DESTINATION IN GROUP lv_g.",
                "CALL FUNCTION 'Z_E' IN BACKGROUND TASK DESTINATION lv_d.",
                'CALL FUNCTION lv_name.',
                "x = `CALL FUNCTION 'Z_F'`. \" CALL FUNCTION 'Z_G'.",
                'ENDFORM.',
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(
          rows('function_calls'),
          'unit',
          'line',
          'name',
          'destination',
          'destination_from',
          'mode',
          'dynamic',
        ),
        [
          { line: 2, name: 'Z_A' },
          { line: 3, name: 'Z_B', mode: 'in update task' },
          { line: 4, name: 'Z_C', destination: 'PRD' },
          {
            line: 5,
            name: 'Z_D',
            destination: null,
            destination_from: 'IN GROUP lv_g',
            mode: 'starting new task',
            dynamic: true,
          },
          {
            line: 6,
            name: 'Z_E',
            destination: null,
            destination_from: 'lv_d',
            mode: 'in background',
            dynamic: true,
          },
          { line: 7, name: null, dynamic: true },
        ].map((each) => ({ unit: 'form A', ...each })),
      );
      assert.deepEqual(rows('function_calls')[2], {
        object: 'PROG ZCF_MAIN',
        unit: 'form A',
        include: 'ZCF_MAIN',
        line: 4,
        code: "CALL FUNCTION 'Z_C' DESTINATION 'PRD'",
        name: 'Z_C',
        destination: 'PRD',
      });
      assert.deepEqual(pick(rows('external_calls'), 'line', 'kind', 'target'), [
        { line: 3, kind: 'update task', target: 'Z_B' },
        { line: 4, kind: 'RFC', target: 'Z_C' },
        { line: 5, kind: 'asynchronous RFC', target: 'Z_D' },
        { line: 6, kind: 'background RFC', target: 'Z_E' },
      ]);
    },
  );

  inBoth('a file opened to be read is an input, no output', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'REPORT zcf_main.',
        'OPEN DATASET lv_in FOR INPUT IN TEXT MODE ENCODING DEFAULT.',
        'OPEN DATASET lv_out FOR OUTPUT IN BINARY MODE.',
        'OPEN DATASET lv_more FOR APPENDING IN BINARY MODE.',
        'OPEN DATASET lv_both FOR UPDATE IN BINARY MODE.',
      ),
    );
    assert.deepEqual(pick(rows('inputs'), 'line', 'kind', 'name'), [
      { line: 2, kind: 'file', name: 'lv_in' },
    ]);
    assert.deepEqual(
      rows('outputs').map((row) => row.target),
      ['lv_out', 'lv_more', 'lv_both'],
    );
  });

  inBoth(
    'a parameter of a method a unit declares names that unit, and the method in of',
    async (set) => {
      const include = '/sap/bc/adt/oo/classes/zcl_cf/source/main';
      const { rows } = await factsOf(set, [
        {
          type: 'CLAS/OC',
          name: 'ZCL_CF',
          units: [
            {
              level: 'declarations',
              part: 'ZCL_CF',
              text: [
                'CLASS zcl_cf DEFINITION PUBLIC.',
                '  PUBLIC SECTION.',
                '    METHODS run IMPORTING iv_a TYPE i.',
                'ENDCLASS.',
              ],
              segments: [
                { include, first_line: 1, last_line: 4, unit_line: 1 },
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(pick(rows('inputs'), 'unit', 'line', 'of', 'name'), [
        { unit: 'declarations ZCL_CF', line: 3, of: 'RUN', name: 'IV_A' },
      ]);
    },
  );

  inBoth(
    'lists, ALV, files, forms, mail and IDocs; a list is one row of its unit',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          "WRITE: / 'a',",
          '  b.',
          'WRITE x TO y.',
          'ULINE.',
          "CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' TABLES t_outtab = lt.",
          "CALL FUNCTION 'REUSE_ALV_FIELDCATALOG_MERGE'.",
          'OPEN DATASET lv_f FOR OUTPUT IN TEXT MODE ENCODING DEFAULT.',
          'cl_salv_table=>factory( IMPORTING r_salv_table = lo ).',
          'CREATE OBJECT go_grid TYPE cl_gui_alv_grid EXPORTING i_parent = x.',
          "CALL FUNCTION 'OPEN_FORM'.",
          'lo_mail = cl_bcs=>create_persistent( ).',
          "CALL FUNCTION 'MASTER_IDOC_DISTRIBUTE' IN UPDATE TASK.",
          'DATA lo TYPE REF TO cl_salv_table.',
        ),
      );
      assert.deepEqual(
        pick(rows('outputs'), 'line', 'kind', 'target', 'lines'),
        [
          { line: 2, kind: 'list', target: null, lines: [2, 3, 5] },
          { line: 6, kind: 'alv', target: 'REUSE_ALV_GRID_DISPLAY' },
          { line: 8, kind: 'file', target: 'lv_f' },
          { line: 9, kind: 'alv', target: 'CL_SALV_TABLE=>FACTORY' },
          { line: 10, kind: 'alv', target: 'CL_GUI_ALV_GRID' },
          { line: 11, kind: 'form', target: 'OPEN_FORM' },
          { line: 12, kind: 'mail', target: 'CL_BCS=>CREATE_PERSISTENT' },
          { line: 13, kind: 'idoc', target: 'MASTER_IDOC_DISTRIBUTE' },
        ],
      );
    },
  );

  inBoth('the screens called and the dialog modules', async (set) => {
    const { rows } = await factsOf(
      set,
      program(
        'PROGRAM zcf_main.',
        'CALL SCREEN 100 STARTING AT 1 1.',
        'CALL SCREEN lv_s.',
        'CALL SELECTION-SCREEN 2000.',
        'MODULE status OUTPUT.',
        'ENDMODULE.',
        'MODULE command INPUT.',
        'ENDMODULE.',
      ),
    );
    assert.deepEqual(pick(rows('screens'), 'line', 'kind', 'name', 'dynamic'), [
      { line: 2, kind: 'call screen', name: '0100' },
      { line: 3, kind: 'call screen', name: null, dynamic: true },
      { line: 4, kind: 'call selection screen', name: '2000' },
      { line: 5, kind: 'PBO module', name: 'STATUS' },
      { line: 7, kind: 'PAI module', name: 'COMMAND' },
    ]);
  });
});

describe('code-facts.js: the flow', () => {
  inBoth(
    'the events in the order a report runs through them, with what each calls',
    async (set) => {
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'START-OF-SELECTION.',
          '  PERFORM read USING p_a.',
          "  CALL FUNCTION 'Z_A'.",
          '  GET TIME.',
          '  PERFORM (lv_form) IN PROGRAM zother.',
          'GET ska1.',
          '  zcl_x=>run( ).',
          'GET ska1 LATE.',
          'TOP-OF-PAGE.',
          'AT SELECTION-SCREEN ON p_a.',
          'INITIALIZATION.',
          '  LOOP AT lt INTO wa.',
          '    AT NEW bukrs.',
          '      PERFORM new.',
          '    ENDAT.',
          '  ENDLOOP.',
          'FORM read USING p.',
          '  PERFORM deep.',
          'ENDFORM.',
        ),
      );
      assert.deepEqual(pick(rows('flow'), 'line', 'event', 'calls'), [
        {
          line: 12,
          event: 'INITIALIZATION',
          calls: [{ call: 'form', name: 'NEW', line: 15 }],
        },
        { line: 11, event: 'AT SELECTION-SCREEN ON P_A', calls: [] },
        {
          line: 2,
          event: 'START-OF-SELECTION',
          calls: [
            { call: 'form', name: 'READ', line: 3 },
            { call: 'function', name: 'Z_A', line: 4 },
            {
              call: 'form',
              name: null,
              program: 'ZOTHER',
              dynamic: true,
              line: 6,
            },
          ],
        },
        { line: 7, event: 'GET SKA1', calls: [] },
        { line: 9, event: 'GET SKA1 LATE', calls: [] },
        { line: 10, event: 'TOP-OF-PAGE', calls: [] },
      ]);
    },
  );
});

describe('code-facts.js: macros and places', () => {
  inBoth(
    'a fact in a macro is one row with the macro, its calls listed',
    async (set) => {
      const { rows, table } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'DEFINE add_msg.',
          '  MESSAGE e098(fr) WITH &1.',
          '  MESSAGE e&2(fr).',
          '  PARAMETERS p_&1 TYPE i.',
          'END-OF-DEFINITION.',
          'START-OF-SELECTION.',
          '  add_msg a 001.',
          '  add_msg: b 002,',
          '           c 003.',
          '  MESSAGE e001(zz).',
        ),
      );
      assert.deepEqual(
        pick(rows('messages'), 'line', 'class', 'number', 'macro'),
        [
          { line: 3, class: 'FR', number: '098', macro: 'ADD_MSG' },
          { line: 4, class: null, number: null, macro: 'ADD_MSG' },
          { line: 11, class: 'ZZ', number: '001' },
        ],
      );
      assert.deepEqual(
        pick(rows('inputs'), 'line', 'name', 'dynamic', 'macro'),
        [{ line: 5, name: null, dynamic: true, macro: 'ADD_MSG' }],
      );
      const at = { unit: 'declarations ZCF_MAIN', include: 'ZCF_MAIN' };
      assert.deepEqual(table('messages').macros, [
        {
          object: 'PROG ZCF_MAIN',
          macro: 'ADD_MSG',
          include: 'ZCF_MAIN',
          line: 2,
          called_at: [
            { ...at, line: 8 },
            { ...at, line: 9 },
            { ...at, line: 10 },
          ],
        },
      ]);
      assert.deepEqual(
        pick(callsOf(rows('flow')[0]), 'call', 'line'),
        [8, 9, 10].map((line) => ({ call: 'macro', line })),
      );
    },
  );

  inBoth(
    'a line of a unit is named by its include, and code read twice gives one row',
    async (set) => {
      const included = ['PARAMETERS p_i TYPE i.', 'CHECK a = b.'];
      const { rows } = await factsOf(set, [
        {
          type: 'PROG/P',
          name: 'ZCF_MAIN',
          units: [
            {
              level: 'declarations',
              part: 'ZCF_INC',
              text: included,
              segments: [
                { include: INC, first_line: 1, last_line: 2, unit_line: 1 },
              ],
            },
            {
              level: 'event',
              part: 'START-OF-SELECTION',
              text: [
                'START-OF-SELECTION.',
                '  INCLUDE zcf_inc.',
                ...included,
                '  CHECK c = d.',
              ],
              segments: [
                { include: MAIN, first_line: 10, last_line: 11, unit_line: 1 },
                { include: INC, first_line: 1, last_line: 2, unit_line: 3 },
                { include: MAIN, first_line: 12, last_line: 12, unit_line: 5 },
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(
        pick(rows('conditions'), 'unit', 'include', 'line', 'code'),
        [
          {
            unit: 'declarations ZCF_INC',
            include: 'ZCF_INC',
            line: 2,
            code: 'CHECK a = b',
          },
          {
            unit: 'event START-OF-SELECTION',
            include: 'ZCF_MAIN',
            line: 12,
            code: 'CHECK c = d',
          },
        ],
      );
      assert.equal(rows('inputs').length, 1);
    },
  );
});

describe('code-facts.js: what is missing, and the answer', () => {
  /** A report as the corpus script keeps it: its event and its form, not the code outside them. */
  const REPORT: readonly Entry[] = [
    {
      type: 'PROG/P',
      name: 'ZCF_MAIN',
      elements: [{ type: 'PROG/I', name: 'ZCF_SEL', scope: [] }],
      units: [
        {
          level: 'event',
          part: 'START-OF-SELECTION',
          text: ['START-OF-SELECTION.', '  MESSAGE e001.'],
          segments: [
            { include: MAIN, first_line: 20, last_line: 21, unit_line: 1 },
          ],
        },
        {
          level: 'form',
          part: 'A',
          text: ['FORM a.', 'ENDFORM.'],
          segments: [
            { include: MAIN, first_line: 25, last_line: 26, unit_line: 1 },
          ],
        },
      ],
    },
    {
      type: 'FUGR/F',
      name: 'ZOUT',
      units: [],
      elements: [{ type: 'FUGR/I', name: 'LZOUTTOP', scope: [] }],
      index: { boundary: true, in_development: false },
    },
  ];

  inBoth(
    'the code the corpus does not hold is a gap with its lines',
    async (set) => {
      const own = {
        object_type: 'PROG/P',
        object_name: 'ZLOST',
        code: 'read_failed',
        message: 'no authorization',
      };
      const { gaps, rows, answer } = await factsOf(set, REPORT, [own]);
      assert.deepEqual(gaps[0], own);
      assert.deepEqual(
        gaps.slice(1).map((gap) => gap.code),
        ['message_class_unknown', 'code_outside_units'],
      );
      assert.deepEqual(gaps[2]?.lines_not_held, [
        { include: 'ZCF_MAIN', lines: ['1-19', '22-24'] },
      ]);
      assert.deepEqual(gaps[2]?.includes_without_a_unit, ['ZCF_SEL']);
      assert.deepEqual(
        pick(rows('messages'), 'class', 'number', 'class_from'),
        [{ class: null, number: '001', class_from: null }],
      );
      assert.equal(answer.gaps, 3);
      assert.ok(
        String(answer.evidence).startsWith('Partial: '),
        String(answer.evidence),
      );
    },
  );

  inBoth(
    'a declaration of the outline whose line a unit holds gives no row of its own',
    async (set) => {
      const { rows, gaps } = await factsOf(set, [
        {
          type: 'CLAS/OC',
          name: 'ZCL_HELD',
          declarations: [
            { include: MAIN, first_line: 3, text: 'METHODS a IMPORTING iv.' },
          ],
          units: [
            {
              level: 'declarations',
              part: 'ZCL_HELD',
              text: [
                'CLASS zcl_held DEFINITION.',
                '  PUBLIC SECTION.',
                '    METHODS a',
                '      IMPORTING iv TYPE i.',
                'ENDCLASS.',
              ],
            },
          ],
        },
      ]);
      assert.deepEqual(pick(rows('inputs'), 'name', 'visibility'), [
        { name: 'IV', visibility: 'public' },
      ]);
      assert.deepEqual(gaps, []);
    },
  );

  inBoth(
    'the lines of a source say what is missing after its last unit; an empty include and a module’s are no gap',
    async (set) => {
      const [report] = REPORT;
      assert.ok(report !== undefined);
      const { gaps } = await factsOf(set, [
        {
          ...report,
          elements: ['ZCF_EMPTY', 'LZCFU01', 'ZCF_SEL'].map((name) => ({
            type: 'PROG/I',
            name,
            scope: [],
          })),
          more: {
            sources: [
              { name: 'ZCF_MAIN', lines: 30 },
              { name: 'ZCF_EMPTY', lines: 0 },
            ],
            module_includes: ['LZCFU01'],
          },
        },
      ]);
      const gap = gaps.find((each) => each.code === 'code_outside_units');
      assert.deepEqual(gap?.lines_not_held, [
        { include: 'ZCF_MAIN', lines: ['1-19', '22-24', '27-30'] },
      ]);
      assert.deepEqual(gap?.includes_without_a_unit, ['ZCF_SEL']);
    },
  );

  inBoth(
    'answers URIs and counts, one resource a table, and calls SAP for nothing',
    async (set) => {
      const { answer, overview, server } = await factsOf(set, REPORT);
      assert.deepEqual(
        [...new Set(server.calls.map((call) => call.name))].sort(),
        ['ReadResource', 'WriteResource'],
      );
      const listed = (answer.resources as readonly Row[]).map(
        (each) => each.uri,
      );
      const tables = overview.tables as readonly Row[];
      assert.deepEqual(
        tables.map((each) => [each.table, each.rows]),
        [
          ['messages', 1],
          ['flow', 1],
        ],
      );
      assert.deepEqual(listed, [
        answer.overview_uri,
        ...tables.map((each) => each.uri),
        answer.gaps_uri,
        answer.facts_uri,
      ]);
      assert.equal(
        String(answer.stored_in),
        `Stored in ${listed.length} resources of this session; read ${String(answer.overview_uri)} first.`,
      );
      assert.equal(JSON.stringify(answer).includes('MESSAGE e001'), false);
    },
  );

  it('both families answer the same tables', async () => {
    const [core, compact] = await Promise.all(
      SETS.map((set) => factsOf(set, REPORT)),
    );
    assert.ok(core !== undefined && compact !== undefined);
    assert.deepEqual(compact.answer, core.answer);
    assert.deepEqual(
      [...compact.server.resources.values()].map((each) => each.text),
      [...core.server.resources.values()].map((each) => each.text),
    );
  });
});

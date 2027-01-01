/**
 * `analysis/code-facts.js`, in both families: what it reads from SAP beside
 * the corpus — the texts of selection fields and text symbols, the texts of
 * the messages, the fields of the tables the code names — once each, only
 * what the rows need, and a gap with SAP's words where it was not answered.
 *
 * Runs in the unit suite: the script in a real QuickJS, SAP a fake in this
 * process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  type Answer,
  PartsConnection,
  type Traced,
} from '../../../src/__tests__/helpers/sourcePartsWorld';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { FixtureServer, handled } from './fixtures/analysisCorpus';
import {
  type Entry,
  factsOf,
  failureText,
  inBoth,
  pick,
  program,
  type Row,
  SETS,
} from './fixtures/factsCorpus';
import { legacyRead } from './fixtures/legacyRead';

const sapRefusal = (message: string): McpResult => ({
  isError: true,
  content: [{ type: 'text', text: failureText(message) }],
});

const ok = (data: JsonValue): McpResult => ({
  isError: false,
  content: [{ type: 'text', text: JSON.stringify(data) }],
});

interface World {
  /** By `program ZCF_MAIN`: its text elements. */
  readonly texts?: { readonly [object: string]: JsonObject };
  /** By class: its messages, number and text as the XML has it; read by the served tool. */
  readonly messages?: {
    readonly [name: string]: readonly (readonly [string, string])[];
  };
  /** By table: its fields. */
  readonly fields?: { readonly [name: string]: readonly JsonObject[] };
  /** By table: its ADT type where it is not a table of the database (TABL/DT). */
  readonly types?: { readonly [name: string]: string };
  /** The source of each include, by name. */
  readonly includes?: { readonly [name: string]: readonly string[] };
}

const TEXT_OBJECTS: { readonly [type: string]: readonly [string, string] } = {
  PROGRAM_TEXT_ELEMENTS: ['program', 'program_name'],
  FUNCTION_GROUP_TEXT_ELEMENTS: ['function_group', 'function_group_name'],
  CLASS_TEXT_ELEMENTS: ['class', 'class_name'],
};

const MESSAGE_CLASSES = '/sap/bc/adt/messageclass/';

/** SAP's answer to the read of a message class: its document, or 404 for one `world` has not. */
function messageClassAnswer(world: World, { method, url }: Traced): Answer {
  const path = url.split('?')[0] ?? '';
  if (method !== 'GET' || !path.startsWith(MESSAGE_CLASSES)) {
    throw new Error(`no answer for ${method} ${url}`);
  }
  const name = path.slice(MESSAGE_CLASSES.length).toUpperCase();
  const found = world.messages?.[name];
  if (found === undefined) {
    return {
      status: 404,
      headers: { 'content-type': 'application/xml' },
      data: `<exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceNotFound"/><message lang="EN">Message class ${name} does not exist</message><localizedMessage lang="EN">Message class ${name} does not exist</localizedMessage><properties/></exc:exception>`,
    };
  }
  return {
    status: 200,
    headers: { 'content-type': 'application/xml' },
    data: `<?xml version="1.0"?><mc:messageClass xmlns:mc="http://www.sap.com/adt/MessageClass" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="${name}">${found.map(([no, text]) => `<mc:messages mc:msgno="${no}" mc:msgtext="${text}" mc:documented="false"><atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="messages/${no}"/></mc:messages>`).join('')}</mc:messageClass>`,
  };
}

/** SAP with the texts and tables of `world`, each read kept in `asked`, what it has not refused. */
class SapServer extends FixtureServer {
  readonly asked: string[] = [];
  /** What the served message class read asks: SAP with the classes of `world`. */
  private readonly sap: PartsConnection;

  constructor(private readonly world: World) {
    super();
    this.sap = new PartsConnection((request) =>
      messageClassAnswer(world, request),
    );
    declareSystemKind(this.sap, 'onprem');
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    // A HandlerRead call, with each type's own name field as the fake reads it.
    const given = legacyRead(name, args).args as JsonObject;
    const compact = name === 'HandlerRead';
    const type = compact ? String(given.object_type) : name;
    const texts = TEXT_OBJECTS[type];
    if (type === 'GetTextElements' || texts !== undefined) {
      const of =
        texts === undefined
          ? `${String(given.object_kind)} ${String(given.object_name)}`
          : `${texts[0]} ${String(given[texts[1]])}`;
      this.asked.push(`texts ${of}`);
      const found = this.world.texts?.[of];
      return found === undefined
        ? sapRefusal(`${of} &quot;is&quot; not there`)
        : ok({ success: true, ...found });
    }
    if (type === 'GetMessageClass' || type === 'MESSAGE_CLASS') {
      const of = String(given.message_class_name);
      this.asked.push(`messages ${of}`);
      return handled(name, args, this.sap);
    }
    if (
      type === 'GetDdicFields' ||
      (type === 'TABLE' && given.part === 'fields')
    ) {
      const of = String(given.object_name ?? given.table_name);
      this.asked.push(`fields ${of}`);
      const found = this.world.fields?.[of];
      return found === undefined
        ? {
            isError: true,
            content: [
              {
                type: 'text',
                text: `${of} is a DDLS/STOB, not a database table, structure or database view.`,
              },
            ],
          }
        : ok({
            success: true,
            name: of,
            object_type: this.world.types?.[of] ?? 'TABL/DT',
            fields: [...found],
          });
    }
    if (type === 'GetInclude' || type === 'INCLUDE') {
      const of = String(given.include_name);
      this.asked.push(`include ${of}`);
      const source = this.world.includes?.[of];
      return source === undefined
        ? sapRefusal(`${of} does not exist`)
        : ok({ success: true, include_name: of, source: source.join('\n') });
    }
    return super.answer(name, args);
  }
}

const OF = 'program ZCF_MAIN';
const selection = (name: string, text: string, ddic = false): JsonObject => ({
  name,
  text,
  ddic_reference: ddic,
});

/** The places of a field's row as `line clause`. */
const placesOf = (row: Row | undefined): string[] =>
  ((row?.places ?? []) as readonly Row[]).map(
    ({ line, clause }) => `${String(line)} ${String(clause)}`,
  );

/** The rows of the fields, in a line each: table-field, then its places. */
const named = (rows: readonly Row[]): string[] =>
  rows.map((row) => {
    const field = row.all_fields
      ? '*'
      : row.dynamic
        ? '(dynamic)'
        : String(row.field);
    const more = [row.or, row.one_of].flatMap((each) =>
      each === undefined ? [] : [` [${(each as string[]).join()}]`],
    );
    return `${String(row.table)}-${field}${more.join('')}: ${placesOf(row).join(', ')}`;
  });

describe('code-facts.js: the texts', () => {
  inBoth(
    'a selection field has its selection text; the dictionary’s says so; none is a gap',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [],
            selections: [
              selection('P_A', 'Company code'),
              selection('S_D', 'Fiscal year', true),
              selection('P_E', '', true),
            ],
          },
        },
      });
      const { rows, sapGaps, answer } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'PARAMETERS: p_a TYPE i, p_b TYPE i, p_hid TYPE i NO-DISPLAY.',
          'SELECT-OPTIONS s_d FOR gv_year.',
          'PARAMETERS p_e TYPE bukrs.',
        ),
        [],
        server,
      );
      assert.deepEqual(pick(rows('inputs'), 'name', 'text', 'text_from'), [
        { name: 'P_A', text: 'Company code' },
        { name: 'P_B', text: null },
        { name: 'P_HID', text: null },
        { name: 'S_D', text: 'Fiscal year', text_from: 'dictionary' },
        { name: 'P_E', text: null, text_from: 'dictionary' },
      ]);
      assert.deepEqual(
        pick(sapGaps, 'code', 'target', 'name', 'message', 'named_at'),
        [
          {
            code: 'text_missing',
            target: 'text elements of PROG ZCF_MAIN',
            name: 'P_B',
            message:
              'the object has no selection text for P_B: the screen shows the name itself',
            named_at: [
              {
                object: 'PROG ZCF_MAIN',
                unit: 'declarations ZCF_MAIN',
                include: 'ZCF_MAIN',
                line: 2,
              },
            ],
          },
          {
            code: 'text_missing',
            target: 'text elements of PROG ZCF_MAIN',
            name: 'P_E',
            message:
              "SAP gives no text for P_E, whose text is the dictionary's",
            named_at: [
              {
                object: 'PROG ZCF_MAIN',
                unit: 'declarations ZCF_MAIN',
                include: 'ZCF_MAIN',
                line: 4,
              },
            ],
          },
        ],
      );
      assert.deepEqual(server.asked, [`texts ${OF}`]);
      assert.match(
        String(answer.evidence),
        /From SAP were read: 1 object's text elements\./,
      );
    },
  );

  inBoth(
    'text elements SAP refuses are one gap with SAP’s sentence, each row kept',
    async (set) => {
      const server = new SapServer({});
      const { rows, sapGaps } = await factsOf(
        set,
        program('REPORT zcf_main.', 'PARAMETERS: p_a TYPE i, p_b TYPE i.'),
        [],
        server,
      );
      assert.deepEqual(pick(rows('inputs'), 'name', 'text'), [
        { name: 'P_A', text: null },
        { name: 'P_B', text: null },
      ]);
      const [gap, ...more] = sapGaps;
      assert.deepEqual(more, []);
      assert.equal(gap?.code, 'texts_unread');
      assert.equal(
        gap?.message,
        'they are not read: program ZCF_MAIN "is" not there',
      );
      assert.deepEqual(pick(gap?.named_at as readonly Row[], 'line'), [
        { line: 2 },
        { line: 2 },
      ]);
    },
  );

  inBoth(
    'a text symbol has its text: a frame title, a comment, a list, a literal with a number',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [
              { key: '001', text: 'Selection', max_length: 20 },
              { key: 'A02', text: 'Year', max_length: 20 },
              { key: '003', text: 'Nothing found', max_length: 20 },
            ],
            selections: [],
          },
        },
      });
      const { rows, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME TITLE text-001.',
          'SELECTION-SCREEN COMMENT 1(20) TEXT-a02 FOR FIELD p_y.',
          'SELECTION-SCREEN END OF BLOCK b1.',
          "MESSAGE 'None'(003) TYPE 'S'.",
          "MESSAGE 'Kept'(004) TYPE 'S'.",
          'WRITE / text-005.',
          "MESSAGE lo->text-001 TYPE 'S'.",
        ),
        [],
        server,
      );
      assert.deepEqual(
        pick(
          rows('selection_screen'),
          'line',
          'kind',
          'name',
          'title',
          'block',
        ),
        [
          { line: 2, kind: 'block', name: 'B1', title: 'Selection' },
          { line: 3, kind: 'comment', name: 'P_Y', title: 'Year', block: 'B1' },
        ],
      );
      assert.deepEqual(pick(rows('messages'), 'text_symbols'), [
        { text_symbols: { 'TEXT-003': 'Nothing found' } },
        { text_symbols: { 'TEXT-004': 'Kept' } },
        {},
      ]);
      assert.deepEqual(pick(rows('outputs'), 'text_symbols'), [
        { text_symbols: { 'TEXT-005': null } },
      ]);
      assert.deepEqual(pick(sapGaps, 'name', 'message'), [
        { name: 'TEXT-005', message: 'the object has no text symbol 005' },
      ]);
      assert.deepEqual(server.asked, [`texts ${OF}`]);
    },
  );

  inBoth(
    'the layout of the selection screens: screens, blocks and tabs with their titles, one held in a variable read where the code gives it, and what each field stands in',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [
              { key: '051', text: 'Output', max_length: 20 },
              { key: 'S01', text: 'Choose', max_length: 20 },
            ],
            selections: [
              { name: 'P_A', text: 'A' },
              { name: 'P_B', text: 'B' },
              { name: 'P_C', text: 'C' },
            ],
          },
        },
      });
      const { rows, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'SELECTION-SCREEN BEGIN OF SCREEN 30 AS SUBSCREEN.',
          'SELECTION-SCREEN BEGIN OF BLOCK b1 WITH FRAME TITLE gv_two.',
          'PARAMETERS p_a TYPE i.',
          'SELECTION-SCREEN END OF BLOCK b1.',
          'PARAMETERS p_b TYPE i.',
          'SELECTION-SCREEN END OF SCREEN 30.',
          'SELECTION-SCREEN BEGIN OF TABBED BLOCK tabs FOR 10 LINES.',
          'SELECTION-SCREEN TAB (25) tab30 USER-COMMAND ucom30 DEFAULT SCREEN 0030.',
          'SELECTION-SCREEN END OF BLOCK tabs.',
          'SELECTION-SCREEN BEGIN OF SCREEN 2000 TITLE TEXT-s01 AS WINDOW.',
          'SELECTION-SCREEN PUSHBUTTON /1(20) gv_none USER-COMMAND go.',
          'SELECTION-SCREEN COMMENT 1(10) FOR FIELD p_b.',
          'SELECTION-SCREEN END OF SCREEN 2000.',
          'PARAMETERS p_c TYPE i.',
          'INITIALIZATION.',
          '  tab30 = TEXT-051.',
          "  gv_two = 'One'.",
          "  MOVE 'Two'(052) TO gv_two.",
          '  gv_none = lv_other.',
        ),
        [],
        server,
      );
      const screens = rows('selection_screen').map(
        ({
          object: _object,
          unit: _unit,
          include: _include,
          code: _code,
          ...own
        }) => own,
      );
      assert.deepEqual(screens, [
        { line: 2, kind: 'screen', name: '0030', shown_as: 'subscreen' },
        {
          line: 3,
          kind: 'block',
          name: 'B1',
          screen: '0030',
          title: null,
          title_from: 'GV_TWO',
          titles_given: [
            { title: 'One', include: 'ZCF_MAIN', line: 18 },
            { title: 'Two', include: 'ZCF_MAIN', line: 19 },
          ],
        },
        { line: 8, kind: 'tabbed block', name: 'TABS' },
        {
          line: 9,
          kind: 'tab',
          name: 'TAB30',
          user_command: 'UCOM30',
          opens_screen: '0030',
          block: 'TABS',
          title: 'Output',
          title_from: 'TAB30',
          titles_given: [{ title: 'Output', include: 'ZCF_MAIN', line: 17 }],
        },
        {
          line: 11,
          kind: 'screen',
          name: '2000',
          shown_as: 'window',
          title: 'Choose',
        },
        {
          line: 12,
          kind: 'button',
          name: 'GV_NONE',
          user_command: 'GO',
          screen: '2000',
          title: null,
          title_from: 'GV_NONE',
          titles_given: [],
        },
        { line: 13, kind: 'comment', name: 'P_B', screen: '2000' },
      ]);
      assert.deepEqual(pick(rows('inputs'), 'name', 'screen', 'block'), [
        { name: 'P_A', screen: '0030', block: 'B1' },
        { name: 'P_B', screen: '0030' },
        { name: 'P_C' },
      ]);
      // A symbol the texts lack keeps the text its literal has.
      assert.deepEqual(sapGaps, []);
    },
  );

  const onDatabase = (): Entry[] => [
    {
      type: 'PROG/P',
      name: 'ZCF_MAIN',
      index: { logical_database: 'ZDB', logical_database_program: 'SAPDBZDB' },
      units: [
        {
          level: 'declarations',
          part: 'ZCF_MAIN',
          text: [
            'REPORT zcf_main.',
            'begin_of_screen 1.',
            'PARAMETERS p_a TYPE i.',
            'end_of_screen 1.',
            'PARAMETERS p_b TYPE i.',
            'SELECTION-SCREEN BEGIN OF TABBED BLOCK tb FOR 9 LINES.',
            'tabstrip: 1 (25), 2 (30).',
            'SELECTION-SCREEN END OF BLOCK tb.',
            'own 1.',
          ],
        },
      ],
    },
  ];

  inBoth(
    'a macro of the logical database has the row of the statement it stands for, and the fields after it their screen',
    async (set) => {
      const server = new SapServer({
        includes: {
          DBZDBSEL: ['PARAMETERS pd TYPE i.', 'INCLUDE zmacros.'],
          ZMACROS: [
            'DEFINE begin_of_screen. SELECTION-SCREEN BEGIN OF SCREEN &1 AS SUBSCREEN.',
            'END-OF-DEFINITION.',
            'DEFINE end_of_screen. SELECTION-SCREEN END OF SCREEN &1.',
            'END-OF-DEFINITION.',
            'DEFINE tabstrip. SELECTION-SCREEN TAB &2 tab&1 USER-COMMAND u&1',
            '  DEFAULT SCREEN &1.',
            'END-OF-DEFINITION.',
          ],
        },
      });
      const { rows, text, gaps } = await factsOf(set, onDatabase(), [], server);
      const layout = pick(
        rows('selection_screen'),
        'line',
        'kind',
        'name',
        'opens_screen',
        'stands_for',
        'code',
      );
      const tab = (at: number, length: number): Row => ({
        line: 7,
        kind: 'tab',
        name: `TAB${at}`,
        opens_screen: `000${at}`,
        stands_for: `SELECTION-SCREEN TAB (${length}) tab${at} USER-COMMAND u${at} DEFAULT SCREEN ${at}`,
        code: `tabstrip ${at} (${length})`,
      });
      assert.deepEqual(layout, [
        {
          line: 2,
          kind: 'screen',
          name: '0001',
          stands_for: 'SELECTION-SCREEN BEGIN OF SCREEN 1 AS SUBSCREEN',
          code: 'begin_of_screen 1',
        },
        {
          line: 6,
          kind: 'tabbed block',
          name: 'TB',
          code: 'SELECTION-SCREEN BEGIN OF TABBED BLOCK tb FOR 9 LINES',
        },
        tab(1, 25),
        tab(2, 30),
      ]);
      assert.deepEqual(pick(rows('inputs'), 'name', 'screen'), [
        { name: 'P_A', screen: '0001' },
        { name: 'P_B' },
      ]);
      assert.deepEqual(
        server.asked.filter((each) => each.startsWith('include ')),
        ['include DBZDBSEL', 'include ZMACROS'],
      );
      assert.match(
        text('inputs'),
        /^# not followed: the logical database has a selection screen of its own, in the include DBZDBSEL: /mu,
      );
      assert.ok(!gaps.some((gap) => gap.code === 'macros_unread'));
    },
  );

  inBoth(
    'an include of the logical database SAP refuses is a gap, the rest of the screen stays',
    async (set) => {
      const { rows, gaps, answer } = await factsOf(
        set,
        onDatabase(),
        [],
        new SapServer({}),
      );
      assert.deepEqual(pick(rows('inputs'), 'name', 'screen'), [
        { name: 'P_A' },
        { name: 'P_B' },
      ]);
      const unread = gaps.filter((gap) => gap.code === 'macros_unread');
      assert.deepEqual(pick(unread, 'object', 'target'), [
        { object: 'PROG ZCF_MAIN', target: 'include DBZDBSEL' },
      ]);
      assert.match(
        String(answer.evidence),
        /1 include of a logical database was not read/u,
      );
    },
  );

  inBoth(
    'a stored table is text to read: its rows counted, the place said once, a rare column by its name, what an event calls in a line',
    async (set) => {
      const { text } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'PARAMETERS p_a TYPE i OBLIGATORY.',
          'PARAMETERS p_b TYPE i.',
          'PARAMETERS p_c TYPE i.',
          'PARAMETERS p_d TYPE i.',
          'AT SELECTION-SCREEN ON p_a.',
          '  PERFORM check.',
          '  PERFORM check.',
          "  CALL FUNCTION 'Z_ONE'.",
        ),
        [],
        new SapServer({
          texts: {
            [OF]: {
              symbols: [],
              selections: ['A', 'B', 'C', 'D'].map((name) => ({
                name: `P_${name}`,
                text: `Field ${name}`,
              })),
            },
          },
        }),
      );
      const told = (table: string) =>
        text(table)
          .split('\n')
          .filter((line) => !/^# (of |a heading )/u.test(line));
      const place = 'PROG ZCF_MAIN / declarations ZCF_MAIN, include ZCF_MAIN';
      assert.deepEqual(told('inputs'), [
        '# DEVC ZCF / facts: inputs',
        '# rows 4; parameter 4; obligatory 1',
        'line\tkind\tname\ttype\ttext\tcode',
        `# in ${place}: 4 rows`,
        '2\tparameter\tP_A\tTYPE i\tField A\tPARAMETERS p_a TYPE i OBLIGATORY\tobligatory=yes',
        '3\tparameter\tP_B\tTYPE i\tField B\tPARAMETERS p_b TYPE i',
        '4\tparameter\tP_C\tTYPE i\tField C\tPARAMETERS p_c TYPE i',
        '5\tparameter\tP_D\tTYPE i\tField D\tPARAMETERS p_d TYPE i',
      ]);
      assert.deepEqual(told('flow'), [
        '# DEVC ZCF / facts: flow',
        '# rows 1; AT SELECTION-SCREEN 1',
        'line\tcalls\tcode',
        `# in ${place}: 1 row`,
        '6\tform CHECK 7,8; function Z_ONE 9\tAT SELECTION-SCREEN ON p_a',
      ]);
    },
  );

  inBoth(
    'a table or a function module several rows name is counted once',
    async (set) => {
      const { text } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'DATA lv_name TYPE string.',
          'SELECT SINGLE * FROM t001 INTO @DATA(ls_one).',
          'SELECT SINGLE * FROM t001 INTO @DATA(ls_two).',
          'SELECT SINGLE * FROM t004 INTO @DATA(ls_three).',
          "CALL FUNCTION 'Z_ONE'.",
          "CALL FUNCTION 'Z_ONE'.",
          "CALL FUNCTION 'Z_TWO'.",
          'CALL FUNCTION lv_name.',
        ),
        [],
        new SapServer({}),
      );
      const counted = (table: string) => text(table).split('\n')[1];
      assert.equal(counted('data'), '# rows 3; read 3; different tables 2');
      assert.match(
        String(counted('function_calls')),
        /^# rows 4.*; different function modules 2$/u,
      );
    },
  );

  inBoth(
    'a component named text of a structure leaves the text symbols read',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [{ key: '001', text: 'Selection', max_length: 20 }],
            selections: [],
          },
        },
      });
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'DATA: BEGIN OF line,',
          '        text(15),',
          '        BEGIN OF inner,',
          '          text(5),',
          '        END OF inner,',
          '      END OF line.',
          'DATA BEGIN OF row.',
          'DATA text(10).',
          'DATA END OF row.',
          'SELECTION-SCREEN COMMENT 1(20) TEXT-001 FOR FIELD p_y.',
        ),
        [],
        server,
      );
      assert.deepEqual(pick(rows('selection_screen'), 'kind', 'title'), [
        { kind: 'comment', title: 'Selection' },
      ]);
    },
  );

  inBoth(
    'a variable named text makes TEXT-001 its component, not a text symbol',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [{ key: '001', text: 'Selection' }],
            selections: [],
          },
        },
      });
      const { rows } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'DATA: BEGIN OF text,',
          '        001(5),',
          '      END OF text.',
          'WRITE / text-001.',
        ),
        [],
        server,
      );
      assert.deepEqual(pick(rows('outputs'), 'text_symbols'), [{}]);
    },
  );

  inBoth(
    'the symbols of a function group and a class are read by their kind; an interface’s are a gap',
    async (set) => {
      const server = new SapServer({
        texts: {
          'function_group ZFG': { symbols: [{ key: '001', text: 'Group' }] },
          'class ZCL': { symbols: [{ key: '001', text: 'Class' }] },
        },
      });
      const of = (type: string, name: string): Entry => ({
        type,
        name,
        units: [
          {
            level: 'declarations',
            part: name,
            text: ["MESSAGE text-001 TYPE 'S'."],
          },
        ],
      });
      const { rows, sapGaps } = await factsOf(
        set,
        [of('FUGR/F', 'ZFG'), of('CLAS/OC', 'ZCL'), of('INTF/OI', 'ZIF')],
        [],
        server,
      );
      assert.deepEqual(
        rows('messages').map((row) => row.text_symbols),
        [
          { 'TEXT-001': 'Group' },
          { 'TEXT-001': 'Class' },
          { 'TEXT-001': null },
        ],
      );
      assert.deepEqual(pick(sapGaps, 'code', 'target'), [
        { code: 'texts_unread', target: 'text elements of INTF ZIF' },
      ]);
      assert.deepEqual([...server.asked].sort(), [
        'texts class ZCL',
        'texts function_group ZFG',
      ]);
    },
  );
});

/** A server whose reads of texts answer without the lists the script reads. */
class ListlessServer extends SapServer {
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const type = String((args as JsonObject).object_type ?? name);
    return [
      'GetTextElements',
      'PROGRAM_TEXT_ELEMENTS',
      'GetMessageClass',
      'MESSAGE_CLASS',
    ].includes(type)
      ? ok({ success: true })
      : super.answer(name, args);
  }
}

describe('code-facts.js: the texts of the messages', () => {
  inBoth(
    'an answer without the list of texts is not read: nothing in it is called missing',
    async (set) => {
      const { rows, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main MESSAGE-ID zc.',
          'PARAMETERS p_a TYPE i.',
          'MESSAGE e001 WITH TEXT-001.',
          'MESSAGE e002.',
        ),
        [],
        new ListlessServer({}),
      );
      assert.deepEqual(pick(rows('messages'), 'line', 'text'), [
        { line: 3, text: null },
        { line: 4, text: null },
      ]);
      assert.deepEqual(pick(sapGaps, 'code', 'target', 'message'), [
        {
          code: 'texts_unread',
          target: 'text elements of PROG ZCF_MAIN',
          message: 'they are not read: the answer holds no selections',
        },
        {
          code: 'texts_unread',
          target: 'message class ZC',
          message: 'its messages are not read: the answer holds no messages',
        },
      ]);
    },
  );

  inBoth(
    'a message has the text of its class, the program’s where it names none; a variable stays dynamic',
    async (set) => {
      const server = new SapServer({
        messages: {
          ZC: [
            ['012', 'Order &amp;1 &lt;new&gt; &#39;x&#39;'],
            ['013', 'a > b'],
          ],
          FE: [['714', 'No data']],
        },
      });
      const { rows, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main MESSAGE-ID zc.',
          'MESSAGE e714(fe) WITH p_a.',
          'MESSAGE w012.',
          'MESSAGE i013.',
          "MESSAGE ID 'FE' TYPE lv_t NUMBER 714.",
          'MESSAGE ID sy-msgid TYPE sy-msgty NUMBER sy-msgno.',
          'MESSAGE e999.',
          'MESSAGE e001(zgone).',
          'MESSAGE e002(zgone).',
        ),
        [],
        server,
      );
      assert.deepEqual(pick(rows('messages'), 'line', 'text', 'dynamic'), [
        { line: 2, text: 'No data' },
        { line: 3, text: "Order &1 <new> 'x'" },
        { line: 4, text: 'a > b' },
        { line: 5, text: 'No data', dynamic: true },
        { line: 6, dynamic: true },
        { line: 7, text: null },
        { line: 8, text: null },
        { line: 9, text: null },
      ]);
      assert.deepEqual(
        sapGaps.map((gap) => [
          gap.code,
          gap.target,
          gap.name ?? null,
          gap.message,
          (gap.named_at as readonly Row[]).length,
        ]),
        [
          [
            'text_missing',
            'message class ZC',
            '999',
            'the class has no message 999',
            1,
          ],
          [
            'texts_unread',
            'message class ZGONE',
            null,
            'its messages are not read: Message class ZGONE does not exist',
            2,
          ],
        ],
      );
      assert.deepEqual([...server.asked].sort(), [
        'messages FE',
        'messages ZC',
        'messages ZGONE',
      ]);
    },
  );

  it('the reads an envelope or a batch takes go in it, the others by themselves', async () => {
    const together = async (
      set: (typeof SETS)[number],
    ): Promise<readonly string[]> => {
      const server = new SapServer({ fields: { T1: [], T2: [] } });
      const text: string[] = ['REPORT zcf_main.', 'PARAMETERS p_a TYPE i.'];
      for (let at = 0; at < 40; at += 1) text.push(`MESSAGE e001(z${at}).`);
      text.push('SELECT a FROM t1.', 'SELECT b FROM t2.');
      await factsOf(set, program(...text), [], server);
      // A compact read is in a batch between that key's begin and end.
      const open = new Set<number>();
      return server.calls
        .filter((call) => {
          const input = call.args as JsonObject;
          if (set === 'core') return input.envelope_handle !== undefined;
          if (call.name === 'HandlerBatch') {
            if (input.action === 'begin') open.add(call.session);
            if (input.action === 'end') open.delete(call.session);
            return false;
          }
          return open.has(call.session);
        })
        .map((call) => {
          const input = call.args as JsonObject;
          return set === 'core'
            ? call.name
            : `${call.name} ${String(input.object_type)}`;
        });
    };
    const core = await together('core');
    assert.equal(core.filter((name) => name === 'GetMessageClass').length, 40);
    assert.equal(core.filter((name) => name === 'GetDdicFields').length, 2);
    assert.equal(core.includes('GetTextElements'), false);
    const compact = await together('compact');
    assert.equal(
      compact.filter((name) => name === 'HandlerRead MESSAGE_CLASS').length,
      40,
    );
    assert.equal(
      compact.filter((name) => name === 'HandlerRead TABLE').length,
      2,
    );
    assert.equal(compact.includes('HandlerRead PROGRAM_TEXT_ELEMENTS'), false);
  });

  inBoth(
    'the text elements are read in one call, the parts the rows need alone',
    async (set) => {
      const server = new SapServer({
        texts: { [OF]: { symbols: [], selections: [] } },
      });
      await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'PARAMETERS p_a TYPE i.',
          'WRITE text-001.',
        ),
        [],
        server,
      );
      const reads = server.calls.filter(
        (call) =>
          call.name === 'GetTextElements' ||
          (call.name === 'HandlerRead' &&
            String((call.args as JsonObject).object_type).endsWith(
              '_TEXT_ELEMENTS',
            )),
      );
      assert.deepEqual(
        reads.map((call) => (call.args as JsonObject).parts),
        [['symbols', 'selections']],
      );
    },
  );
});

describe('code-facts.js: the fields of the tables', () => {
  const FIELDS = {
    BKPF: [
      {
        name: 'BUKRS',
        key: true,
        data_element: 'BUKRS',
        type: 'char',
        length: 4,
        text: 'Company Code',
      },
      { name: 'BELNR', key: true, type: 'char', length: 10, text: 'Document' },
      { name: 'WAERS', type: 'cuky', length: 5 },
      { name: 'KURSF', type: 'dec', length: 9, decimals: 5 },
    ],
    BSEG: [
      { name: 'BUKRS', key: true, type: 'char', length: 4 },
      { name: 'BELNR', key: true, type: 'char', length: 10 },
      { name: 'WRBTR', type: 'curr', length: 13, decimals: 2 },
      { name: 'KOART', type: 'char', length: 1 },
    ],
  };
  const factsIn = async (set: (typeof SETS)[number], ...code: string[]) => {
    const sap = new SapServer({ fields: FIELDS });
    const facts = await factsOf(
      set,
      program('REPORT zcf_main.', ...code),
      [],
      sap,
    );
    return { ...facts, asked: sap.asked };
  };

  inBoth(
    'a field has what the dictionary says of it and every place that names it',
    async (set) => {
      const { rows, sapGaps } = await factsIn(
        set,
        'TABLES bkpf.',
        'SELECT bukrs kursf INTO (a, b) FROM bkpf',
        '  WHERE bukrs = belnr AND waers BETWEEN x AND kursf',
        "    AND ( belnr IN s_b OR NOT waers IN (lc_a, 'B') )",
        '  ORDER BY belnr DESCENDING.',
        'WRITE bkpf-kursf.',
      );
      assert.deepEqual(rows('fields')[0], {
        table: 'BKPF',
        field: 'BUKRS',
        description: 'Company Code',
        data_element: 'BUKRS',
        type: 'char',
        length: 4,
        key: true,
        places: [
          {
            object: 'PROG ZCF_MAIN',
            unit: 'declarations ZCF_MAIN',
            include: 'ZCF_MAIN',
            line: 3,
            clause: 'SELECT',
          },
          {
            object: 'PROG ZCF_MAIN',
            unit: 'declarations ZCF_MAIN',
            include: 'ZCF_MAIN',
            line: 4,
            clause: 'WHERE',
          },
        ],
      });
      assert.deepEqual(named(rows('fields')), [
        'BKPF-BUKRS: 3 SELECT, 4 WHERE',
        'BKPF-BELNR: 5 WHERE, 6 ORDER BY',
        'BKPF-WAERS: 4 WHERE, 5 WHERE',
        'BKPF-KURSF: 3 SELECT, 7 by name',
      ]);
      assert.equal(rows('fields')[3]?.decimals, 5);
      assert.equal(rows('fields')[3]?.key, false);
      assert.deepEqual(sapGaps, []);
    },
  );

  inBoth(
    'a join: an alias names its table, an unqualified field is the one’s that has it, or both',
    async (set) => {
      const { rows, sapGaps } = await factsIn(
        set,
        'SELECT h~bukrs, belnr, wrbtr AS betrag, koart, @lv_x AS waers, SUM( s~wrbtr ) AS total',
        '  FROM bkpf AS h INNER JOIN bseg AS s ON h~belnr = s~belnr',
        '  WHERE koart = @waers AND @lo->waers = wrbtr AND nofield = 1',
        '  GROUP BY koart ORDER BY betrag INTO TABLE @DATA(belnr).',
      );
      assert.deepEqual(named(rows('fields')), [
        'BKPF-BUKRS: 2 SELECT',
        'BKPF-BELNR [BSEG]: 2 SELECT',
        'BKPF-BELNR: 3 ON',
        'BSEG-BELNR [BKPF]: 2 SELECT',
        'BSEG-BELNR: 3 ON',
        'BSEG-WRBTR: 2 SELECT, 4 WHERE',
        'BSEG-KOART: 2 SELECT, 4 WHERE, 5 GROUP BY',
        'null-NOFIELD [BKPF,BSEG]: 4 WHERE',
      ]);
      assert.deepEqual(pick(sapGaps, 'code', 'target', 'name', 'message'), [
        {
          code: 'field_unknown',
          target: 'BKPF, BSEG',
          name: 'NOFIELD',
          message: 'the dictionary has no field NOFIELD in BKPF or BSEG',
        },
      ]);
    },
  );

  inBoth(
    '* and a list in a variable say so; no field of the table is listed for them',
    async (set) => {
      const { rows, asked } = await factsIn(
        set,
        'SELECT * FROM bkpf INTO TABLE lt.',
        'SELECT SINGLE * FROM bkpf WHERE (lv_cond).',
        'SELECT COUNT(*) FROM bkpf.',
        'SELECT (lt_f) FROM bseg INTO TABLE lt.',
        'SELECT FROM bkpf FIELDS * INTO TABLE @lt.',
        'SELECT h~*, s~(lt_g) FROM bkpf AS h JOIN bseg AS s ON h~bukrs = s~bukrs INTO TABLE @lt.',
      );
      assert.deepEqual(named(rows('fields')), [
        'BKPF-*: 2 SELECT, 3 SELECT, 6 SELECT, 7 SELECT',
        'BKPF-(dynamic): 3 WHERE',
        'BKPF-BUKRS: 7 ON',
        'BSEG-(dynamic): 5 SELECT, 7 SELECT',
        'BSEG-BUKRS: 7 ON',
      ]);
      assert.equal(asked.length, 2);
    },
  );

  inBoth(
    'a subquery’s field is its own table’s, else the outer one’s; UPDATE and DELETE name theirs',
    async (set) => {
      const { rows, sapGaps } = await factsIn(
        set,
        'SELECT waers FROM bkpf INTO TABLE lt WHERE EXISTS ( SELECT bukrs FROM bseg WHERE belnr = bkpf~belnr AND kursf = 1 ).',
        'UPDATE bseg SET koart = kursf wrbtr = 0 WHERE belnr = x.',
        'DELETE FROM bkpf WHERE waers = koart.',
        'SELECT kursf FROM bkpf UNION SELECT koart FROM bseg INTO TABLE @lt.',
        'SELECT a, c~b FROM @itab AS c WHERE d = 1 INTO TABLE @lt.',
      );
      assert.deepEqual(named(rows('fields')), [
        'BKPF-BELNR: 2 WHERE',
        'BKPF-WAERS: 2 SELECT, 4 WHERE',
        'BKPF-KURSF: 2 WHERE, 5 SELECT',
        'BSEG-BUKRS: 2 SELECT',
        'BSEG-BELNR: 2 WHERE, 3 WHERE',
        'BSEG-WRBTR: 3 SET',
        'BSEG-KOART: 3 SET, 5 SELECT',
      ]);
      assert.deepEqual(sapGaps, []);
    },
  );

  inBoth(
    'the queries of a UNION have each their own tables; a name none has is a gap, its row kept',
    async (set) => {
      const { rows, sapGaps } = await factsIn(
        set,
        'SELECT waers FROM bkpf UNION SELECT waers FROM bseg INTO TABLE @lt.',
      );
      assert.deepEqual(named(rows('fields')), [
        'BKPF-WAERS: 2 SELECT',
        'BSEG-WAERS: 2 SELECT',
      ]);
      assert.deepEqual(pick(sapGaps, 'code', 'target', 'name'), [
        { code: 'field_unknown', target: 'BSEG', name: 'WAERS' },
      ]);
    },
  );

  inBoth(
    'a view the read does not serve is a gap with its sentence, its fields kept; * alone reads nothing',
    async (set) => {
      const { rows, sapGaps, asked, overview } = await factsIn(
        set,
        'SELECT bukrs, waers FROM zview INTO TABLE @lt.',
        'SELECT * FROM bkpf INTO TABLE @lt.',
        'DATA bseg TYPE bseg.',
        'SELECT SINGLE * FROM bseg INTO bseg.',
        'WRITE bseg-koart.',
      );
      assert.deepEqual(named(rows('fields')), [
        'BKPF-*: 3 SELECT',
        'BSEG-*: 5 SELECT',
        'ZVIEW-BUKRS: 2 SELECT',
        'ZVIEW-WAERS: 2 SELECT',
      ]);
      assert.equal(rows('fields')[2]?.description, null);
      assert.equal(rows('fields')[2]?.key, null);
      assert.deepEqual(pick(sapGaps, 'code', 'target', 'message'), [
        {
          code: 'fields_unread',
          target: 'ZVIEW',
          message:
            'its fields are not read, so description, type and key of those the code names are not known: ZVIEW is a DDLS/STOB, not a database table, structure or database view.',
        },
      ]);
      assert.deepEqual(asked, ['fields ZVIEW']);
      assert.deepEqual(
        (overview.objects as readonly Row[]).map((each) => each.rows),
        [{ data: 3, fields: 4, outputs: 1 }],
      );
    },
  );
});

describe('code-facts.js: the text symbols of a list', () => {
  inBoth(
    'a symbol in a string template and one on a later line of the list are kept, each with its lines',
    async (set) => {
      const server = new SapServer({
        texts: {
          [OF]: {
            symbols: [
              { key: '001', text: 'One', max_length: 10 },
              { key: '002', text: 'Two', max_length: 10 },
            ],
            selections: [],
          },
        },
      });
      const { rows, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'WRITE |{ text-001 }|.',
          'WRITE text-002.',
          'WRITE / text-001.',
        ),
        [],
        server,
      );
      assert.deepEqual(
        pick(rows('outputs'), 'lines', 'text_symbols', 'text_symbol_lines'),
        [
          {
            lines: [2, 3, 4],
            text_symbols: { 'TEXT-001': 'One', 'TEXT-002': 'Two' },
            text_symbol_lines: { 'TEXT-001': [2, 4], 'TEXT-002': [3] },
          },
        ],
      );
      assert.deepEqual(sapGaps, []);
    },
  );
});

describe('code-facts.js: the writes the code alone does not prove', () => {
  const UNDECLARED =
    'is not declared as a variable in the code read: a table of the database, or an internal table declared where the corpus has no code';
  const refused = (table: string) =>
    `${table} is a DDLS/STOB, not a database table, structure or database view.`;

  inBoth(
    'the dictionary is asked once per name, and its answer proves no write: each stays unproven, with what the dictionary said',
    async (set) => {
      const sap = new SapServer({
        fields: {
          BKPF: [{ name: 'WAERS', type: 'cuky', length: 5 }],
          ZT_ONLY: [],
          ZSALES: [{ name: 'AMOUNT', type: 'curr', length: 15 }],
        },
        types: { ZSALES: 'TABL/DS' },
      });
      const { rows, gaps, sapGaps } = await factsOf(
        set,
        program(
          'REPORT zcf_main.',
          'MODIFY bkpf FROM wa.',
          'DELETE zt_int FROM wa.',
          'MODIFY bkpf FROM wa.',
          'DELETE zt_int FROM wa.',
          'WRITE bkpf-waers.',
          'WRITE zt_int-x.',
          'SELECT waers FROM zt_db INTO TABLE @lt.',
          'MODIFY zt_db FROM wa.',
          'DELETE zt_only FROM wa.',
          'MODIFY zsales FROM wa.',
          'WRITE zsales-amount.',
        ),
        [],
        sap,
      );
      assert.deepEqual(
        rows('data').map((row) => [
          row.line,
          row.access,
          row.table,
          row.unproven ?? false,
        ]),
        [
          [2, 'modify', 'BKPF', true],
          [3, 'delete', 'ZT_INT', true],
          [4, 'modify', 'BKPF', true],
          [5, 'delete', 'ZT_INT', true],
          [8, 'read', 'ZT_DB', false],
          [9, 'modify', 'ZT_DB', true],
          [10, 'delete', 'ZT_ONLY', true],
          [11, 'modify', 'ZSALES', true],
        ],
      );
      const database = (table: string) =>
        `${table} ${UNDECLARED}; the dictionary has a table of the database of this name (TABL/DT), which does not prove the statement writes it`;
      const unanswered = (table: string) =>
        `${table} ${UNDECLARED}; the dictionary did not answer for it: ${refused(table)}`;
      assert.deepEqual(pick(gaps, 'code', 'line', 'message'), [
        { code: 'write_unproven', line: 2, message: database('BKPF') },
        { code: 'write_unproven', line: 3, message: unanswered('ZT_INT') },
        { code: 'write_unproven', line: 4, message: database('BKPF') },
        { code: 'write_unproven', line: 5, message: unanswered('ZT_INT') },
        { code: 'write_unproven', line: 9, message: unanswered('ZT_DB') },
        { code: 'write_unproven', line: 10, message: database('ZT_ONLY') },
        {
          code: 'write_unproven',
          line: 11,
          message: `ZSALES ${UNDECLARED}; the dictionary has it as TABL/DS, no table of the database`,
        },
      ]);
      // A field of a name the dictionary has as a table of the database is a
      // row; of a structure, or of one it did not answer for, none and no
      // gap, but where the code reads that table, the field is a row with its gap.
      assert.deepEqual(named(rows('fields')), [
        'BKPF-WAERS: 6 by name',
        'ZT_DB-WAERS: 8 SELECT',
      ]);
      assert.deepEqual(pick(sapGaps, 'code', 'target'), [
        { code: 'fields_unread', target: 'ZT_DB' },
      ]);
      assert.deepEqual([...sap.asked].sort(), [
        'fields BKPF',
        'fields ZSALES',
        'fields ZT_DB',
        'fields ZT_INT',
        'fields ZT_ONLY',
      ]);
    },
  );
});

describe('code-facts.js: the corpus’s gaps', () => {
  inBoth('are told in SAP’s words', async (set) => {
    const failure = failureText('Class ZCL_A does not exist');
    const { gaps } = await factsOf(set, program('REPORT zcf_main.'), [
      { object_name: 'ZCL_A', code: 'read_failed', message: failure },
      {
        object_name: 'ZCL_B',
        code: 'read_failed',
        message: `its code is not read: GetClass: ${failure}`,
      },
    ]);
    assert.deepEqual(
      gaps.map((gap) => gap.message),
      [
        'Class ZCL_A does not exist',
        'its code is not read: GetClass: Class ZCL_A does not exist',
      ],
    );
  });

  it('both families answer the same, texts and fields among it', async () => {
    const world: World = {
      texts: { [OF]: { symbols: [], selections: [selection('P_A', 'A')] } },
      messages: { ZC: [['001', 'One']] },
      fields: { T1: [{ name: 'A', type: 'char', length: 1 }] },
    };
    const [core, compact] = await Promise.all(
      SETS.map((set) =>
        factsOf(
          set,
          program(
            'REPORT zcf_main.',
            'PARAMETERS p_a TYPE i.',
            'MESSAGE e001(zc).',
            'SELECT a b FROM t1 INTO TABLE lt.',
          ),
          [],
          new SapServer(world),
        ),
      ),
    );
    assert.ok(core !== undefined && compact !== undefined);
    assert.deepEqual(
      [...compact.server.resources.values()].map((each) => each.text),
      [...core.server.resources.values()].map((each) => each.text),
    );
  });
});

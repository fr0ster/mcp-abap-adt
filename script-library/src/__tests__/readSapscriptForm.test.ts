/**
 * `analysis/<set>/read-sapscript-form.js` against a fake server: the form's
 * definition (DEF) and texts (TXT) as GetLongText (core) and HandlerRead
 * (compact) answer them, parsed by the script — the header and settings,
 * pages and next page, windows with type, default paragraph and placement
 * (one placed on no page said so), paragraphs and character formats, each
 * window's elements with the lines as stored and every INCLUDE with its
 * options and conditions, a command over extended lines (`=`) read as one —;
 * each line no rule reads named with its part, line and reason; each
 * included text read once (in batches of the run's parallel calls), judged
 * in the language read, absent, or filled at print time where any part of
 * its key is a symbol (nothing sent for a symbol); the package from TADIR,
 * named unread where the SQL read is not served (with how) or refused (with
 * SAP's words only). The made-up fixture's names are examples; one case
 * reads the recorded definition of a real form
 * (`tests/fixtures/long-texts/FORM_*_DEF_E.json`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { runScript } from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];

function codeOf(set: SetName): string {
  const script = shippedLibrary().scripts.find(
    (each) =>
      each.group === 'analysis' &&
      each.set === set &&
      each.name === 'read-sapscript-form',
  );
  assert.ok(script !== undefined, `analysis/${set}/read-sapscript-form.js`);
  return script.code;
}

type Line = readonly [string, string];

const HEAD = {
  object: 'FORM',
  name: 'ZDEMO_FORM',
  language: 'E',
  title: 'Demo form',
  style: '',
  form: 'ZDEMO_FORM',
  created_by: 'CREATOR',
  created_on: '20230124',
  changed_by: 'CHANGER',
  changed_on: '20240105',
};

const DEF: Line[] = [
  ['/:', 'FORM CPI 10; LPI 6; START-PAGE FIRST; PARAGRAPH P1;'],
  ['/:', 'PARAGRAPH AD LINE-SPACE 1 LN; FONT TIMES;'],
  ['/:', 'PARAGRAPH AD BOLD OFF;'],
  ['/:', 'PARAGRAPH P1 LINE-SPACE 1 LN;'],
  ['/:', 'STRING BO BOLD ON;'],
  ['/:', 'WINDOW ADDRESS TYPE VAR; PARAGRAPH AD;'],
  // A command over an extended line: one command.
  ['/:', 'WINDOW HEADER TYPE CO'],
  ['=', 'NST; PARAGRAPH P1;'],
  ['/:', 'WINDOW SPARE TYPE VAR;'],
  ['/:', 'WINDOW NOTYPE PARAGRAPH P1;'],
  ['/:', 'WINDOW MAIN PARAGRAPH P1;'],
  ['/:', 'PAGE FIRST NEXT NEXTPAGE; MODE INC;'],
  ['/:', 'PAGE NEXTPAGE NEXT NEXTPAGE;'],
  ['/:', 'PAGE FIRST MAIN 0 5 MM 90 MM 200 MM 150 MM;'],
  ['/:', 'PAGE NEXTPAGE MAIN 0 5 MM 20 MM 200 MM 250 MM;'],
  ['/:', 'PAGE FIRST WINDOW ADDRESS 0.50 CM 0.50 CM 10 CM 4 CM;'],
  ['/:', 'PAGE FIRST WINDOW HEADER 12 CM 0.50 CM 8 CM 4 CM;'],
  ['/:', 'PAGE FIRST WINDOW NOTYPE 1 CM 1 CM 1 CM 1 CM;'],
];

const TXT: Line[] = [
  ['/:', "FORM TEXT 'Demo form, printed';"],
  ['/:', "PARAGRAPH AD TEXT 'Address';"],
  ['/:', "STRING BO TEXT 'Bold';"],
  ['/:', "WINDOW ADDRESS TEXT 'The address';"],
  ['/:', "WINDOW MAIN TEXT 'Main window';"],
  ['/:', "PAGE FIRST TEXT 'First page';"],
  ['/W', 'ADDRESS'],
  ['*', '&ADDRESS-NAME1&'],
  ['/W', 'HEADER'],
  ['/:', 'INCLUDE ZDEMO_LOGO OBJECT TEXT ID ST PARAGRAPH AD'],
  ['/:', 'INCLUDE ZDEMO_GONE OBJECT TEXT ID ST LANGUAGE E'],
  ['/:', 'INCLUDE ZDEMO_SIGN OBJECT TEXT ID ST'],
  ['/W', 'MAIN'],
  ['/E', 'ITEM'],
  ['*', '&ITEM-NUMBER&,,&ITEM-TEXT&'],
  ['', '&ITEM-AMOUNT&'],
  ['/E', 'TOTAL'],
  ['/:', 'INCLUDE &T-NAME& OBJECT &T-OBJECT& ID &T-ID&'],
  ['/:', 'IF &DOC-KIND& = ‘A’'],
  // The same text twice: read once; its language a symbol.
  ['/:', "INCLUDE 'ZDEMO_LOGO' OBJECT TEXT ID ST LANGUAGE &DOC-LANGU&"],
  ['/:', 'ENDIF'],
  ['*', 'Total: &TOTAL&'],
];

/** A text held in German only. */
const LOGO = {
  object: 'TEXT',
  name: 'ZDEMO_LOGO',
  id: 'ST',
  language: 'D',
  title: '',
  style: 'SYSTEM',
  form: 'SYSTEM',
  created_by: 'CREATOR',
  created_on: '20230103',
  changed_by: 'CREATOR',
  changed_on: '20230103',
  lines: [['*', 'A logo line']],
};
/** A text held in English, the form's language. */
const SIGN = {
  ...LOGO,
  name: 'ZDEMO_SIGN',
  language: 'E',
  lines: [['*', 'A signature']],
};

function answered(data: JsonObject): McpResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: { answer: { kind: 'answer', data } },
  };
}

function refused(words: string): McpResult {
  return { content: [{ type: 'text', text: words }], isError: true };
}

const field = (args: JsonValue, key: string): string | undefined => {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return undefined;
  }
  const value = args[key];
  return typeof value === 'string' ? value : undefined;
};

/** The SQL read: served, not served (the tool absent), or refused by the server. */
type Sql = 'served' | 'not-served' | 'refused';

/** The texts a read names: the form's two, the logo and the signature (and `extra`), nothing else. */
class FormServer extends FixtureServer {
  constructor(
    private readonly options: {
      sql?: Sql;
      def?: Line[];
      txt?: Line[];
      extra?: readonly string[];
    } = {},
  ) {
    super();
  }

  override async served(name: string, args: JsonValue): Promise<McpResult> {
    if (name === 'GetSqlQuery' || name === 'HandlerGetData') {
      if (this.options.sql === 'not-served') {
        return refused(`MCP error -32602: Tool ${name} not found`);
      }
      if (this.options.sql === 'refused') {
        return refused('table TADIR is not on the allowed tables');
      }
      return answered({ rows: [{ DEVCLASS: 'ZDEMO_PKG' }] });
    }
    if (name !== 'GetLongText' && name !== 'HandlerRead') {
      return refused(`${name}: not served`);
    }
    const kind = field(args, 'kind') ?? field(args, 'object_type');
    const text = field(args, 'name') ?? field(args, 'object_name');
    if (kind === 'FORM' && text === 'ZDEMO_FORM') {
      return answered({
        texts: [
          { ...HEAD, id: 'DEF', lines: this.options.def ?? DEF },
          { ...HEAD, id: 'TXT', lines: this.options.txt ?? TXT },
        ] as unknown as JsonValue,
      });
    }
    if (kind === 'STANDARD_TEXT' && text === 'ZDEMO_LOGO') {
      return answered({ texts: [LOGO] as unknown as JsonValue });
    }
    if (kind === 'STANDARD_TEXT' && text === 'ZDEMO_SIGN') {
      return answered({ texts: [SIGN] as unknown as JsonValue });
    }
    if (
      kind === 'STANDARD_TEXT' &&
      text !== undefined &&
      this.options.extra?.includes(text)
    ) {
      return answered({
        texts: [{ ...SIGN, name: text }] as unknown as JsonValue,
      });
    }
    return answered({ texts: [] });
  }
}

type Answer = {
  summary: {
    reads: string;
    unparsed?: string;
    unread?: { what: string; why: string; how?: string }[];
    form: Record<string, unknown>;
    pages: unknown[];
    windows: Record<string, unknown>[];
    paragraphs: string[];
    character_formats: string[];
    includes: Record<string, unknown>[];
  };
  data: {
    elements: { window: string; element: string; lines: Line[] }[];
    paragraphs: Record<string, unknown>[];
    character_formats: Record<string, unknown>[];
    texts: Record<string, unknown>[];
    unparsed?: Record<string, unknown>[];
  };
};

async function run(
  set: SetName,
  server: FormServer,
  args: JsonObject = { form: 'zdemo_form' },
  bound?: number,
): Promise<Answer> {
  return (await runScript(
    codeOf(set),
    args,
    server,
    bound,
  )) as unknown as Answer;
}

/** The recorded definition of a real form, its lines as RFC_READ_TEXT gave them. */
function recordedDefinition(): { name: string; lines: Line[] } {
  const file = path.join(
    __dirname,
    '../../../../../tests/fixtures/long-texts/FORM_ZSK_INVOICE_SS_DEF_E.json',
  );
  const recorded = JSON.parse(readFileSync(file, 'utf8')) as {
    key: { TDNAME: string };
    expected: { TDFORMAT: string; TDLINE: string }[];
  };
  return {
    name: recorded.key.TDNAME,
    lines: recorded.expected.map((each) => [each.TDFORMAT, each.TDLINE]),
  };
}

const byName = (windows: Record<string, unknown>[]) =>
  new Map(windows.map((each) => [each.name, each]));

for (const set of SETS) {
  describe(`analysis/${set}/read-sapscript-form.js`, () => {
    it('reads the header and its settings, the pages, the windows with type, paragraph and placement, paragraphs and character formats', async () => {
      const { summary, data } = await run(set, new FormServer());
      assert.ok(
        summary.reads.includes('does not look for where the form is used'),
      );
      assert.equal(summary.unread, undefined);
      assert.equal(summary.unparsed, undefined);
      assert.deepEqual(summary.form, {
        name: 'ZDEMO_FORM',
        description: 'Demo form, printed',
        language: 'E',
        languages: ['E'],
        style: '',
        start_page: 'FIRST',
        default_paragraph: 'P1',
        settings: ['CPI 10', 'LPI 6'],
        created_on: '2023-01-24',
        created_by: 'CREATOR',
        changed_on: '2024-01-05',
        changed_by: 'CHANGER',
        package: 'ZDEMO_PKG',
      });
      assert.deepEqual(summary.pages, [
        {
          name: 'FIRST',
          next: 'NEXTPAGE',
          description: 'First page',
          settings: ['MODE INC'],
        },
        { name: 'NEXTPAGE', next: 'NEXTPAGE' },
      ]);
      assert.deepEqual(summary.paragraphs, ['AD', 'P1']);
      assert.deepEqual(summary.character_formats, ['BO']);
      assert.deepEqual(data.character_formats, [
        { name: 'BO', description: 'Bold', attributes: ['BOLD ON'] },
      ]);
      const windows = byName(summary.windows);
      assert.deepEqual(windows.get('ADDRESS'), {
        name: 'ADDRESS',
        type: 'VAR',
        paragraph: 'AD',
        description: 'The address',
        placed: [
          {
            page: 'FIRST',
            left: '0.50 CM',
            top: '0.50 CM',
            width: '10 CM',
            height: '4 CM',
          },
        ],
        elements: [],
      });
      // The extended line joined: TYPE CONST, PARAGRAPH P1.
      assert.equal(windows.get('HEADER')?.type, 'CONST');
      assert.equal(windows.get('HEADER')?.paragraph, 'P1');
      assert.equal(windows.get('SPARE')?.not_placed, true);
      assert.equal(windows.get('SPARE')?.placed, undefined);
      // No TYPE stated: said so, no default guessed.
      assert.equal(windows.get('NOTYPE')?.type, 'not stated');
      // The main window is MAIN by name.
      const main = windows.get('MAIN');
      assert.equal(main?.type, 'MAIN');
      assert.deepEqual(main?.elements, ['ITEM', 'TOTAL']);
      assert.deepEqual(
        ((main?.placed ?? []) as Record<string, unknown>[]).map(
          (each) => each.page,
        ),
        ['FIRST', 'NEXTPAGE'],
      );
    });

    it("reads each window's elements with the lines as stored and every INCLUDE with its options, conditions and state", async () => {
      const { summary, data } = await run(set, new FormServer());
      assert.deepEqual(
        data.elements.map((each) => [
          each.window,
          each.element,
          each.lines.length,
        ]),
        [
          ['ADDRESS', '', 1],
          ['HEADER', '', 3],
          ['MAIN', 'ITEM', 2],
          ['MAIN', 'TOTAL', 5],
        ],
      );
      assert.deepEqual(data.paragraphs[0], {
        name: 'AD',
        description: 'Address',
        attributes: ['LINE-SPACE 1 LN', 'FONT TIMES', 'BOLD OFF'],
      });
      assert.deepEqual(
        summary.includes.map((each) => [
          each.window,
          each.element,
          each.name,
          each.state,
        ]),
        [
          // No LANGUAGE: judged in E, the language read; held in D only.
          ['HEADER', '', 'ZDEMO_LOGO', 'not-in-language'],
          ['HEADER', '', 'ZDEMO_GONE', 'not-in-system'],
          ['HEADER', '', 'ZDEMO_SIGN', 'read'],
          ['MAIN', 'TOTAL', '&T-NAME&', 'filled-at-run-time'],
          ['MAIN', 'TOTAL', 'ZDEMO_LOGO', 'filled-at-run-time'],
        ],
      );
      const [logo, , sign, symbols, conditional] = summary.includes;
      assert.equal(logo?.paragraph, 'AD');
      assert.deepEqual(logo?.languages, ['D']);
      assert.ok(String(logo?.language_note).includes('print language'));
      assert.equal(sign?.language, undefined);
      assert.deepEqual(symbols?.symbols, ['name', 'object', 'id']);
      assert.deepEqual(conditional?.symbols, ['language']);
      assert.deepEqual(conditional?.languages, ['D']);
      assert.deepEqual(conditional?.conditions, ['IF &DOC-KIND& = ‘A’']);
      assert.equal(symbols?.conditions, undefined);
      assert.deepEqual(
        data.texts.map((each) => [each.name, each.language, each.created_on]),
        [['ZDEMO_SIGN', 'E', '2023-01-03']],
      );
    });

    it('reads each included text once and sends no symbol to a tool', async () => {
      const server = new FormServer();
      await run(set, server);
      const textReads = server.calls.filter(
        (each) =>
          field(each.args, 'name') === 'ZDEMO_LOGO' ||
          field(each.args, 'object_name') === 'ZDEMO_LOGO',
      );
      assert.equal(textReads.length, 1);
      assert.ok(
        !server.calls.some((each) => JSON.stringify(each.args).includes('&')),
      );
    });

    it('reads the included texts in batches of the parallel calls, every one read', async () => {
      const names = [
        'ZDEMO_T1',
        'ZDEMO_T2',
        'ZDEMO_T3',
        'ZDEMO_T4',
        'ZDEMO_T5',
      ];
      const server = new FormServer({
        extra: names,
        txt: [
          ['/W', 'MAIN'],
          ...names.map(
            (name) => ['/:', `INCLUDE ${name} OBJECT TEXT ID ST`] as const,
          ),
        ],
      });
      const { summary } = await run(set, server, { form: 'ZDEMO_FORM' }, 2);
      assert.deepEqual(
        summary.includes.map((each) => each.state),
        names.map(() => 'read'),
      );
      const reads = server.calls.filter((each) =>
        names.includes(
          field(each.args, 'name') ?? field(each.args, 'object_name') ?? '',
        ),
      );
      assert.equal(reads.length, names.length);
      assert.ok(reads.every((each) => each.session < 2));
    });

    it('names every line no rule reads, with its part, line and reason', async () => {
      const { summary, data } = await run(
        set,
        new FormServer({
          def: [
            ...DEF,
            ['*', 'a text line in a definition'],
            ['/:', 'BOGUS X;'],
            ['/:', 'PAGE FIRST WINDOW SPARE 1 CM 2 CM 3 CM;'],
          ],
          txt: [
            ['/E', 'LOST'],
            ['*', 'a line before any window'],
            ...TXT,
            ['/:', 'INCLUDE ZDEMO_SIGN OBJECT TEXT ID ST SOMEHOW'],
          ],
        }),
      );
      assert.ok(summary.unparsed?.startsWith('6 line(s)'), summary.unparsed);
      assert.deepEqual(
        data.unparsed?.map((each) => [each.part, each.line, each.why]),
        [
          ['definition', 19, 'not a control command (/:)'],
          ['definition', 20, 'a command no rule reads (BOGUS)'],
          ['definition', 21, 'a placement of other than four measures'],
          ['texts', 1, 'an element before the first window (/W)'],
          ['texts', 2, 'a line before the first window that is no description'],
          ['texts', 25, 'INCLUDE words no option takes: SOMEHOW'],
        ],
      );
      assert.equal(byName(summary.windows).get('SPARE')?.not_placed, true);
    });

    it('reads the recorded definition of a real form: every window, page and paragraph, nothing unparsed', async () => {
      const recorded = recordedDefinition();
      const server = new FormServer({ def: recorded.lines, txt: [] });
      const { summary } = await run(set, server, { form: 'ZDEMO_FORM' });
      assert.equal(summary.unparsed, undefined);
      assert.equal(summary.form.start_page, 'PAGE1');
      assert.equal(summary.form.default_paragraph, 'P1');
      assert.deepEqual(summary.form.settings, [
        'CPI 10',
        'LPI 6',
        'TAB-STOP 1 CM',
        'RDI',
        'RDIDEV',
      ]);
      assert.deepEqual(summary.pages, [{ name: 'PAGE1', next: 'PAGE1' }]);
      assert.deepEqual(summary.paragraphs, [
        'AD',
        'CN',
        'DA',
        'FT',
        'HD',
        'HL',
        'IN',
        'P1',
      ]);
      const windows = byName(summary.windows);
      assert.deepEqual(
        [...windows.values()].map((each) => [
          each.name,
          each.type,
          each.paragraph,
        ]),
        [
          ['ADDRESS', 'VAR', 'AD'],
          ['CL_INFO', 'VAR', 'CN'],
          ['DATE', 'VAR', 'AD'],
          ['D_ADDR', 'VAR', 'DA'],
          ['FOOTER', 'VAR', 'FT'],
          ['INVOICE', 'VAR', 'IN'],
          ['ITEMS', 'VAR', undefined],
          ['LOGO', 'VAR', undefined],
          ['MAIN', 'MAIN', 'HD'],
          ['ON_BEH', 'VAR', 'DA'],
        ],
      );
      assert.equal(windows.get('ITEMS')?.not_placed, true);
      assert.deepEqual(windows.get('MAIN')?.placed, [
        {
          page: 'PAGE1',
          index: '0',
          left: '5 MM',
          top: '93 MM',
          width: '200 MM',
          height: '150 MM',
        },
      ]);
      assert.deepEqual(windows.get('LOGO')?.placed, [
        {
          page: 'PAGE1',
          left: '12 CM',
          top: '0.50 CM',
          width: '8 CM',
          height: '4 CM',
        },
      ]);
      assert.equal(recorded.name.length > 0, true);
    });

    it('names the package unread, with how, where the SQL read is not served', async () => {
      const { summary } = await run(set, new FormServer({ sql: 'not-served' }));
      assert.equal(summary.form.package, undefined);
      assert.equal(summary.unread?.length, 1);
      assert.equal(summary.unread?.[0]?.what, 'the package');
      assert.ok(summary.unread?.[0]?.how?.includes('--enable-data-tools'));
    });

    it('names the package unread with the refusal alone where the server refuses the read', async () => {
      const { summary } = await run(set, new FormServer({ sql: 'refused' }));
      assert.equal(summary.unread?.[0]?.what, 'the package');
      assert.ok(summary.unread?.[0]?.why.includes('not on the allowed tables'));
      assert.equal(summary.unread?.[0]?.how, undefined);
    });

    it("names the form's texts unread in a language they are not held in", async () => {
      const { summary, data } = await run(set, new FormServer(), {
        form: 'ZDEMO_FORM',
        language: 'F',
      });
      assert.equal(
        summary.unread?.[0]?.what,
        "the form's texts (TXT) in language F",
      );
      assert.equal(data.elements.length, 0);
    });

    it('fails, naming it, where the system holds no definition of the form', async () => {
      await assert.rejects(
        run(set, new FormServer(), { form: 'ZNONE' }),
        /holds no definition/,
      );
    });
  });
}

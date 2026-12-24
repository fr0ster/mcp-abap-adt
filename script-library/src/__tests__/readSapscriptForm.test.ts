/**
 * `analysis/<set>/read-sapscript-form.js` against a fake server: the form's
 * definition (DEF) and texts (TXT) as GetLongText (core) and HandlerGet
 * (compact) answer them, parsed by the script — the header, pages and next
 * page, windows with type, default paragraph and placement (one placed on no
 * page said so), paragraphs, each window's elements and every INCLUDE, a
 * command over extended lines (`=`) read as one —, each included text read
 * once, absent, or named as filled at print time, and the package from TADIR
 * or named unread where the SQL read is not served. The fixture is made up:
 * its names are examples and its text holds no data of a system.
 */
import assert from 'node:assert/strict';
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
  ['/:', 'WINDOW ADDRESS TYPE VAR; PARAGRAPH AD;'],
  // A command over an extended line: one command.
  ['/:', 'WINDOW HEADER TYPE CO'],
  ['=', 'NST; PARAGRAPH P1;'],
  ['/:', 'WINDOW SPARE TYPE VAR;'],
  ['/:', 'WINDOW MAIN PARAGRAPH P1;'],
  ['/:', 'PAGE FIRST NEXT NEXTPAGE;'],
  ['/:', 'PAGE NEXTPAGE NEXT NEXTPAGE;'],
  ['/:', 'PAGE FIRST MAIN 0 5 MM 90 MM 200 MM 150 MM;'],
  ['/:', 'PAGE NEXTPAGE MAIN 0 5 MM 20 MM 200 MM 250 MM;'],
  ['/:', 'PAGE FIRST WINDOW ADDRESS 0.50 CM 0.50 CM 10 CM 4 CM;'],
  ['/:', 'PAGE FIRST WINDOW HEADER 12 CM 0.50 CM 8 CM 4 CM;'],
];

const TXT: Line[] = [
  ['/:', "FORM TEXT 'Demo form, printed';"],
  ['/:', "PARAGRAPH AD TEXT 'Address';"],
  ['/:', "WINDOW ADDRESS TEXT 'The address';"],
  ['/:', "WINDOW MAIN TEXT 'Main window';"],
  ['/:', "PAGE FIRST TEXT 'First page';"],
  ['/W', 'ADDRESS'],
  ['*', '&ADDRESS-NAME1&'],
  ['/W', 'HEADER'],
  ['/:', 'INCLUDE ZDEMO_LOGO OBJECT TEXT ID ST'],
  ['/:', 'INCLUDE ZDEMO_GONE OBJECT TEXT ID ST LANGUAGE E'],
  ['/W', 'MAIN'],
  ['/E', 'ITEM'],
  ['*', '&ITEM-NUMBER&,,&ITEM-TEXT&'],
  ['', '&ITEM-AMOUNT&'],
  ['/E', 'TOTAL'],
  ['/:', 'INCLUDE &TOTAL_TEXT& OBJECT TEXT ID ST'],
  // The same text twice: read once.
  ['/:', "INCLUDE 'ZDEMO_LOGO' OBJECT TEXT ID ST"],
  ['*', 'Total: &TOTAL&'],
];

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

/** The texts a read names: the form's two, the logo, nothing else. */
class FormServer extends FixtureServer {
  constructor(private readonly options: { sql?: boolean; def?: Line[] } = {}) {
    super();
  }

  override async served(name: string, args: JsonValue): Promise<McpResult> {
    if (name === 'GetSqlQuery' || name === 'HandlerGetData') {
      if (this.options.sql === false) return refused(`Tool ${name} not found`);
      return answered({ rows: [{ DEVCLASS: 'ZDEMO_PKG' }] });
    }
    if (name !== 'GetLongText' && name !== 'HandlerGet') {
      return refused(`${name}: not served`);
    }
    const kind = field(args, 'kind') ?? field(args, 'object_type');
    const text = field(args, 'name') ?? field(args, 'text_name');
    if (kind === 'FORM' && text === 'ZDEMO_FORM') {
      return answered({
        texts: [
          { ...HEAD, id: 'DEF', lines: this.options.def ?? DEF },
          { ...HEAD, id: 'TXT', lines: TXT },
        ] as unknown as JsonValue,
      });
    }
    if (kind === 'STANDARD_TEXT' && text === 'ZDEMO_LOGO') {
      return answered({ texts: [LOGO] as unknown as JsonValue });
    }
    return answered({ texts: [] });
  }
}

type Answer = {
  summary: {
    reads: string;
    unread?: { what: string; why: string; how?: string }[];
    form: Record<string, unknown>;
    pages: unknown[];
    windows: Record<string, unknown>[];
    paragraphs: string[];
    includes: Record<string, unknown>[];
  };
  data: {
    elements: { window: string; element: string; lines: Line[] }[];
    paragraphs: Record<string, unknown>[];
    texts: Record<string, unknown>[];
  };
};

async function run(
  set: SetName,
  server: FormServer,
  args: JsonObject = { form: 'zdemo_form' },
): Promise<Answer> {
  return (await runScript(codeOf(set), args, server)) as unknown as Answer;
}

for (const set of SETS) {
  describe(`analysis/${set}/read-sapscript-form.js`, () => {
    it('reads the header, the pages, the windows with type, paragraph and placement, and the paragraphs', async () => {
      const { summary } = await run(set, new FormServer());
      assert.ok(
        summary.reads.includes('does not look for where the form is used'),
      );
      assert.equal(summary.unread, undefined);
      assert.deepEqual(summary.form, {
        name: 'ZDEMO_FORM',
        description: 'Demo form, printed',
        language: 'E',
        languages: ['E'],
        style: '',
        start_page: 'FIRST',
        default_paragraph: 'P1',
        created_on: '2023-01-24',
        created_by: 'CREATOR',
        changed_on: '2024-01-05',
        changed_by: 'CHANGER',
        package: 'ZDEMO_PKG',
      });
      assert.deepEqual(summary.pages, [
        { name: 'FIRST', next: 'NEXTPAGE', description: 'First page' },
        { name: 'NEXTPAGE', next: 'NEXTPAGE' },
      ]);
      assert.deepEqual(summary.paragraphs, ['AD', 'P1']);
      const byName = new Map(summary.windows.map((each) => [each.name, each]));
      assert.deepEqual(byName.get('ADDRESS'), {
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
      assert.equal(byName.get('HEADER')?.type, 'CONST');
      assert.equal(byName.get('HEADER')?.paragraph, 'P1');
      assert.equal(byName.get('SPARE')?.not_placed, true);
      assert.equal(byName.get('SPARE')?.placed, undefined);
      const main = byName.get('MAIN');
      assert.equal(main?.type, 'MAIN');
      assert.deepEqual(main?.elements, ['ITEM', 'TOTAL']);
      assert.deepEqual(
        ((main?.placed ?? []) as Record<string, unknown>[]).map(
          (each) => each.page,
        ),
        ['FIRST', 'NEXTPAGE'],
      );
    });

    it("reads each window's elements with their lines and every INCLUDE", async () => {
      const { summary, data } = await run(set, new FormServer());
      assert.deepEqual(
        data.elements.map((each) => [
          each.window,
          each.element,
          each.lines.length,
        ]),
        [
          ['ADDRESS', '', 1],
          ['HEADER', '', 2],
          ['MAIN', 'ITEM', 2],
          ['MAIN', 'TOTAL', 3],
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
          ['HEADER', '', 'ZDEMO_LOGO', 'read'],
          ['HEADER', '', 'ZDEMO_GONE', 'not-in-system'],
          ['MAIN', 'TOTAL', '&TOTAL_TEXT&', 'name-at-run-time'],
          ['MAIN', 'TOTAL', 'ZDEMO_LOGO', 'read'],
        ],
      );
      assert.deepEqual(summary.includes[0]?.languages, ['D']);
      assert.deepEqual(
        data.texts.map((each) => [each.name, each.language, each.created_on]),
        [['ZDEMO_LOGO', 'D', '2023-01-03']],
      );
    });

    it('reads each included text once', async () => {
      const server = new FormServer();
      await run(set, server);
      const textReads = server.calls.filter(
        (each) =>
          field(each.args, 'name') === 'ZDEMO_LOGO' ||
          field(each.args, 'text_name') === 'ZDEMO_LOGO',
      );
      assert.equal(textReads.length, 1);
      // A name filled at print time is not read.
      assert.ok(
        !server.calls.some((each) =>
          JSON.stringify(each.args).includes('&TOTAL_TEXT&'),
        ),
      );
    });

    it('names the package unread, with how, where the SQL read is not served', async () => {
      const { summary } = await run(set, new FormServer({ sql: false }));
      assert.equal(summary.form.package, undefined);
      assert.equal(summary.unread?.length, 1);
      assert.equal(summary.unread?.[0]?.what, 'the package');
      assert.ok(summary.unread?.[0]?.how?.includes('--enable-data-tools'));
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

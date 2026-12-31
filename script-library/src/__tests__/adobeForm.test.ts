/**
 * `workaround/adobe-form.js`, core and compact, in real QuickJS against a
 * fake of the repository: each kind of form takes its own routes; every
 * write is judged by a read-back, never by the transaction's return code;
 * what a route needs and the run does not have is refused before anything
 * is written. The fake's answers are shaped as measured on premise
 * (2026-12-30); the cycle itself is proved live
 * (`adobeFormScript.live.test.ts`).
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
import {
  type FakeRfc,
  NO_TEMPORARY,
  type RunEnvironment,
  runScript,
} from './quickjsRun';

const SETS = ['core', 'compact'] as const;
type SetName = (typeof SETS)[number];
type Kind = 'new' | 'classic';

const READ = 'SVRS_GET_VERSION_SFPF_40';
const READ_INTERFACE = 'SVRS_GET_VERSION_SFPI_40';
const TRANSACTION = 'ABAP4_CALL_TRANSACTION';

const codeOf = (set: SetName): string => {
  const script = shippedLibrary().scripts.find(
    (each) => each.name === 'adobe-form' && each.set === set,
  );
  assert.ok(script !== undefined, `${set}: adobe-form is shipped`);
  return script.code;
};

const ok = (data: JsonObject): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});
const refused = (words: string): McpResult => ({
  content: [{ type: 'text', text: words }],
  isError: true,
});

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  value !== null &&
  value !== undefined &&
  typeof value === 'object' &&
  !Array.isArray(value);

function textAt(value: JsonValue | undefined, name: string): string {
  const member = isObject(value) ? value[name] : undefined;
  return typeof member === 'string' ? member : '';
}

/** What a tool call does, in one word for both sets: `find`, `lock ADOBE_FORM`, … */
function stepOf(name: string, args: JsonValue): string {
  const type = textAt(args, 'object_type');
  const part = textAt(args, 'part');
  switch (name) {
    case 'SearchObject':
    case 'HandlerSearch':
      return 'find';
    case 'GetAdobeForm':
    case 'HandlerRead':
      return `read ${part}`;
    case 'GetSqlQuery':
    case 'HandlerGetData':
      return 'sql';
    case 'RuntimeRunClass':
    case 'HandlerRun':
      return 'run CLASS';
    case 'HandlerWrite':
      return `${textAt(args, 'action')} ${type}${part === '' ? '' : ` ${part}`}`;
    default: {
      for (const [ending, object] of [
        ['AdobeForm', 'ADOBE_FORM'],
        ['Class', 'CLASS'],
      ] as const) {
        if (name.endsWith(ending)) {
          return `${name.slice(0, -ending.length).toLowerCase()} ${object}`;
        }
      }
      return name;
    }
  }
}

interface Form {
  readonly kind: Kind;
  readonly package: string;
}

/** The repository: its forms, and what the tools answer of them. */
class FormServer extends FixtureServer {
  readonly forms = new Map<string, Form>();
  readonly steps: string[] = [];
  readonly sent: JsonValue[] = [];
  /** The console output of the temporary class. */
  classOutput = '';
  classSource = '';
  /** The SQL read's rows by statement; undefined, it is not served. */
  sql: ((statement: string) => JsonObject[]) | undefined;
  /** The steps answered with an error. */
  readonly failing = new Set<string>();
  /** A new form's data provider, and whether it has an inactive version. */
  provider = '';
  inactive = true;

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const step = stepOf(name, args);
    this.steps.push(step);
    this.sent.push(args);
    if (this.failing.has(step)) return refused(`${step} refused`);
    const form = textAt(args, 'adobe_form_name') || textAt(args, 'object_name');
    switch (step) {
      case 'find': {
        const asked = textAt(args, 'query') || form;
        // The search answers names that begin like the one asked for, too.
        const items = [...this.forms]
          .filter(([each]) => each.startsWith(asked))
          .map(([each, facts]) => ({
            object_name: each,
            object_type: 'SFPF/5F',
            package: facts.package,
            uri:
              facts.kind === 'new'
                ? `/sap/bc/adt/formobjects/sfpf5f/${each.toLowerCase()}`
                : `/sap/bc/adt/vit/wb/object_type/sfpf5f/object_name/${each}`,
          }));
        return ok({ items });
      }
      case 'read source':
        return ok({
          source: JSON.stringify({
            generalInformation:
              this.provider === '' ? {} : { dataprovider: this.provider },
          }),
        });
      case 'read layout':
        return ok({ layout: '<held/>' });
      case 'read schema':
        return ok({ schema: '<xsd/>' });
      case 'read metadata':
        return ok({
          metadata: `<blue adtcore:version="${this.inactive ? 'inactive' : 'active'}"/>`,
        });
      case 'sql':
        return this.sql === undefined
          ? refused('not served')
          : ok({ rows: this.sql(textAt(args, 'sql_query')) });
      case 'create ADOBE_FORM':
        this.forms.set(form, {
          kind: 'new',
          package: textAt(args, 'package_name'),
        });
        return ok({ success: true });
      case 'delete ADOBE_FORM':
        // Compact's delete runs under the lock of its caller.
        if (name === 'HandlerWrite' && textAt(args, 'lock_handle') === '') {
          return refused('lock_handle is required');
        }
        this.forms.delete(form);
        return ok({ success: true });
      case 'update CLASS':
        this.classSource = textAt(args, 'source_code');
        return ok({ success: true });
      case 'run CLASS':
        return ok({ success: true, output: this.classOutput });
      default:
        return ok({ success: true, lock_handle: 'LOCK-1' });
    }
  }
}

/** The message SFP ends a run with here: a type, a class and a number. */
const MESSAGE = { MSGTYP: 'S', MSGID: 'ZZ', MSGNR: '001', MSGV1: 'a value' };

/** The form a recorded transaction names in `field`. */
function putOn(parameters: JsonObject, field: string): string[] {
  const table = parameters.USING_TAB;
  return (Array.isArray(table) ? table : [])
    .filter((row) => textAt(row, 'FNAM') === field)
    .map((row) => textAt(row, 'FVAL'));
}

/** `text` as SAP's version read answers it: rows of 254 bytes, each with its length and its bytes in base64. */
function rowsOf(text: string): [number, string][] {
  const bytes = Buffer.from(text);
  const rows: [number, string][] = [];
  for (let at = 0; at < bytes.length; at += 254) {
    const piece = Buffer.alloc(254);
    const length = bytes.copy(piece, 0, at, at + 254);
    rows.push([length, piece.toString('base64')]);
  }
  return rows;
}

/** What the reading class writes: a line per row of `text`. */
const classLines = (word: string, text: string): string[] =>
  rowsOf(text).map(([length, held]) => `AFL:${word} ${length} ${held}`);

/** An interface as SAP writes it, longer than one row. */
const INTERFACE = `<asx:abap><NAME>IV_TEXT</NAME><TYPENAME>CHAR30</TYPENAME>${'<Ä/>'.repeat(90)}</asx:abap>`;

/** An RFC destination: SFP does what its screens ask, and answers 1001 as SAP does on a good run. */
function destination(
  server: FormServer,
  modules: readonly string[] = [READ, TRANSACTION],
  sfp: 'works' | 'does nothing' = 'works',
  whole = '',
): FakeRfc {
  return {
    modules,
    calls: [],
    answer: (module, parameters) => {
      if (module === READ) {
        if (whole === '') {
          return { error: { message: 'failed', key: 'NO_VERSION' } };
        }
        return {
          outputs: {
            RDATA_TAB: rowsOf(whole).map(([length, held]) => ({
              LENGTH: length,
              FORM: { $base64: held },
            })),
          },
        };
      }
      if (module === READ_INTERFACE) {
        assert.equal(textAt(parameters, 'OBJECT_NAME'), 'ZIF');
        return {
          outputs: {
            RDATA_TAB: rowsOf(INTERFACE).map(([length, held]) => ({
              LENGTH: length,
              INTERFACE: { $base64: held },
            })),
          },
        };
      }
      const [code] = putOn(parameters, 'BDC_OKCODE');
      const names = putOn(parameters, 'D_FORM_NAME');
      if (sfp === 'works') {
        if (code === '=WB_DELETE') server.forms.delete(names[0] ?? '');
        else {
          server.forms.set(names.at(-1) ?? '', {
            kind: 'classic',
            package: '$TMP',
          });
        }
      }
      return { outputs: { SUBRC: 1001, MESS_TAB: [MESSAGE] } };
    },
  };
}

interface Answer {
  readonly summary: JsonObject;
  readonly data: JsonObject;
}

async function run(
  set: SetName,
  server: FormServer,
  args: JsonObject,
  environment: RunEnvironment = {},
): Promise<Answer> {
  const result = await runScript(codeOf(set), args, server, undefined, {
    writes: true,
    ...environment,
  });
  assert.ok(isObject(result), 'the script answers an object');
  assert.ok(isObject(result.summary) && isObject(result.data));
  return { summary: result.summary, data: result.data };
}

function serverWith(forms: Readonly<Record<string, Form>>): FormServer {
  const server = new FormServer();
  for (const [name, form] of Object.entries(forms))
    server.forms.set(name, form);
  return server;
}

const CLASSIC: Form = { kind: 'classic', package: '$TMP' };
const NEW: Form = { kind: 'new', package: 'ZDEMO' };
const WRITES = ['create', 'update', 'delete', 'activate', 'lock'];

/** No step of `server` wrote, and SFP did not run. */
function nothingWritten(server: FormServer, rfc?: FakeRfc): void {
  assert.deepEqual(
    server.steps.filter((step) =>
      WRITES.some((write) => step.startsWith(`${write} `)),
    ),
    [],
  );
  assert.deepEqual(
    (rfc?.calls ?? []).filter((call) => call.module === TRANSACTION),
    [],
  );
}

const base64 = (text: string): string =>
  Buffer.from(text)
    .toString('base64')
    .match(/.{1,20}/g)
    ?.join('\n') ?? '';

const LAYOUT_D = '<?xml version="1.0"?>\n<xdp>Größe — Ж</xdp>';
const LAYOUT_E = '<?xml version="1.0"?>\n<xdp>size</xdp>';
const WHOLE = [
  '<asx:abap><INTERFACE>ZIF</INTERFACE><CONTEXTT>',
  '<FPCONTEXTT><LANGUAGE>D</LANGUAGE><ID/><TEXT>A &amp; Ä</TEXT></FPCONTEXTT>',
  '<FPCONTEXTT><LANGUAGE>D</LANGUAGE><ID>7</ID><TEXT>of a node</TEXT></FPCONTEXTT>',
  '</CONTEXTT><LAYOUTT>',
  `<FPLAYOUTT><LANGUAGE>D</LANGUAGE><LAYOUT>${base64(LAYOUT_D)}</LAYOUT></FPLAYOUTT>`,
  `<FPLAYOUTT><LANGUAGE>E</LANGUAGE><LAYOUT>${base64(LAYOUT_E)}</LAYOUT></FPLAYOUTT>`,
  '</LAYOUTT></asx:abap>',
].join('');

for (const set of SETS) {
  describe(`adobe-form (${set}): read`, () => {
    it('a classic form, whole, over RFC: every layout by language, its interface, the rest as SAP writes it', async () => {
      const server = serverWith({ ZF: CLASSIC });
      const { summary, data } = await run(
        set,
        server,
        { action: 'read', name: 'zf' },
        {
          rfc: destination(server, [READ, READ_INTERFACE], 'works', WHOLE),
        },
      );
      assert.deepEqual(summary, {
        action: 'read',
        name: 'ZF',
        kind: 'classic',
        package: '$TMP',
        routes: ['adt', 'rfc-read'],
        version: 'active',
        languages: ['D', 'E'],
      });
      assert.equal(data.interface, 'ZIF');
      assert.equal(data.interface_document, INTERFACE);
      assert.deepEqual(data.descriptions, { D: 'A & Ä' });
      assert.deepEqual(data.layouts, [
        { language: 'D', layout: LAYOUT_D },
        { language: 'E', layout: LAYOUT_E },
      ]);
      const document = String(data.document);
      assert.ok(document.includes('of a node'));
      assert.ok(!document.includes(base64(LAYOUT_E)));
      assert.deepEqual(server.steps, ['find']);
    });

    it('a classic form with no active version is told so', async () => {
      const server = serverWith({ ZF: CLASSIC });
      await assert.rejects(
        run(
          set,
          server,
          { action: 'read', name: 'ZF' },
          { rfc: destination(server) },
        ),
        /ZF has no active version; read it with version inactive/,
      );
    });

    it('without RFC: the same, read by one temporary class, deleted at the end', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.classOutput = [
        ...classLines('F', WHOLE),
        ...classLines('I', INTERFACE),
        'AFL:END',
      ].join('\n');
      const { summary, data } = await run(set, server, {
        action: 'read',
        name: 'ZF',
      });
      assert.equal(summary.unread, undefined);
      assert.deepEqual(summary.routes, ['adt', 'class-read']);
      assert.equal(summary.class_deleted, true);
      assert.deepEqual(summary.languages, ['D', 'E']);
      assert.equal(data.interface, 'ZIF');
      assert.equal(data.interface_document, INTERFACE);
      assert.ok(String(data.document).includes('of a node'));
      assert.ok(server.steps.includes('delete CLASS'));
      assert.ok(server.classSource.includes(READ));
      assert.ok(server.classSource.includes(READ_INTERFACE));
    });

    it('over RFC without the interface read: the class reads the interface alone', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.classOutput = [...classLines('I', INTERFACE), 'AFL:END'].join(
        '\n',
      );
      const { summary, data } = await run(
        set,
        server,
        { action: 'read', name: 'ZF' },
        { rfc: destination(server, [READ], 'works', WHOLE) },
      );
      assert.deepEqual(
        new Set(Array.isArray(summary.routes) ? summary.routes : []),
        new Set(['adt', 'class-read', 'rfc-read']),
      );
      assert.equal(data.interface_document, INTERFACE);
      assert.ok(!server.classSource.includes(READ));
    });

    it('an interface that was not read is named in unread, the form answered', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.classOutput = [
        ...classLines('F', WHOLE),
        'AFL:NONE I',
        'AFL:END',
      ].join('\n');
      const { summary, data } = await run(set, server, {
        action: 'read',
        name: 'ZF',
      });
      assert.equal(Object.keys(summary)[0], 'unread');
      assert.match(JSON.stringify(summary.unread), /the interface ZIF: /);
      assert.equal(data.interface_document, undefined);
      assert.equal(data.interface, 'ZIF');
    });

    it('without RFC and temporary objects: one layout, and unread first names the languages left', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.sql = (statement) =>
        statement.includes('fplayoutt')
          ? [{ LANGUAGE: 'D' }, { LANGUAGE: 'E' }]
          : [{ INTERFACE: 'ZIF' }];
      const { summary, data } = await run(
        set,
        server,
        { action: 'read', name: 'ZF' },
        { temporary: NO_TEMPORARY },
      );
      assert.equal(Object.keys(summary)[0], 'unread');
      const text = JSON.stringify(summary.unread);
      assert.ok(text.includes("1 of the form's 2 layouts (D, E;"), text);
      assert.ok(text.includes(`an RFC destination with ${READ}`), text);
      assert.deepEqual(summary.routes, ['adt', 'sql']);
      assert.deepEqual(data, {
        interface: 'ZIF',
        layouts: [{ layout: '<held/>' }],
      });
    });

    it('a new form: its source, layout and schema by the tools', async () => {
      const server = serverWith({ ZN: NEW });
      server.provider = 'ZSD';
      const { summary, data } = await run(set, server, {
        action: 'read',
        name: 'ZN',
      });
      assert.equal(summary.kind, 'new');
      assert.deepEqual(summary.routes, ['adt']);
      assert.deepEqual(data, {
        source: { generalInformation: { dataprovider: 'ZSD' } },
        layout: '<held/>',
        schema: '<xsd/>',
      });
    });

    it('a name that only begins like the one asked for is not the form', async () => {
      const server = serverWith({ ZF_LONGER: CLASSIC });
      await assert.rejects(
        run(set, server, { action: 'read', name: 'ZF' }),
        /finds no Adobe form ZF;/,
      );
    });
  });

  describe(`adobe-form (${set}): a classic form's copy, create and delete`, () => {
    it('a copy runs SFP and is read back; its return code judges nothing', async () => {
      const server = serverWith({ ZF: CLASSIC });
      const rfc = destination(server);
      const { summary } = await run(
        set,
        server,
        {
          action: 'copy',
          name: 'ZG',
          source: 'ZF',
          package: '$TMP',
          activate: true,
        },
        { rfc },
      );
      assert.deepEqual(summary.routes, ['adt', 'sfp-transaction']);
      assert.equal(summary.activated, true);
      assert.deepEqual(server.steps, [
        'find',
        'find',
        'find',
        'activate ADOBE_FORM',
      ]);
      assert.deepEqual(putOn(rfc.calls[0]?.parameters ?? {}, 'BDC_OKCODE'), [
        '=WB_COPY',
        '=FB_GO_ON',
        '=TEMP',
      ]);
    });

    it('a transaction that made nothing is an error with its message, class and number', async () => {
      const server = serverWith({ ZF: CLASSIC });
      await assert.rejects(
        run(
          set,
          server,
          { action: 'copy', name: 'ZG', source: 'ZF', package: '$TMP' },
          { rfc: destination(server, [TRANSACTION], 'does nothing') },
        ),
        /did not make ZG: .*S ZZ\(001\) a value/,
      );
      await assert.rejects(
        run(
          set,
          server,
          { action: 'delete', name: 'ZF' },
          { rfc: destination(server, [TRANSACTION], 'does nothing') },
        ),
        /did not delete ZF: .*S ZZ\(001\) a value/,
      );
    });

    it('a create takes an interface of the type XML schema', async () => {
      const server = new FormServer();
      server.sql = () => [{ INTERFACE_TYPE: 'X' }];
      const rfc = destination(server);
      const { summary } = await run(
        set,
        server,
        {
          action: 'create',
          kind: 'classic',
          name: 'ZF',
          package: '$TMP',
          description: 'a form',
          interface: 'ZIF',
        },
        { rfc },
      );
      assert.deepEqual(summary.routes, ['adt', 'sql', 'sfp-transaction']);
      assert.deepEqual(
        putOn(rfc.calls[0]?.parameters ?? {}, 'D_INTERFACE_NAME'),
        ['ZIF'],
      );
    });

    it('a delete ends when the search no longer finds the form', async () => {
      const server = serverWith({ ZF: CLASSIC });
      const { summary } = await run(
        set,
        server,
        { action: 'delete', name: 'ZF' },
        { rfc: destination(server) },
      );
      assert.equal(summary.deleted, true);
      assert.deepEqual(server.steps, ['find', 'find']);
    });
  });

  describe(`adobe-form (${set}): refused with nothing written`, () => {
    const COPY = { action: 'copy', name: 'ZG', source: 'ZF', package: '$TMP' };
    const CREATE = {
      action: 'create',
      kind: 'classic',
      name: 'ZG',
      package: '$TMP',
      description: 'a form',
      interface: 'ZIF',
    };
    const UPDATE = {
      action: 'update',
      name: 'ZF',
      layouts: [{ language: 'E', layout: '<xdp/>' }],
    };
    const cases: {
      what: string;
      args: JsonObject;
      words: RegExp;
      modules?: readonly string[];
      noRfc?: true;
      sql?: JsonObject[];
      environment?: RunEnvironment;
    }[] = [
      {
        what: 'a copy with no RFC connection',
        args: COPY,
        noRfc: true,
        words: /no RFC one.*ABAP4_CALL_TRANSACTION on its allow list/,
      },
      {
        what: 'a copy with the module not allowed',
        args: COPY,
        modules: [READ],
        words: /ABAP4_CALL_TRANSACTION is not on the RFC destination's allow/,
      },
      {
        what: 'a delete with the module not allowed',
        args: { action: 'delete', name: 'ZF' },
        modules: [READ],
        words: /ABAP4_CALL_TRANSACTION is not on the RFC destination's allow/,
      },
      {
        what: 'a copy over an existing form',
        args: { ...COPY, name: 'ZN' },
        words: /ZN exists; copy overwrites none/,
      },
      {
        what: 'a create over an existing form',
        args: { ...CREATE, name: 'ZF' },
        words: /ZF exists; create overwrites none/,
      },
      {
        what: 'a copy of a new form',
        args: { ...COPY, source: 'ZN' },
        words: /ZN is a new form, which SFP does not copy/,
      },
      {
        what: 'a copy into a transportable package',
        args: { ...COPY, package: 'ZDEMO' },
        words: /for the package \$TMP alone, and this one is ZDEMO/,
      },
      {
        what: 'an update in a transportable package',
        args: { ...UPDATE, name: 'ZT' },
        words: /for the package \$TMP alone, and this one is ZDEMO/,
      },
      {
        what: 'a delete in a transportable package',
        args: { action: 'delete', name: 'ZT' },
        words: /for the package \$TMP alone, and this one is ZDEMO/,
      },
      {
        what: 'a create where no SQL read tells the type of the interface',
        args: CREATE,
        words: /only the SQL read tells.*--enable-data-tools/,
      },
      {
        what: 'a create with an interface of the dictionary',
        args: CREATE,
        sql: [{ INTERFACE_TYPE: '' }],
        words: /ZIF is not of the type XML schema/,
      },
      {
        what: 'a create with no such interface',
        args: CREATE,
        sql: [],
        words: /no active form interface ZIF/,
      },
      {
        what: 'an update with no temporary objects allowed',
        args: UPDATE,
        environment: { temporary: NO_TEMPORARY },
        words: /allows no temporary objects: start it with --allow-workaround/,
      },
      {
        what: 'an update of a classic form with a data provider',
        args: { action: 'update', name: 'ZF', data_provider: 'ZSD' },
        words: /update of a classic form takes no data_provider/,
      },
      {
        what: 'an update of a classic form with a text that is no document',
        args: { ...UPDATE, layouts: [{ language: 'E', layout: 'text' }] },
        words: /layouts\[0\]: layout must be the whole XDP document/,
      },
      {
        what: 'an update of a new form with layouts by language',
        args: { ...UPDATE, name: 'ZN' },
        words: /update of a new form takes no layouts/,
      },
      {
        what: 'an update of a new form on a server whose set does not write',
        args: { action: 'update', name: 'ZN', layout: '<xdp/>' },
        environment: { writes: false },
        words: /needs a server whose set writes/,
      },
      {
        what: 'a read with an argument of another action',
        args: { action: 'read', name: 'ZF', activate: true },
        words: /read takes no activate/,
      },
    ];
    for (const each of cases) {
      it(each.what, async () => {
        const server = serverWith({
          ZF: CLASSIC,
          ZN: NEW,
          ZT: { kind: 'classic', package: 'ZDEMO' },
        });
        const { sql } = each;
        if (sql !== undefined) server.sql = () => sql;
        const rfc = destination(server, each.modules);
        await assert.rejects(
          run(set, server, each.args, {
            ...(each.noRfc ? {} : { rfc }),
            ...each.environment,
          }),
          each.words,
        );
        nothingWritten(server, rfc);
      });
    }

    it('a search answered in another shape is no free name', async () => {
      const server = new FormServer();
      server.answer = async () => ok({ success: true });
      const rfc = destination(server);
      await assert.rejects(
        run(set, server, COPY, { rfc }),
        /answered in a shape this script does not read/,
      );
      nothingWritten(server, rfc);
    });
  });

  describe(`adobe-form (${set}): the layouts of a classic form`, () => {
    const layouts = [
      { language: 'D', layout: LAYOUT_D },
      { language: 'e', layout: LAYOUT_E },
    ];

    it('are written by one temporary class, deleted at the end; the languages left are named', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.classOutput = 'AFL:SAME D\nAFL:SAME E\nAFL:LEFT F\nAFL:END\n';
      const { summary } = await run(set, server, {
        action: 'update',
        name: 'ZF',
        layouts,
        activate: true,
      });
      assert.deepEqual(summary.written, ['D', 'E']);
      assert.deepEqual(summary.left, ['F']);
      assert.equal(summary.class_deleted, true);
      assert.equal(summary.activated, true);
      assert.deepEqual(summary.routes, ['adt', 'temporary-class']);
      assert.deepEqual(server.steps.slice(-2), [
        'delete CLASS',
        'activate ADOBE_FORM',
      ]);
      // The class carries each layout byte for byte.
      const held = server.classSource
        .split('METHOD layout_')
        .slice(1)
        .map((method) =>
          method
            .split('b64 && `')
            .slice(1)
            .map((piece) => piece.slice(0, piece.indexOf('`')))
            .join(''),
        )
        .map((each) => Buffer.from(each, 'base64').toString('utf8'));
      assert.deepEqual(held, [LAYOUT_D, LAYOUT_E]);
      assert.ok(
        server.classSource.split('\n').every((line) => line.length <= 255),
      );
    });

    for (const [what, output, words] of [
      [
        'a language the form has no layout in',
        'AFL:MISSING D\n',
        /ZF has no layout in the language D: .*nothing was written/,
      ],
      [
        "SAP's refusal",
        'AFL:ERROR CX_FP_API_REPOSITORY locked\n',
        /SAP refused the layouts of ZF: CX_FP_API_REPOSITORY locked; .*nothing was written/,
      ],
      [
        'a layout SAP does not hold as given',
        'AFL:SAME D\nAFL:OTHER E\nAFL:END\n',
        /does not hold the layout given in the language E/,
      ],
      [
        'an output cut short',
        'AFL:SAME D\n',
        /whether the layouts of ZF were written is not known/,
      ],
    ] as const) {
      it(`${what} is the run's error, the class deleted, nothing activated`, async () => {
        const server = serverWith({ ZF: CLASSIC });
        server.classOutput = output;
        await assert.rejects(
          run(set, server, {
            action: 'update',
            name: 'ZF',
            layouts,
            activate: true,
          }),
          words,
        );
        assert.equal(server.steps.at(-1), 'delete CLASS');
      });
    }

    it('a class that could not be deleted is named', async () => {
      const server = serverWith({ ZF: CLASSIC });
      server.classOutput = 'AFL:SAME D\nAFL:SAME E\nAFL:END\n';
      server.failing.add('delete CLASS');
      const { summary } = await run(set, server, {
        action: 'update',
        name: 'ZF',
        layouts,
      });
      assert.equal(summary.class_deleted, false);
      assert.ok(String(summary.class_delete_failed).includes('refused'));
      assert.ok(String(summary.class_name).startsWith('ZCL_TMP_AFL_'));
    });
  });

  describe(`adobe-form (${set}): a new form goes by the tools`, () => {
    it('create, update, activate and delete call no module and no class', async () => {
      const server = new FormServer();
      const rfc = destination(server);
      const created = await run(
        set,
        server,
        {
          action: 'create',
          kind: 'new',
          name: 'ZN',
          package: 'ZDEMO',
          description: 'a form',
          data_provider: 'ZSD',
          layout: '<xdp/>',
          transport: 'K1',
          activate: true,
        },
        { rfc },
      );
      assert.equal(created.summary.kind, 'new');
      assert.equal(created.summary.activated, true);
      for (const args of [
        { action: 'update', name: 'ZN', layout: '<xdp/>', transport: 'K1' },
        { action: 'activate', name: 'ZN' },
        { action: 'delete', name: 'ZN', transport: 'K1' },
      ]) {
        const { summary } = await run(set, server, args, { rfc });
        assert.deepEqual(summary.routes, ['adt']);
      }
      assert.deepEqual(rfc.calls, []);
      assert.ok(!server.steps.some((step) => step.endsWith(' CLASS')));
      const requests = server.sent.filter(
        (each) => textAt(each, 'transport_request') === 'K1',
      );
      assert.ok(requests.length >= 3, 'the transport goes with each write');
      assert.equal(server.forms.size, 0);
    });
  });
}

describe("adobe-form (compact): a new form's parts in the order SAP keeps them", () => {
  const update = async (server: FormServer, args: JsonObject) => {
    await run('compact', server, { action: 'update', name: 'ZN', ...args });
    return server.steps.slice(1);
  };

  it('an active form: its metadata first, which opens an inactive version', async () => {
    const server = serverWith({ ZN: NEW });
    server.inactive = false;
    assert.deepEqual(await update(server, { data_provider: 'ZSD' }), [
      'lock ADOBE_FORM',
      'read metadata',
      'read layout',
      'update ADOBE_FORM metadata',
      'update ADOBE_FORM layout',
      'update ADOBE_FORM source',
      'unlock ADOBE_FORM',
    ]);
  });

  it('a form with an inactive version gets no metadata write', async () => {
    const server = serverWith({ ZN: NEW });
    assert.deepEqual(
      await update(server, { data_provider: 'ZSD', layout: '<xdp/>' }),
      [
        'lock ADOBE_FORM',
        'read metadata',
        'update ADOBE_FORM layout',
        'update ADOBE_FORM source',
        'unlock ADOBE_FORM',
      ],
    );
  });

  it('a refused write releases the lock and is the error', async () => {
    const server = serverWith({ ZN: NEW });
    server.failing.add('update ADOBE_FORM layout');
    server.failing.add('unlock ADOBE_FORM');
    await assert.rejects(
      update(server, { layout: '<xdp/>' }),
      /update ADOBE_FORM layout refused/,
    );
    assert.equal(server.steps.at(-1), 'unlock ADOBE_FORM');
  });
});

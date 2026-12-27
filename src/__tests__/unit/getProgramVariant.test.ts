/**
 * `GetProgramVariant` over a connection that records each request and
 * answers the data preview: real adt-clients code (`getSqlQuery`), no SAP.
 * Pinned: the `VARID`, `VARIT` and `VARI` reads sent, the values answered
 * from real variants' rows (`tests/fixtures/clusters`), a variant that cannot
 * be decoded named first with its reason, the headers held to the pattern, a
 * failed later read named first; the table lists over the three tables, the
 * compact conditions keyed by its type; and, on the server, a denied table
 * refusing only the calls that read it, and a call refused first where the
 * data preview has no free-style read.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  handleGetProgramVariant,
  TOOL_DEFINITION,
} from '../../handlers/system/readonly/handleGetProgramVariant';
import { parseTableEntry } from '../../lib/access/accessLists';
import {
  accessCallOf,
  callReadsTable,
  checkedArgumentsOf,
} from '../../lib/access/checkedArguments';
import {
  listedAccessChecks,
  requestsAndTables,
} from '../../lib/access/listedAccessChecks';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { capabilityNotServedWords } from '../../lib/capabilities/capabilityCheck';
import * as variantValuesModule from '../../lib/clusters/variantValues';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { declareSystemKind } from '../../lib/systemKind';
import type { InnerRequest } from '../helpers/batchEnvelope';
import { batchStand } from '../helpers/batchStand';
import { type PreviewRow, previewXml } from '../helpers/longTextPreview';
import { repositoryRoot } from '../helpers/repoRoot';

const FREESTYLE = '/sap/bc/adt/datapreview/freestyle';

const HEADER_COLUMNS = [
  'VARIANT',
  'ENAME',
  'EDAT',
  'ETIME',
  'AENAME',
  'AEDAT',
  'AETIME',
  'PROTECTED',
  'ENVIRONMNT',
  'TRANSPORT',
];
const TEXT_COLUMNS = ['VARIANT', 'VTEXT'];
const VALUE_COLUMNS = ['VARIANT', 'SRTF2', 'CLUSTR', 'CLUSTD'];

interface VariantFixture {
  readonly report: string;
  readonly variant: string;
  readonly rows: readonly {
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly Readonly<Record<string, string>>[];
}

function fixture(name: string): VariantFixture {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'clusters',
        name,
      ),
      'utf8',
    ),
  );
}

const SMALL = fixture('VARI_VA_RMVKON00_MBW_ABR.json');
const OLD = fixture('VARI_VA_RFTBDF07_SAP_ALL.json');

/** A header row of the variant `name`, its users placeholders. */
function headerRow(name: string, over: Partial<PreviewRow> = {}): PreviewRow {
  return {
    VARIANT: name,
    ENAME: 'SAPUSER01',
    EDAT: '20241016',
    ETIME: '101500',
    AENAME: 'SAPUSER02',
    AEDAT: '20241017',
    AETIME: '090000',
    PROTECTED: '',
    ENVIRONMNT: 'A',
    TRANSPORT: '',
    ...over,
  };
}

/** The `VARI` rows of `f` under `name`, `SRTF2` with the preview's trailing blank. */
function valueRows(f: VariantFixture, name = f.variant): PreviewRow[] {
  return f.rows.map((row) => ({
    VARIANT: name,
    SRTF2: `${row.SRTF2} `,
    CLUSTR: row.CLUSTR,
    CLUSTD: row.CLUSTD,
  }));
}

/** A connection answering each read from its rows; every body recorded. */
function variantConnection(
  headers: readonly PreviewRow[],
  values: readonly PreviewRow[],
  texts: readonly PreviewRow[] = [],
  failing?: 'VARI' | 'VARIT',
) {
  const bodies: string[] = [];
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      let body = '';
      if (options.url.startsWith(FREESTYLE)) {
        const sent = String(options.data);
        bodies.push(sent);
        const flatSent = flat(sent);
        const table = flatSent.includes('FROM VARIT ')
          ? 'VARIT'
          : flatSent.includes('FROM VARI ')
            ? 'VARI'
            : 'VARID';
        if (table === failing) {
          throw Object.assign(new Error('Request failed with status 500'), {
            response: {
              status: 500,
              statusText: 'Internal Server Error',
              data: '<html><body>Server error</body></html>',
              headers: { 'content-type': 'text/html' },
            },
          });
        }
        body =
          table === 'VARI'
            ? previewXml(VALUE_COLUMNS, values)
            : table === 'VARIT'
              ? previewXml(TEXT_COLUMNS, texts)
              : previewXml(HEADER_COLUMNS, headers);
      }
      // The body is text; `T` is the caller's view of it, which a replay
      // does not narrow — the assertion every fake connection makes.
      return {
        data: body as T,
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/xml' },
      };
    },
  };
  declareSystemKind(connection, 'onprem');
  const context: HandlerContext = { connection, logger: undefined };
  return { context, bodies };
}

function payloadOf(answered: { content?: Array<{ text?: string }> }) {
  const [first] = answered.content ?? [];
  return JSON.parse(first?.text ?? 'null');
}

const flat = (sql: string) => sql.split('\r\n').join(' ').split('\n').join(' ');

const parse = (args: Record<string, unknown>) =>
  TOOL_DEFINITION.inputSchema.parse(args);

describe('GetProgramVariant reads VARID, then VARIT and VARI', () => {
  it('a variant: three reads, the header, its text and every value answered', async () => {
    const { context, bodies } = variantConnection(
      [headerRow('MBW_ABR')],
      valueRows(SMALL),
      [{ VARIANT: 'MBW_ABR', VTEXT: 'Monthly run' }],
    );
    const answered = await handleGetProgramVariant(
      context,
      parse({ program: 'rmvkon00', variant: 'mbw_abr', language: 'E' }),
    );
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    const [head, text, values] = bodies.map(flat);
    assert.equal(bodies.length, 3);
    assert.ok(
      head?.includes(
        "FROM VARID WHERE REPORT = 'RMVKON00' AND VARIANT = 'MBW_ABR'",
      ),
      head,
    );
    assert.ok(
      text?.includes(
        "FROM VARIT WHERE LANGU = 'E' AND REPORT = 'RMVKON00' AND VARIANT = 'MBW_ABR'",
      ),
      text,
    );
    assert.ok(
      values?.includes(
        "FROM VARI WHERE RELID = 'VA' AND REPORT = 'RMVKON00' AND VARIANT = 'MBW_ABR'",
      ),
      values,
    );
    assert.equal(
      bodies.some((b) => b.includes('ORDER BY')),
      false,
    );
    const payload = payloadOf(answered);
    assert.equal(payload.unread, undefined);
    assert.equal(payload.program, 'RMVKON00');
    const [variant] = payload.variants;
    assert.equal(variant.variant, 'MBW_ABR');
    assert.equal(variant.text, 'Monthly run');
    assert.equal(variant.created_by, 'SAPUSER01');
    assert.equal(variant.changed_on, '20241017');
    assert.equal(variant.protected, false);
    assert.equal(variant.values.length, 16);
    assert.deepEqual(
      variant.values.find((v: { name: string }) => v.name === 'SO_BUKRS'),
      {
        kind: 'select-option',
        name: 'SO_BUKRS',
        ranges: [{ sign: 'I', option: 'EQ', low: '0001', high: '' }],
      },
    );
    assert.deepEqual(
      variant.values.find((v: { name: string }) => v.name === 'PA_TXDAT'),
      { kind: 'parameter', name: 'PA_TXDAT', value: '20241016' },
    );
  });

  it('no language: no text key, VARIT not read', async () => {
    const { context, bodies } = variantConnection(
      [headerRow('MBW_ABR', { PROTECTED: 'X' })],
      valueRows(SMALL),
    );
    const payload = payloadOf(
      await handleGetProgramVariant(context, parse({ program: 'RMVKON00' })),
    );
    assert.equal(bodies.length, 2);
    assert.equal(
      bodies.some((b) => flat(b).includes('FROM VARIT')),
      false,
    );
    assert.equal('text' in payload.variants[0], false);
    assert.equal(payload.variants[0].protected, true);
  });

  it('no VARIT row in the language: no text key; an empty VARIT text: an empty text', async () => {
    const { context } = variantConnection(
      [headerRow('MBW_ABR'), headerRow('Z_EMPTY')],
      [...valueRows(SMALL), ...valueRows(SMALL, 'Z_EMPTY')],
      [{ VARIANT: 'Z_EMPTY', VTEXT: '' }],
    );
    const payload = payloadOf(
      await handleGetProgramVariant(
        context,
        parse({ program: 'RMVKON00', language: 'E' }),
      ),
    );
    const [noRow, empty] = payload.variants;
    assert.equal(noRow.variant, 'MBW_ABR');
    assert.equal('text' in noRow, false);
    assert.equal(empty.variant, 'Z_EMPTY');
    assert.equal(empty.text, '');
  });

  it('a refused element does not withhold the variant: named first, the others answered; an unmeasured type named', async (t) => {
    t.mock.method(variantValuesModule, 'variantValues', () => ({
      ok: true,
      value: {
        values: [{ kind: 'parameter', name: 'P_RAW', value: 'AB' }],
        refused: [{ element: 'S_FREE', reason: 'element-kind-not-measured' }],
        unmeasured: [{ element: 'P_RAW', type: 'X' }],
      },
    }));
    const { context } = variantConnection(
      [headerRow('MBW_ABR')],
      valueRows(SMALL),
    );
    const payload = payloadOf(
      await handleGetProgramVariant(context, parse({ program: 'RMVKON00' })),
    );
    assert.deepEqual(Object.keys(payload).slice(0, 2), [
      'elements_unread',
      'unmeasured',
    ]);
    assert.equal(payload.unread, undefined);
    assert.deepEqual(payload.elements_unread, [
      {
        variant: 'MBW_ABR',
        element: 'S_FREE',
        reason: 'element-kind-not-measured',
        words: payload.elements_unread[0].words,
      },
    ]);
    assert.ok(payload.elements_unread[0].words.includes('deep table'));
    assert.equal(payload.unmeasured[0].element, 'P_RAW');
    assert.equal(payload.unmeasured[0].type, 'X');
    assert.ok(payload.unmeasured[0].words.includes('not compared'));
    assert.deepEqual(payload.variants[0].values, [
      { kind: 'parameter', name: 'P_RAW', value: 'AB' },
    ]);
  });

  it('values false: the headers alone, VARI not read', async () => {
    const { context, bodies } = variantConnection([headerRow('MBW_ABR')], []);
    const payload = payloadOf(
      await handleGetProgramVariant(
        context,
        parse({ program: 'RMVKON00', values: false }),
      ),
    );
    assert.equal(bodies.length, 1);
    assert.equal(payload.variants[0].values, undefined);
  });

  it('no variant selected: nothing more is read, none answered', async () => {
    const { context, bodies } = variantConnection([], []);
    const payload = payloadOf(
      await handleGetProgramVariant(
        context,
        parse({ program: 'ZNONE', language: 'E' }),
      ),
    );
    assert.equal(bodies.length, 1);
    assert.deepEqual(payload, { program: 'ZNONE', variants: [] });
  });

  it('a version-05 variant is named first with its reason; the others answered', async () => {
    const { context } = variantConnection(
      [headerRow('SAP_ALL'), headerRow('MBW_ABR')],
      [...valueRows(OLD, 'SAP_ALL'), ...valueRows(SMALL)],
    );
    const payload = payloadOf(
      await handleGetProgramVariant(context, parse({ program: 'RMVKON00' })),
    );
    assert.deepEqual(Object.keys(payload)[0], 'unread');
    assert.deepEqual(payload.unread, [
      {
        variant: 'SAP_ALL',
        reason: 'version-not-measured',
        words: payload.unread[0].words,
      },
    ]);
    assert.ok(payload.unread[0].words.includes('05'));
    assert.deepEqual(
      payload.variants.map((v: { variant: string }) => v.variant),
      ['MBW_ABR'],
    );
  });

  it('a variant VARID names and VARI holds no values for: named, values-not-stored', async () => {
    const { context } = variantConnection([headerRow('MBW_ABR')], []);
    const payload = payloadOf(
      await handleGetProgramVariant(context, parse({ program: 'RMVKON00' })),
    );
    assert.equal(payload.unread[0].reason, 'values-not-stored');
    assert.ok(payload.unread[0].words.includes('VARI holds no values'));
    assert.deepEqual(payload.variants, []);
  });

  it('a failed VARI read: the headers answered, the failure named first', async () => {
    const { context, bodies } = variantConnection(
      [headerRow('MBW_ABR')],
      valueRows(SMALL),
      [],
      'VARI',
    );
    const answered = await handleGetProgramVariant(
      context,
      parse({ program: 'RMVKON00' }),
    );
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    const payload = payloadOf(answered);
    assert.equal(bodies.length, 2);
    assert.deepEqual(Object.keys(payload)[0], 'failed');
    assert.equal(payload.failed[0].table, 'VARI');
    assert.ok(payload.failed[0].words.includes('their values are not'));
    assert.equal(typeof payload.failed[0].error, 'object');
    assert.equal(payload.variants[0].variant, 'MBW_ABR');
    assert.equal(payload.variants[0].values, undefined);
  });

  it('a failed VARIT read: the values answered without texts, the failure named first', async () => {
    const { context, bodies } = variantConnection(
      [headerRow('MBW_ABR')],
      valueRows(SMALL),
      [],
      'VARIT',
    );
    const payload = payloadOf(
      await handleGetProgramVariant(
        context,
        parse({ program: 'RMVKON00', language: 'E' }),
      ),
    );
    assert.equal(bodies.length, 3);
    assert.deepEqual(Object.keys(payload)[0], 'failed');
    assert.equal(payload.failed[0].table, 'VARIT');
    assert.equal('text' in payload.variants[0], false);
    assert.equal(payload.variants[0].values.length, 16);
  });

  it("a pattern goes as LIKE, and a variant only LIKE's `_` matched is dropped; sorted by name", async () => {
    const { context, bodies } = variantConnection(
      [headerRow('Z_B1'), headerRow('ZXA1'), headerRow('Z_A1')],
      [...valueRows(SMALL, 'Z_A1'), ...valueRows(SMALL, 'Z_B1')],
    );
    const payload = payloadOf(
      await handleGetProgramVariant(
        context,
        parse({ program: 'RMVKON00', variant: 'z_*' }),
      ),
    );
    assert.ok(flat(bodies[0] ?? '').includes("VARIANT LIKE 'Z_%'"));
    assert.deepEqual(
      payload.variants.map((v: { variant: string }) => v.variant),
      ['Z_A1', 'Z_B1'],
    );
    assert.equal(payload.unread, undefined);
  });

  it('a quote is doubled; a blank variant reads every variant', async () => {
    const { context, bodies } = variantConnection([], []);
    await handleGetProgramVariant(
      context,
      parse({ program: "Z'PROG", variant: ' ' }),
    );
    const sent = flat(bodies[0] ?? '');
    assert.ok(sent.includes("REPORT = 'Z''PROG'"), sent);
    assert.equal(sent.includes('VARIANT ='), false, sent);
    assert.equal(sent.includes('VARIANT LIKE'), false, sent);
  });

  it('refused by its schema: no program, a control character, an ISO language', () => {
    const refusal = (args: Record<string, unknown>) => {
      const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
      return parsed.success
        ? undefined
        : parsed.error.issues.map((i) => i.message).join('; ');
    };
    assert.notEqual(refusal({}), undefined);
    assert.equal(refusal({ program: ' ' }), 'program is required');
    assert.equal(
      refusal({ program: 'ZP\r\n* x' }),
      'program holds no control character',
    );
    assert.equal(
      refusal({ program: 'ZP', variant: 'a\tb' }),
      'variant holds no control character',
    );
    assert.ok(
      refusal({ program: 'ZP', language: 'EN' })?.includes('not an ISO code'),
    );
    assert.equal(refusal({ program: 'ZP', language: 'E' }), undefined);
  });
});

describe('the table lists speak for the tables GetProgramVariant reads', () => {
  const checked = checkedArgumentsOf(TOOL_DEFINITION, new Set());
  const callOf = (args: Record<string, unknown>) => {
    assert.ok(checked !== undefined);
    const made = accessCallOf('GetProgramVariant', checked, args);
    assert.ok(made !== undefined);
    return made;
  };

  it('only the tables the call reads: VARIT with a language, VARI unless its values are declined', () => {
    const tablesOf = (args: Record<string, unknown>) =>
      callOf(args).tables.map((t) => t.value);
    assert.deepEqual(tablesOf({ program: 'X', language: 'E' }), [
      'VARID',
      'VARIT',
      'VARI',
    ]);
    assert.deepEqual(tablesOf({ program: 'X' }), ['VARID', 'VARI']);
    assert.deepEqual(tablesOf({ program: 'X', values: false }), ['VARID']);
    assert.deepEqual(tablesOf({ program: 'X', values: false, language: 'E' }), [
      'VARID',
      'VARIT',
    ]);
  });

  it('a denied VARI refuses the call; a list allowing only two of the three too', async () => {
    const call = callOf({ program: 'X', language: 'E' });
    const denied = await requestsAndTables(call, {
      deniedTables: [parseTableEntry('VARI', 'denied-tables')],
    });
    assert.equal(denied.allowed, false);
    const partly = await requestsAndTables(call, {
      allowedTables: ['VARID', 'VARI'].map((t) =>
        parseTableEntry(t, 'allowed-tables'),
      ),
    });
    assert.equal(partly.allowed, false);
    const all = await requestsAndTables(call, {
      allowedTables: ['VARID', 'VARIT', 'VARI'].map((t) =>
        parseTableEntry(t, 'allowed-tables'),
      ),
    });
    assert.equal(all.allowed, true);
  });
});

describe("HandlerRead's variant conditions hold for PROGRAM_VARIANT alone", () => {
  it('VARIT with a language, VARI unless declined; another type is not held to them', () => {
    const variant = { object_type: 'PROGRAM_VARIANT', parent_name: 'X' };
    assert.equal(callReadsTable('HandlerRead', variant, 'VARIT'), false);
    assert.equal(
      callReadsTable(
        'HandlerRead',
        { ...variant, variant_language: 'E' },
        'VARIT',
      ),
      true,
    );
    assert.equal(
      callReadsTable(
        'HandlerRead',
        { ...variant, variant_values: false },
        'VARI',
      ),
      false,
    );
    assert.equal(callReadsTable('HandlerRead', variant, 'VARI'), true);
    // Not PROGRAM_VARIANT: the variant arguments decide nothing.
    assert.equal(
      callReadsTable(
        'HandlerRead',
        { object_type: 'FORM', variant_values: false },
        'VARI',
      ),
      true,
    );
  });
});

describe('on the server, a denied VARIT refuses only the calls that read it', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });
  const textOf = (answer: { content?: Array<{ text?: string }> }) =>
    (answer.content ?? []).map((p) => p.text ?? '').join('\n');
  const CASES = [
    {
      tool: 'GetProgramVariant',
      without: { program: 'ZPROG' },
      with: { program: 'ZPROG', language: 'E' },
    },
    {
      tool: 'HandlerRead',
      without: { object_type: 'PROGRAM_VARIANT', parent_name: 'ZPROG' },
      with: {
        object_type: 'PROGRAM_VARIANT',
        parent_name: 'ZPROG',
        variant_language: 'E',
      },
    },
  ] as const;

  for (const c of CASES) {
    for (const asked of ['without', 'with'] as const) {
      it(`${c.tool} ${asked} a language: ${asked === 'with' ? 'refused, nothing sent' : 'served'}`, async () => {
        process.env.SAP_SYSTEM_TYPE = 'onprem';
        const sent: InnerRequest[] = [];
        const s = await batchStand({
          tools: [c.tool],
          accessChecks: listedAccessChecks({
            deniedTables: [parseTableEntry('VARIT', 'denied-tables')],
          }),
          part: (inner) => {
            sent.push(inner);
            return { status: 200, body: '' };
          },
        });
        const answer = await s.call(c.tool, c[asked]);
        const previewed =
          sent.some((r) => r.url.startsWith(FREESTYLE)) ||
          s.built
            .flatMap((fake) => fake.envelopes)
            .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE)));
        if (asked === 'with') {
          assert.equal(answer.isError, true, textOf(answer));
          assert.ok(
            textOf(answer).includes('table_not_allowed'),
            textOf(answer),
          );
          assert.ok(textOf(answer).includes('VARIT'), textOf(answer));
          assert.equal(previewed, false);
        } else {
          // Past the table lists: the core call reads the preview; the
          // compact one, a background read, needs a session this stand has
          // not — either way no table refusal.
          assert.equal(
            textOf(answer).includes('table_not_allowed'),
            false,
            textOf(answer),
          );
          if (c.tool === 'GetProgramVariant') {
            assert.equal(previewed, true, textOf(answer));
          }
        }
        await s.close();
      });
    }
  }
});

describe('on the server, GetProgramVariant is refused first where the free-style read is not served', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });

  const NO_FREESTYLE =
    '<?xml version="1.0" encoding="utf-8"?><app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom"><app:workspace><atom:title>Data Preview</atom:title><app:collection href="/sap/bc/adt/datapreview/ddic"/></app:workspace></app:service>';

  it('the refusal in its words, nothing sent to the preview', async () => {
    process.env.SAP_SYSTEM_TYPE = 'onprem';
    const sent: InnerRequest[] = [];
    const s = await batchStand({
      tools: ['GetProgramVariant'],
      part: (inner) => {
        if (inner.url.startsWith('/sap/bc/adt/discovery')) {
          return { status: 200, body: NO_FREESTYLE };
        }
        sent.push(inner);
        return { status: 200, body: '' };
      },
    });
    const call = { program: 'ZPROG' };
    await s.call('GetProgramVariant', call);
    sent.length = 0;
    const before = s.built.flatMap((fake) => fake.envelopes).length;
    const answer = await s.call('GetProgramVariant', call);
    assert.equal(answer.isError, true);
    const text = (answer.content ?? []).map((p) => p.text ?? '').join('\n');
    assert.ok(
      text.includes(capabilityNotServedWords('datapreview/freestyle')),
      text,
    );
    assert.equal(
      sent.some((r) => r.url.startsWith(FREESTYLE)) ||
        s.built
          .flatMap((fake) => fake.envelopes)
          .slice(before)
          .some((e) => e.parts.some((p) => p.url.startsWith(FREESTYLE))),
      false,
    );
    await s.close();
  });
});

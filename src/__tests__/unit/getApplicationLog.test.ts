/**
 * `GetApplicationLog` over a connection that records each request and
 * answers the data preview: real adt-clients code (`getSqlQuery`), no SAP.
 * Pinned: the `BALHDR`, `BALDAT` (joined on the handle) and `T100` reads
 * sent, the messages answered from a real log's rows
 * (`tests/fixtures/clusters`) with their texts filled, a log that cannot be
 * decoded named first with its number and reason, the headers held to the
 * patterns; the table lists over the three tables; and, on the server, a
 * call refused first with nothing sent where the system's discovery lists
 * the data preview without its free-style read.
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
  handleGetApplicationLog,
  TOOL_DEFINITION,
} from '../../handlers/system/readonly/handleGetApplicationLog';
import { parseTableEntry } from '../../lib/access/accessLists';
import {
  accessCallOf,
  checkedArgumentsOf,
} from '../../lib/access/checkedArguments';
import { requestsAndTables } from '../../lib/access/listedAccessChecks';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { capabilityNotServedWords } from '../../lib/capabilities/capabilityCheck';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { declareSystemKind } from '../../lib/systemKind';
import type { InnerRequest } from '../helpers/batchEnvelope';
import { batchStand } from '../helpers/batchStand';
import { type PreviewRow, previewXml } from '../helpers/longTextPreview';
import { repositoryRoot } from '../helpers/repoRoot';

const FREESTYLE = '/sap/bc/adt/datapreview/freestyle';

const HEADER_COLUMNS = [
  'LOGNUMBER',
  'LOG_HANDLE',
  'OBJECT',
  'SUBOBJECT',
  'EXTNUMBER',
  'ALDATE',
  'ALTIME',
  'ALUSER',
  'ALTCODE',
  'ALPROG',
  'MSG_CNT_AL',
  'MSG_CNT_A',
  'MSG_CNT_E',
  'MSG_CNT_W',
  'MSG_CNT_I',
  'MSG_CNT_S',
] as const;
const DATA_COLUMNS = ['LOG_HANDLE', 'BLOCK', 'SRTF2', 'CLUSTR', 'CLUSTD'];
const TEXT_COLUMNS = ['ARBGB', 'MSGNR', 'TEXT'];

interface LogFixture {
  readonly log_handle: string;
  readonly lognumber: string;
  readonly rows: readonly {
    readonly BLOCK: string;
    readonly SRTF2: string;
    readonly CLUSTR: string;
    readonly CLUSTD: string;
  }[];
  readonly expected: readonly Readonly<Record<string, string>>[];
}

function fixture(name: string): LogFixture {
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

const SMALL = fixture('BALDAT_00000000000013235115.json');
const LARGE = fixture('BALDAT_00000000000007697093.json');

/** A header row of the log of `f`, its user the placeholder. */
function headerRow(f: LogFixture, over: Partial<PreviewRow> = {}): PreviewRow {
  return {
    LOGNUMBER: f.lognumber,
    LOG_HANDLE: f.log_handle,
    OBJECT: 'ZOBJ',
    SUBOBJECT: 'ZSUB',
    EXTNUMBER: 'ext id',
    ALDATE: '20261124',
    ALTIME: '090402',
    ALUSER: 'SAPUSER01',
    ALTCODE: '',
    ALPROG: 'ZPROG',
    MSG_CNT_AL: String(f.expected.length).padStart(6, '0'),
    MSG_CNT_A: '000000',
    MSG_CNT_E: '000000',
    MSG_CNT_W: '000000',
    MSG_CNT_I: '000000',
    MSG_CNT_S: String(f.expected.length).padStart(6, '0'),
    ...over,
  };
}

/** The `BALDAT` rows of `f`, `SRTF2` with the preview's trailing blank. */
function dataRows(f: LogFixture, handle = f.log_handle): PreviewRow[] {
  return f.rows.map((row) => ({
    LOG_HANDLE: handle,
    BLOCK: row.BLOCK,
    SRTF2: `${row.SRTF2} `,
    CLUSTR: row.CLUSTR,
    CLUSTD: row.CLUSTD,
  }));
}

/** A connection answering each read from its rows; every body recorded. */
function logConnection(
  headers: readonly PreviewRow[],
  data: readonly PreviewRow[],
  texts: readonly PreviewRow[] = [],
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
        body = sent.includes('FROM BALDAT')
          ? previewXml(DATA_COLUMNS, data)
          : sent.includes('FROM T100')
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

describe('GetApplicationLog reads BALHDR, BALDAT joined on the handle, then T100', () => {
  it('a log: three reads, the header and every message answered, texts filled', async () => {
    const { context, bodies } = logConnection(
      [headerRow(SMALL)],
      [...dataRows(SMALL)].reverse(),
      [
        { ARBGB: 'SWF_RUN_SERVICES', MSGNR: '054', TEXT: 'Run & started' },
        { ARBGB: 'SWF_RUN_SERVICES', MSGNR: '038', TEXT: '&2 &3 (&1)' },
      ],
    );
    const answered = await handleGetApplicationLog(
      context,
      parse({ object: 'zobj', language: 'E' }),
    );
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    const [hdr, dat, t100] = bodies.map(flat);
    assert.equal(bodies.length, 3);
    assert.ok(hdr?.includes("FROM BALHDR WHERE OBJECT = 'ZOBJ'"), hdr);
    assert.ok(
      dat?.includes(
        'FROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE',
      ),
      dat,
    );
    assert.ok(
      dat?.includes("WHERE BALDAT~RELID = 'AL' AND BALHDR~OBJECT = 'ZOBJ'"),
      dat,
    );
    assert.ok(t100?.includes("FROM T100 WHERE SPRSL = 'E'"), t100);
    assert.ok(
      t100?.includes(
        "ARBGB = 'SWF_RUN_SERVICES' AND MSGNR IN ('054', '055', '038')",
      ),
      t100,
    );
    assert.equal(
      bodies.some((b) => b.includes('ORDER BY')),
      false,
    );
    const payload = payloadOf(answered);
    assert.equal(payload.unread, undefined);
    const [log] = payload.logs;
    assert.equal(log.log_number, SMALL.lognumber);
    assert.equal(log.user, 'SAPUSER01');
    assert.equal(log.counts.all, 3);
    assert.deepEqual(
      log.messages.map((m: { number: string; id: string; msgno: string }) => [
        m.number,
        m.id,
        m.msgno,
      ]),
      SMALL.expected.map((e) => [e.MSGNUMBER, e.ID, e.NUMBER]),
    );
    const [first, second, third] = log.messages;
    assert.equal(first.text, 'Run 1 started');
    assert.equal(second.text, undefined);
    assert.equal(third.text, '/WF/JOBS WIM_ACTION (1)');
    assert.equal(first.context.structure, 'SWF_APP_LOG_CONTEXT_S');
  });

  it('no language: no texts, T100 not read', async () => {
    const { context, bodies } = logConnection(
      [headerRow(LARGE)],
      dataRows(LARGE),
    );
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ log_number: '7697093' })),
    );
    assert.equal(bodies.length, 2);
    assert.ok(
      flat(bodies[0] ?? '').includes("LOGNUMBER = '00000000000007697093'"),
    );
    assert.equal(payload.logs[0].messages.length, 405);
    assert.ok(
      payload.logs[0].messages.every(
        (m: { text?: string }) => m.text === undefined,
      ),
    );
  });

  it('messages false: the headers alone, BALDAT not read', async () => {
    const { context, bodies } = logConnection([headerRow(SMALL)], []);
    const payload = payloadOf(
      await handleGetApplicationLog(
        context,
        parse({ object: 'ZOBJ', messages: false, language: 'E' }),
      ),
    );
    assert.equal(bodies.length, 1);
    assert.equal(payload.logs[0].messages, undefined);
  });

  it('no header selected: BALDAT is not read, no log answered', async () => {
    const { context, bodies } = logConnection([], []);
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ object: 'NONE*' })),
    );
    assert.equal(bodies.length, 1);
    assert.deepEqual(payload, { logs: [] });
  });

  it('a log without messages: answered empty, BALDAT not read', async () => {
    const { context, bodies } = logConnection(
      [headerRow(SMALL, { MSG_CNT_AL: '000000' })],
      [],
    );
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ object: 'ZOBJ' })),
    );
    assert.equal(bodies.length, 1);
    assert.deepEqual(payload.logs[0].messages, []);
  });

  it('a log whose rows cannot be decoded is named first, with its number and reason', async () => {
    const broken = dataRows(SMALL).filter((_, i) => i !== 1);
    const { context } = logConnection(
      [headerRow(SMALL), headerRow(LARGE)],
      [...broken, ...dataRows(LARGE)],
    );
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ object: 'ZOBJ' })),
    );
    assert.deepEqual(Object.keys(payload)[0], 'unread');
    assert.equal(payload.unread.length, 1);
    assert.equal(payload.unread[0].log_number, SMALL.lognumber);
    assert.equal(payload.unread[0].reason, 'row-number-gap');
    assert.ok(payload.unread[0].words.length > 0);
    assert.deepEqual(
      payload.logs.map((l: { log_number: string }) => l.log_number),
      [LARGE.lognumber],
    );
  });

  it('a log with messages and no rows is named unread', async () => {
    const { context } = logConnection([headerRow(SMALL)], []);
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ object: 'ZOBJ' })),
    );
    assert.equal(payload.unread[0].reason, 'no-rows');
  });

  it("a pattern goes as LIKE, and an object only LIKE's `_` matched is dropped", async () => {
    const { context, bodies } = logConnection(
      [
        headerRow(SMALL, { OBJECT: 'Z_A1' }),
        headerRow(LARGE, { OBJECT: 'ZXA1' }),
      ],
      dataRows(SMALL),
    );
    const payload = payloadOf(
      await handleGetApplicationLog(context, parse({ object: 'Z_A*' })),
    );
    assert.ok(flat(bodies[0] ?? '').includes("OBJECT LIKE 'Z_A%'"));
    assert.deepEqual(
      payload.logs.map((l: { object: string }) => l.object),
      ['Z_A1'],
    );
    // Dropped, not named unread: the header is outside the selection.
    assert.equal(payload.unread, undefined);
  });

  it('the dates bound ALDATE; the external ID keeps its case; a quote is doubled', async () => {
    const { context, bodies } = logConnection([], []);
    await handleGetApplicationLog(
      context,
      parse({
        external_id: "Ext'1",
        date_from: '20260101',
        date_to: '20261231',
      }),
    );
    const sent = flat(bodies[0] ?? '');
    assert.ok(sent.includes("EXTNUMBER = 'Ext''1'"), sent);
    assert.ok(sent.includes("ALDATE >= '20260101'"), sent);
    assert.ok(sent.includes("ALDATE <= '20261231'"), sent);
  });

  it('refused by its schema: no criterion, a date not as YYYYMMDD', () => {
    const refusal = (args: Record<string, unknown>) => {
      const parsed = TOOL_DEFINITION.inputSchema.safeParse(args);
      return parsed.success
        ? undefined
        : parsed.error.issues.map((i) => i.message).join('; ');
    };
    assert.ok(refusal({})?.startsWith('at least one of'));
    assert.ok(
      refusal({ object: ' ', language: 'E' })?.startsWith('at least one of'),
    );
    assert.equal(
      refusal({ date_from: '2026-01-01' }),
      'date_from is a date as YYYYMMDD',
    );
    assert.equal(refusal({ user: 'X' }), undefined);
  });
});

describe('the table lists speak for the tables GetApplicationLog reads', () => {
  const checked = checkedArgumentsOf(TOOL_DEFINITION, new Set());
  const call = (() => {
    assert.ok(checked !== undefined);
    const made = accessCallOf('GetApplicationLog', checked, { object: 'X' });
    assert.ok(made !== undefined);
    return made;
  })();

  it('BALHDR, BALDAT and T100 are named whatever the arguments', () => {
    assert.deepEqual(
      call.tables.map((t) => t.value),
      ['BALHDR', 'BALDAT', 'T100'],
    );
  });

  it('a denied BALDAT refuses the call; a list allowing only two of the three too', async () => {
    const denied = await requestsAndTables(call, {
      deniedTables: [parseTableEntry('BALDAT', 'denied-tables')],
    });
    assert.equal(denied.allowed, false);
    const partly = await requestsAndTables(call, {
      allowedTables: [
        parseTableEntry('BALHDR', 'allowed-tables'),
        parseTableEntry('BALDAT', 'allowed-tables'),
      ],
    });
    assert.equal(partly.allowed, false);
    const all = await requestsAndTables(call, {
      allowedTables: ['BALHDR', 'BALDAT', 'T100'].map((t) =>
        parseTableEntry(t, 'allowed-tables'),
      ),
    });
    assert.equal(all.allowed, true);
  });
});

describe('on the server, GetApplicationLog is refused first where the free-style read is not served', () => {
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
      tools: ['GetApplicationLog'],
      part: (inner) => {
        if (inner.url.startsWith('/sap/bc/adt/discovery')) {
          return { status: 200, body: NO_FREESTYLE };
        }
        sent.push(inner);
        return { status: 200, body: '' };
      },
    });
    const call = { object: 'ZOBJ' };
    await s.call('GetApplicationLog', call);
    sent.length = 0;
    const before = s.built.flatMap((fake) => fake.envelopes).length;
    const answer = await s.call('GetApplicationLog', call);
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

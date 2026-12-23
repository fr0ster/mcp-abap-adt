/**
 * `GetLongText` over a connection that records each request and answers
 * the data preview: real adt-clients code (`getSqlQuery`), no SAP. Pinned:
 * the `STXH` and `STXL` reads sent, the lines answered from a real text's
 * rows (`tests/fixtures/long-texts`), a text that cannot be decoded named
 * first with its key and reason, a name pattern held to the pattern here;
 * and, on the server, a call refused first with nothing sent where the
 * system's discovery lists the data preview without its free-style read.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  TOOL_DEFINITION as HANDLER_GET_DATA,
  handleHandlerGetData,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerGetData';
import {
  handleGetLongText,
  matchesPattern,
  TOOL_DEFINITION,
} from '../../handlers/system/readonly/handleGetLongText';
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
import {
  longTextFixture as fixture,
  HEADER_COLUMNS,
  headerRow,
  LINE_COLUMNS,
  lineRows,
  previewXml,
  type PreviewRow as Row,
} from '../helpers/longTextPreview';

const FREESTYLE = '/sap/bc/adt/datapreview/freestyle';

/** A connection answering the `STXH` read with `headers`, the `STXL` read with `lines`; every body recorded. */
function textConnection(headers: readonly Row[], lines: readonly Row[]) {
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
        body = sent.includes('FROM STXH')
          ? previewXml(HEADER_COLUMNS, headers)
          : previewXml(LINE_COLUMNS, lines);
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

/** A statement's text with its line breaks as blanks. */
const flat = (sql: string) => sql.split('\r\n').join(' ').split('\n').join(' ');

describe('GetLongText reads STXH, then STXL, and decodes the lines', () => {
  it('a text: both reads sent, the header and the lines answered', async () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json');
    const { context, bodies } = textConnection(
      [headerRow('EDI_RECHNUNG')],
      [...lineRows(f, 'EDI_RECHNUNG')].reverse(),
    );
    const answered = await handleGetLongText(context, {
      object: 'text',
      name: 'EDI_RECHNUNG',
      id: 'st',
      language: 'E',
    });
    assert.notEqual(answered.isError, true, JSON.stringify(answered));
    assert.equal(bodies.length, 2);
    const [stxh, stxl] = bodies.map(flat);
    assert.ok(stxh?.includes('FROM STXH'), stxh);
    assert.ok(
      stxh?.includes(
        "WHERE TDOBJECT = 'TEXT' AND TDNAME = 'EDI_RECHNUNG' AND TDID = 'ST' AND TDSPRAS = 'E'",
      ),
      stxh,
    );
    assert.ok(stxl?.includes('FROM STXL'), stxl);
    assert.ok(stxl?.includes("WHERE RELID = 'TX' AND TDOBJECT = 'TEXT'"), stxl);
    assert.equal(stxl?.includes('ORDER BY'), false);
    const payload = payloadOf(answered);
    assert.equal(payload.unread, undefined);
    assert.equal(payload.texts.length, 1);
    const [text] = payload.texts;
    assert.equal(text.name, 'EDI_RECHNUNG');
    assert.equal(text.title, 'A title');
    assert.equal(text.created_by, 'SAPUSER01');
    assert.equal(text.created_on, '19920922');
    assert.deepEqual(
      text.lines,
      f.expected.map((l) => [l.TDFORMAT, l.TDLINE]),
    );
  });

  it('no header selected: STXL is not read, no text answered', async () => {
    const { context, bodies } = textConnection([], []);
    const answered = await handleGetLongText(context, {
      object: 'TEXT',
      name: 'NOTHING*',
    });
    assert.notEqual(answered.isError, true);
    assert.equal(bodies.length, 1);
    assert.deepEqual(payloadOf(answered), { texts: [] });
  });

  it('a text whose rows cannot be decoded is named first, with its key and reason', async () => {
    const f = fixture('TEXT_EDI_RECHNUNG_ST_D_SPLIT.json');
    const broken = lineRows(f, 'BROKEN').filter((_, i) => i !== 1);
    const good = lineRows(fixture('TEXT_HG-E_ST_E.json'), 'GOOD');
    const { context } = textConnection(
      [headerRow('BROKEN'), headerRow('GOOD')],
      [...broken, ...good],
    );
    const answered = await handleGetLongText(context, {
      object: 'TEXT',
      name: '*',
    });
    const payload = payloadOf(answered);
    assert.deepEqual(Object.keys(payload)[0], 'unread');
    assert.equal(payload.unread.length, 1);
    assert.equal(payload.unread[0].name, 'BROKEN');
    assert.equal(payload.unread[0].id, 'ST');
    assert.equal(payload.unread[0].reason, 'row-number-gap');
    assert.ok(payload.unread[0].words.length > 0);
    assert.deepEqual(
      payload.texts.map((t: { name: string }) => t.name),
      ['GOOD'],
    );
  });

  it('a text with a header and no rows is named unread', async () => {
    const { context } = textConnection([headerRow('EMPTY')], []);
    const payload = payloadOf(
      await handleGetLongText(context, { object: 'TEXT', name: 'EMPTY' }),
    );
    assert.equal(payload.unread[0].reason, 'no-rows');
  });

  it("a pattern goes as LIKE, and a name only LIKE's `_` matched is dropped", async () => {
    const f = fixture('TEXT_HG-E_ST_E.json');
    const { context, bodies } = textConnection(
      [headerRow('Z_A1'), headerRow('ZXA1')],
      [...lineRows(f, 'Z_A1'), ...lineRows(f, 'ZXA1')],
    );
    const payload = payloadOf(
      await handleGetLongText(context, { object: 'TEXT', name: 'Z_A*' }),
    );
    assert.ok(flat(bodies[0] ?? '').includes("TDNAME LIKE 'Z_A%'"));
    assert.deepEqual(
      payload.texts.map((t: { name: string }) => t.name),
      ['Z_A1'],
    );
  });

  it('the language key goes as stored: a lower-case key is not upper-cased', async () => {
    const { context, bodies } = textConnection([], []);
    await handleGetLongText(context, {
      object: 'TEXT',
      name: 'X',
      language: ' i ',
    });
    const [stxh] = bodies.map(flat);
    assert.ok(stxh?.includes("AND TDSPRAS = 'i'"), stxh);
  });

  it('a quote in a name is doubled in the literal', async () => {
    const { context, bodies } = textConnection([], []);
    await handleGetLongText(context, { object: 'TEXT', name: "O'NAME" });
    assert.ok(flat(bodies[0] ?? '').includes("TDNAME = 'O''NAME'"));
  });

  it('the pattern match: * for any characters, nothing else special', () => {
    assert.equal(matchesPattern('ABC', 'ABC'), true);
    assert.equal(matchesPattern('ABC', 'A*'), true);
    assert.equal(matchesPattern('ABC', '*C'), true);
    assert.equal(matchesPattern('ABC', 'A*B*C'), true);
    assert.equal(matchesPattern('AB', 'AB*B'), false);
    assert.equal(matchesPattern('A_C', 'A%C'), false);
    assert.equal(matchesPattern('', '*'), true);
  });
});

describe('the table lists speak for the tables GetLongText reads', () => {
  const checked = checkedArgumentsOf(TOOL_DEFINITION, new Set());
  const call = (() => {
    assert.ok(checked !== undefined);
    const made = accessCallOf('GetLongText', checked, {
      object: 'TEXT',
      name: 'ANY',
    });
    assert.ok(made !== undefined);
    return made;
  })();

  it('STXH and STXL are named whatever the arguments', () => {
    assert.deepEqual(
      call.tables.map((t) => t.value),
      ['STXH', 'STXL'],
    );
  });

  it('a denied STXL refuses the call; a list allowing only STXH too', async () => {
    const denied = await requestsAndTables(call, {
      deniedTables: [parseTableEntry('STXL', 'denied-tables')],
    });
    assert.equal(denied.allowed, false);
    const allowed = await requestsAndTables(call, {
      allowedTables: [parseTableEntry('STXH', 'allowed-tables')],
    });
    assert.equal(allowed.allowed, false);
    const both = await requestsAndTables(call, {
      allowedTables: [
        parseTableEntry('STXH', 'allowed-tables'),
        parseTableEntry('STXL', 'allowed-tables'),
      ],
    });
    assert.equal(both.allowed, true);
  });
});

describe('on the server, GetLongText is refused first where the free-style read is not served', () => {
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
      tools: ['GetLongText'],
      part: (inner) => {
        if (inner.url.startsWith('/sap/bc/adt/discovery')) {
          return { status: 200, body: NO_FREESTYLE };
        }
        sent.push(inner);
        return { status: 200, body: '' };
      },
    });
    const call = { object: 'TEXT', name: 'ANY' };
    // The first call logs on and reads the discovery; the second sees the map.
    await s.call('GetLongText', call);
    sent.length = 0;
    const before = s.built.flatMap((fake) => fake.envelopes).length;
    const answer = await s.call('GetLongText', call);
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

describe('compact HandlerGetData with text_object reads as GetLongText does', () => {
  it('the same reads sent and the same answer', async () => {
    const f = fixture('TEXT_HG-E_ST_E.json');
    const core = textConnection([headerRow('HG-E')], lineRows(f, 'HG-E'));
    const compact = textConnection([headerRow('HG-E')], lineRows(f, 'HG-E'));
    const viaCore = await handleGetLongText(core.context, {
      object: 'TEXT',
      name: 'HG-E',
      id: 'ST',
      language: 'E',
    });
    const viaCompact = await handleHandlerGetData(
      compact.context,
      HANDLER_GET_DATA.inputSchema.parse({
        text_object: 'TEXT',
        text_name: 'HG-E',
        text_id: 'ST',
        text_language: 'E',
      }),
    );
    assert.notEqual(viaCompact.isError, true, JSON.stringify(viaCompact));
    assert.deepEqual(compact.bodies, core.bodies);
    assert.deepEqual(payloadOf(viaCompact), payloadOf(viaCore));
  });

  it('the schema: text_name with text_object, no table or query beside it, max_rows only for the others', () => {
    const parsed = (args: Record<string, unknown>) =>
      HANDLER_GET_DATA.inputSchema.safeParse(args);
    assert.equal(parsed({ text_object: 'TEXT', text_name: 'X' }).success, true);
    assert.equal(parsed({ text_object: 'TEXT' }).success, false);
    assert.equal(
      parsed({ text_object: 'TEXT', text_name: 'X', object_name: 'T000' })
        .success,
      false,
    );
    assert.equal(
      parsed({ text_object: 'TEXT', text_name: 'X', sql_query: 'SELECT' })
        .success,
      false,
    );
    assert.equal(
      parsed({ text_name: 'X', object_name: 'T000', max_rows: 1 }).success,
      false,
    );
    assert.equal(parsed({ object_name: 'T000' }).success, false);
    assert.equal(
      parsed({ text_object: 'TEXT', text_name: 'X', max_rows: 5 }).success,
      false,
    );

    assert.equal(parsed({ object_name: 'T000', max_rows: 1 }).success, true);
  });

  it('the table lists: STXH and STXL with text_object, the table named without', () => {
    const checked = checkedArgumentsOf(HANDLER_GET_DATA, new Set());
    assert.ok(checked !== undefined);
    const text = accessCallOf('HandlerGetData', checked, {
      text_object: 'TEXT',
      text_name: 'ANY',
    });
    assert.deepEqual(
      text?.tables.map((t) => t.value),
      ['STXH', 'STXL'],
    );
    const table = accessCallOf('HandlerGetData', checked, {
      object_name: 't000',
      max_rows: 1,
    });
    assert.deepEqual(
      table?.tables.map((t) => t.value),
      ['T000'],
    );
  });
});

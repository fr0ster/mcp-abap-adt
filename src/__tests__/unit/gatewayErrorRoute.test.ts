/**
 * The Gateway error log's route (`gatewayErrorRoute.ts`): ADT's feed serves
 * only its newest errors and ignores `from` and `to` (measured on premise,
 * 2026-12-25: 13 errors of the last day, the same 13 for every window), so a
 * window it does not reach is read from `/IWFND/SU_ERRLOG` and
 * `/IWBEP/SU_ERRLOG` where the table lists allow them — the answer names the
 * route — and else the answer says first it is partial.
 *
 * The documents are recorded on premise and scrubbed (`tests/fixtures/feeds`):
 * users are `SAPUSER01`…, the host and system are placeholders, summaries are
 * left out. Real adt-clients code reads them over a connection that answers
 * by URL.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  gatewayErrorOfRow,
  gatewayQueryOf,
  gatewayTableQuery,
  gatewayWindowRefusal,
  routeGatewayErrors,
} from '../../handlers/system/readonly/gatewayErrorRoute';
import { handleRuntimeGetGatewayErrorLog } from '../../handlers/system/readonly/handleRuntimeGetGatewayErrorLog';
import { handleRuntimeListFeeds } from '../../handlers/system/readonly/handleRuntimeListFeeds';
import {
  readableTablesField,
  readableTablesOf,
} from '../../lib/access/optionalTables';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import { parseSqlPreview } from '../../lib/strategies/sqlPreview';
import { declareSystemKind } from '../../lib/systemKind';
import { repositoryRoot } from '../helpers/repoRoot';

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'feeds',
);
const fixture = (name: string) =>
  fs.readFileSync(path.join(FIXTURES, name), 'utf-8');

/** Three Gateway errors ADT served, of 2026-12-24 12:19:42Z to 12:27:25Z. */
const GATEWAY_FEED = fixture('gateway-errors-onprem.atom.xml');
/** Six rows of `/IWFND/SU_ERRLOG` of one service, 2026-12-18 to 12-21. */
const HUB_ROWS = fixture('gateway-errorlog-hub-rows.datapreview.xml');
/** A data preview of no row. */
const NO_ROWS =
  '<?xml version="1.0" encoding="utf-8"?><dataPreview:tableData xmlns:dataPreview="http://www.sap.com/adt/dataPreview"><dataPreview:totalRows>0</dataPreview:totalRows></dataPreview:tableData>';

type Sent = { method: string; url: string; data?: unknown };

/** A connection answering the feed and the data preview by URL; `tables` maps a table to its rows. */
function routed(tables: Record<string, string>) {
  const sent: Sent[] = [];
  const connection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    getSessionType() {
      return 'stateless';
    },
    async makeAdtRequest(options: {
      method: string;
      url: string;
      data?: unknown;
    }) {
      sent.push({
        method: options.method,
        url: options.url,
        data: options.data,
      });
      const url = String(options.url);
      let data = '';
      if (url.startsWith('/sap/bc/adt/gw/errorlog')) data = GATEWAY_FEED;
      if (url.startsWith('/sap/bc/adt/datapreview/freestyle')) {
        const sql = String(options.data);
        const table = Object.keys(tables).find((name) =>
          sql.includes(`FROM ${name}`),
        );
        data = table === undefined ? NO_ROWS : (tables[table] ?? NO_ROWS);
      }
      return { status: 200, statusText: 'OK', headers: {}, data };
    },
  };
  declareSystemKind(connection, 'onprem');
  return { connection, sent };
}

function contextOf(
  connection: unknown,
  extra: Partial<HandlerContext> = {},
): HandlerContext {
  return {
    connection,
    logger: undefined,
    ...extra,
  } as unknown as HandlerContext;
}

const textOf = (result: unknown) =>
  (result as { content: { text: string }[] }).content[0]?.text ?? '';

const BOTH = ['/IWFND/SU_ERRLOG', '/IWBEP/SU_ERRLOG'] as const;

/** The context's question, answered `tables`; how often it was asked, counted. */
let asks = 0;
const tablesOf =
  (tables: readonly string[]) => async (): Promise<readonly string[]> => {
    asks += 1;
    return tables;
  };

describe('the Gateway window', () => {
  it('refuses a from or to that is not 14 digits, and a filter that would break the query', () => {
    assert.match(
      gatewayWindowRefusal({ from: '2026-12-15' }) ?? '',
      /from must be YYYYMMDDHHMMSS/,
    );
    assert.match(
      gatewayWindowRefusal({ to: '2026121500000' }) ?? '',
      /to must be YYYYMMDDHHMMSS/,
    );
    assert.match(
      gatewayWindowRefusal({ service: 'A , B' }) ?? '',
      /service must not contain/,
    );
    assert.equal(
      gatewayWindowRefusal({
        from: '20261215000000',
        to: '20261222235959',
        user: 'SAPUSER01',
        service: 'ZSERVICE_UI',
      }),
      undefined,
    );
  });

  it('sends user and service as one $query for ADT, nothing without them', () => {
    assert.equal(gatewayQueryOf({}), undefined);
    assert.equal(
      gatewayQueryOf({ user: 'SAPUSER01', service: 'ZSERVICE_UI' }),
      'and ( equals ( username , SAPUSER01 ) , equals ( service_name , ZSERVICE_UI ) )',
    );
  });

  it('selects a table by the window: from inclusive, to through its whole second, the filters as quoted literals', () => {
    assert.equal(
      gatewayTableQuery('/IWFND/SU_ERRLOG', {
        from: '20261215000000',
        to: '20261231235959',
        service: "z'ui",
      }),
      [
        'SELECT OPID, SUBNO, TIMESTAMP, USERNAME, HTTP_STATUS, SERVICE_NAME, T100_MSGID, T100_MSGNO, ERROR_TEXT, SOURCE_PROGRAM',
        'FROM /IWFND/SU_ERRLOG',
        "WHERE TIMESTAMP >= 20261215000000 AND TIMESTAMP < 20270101000000 AND SERVICE_NAME = 'Z''UI'",
      ].join('\n'),
    );
    // The backend table has no HTTP_STATUS column (measured: "Unknown column name").
    assert.ok(
      !gatewayTableQuery('/IWBEP/SU_ERRLOG', {}).includes('HTTP_STATUS'),
    );
  });

  it('maps a recorded row: kind, opid and its detail link, UTC time, user, status, message, text, service, program', () => {
    const [first] = parseSqlPreview(HUB_ROWS).rows;
    assert.ok(first !== undefined);
    assert.deepStrictEqual(gatewayErrorOfRow('/IWFND/SU_ERRLOG', first), {
      type: 'Frontend Error',
      kind: 'Frontend Error',
      opid: '0CC47A1E68C11FE1BEDA8CD85FDE75CB',
      detailUri:
        '/sap/bc/adt/gw/errorlog/FrontendError/0CC47A1E68C11FE1BEDA8CD85FDE75CB',
      dateTime: '2026-12-18T11:15:59Z',
      username: 'SAPUSER02',
      httpStatus: '400',
      messageCode: first.T100_MSGNO?.trim()
        ? `${first.T100_MSGID?.trim()}/${first.T100_MSGNO.trim()}`
        : first.T100_MSGID?.trim(),
      shortText: 'Price request not in status CREATED',
      serviceName: 'ZMCP_UI',
      sourceProgram: '/IWBEP/CL_V4_RESPONSE_INFO====CP',
    });
  });
});

describe('the route of a Gateway errors read', () => {
  it('without a window: ADT, and the answer says first it serves only its newest', async () => {
    const { connection, sent } = routed({});
    const result = await handleRuntimeGetGatewayErrorLog(
      contextOf(connection, { readableTables: tablesOf(BOTH) }),
      {},
    );
    const lines = textOf(result).split('\n');
    assert.equal(
      lines[0],
      '# partial ADT serves only the 3 newest errors, from 2026-12-24T12:19:42Z to 2026-12-24T12:27:25Z, and ignores from and to; to read further back give from (and to): the errors are then read from /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG, where the table lists allow them',
    );
    assert.equal(lines[1], '# route adt');
    assert.equal(lines[2], '# count 3');
    assert.deepStrictEqual(
      sent.map((request) => request.method),
      ['GET'],
    );
  });

  it('a window ADT reaches: ADT alone, the errors inside it, nothing partial', async () => {
    const { connection, sent } = routed({});
    const result = await handleRuntimeGetGatewayErrorLog(
      contextOf(connection, { readableTables: tablesOf(BOTH) }),
      { from: '20261224122500', detail: 'full' },
    );
    const body = JSON.parse(textOf(result));
    assert.equal(body.route, 'adt');
    assert.equal(body.partial, undefined);
    assert.equal(body.count, 2);
    assert.equal(sent.length, 1);
  });

  it('a window ADT does not reach, the tables allowed: route sql, both tables read, newest first, the service and program in each row', async () => {
    const { connection, sent } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const result = await handleRuntimeGetGatewayErrorLog(
      contextOf(connection, { readableTables: tablesOf(BOTH) }),
      {
        from: '20261215000000',
        to: '20261222235959',
        service: 'ZMCP_UI',
        detail: 'full',
      },
    );
    const body = JSON.parse(textOf(result));
    assert.equal(body.route, 'sql');
    assert.equal(body.partial, undefined);
    assert.equal(body.count, 6);
    assert.deepStrictEqual(
      body.errors.map((error: { httpStatus: string }) => error.httpStatus),
      ['400', '404', '404', '412', '400', '400'],
    );
    assert.equal(body.errors[0].serviceName, 'ZMCP_UI');
    const previews = sent.filter((request) =>
      request.url.startsWith('/sap/bc/adt/datapreview/freestyle'),
    );
    assert.equal(previews.length, 2);
    assert.ok(String(previews[1]?.data).includes('FROM /IWBEP/SU_ERRLOG'));
    // ADT was asked for the service too.
    assert.ok(sent[0]?.url.startsWith('/sap/bc/adt/gw/errorlog'));
  });

  it('terse at route sql: route first, the service and program columns', async () => {
    const { connection } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const result = await handleRuntimeGetGatewayErrorLog(
      contextOf(connection, { readableTables: tablesOf(BOTH) }),
      { from: '20261215000000', to: '20261222235959', service: 'ZMCP_UI' },
    );
    const lines = textOf(result).split('\n');
    assert.deepStrictEqual(lines.slice(0, 3), [
      '# route sql',
      '# count 6',
      'dateTime\tusername\ttype\thttpStatus\tmessageCode\tshortText\tservice\tprogram\tlink',
    ]);
  });

  it('a window ADT does not reach, the lists allowing no table: ADT inside the window, partial said first, no table read', async () => {
    const { connection, sent } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const result = await handleRuntimeGetGatewayErrorLog(
      contextOf(connection, { readableTables: tablesOf([]) }),
      { from: '20261215000000', to: '20261222235959', detail: 'full' },
    );
    const body = JSON.parse(textOf(result));
    assert.equal(body.route, 'adt');
    assert.equal(body.count, 0);
    assert.equal(
      body.partial,
      'ADT serves only the 3 newest errors, from 2026-12-24T12:19:42Z to 2026-12-24T12:27:25Z, and ignores from and to; /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG, which hold the rest, are not read: the table lists do not allow them',
    );
    assert.equal(sent.length, 1);
    assert.equal(Object.keys(body)[1], 'mode');
    assert.equal(Object.keys(body)[2], 'partial');
  });

  it('one table allowed: route sql, the other named as not read', async () => {
    const { connection } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const routedErrors = await routeGatewayErrors(
      contextOf(connection, { readableTables: tablesOf(['/IWFND/SU_ERRLOG']) }),
      { from: '20261215000000' },
      [],
    );
    assert.equal(routedErrors.route, 'sql');
    assert.equal(routedErrors.errors.length, 6);
    assert.equal(
      routedErrors.partial,
      '/IWBEP/SU_ERRLOG is not read: the table lists do not allow it',
    );
  });

  it('a path that does not check the table lists: no table read, and the partial says that, not a refusal of the lists', async () => {
    const { connection, sent } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const routedErrors = await routeGatewayErrors(
      contextOf(connection),
      { from: '20261215000000' },
      [],
    );
    assert.equal(routedErrors.route, 'adt');
    assert.match(
      routedErrors.partial ?? '',
      /are not read: this call came by a path that does not check the table lists$/,
    );
    assert.equal(sent.length, 0);
  });

  it('asks which tables it may read only where it would read one: not where ADT reaches the window, nor without a window', async () => {
    const { connection } = routed({});
    asks = 0;
    const context = contextOf(connection, { readableTables: tablesOf(BOTH) });
    await handleRuntimeGetGatewayErrorLog(context, {});
    await handleRuntimeGetGatewayErrorLog(context, { from: '20261224122500' });
    assert.equal(asks, 0);
    await handleRuntimeGetGatewayErrorLog(context, { from: '20261215000000' });
    assert.equal(asks, 1);
  });

  it('a system that serves no free-style preview: no table read, partial says why', async () => {
    const { connection, sent } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const routedErrors = await routeGatewayErrors(
      contextOf(connection, {
        readableTables: tablesOf(BOTH),
        capabilities: {
          'datapreview/freestyle': { state: 'not-served' },
        } as unknown as NonNullable<HandlerContext['capabilities']>,
      }),
      { from: '20261215000000' },
      [],
    );
    assert.equal(routedErrors.route, 'adt');
    assert.match(
      routedErrors.partial ?? '',
      /does not serve the free-style data preview$/,
    );
    assert.equal(sent.length, 0);
  });

  it('RuntimeListFeeds gateway_errors routes the same way, the partial and route heads first', async () => {
    const { connection } = routed({ '/IWFND/SU_ERRLOG': HUB_ROWS });
    const result = await handleRuntimeListFeeds(
      contextOf(connection, { readableTables: tablesOf(BOTH) }),
      {
        feed_type: 'gateway_errors',
        from: '20261215000000',
        to: '20261222235959',
        service: 'ZMCP_UI',
      },
    );
    const lines = textOf(result).split('\n');
    assert.deepStrictEqual(lines.slice(0, 3), [
      '# feed gateway_errors',
      '# route sql',
      '# count 6',
    ]);
    assert.ok(lines[3]?.split('\t').includes('service'), lines[3]);
  });

  it('RuntimeListFeeds refuses service on another feed', async () => {
    const { connection, sent } = routed({});
    const result = await handleRuntimeListFeeds(contextOf(connection), {
      feed_type: 'dumps',
      service: 'ZMCP_UI',
    });
    assert.match(textOf(result), /service filters the gateway_errors feed/);
    assert.equal(sent.length, 0);
  });
});

describe('which optional tables a call may read', () => {
  it('the context field asks the checks once, when the tool first asks, and is absent for a tool with none', async () => {
    let checked = 0;
    const checks = {
      async check() {
        checked += 1;
        return { allowed: true };
      },
    };
    let readers = 0;
    const field = readableTablesField(
      'RuntimeListFeeds',
      checks as never,
      () => {
        readers += 1;
        return {} as never;
      },
    );
    assert.equal(checked, 0, 'nothing asked before the tool asks');
    assert.equal(readers, 0, 'no package reader made before the tool asks');
    const ask = field.readableTables;
    assert.ok(ask !== undefined);
    assert.deepStrictEqual(await ask(), BOTH);
    assert.deepStrictEqual(await ask(), BOTH);
    assert.equal(checked, BOTH.length, 'one check per table, once');
    assert.deepStrictEqual(
      readableTablesField('GetTable', checks as never, () => ({}) as never),
      {},
    );
  });

  it('every one without access checks', async () => {
    assert.deepStrictEqual(
      await readableTablesOf('RuntimeGetGatewayErrorLog', undefined, {
        // never read without checks
      } as never),
      BOTH,
    );
  });

  it('those the checks allow, one check per table; a tool with none reads none', async () => {
    const asked: string[] = [];
    const checks = {
      async check(call: { tables: { value: string }[] }) {
        const table = call.tables[0]?.value ?? '';
        asked.push(table);
        return { allowed: table === '/IWFND/SU_ERRLOG' };
      },
    };
    assert.deepStrictEqual(
      await readableTablesOf('RuntimeListFeeds', checks as never, {} as never),
      ['/IWFND/SU_ERRLOG'],
    );
    assert.deepStrictEqual(asked, [...BOTH]);
    assert.deepStrictEqual(
      await readableTablesOf('GetTable', checks as never, {} as never),
      [],
    );
  });
});

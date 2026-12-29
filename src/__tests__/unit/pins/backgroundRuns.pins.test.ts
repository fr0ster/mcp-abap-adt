/**
 * The long reads in the background, pinned (plan D24, Step 7): the SQL
 * reads that run on an ABAP session of their own, and the run tools that
 * read, list and discard their background runs, on each variant, through
 * the server's dispatch (`pinServer`: the store, the run's own connection).
 *
 * - `GetSqlQuery` / `HandlerGetData` with `background: false`: the read in
 *   the call, with no long session — the instance's connection logged on
 *   (the caller's user read), then the read on a session of its own: its
 *   logon, the read, its logoff (`settle: 'own-session'`, so the logoff is
 *   in the window). SAP's answer to the read is the document the corpus
 *   captured.
 * - `GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun`,
 *   `HandlerScript` `run_get`, `run_list` and `run_discard`: inside a long session (`SessionOpen`
 *   first: a run is its long session's), the run a `before` step started
 *   with `background: true` has ended
 *   and its session is logged off before the case (`settle:
 *   'background-runs'`); the run tool sends nothing, and the case asserts
 *   what it answered.
 *
 * The built connection's kind is what `SAP_SYSTEM_TYPE` states (the
 * server builds it from settings), so each variant's cases run with it
 * stated as that variant.
 */

import assert from 'node:assert/strict';
import { after, before, describe } from 'node:test';
import { corpusBody } from '../../helpers/adtCorpus';
import type { McpResult } from '../../helpers/pinCases';
import { PIN_STAND_HOST, pinCases } from '../../helpers/pinCases';

/** SAP's answer to the read: the rows the corpus captured. */
const ROWS = {
  status: 200,
  data: corpusBody('read-sql-query-with-blank-cells--01-datapreview-freestyle'),
};

/** A run case's first step: a run, and the runs listed, are its long session's. */
const OPEN = { tool: 'SessionOpen', args: {} };

/** The query every case reads. */
const QUERY = 'SELECT * FROM I_Country';

/** The JSON of an answer's `at`-th item. */
function itemOf(answer: McpResult, at: number): unknown {
  return JSON.parse(answer.content[at]?.text ?? 'null');
}

/** A member of a JSON value, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** A finished read run, as Get answers it: its header, then the rows (each read asks detail medium, which echoes the statement). */
function expectFinished(answer: McpResult, tool: string): void {
  assert.equal(member(itemOf(answer, 0), 'state'), 'finished');
  assert.equal(member(itemOf(answer, 0), 'tool'), tool);
  assert.equal(member(itemOf(answer, 1), 'sql_query'), QUERY);
}

/**
 * `SAP_SYSTEM_TYPE` stated as `variant` for the enclosing describe's
 * cases, and restored after them.
 */
function statedAs(variant: 'onprem' | 'cloud'): void {
  let previous: string | undefined;
  before(() => {
    previous = process.env.SAP_SYSTEM_TYPE;
    process.env.SAP_SYSTEM_TYPE = variant;
  });
  after(() => {
    if (previous === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = previous;
  });
}

describe('onprem', () => {
  statedAs('onprem');
  pinCases([
    {
      tool: 'GetSqlQuery',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      args: { sql_query: QUERY, row_number: 5, background: false },
      answers: [undefined, undefined, undefined, undefined, ROWS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '627921e9-895d-473c-afb2-dbe247065d6b',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '627921e9-895d-473c-afb2-dbe247065d6b',
            'sap-adt-request-id': '28e480f68be14800a1e3c79711584161',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '5d0ea85469bb4a68a1888f29a74c109d',
            'sap-adt-connection-id': '627921e9-895d-473c-afb2-dbe247065d6b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '65e05c12-50b8-4e30-a5a1-49529aed2148',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=5',
          headers: {
            accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '65e05c12-50b8-4e30-a5a1-49529aed2148',
            'sap-adt-request-id': 'd351add9225a4dcaabe8006690062328',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '23',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: 'SELECT * FROM I_Country',
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '65e05c12-50b8-4e30-a5a1-49529aed2148',
            'sap-adt-request-id': '5365a6c1110f476daa84ba1cb00a387b',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGetData',
      variant: 'onprem',
      stand: 'server',
      settle: 'own-session',
      args: { sql_query: QUERY, max_rows: 5, background: false },
      answers: [undefined, undefined, undefined, undefined, ROWS],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '20b46769-6ea1-4b63-a59a-446e6958af7b',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '20b46769-6ea1-4b63-a59a-446e6958af7b',
            'sap-adt-request-id': '2742ad52c2a843b4a72ff86c59da4d35',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'sap-adt-request-id': '6fee3a016e4840c9a8eaeb5b7e518d50',
            'sap-adt-connection-id': '20b46769-6ea1-4b63-a59a-446e6958af7b',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '30b1caae-1fbb-4a72-a14f-0fd39d3aaceb',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=5',
          headers: {
            accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'sap-adt-connection-id': '30b1caae-1fbb-4a72-a14f-0fd39d3aaceb',
            'sap-adt-request-id': '9c312b1a612c468ba144f2e4c6aea5b3',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '23',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: 'SELECT * FROM I_Country',
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '30b1caae-1fbb-4a72-a14f-0fd39d3aaceb',
            'sap-adt-request-id': 'a7731b4534a249c1ae04708aff14f906',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBackgroundRun',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: {},
      expected: 'none',
      ran: (answer) => expectFinished(answer, 'GetSqlQuery'),
    },
    {
      tool: 'ListBackgroundRuns',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      args: {},
      expected: 'none',
      ran: (answer) => {
        const runs = member(itemOf(answer, 0), 'runs');
        assert.deepStrictEqual(
          Array.isArray(runs) ? runs.map((run) => member(run, 'state')) : runs,
          ['finished'],
        );
      },
    },
    {
      tool: 'DiscardBackgroundRun',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: {},
      expected: 'none',
      ran: (answer) =>
        assert.equal(member(itemOf(answer, 0), 'state'), 'discarded'),
    },
    {
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: { action: 'run_get' },
      expected: 'none',
      ran: (answer) => expectFinished(answer, 'HandlerGetData'),
    },
    {
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      args: { action: 'run_list' },
      expected: 'none',
      ran: (answer) => {
        const runs = member(itemOf(answer, 0), 'runs');
        assert.deepStrictEqual(
          Array.isArray(runs) ? runs.map((run) => member(run, 'state')) : runs,
          ['finished'],
        );
      },
    },
    {
      tool: 'HandlerScript',
      variant: 'onprem',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: { action: 'run_discard' },
      expected: 'none',
      ran: (answer) =>
        assert.equal(member(itemOf(answer, 0), 'state'), 'discarded'),
    },
  ]);
});

describe('cloud', () => {
  statedAs('cloud');
  pinCases([
    {
      tool: 'GetSqlQuery',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      args: { sql_query: QUERY, row_number: 5, background: false },
      answers: [
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        ROWS,
      ],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '2c45da03-f202-4a1f-afad-54efb7106708',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '2c45da03-f202-4a1f-afad-54efb7106708',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '2c45da03-f202-4a1f-afad-54efb7106708',
            'sap-adt-request-id': 'e96edc567e874d4cac6139f92531b774',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '099a8c8e0c844e58a8fc5509b4a8b944',
            'sap-adt-connection-id': '2c45da03-f202-4a1f-afad-54efb7106708',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'fdd90e0a-d08f-4dd3-acbe-8b443584b60b',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': 'fdd90e0a-d08f-4dd3-acbe-8b443584b60b',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=5',
          headers: {
            accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': 'fdd90e0a-d08f-4dd3-acbe-8b443584b60b',
            'sap-adt-request-id': '4c6ec8fba0f64b91a891f3467933d5e5',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '23',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: 'SELECT * FROM I_Country',
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': 'fdd90e0a-d08f-4dd3-acbe-8b443584b60b',
            'sap-adt-request-id': 'eb0007620aa04a9aa49424f0984a3549',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'HandlerGetData',
      variant: 'cloud',
      stand: 'server',
      settle: 'own-session',
      args: { sql_query: QUERY, max_rows: 5, background: false },
      answers: [
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        ROWS,
      ],
      expected: [
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '66c4b0d0-0dfe-40e8-a6db-8a2e0b7e4bd0',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '66c4b0d0-0dfe-40e8-a6db-8a2e0b7e4bd0',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/systeminformation?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.systeminformation.v1+json',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '66c4b0d0-0dfe-40e8-a6db-8a2e0b7e4bd0',
            'sap-adt-request-id': '730e7e4da4a0402baa8a4300c29b19b1',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-request-id': '54663b95d9b1469aa1cdde096a214bae',
            'sap-adt-connection-id': '66c4b0d0-0dfe-40e8-a6db-8a2e0b7e4bd0',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-1; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/http/sessions?_=1767225600000',
          headers: {
            accept:
              'application/vnd.sap.adt.core.http.session.v3+xml, application/vnd.sap.adt.core.http.session.v2+xml, application/vnd.sap.adt.core.http.session.v1+xml',
            'sap-adt-saplb': 'fetch',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '430d1bc5-4cee-4090-adad-06ff196cfd64',
            'sap-adt-purpose': 'preflight_logon',
            'x-sap-security-session': 'create',
            'sap-client': '100',
            cookie: 'sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'GET',
          url: '/sap/bc/adt/core/discovery',
          headers: {
            accept: 'application/atomsvc+xml',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'sap-adt-connection-id': '430d1bc5-4cee-4090-adad-06ff196cfd64',
            'x-csrf-token': 'fetch',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: undefined,
        },
        {
          method: 'POST',
          url: '/sap/bc/adt/datapreview/freestyle?rowNumber=5',
          headers: {
            accept:
              'application/xml, application/vnd.sap.adt.datapreview.table.v1+xml',
            'content-type': 'text/plain; charset=utf-8',
            'sap-adt-saplb': 'fetch',
            'x-sap-security-session': 'use',
            'sap-adt-connection-id': '430d1bc5-4cee-4090-adad-06ff196cfd64',
            'sap-adt-request-id': '4f685ff4f49740aba308cc8ec7253ba7',
            'x-sap-adt-profiling': 'server-time',
            authorization: 'Basic UElOX1VTRVI6cGluLXBhc3N3b3Jk',
            'x-csrf-token': 'csrf-placeholder',
            'sap-client': '100',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'content-length': '23',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'keep-alive',
          },
          body: 'SELECT * FROM I_Country',
        },
        {
          method: 'GET',
          url: '/sap/public/bc/icf/logoff',
          headers: {
            accept: '*/*',
            'sap-adt-saplb': 'fetch',
            'sap-client': '100',
            'sap-adt-connection-id': '430d1bc5-4cee-4090-adad-06ff196cfd64',
            'sap-adt-request-id': '2f7bf5b6e64545cea9dffa63ef45fbee',
            'sap-cancel-on-close': 'true',
            cookie:
              'SAP_SESSIONID_X01_100=session-2; sap-usercontext=sap-client=100',
            'user-agent': 'axios/1.23.0',
            'accept-encoding': 'gzip, compress, deflate, br',
            host: PIN_STAND_HOST,
            connection: 'close',
          },
          body: undefined,
        },
      ],
    },
    {
      tool: 'GetBackgroundRun',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: {},
      expected: 'none',
      ran: (answer) => expectFinished(answer, 'GetSqlQuery'),
    },
    {
      tool: 'ListBackgroundRuns',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      args: {},
      expected: 'none',
      ran: (answer) => {
        const runs = member(itemOf(answer, 0), 'runs');
        assert.deepStrictEqual(
          Array.isArray(runs) ? runs.map((run) => member(run, 'state')) : runs,
          ['finished'],
        );
      },
    },
    {
      tool: 'DiscardBackgroundRun',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'GetSqlQuery',
          args: {
            sql_query: QUERY,
            row_number: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: {},
      expected: 'none',
      ran: (answer) =>
        assert.equal(member(itemOf(answer, 0), 'state'), 'discarded'),
    },
    {
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: { action: 'run_get' },
      expected: 'none',
      ran: (answer) => expectFinished(answer, 'HandlerGetData'),
    },
    {
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      args: { action: 'run_list' },
      expected: 'none',
      ran: (answer) => {
        const runs = member(itemOf(answer, 0), 'runs');
        assert.deepStrictEqual(
          Array.isArray(runs) ? runs.map((run) => member(run, 'state')) : runs,
          ['finished'],
        );
      },
    },
    {
      tool: 'HandlerScript',
      variant: 'cloud',
      stand: 'server',
      settle: 'background-runs',
      before: [
        OPEN,
        {
          tool: 'HandlerGetData',
          args: {
            sql_query: QUERY,
            max_rows: 5,
            detail: 'medium',
            background: true,
          },
        },
      ],
      bind: { run_handle: { from: 1, field: 'run_handle' } },
      args: { action: 'run_discard' },
      expected: 'none',
      ran: (answer) =>
        assert.equal(member(itemOf(answer, 0), 'state'), 'discarded'),
    },
  ]);
});

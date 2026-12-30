/**
 * Every `DEBUG_HTTP_WIRE` line of one exchange carries one prefix naming
 * its connection, its exchange and the tool call or script run that made
 * it (`wireTrace.ts`), so the bench pairs a request with its answer and
 * with its call exactly:
 *
 *   `[WIRE conn=<id> x=<n> try=<k>|- rid=<id>|- call=<n>|- rpc=<id>|- run=<handle>|- run_call=<n>|- run_phase=…|-] …`
 *
 * Pinned here: the form, on every line of an exchange (the `noLog` quiet
 * one included); two connections never share a prefix, not even with the
 * same `sap-adt-connection-id`; a request in a `tools/call` carries the
 * call's number in the process and its JSON-RPC id, one in a script run
 * the run's handle and the script's call number, a run's startup and
 * cleanup their phase; two calls in flight at once on one connection each
 * keep their own; every request the connection sends for an exchange is
 * numbered (`try`); one record is one line; `DEBUG_CONNECTORS` puts the
 * connection's own lines on stderr with the same prefix, a body clipped. Runs in the unit suite; a fake ICF on
 * 127.0.0.1 where a real connection is built, nothing else leaves the
 * process.
 */

import assert from 'node:assert/strict';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { BaseMcpServer } from '../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import {
  createAbapConnection,
  withHttpWireLog,
} from '../../lib/connectionFactory';
import { credentialFromDestination } from '../../lib/credentialSources';
import { noopLogger } from '../../lib/handlerLogger';
import type { IHandlersRegistry } from '../../lib/handlers/interfaces';
import {
  countSends,
  currentCallOrigin,
  currentWireCall,
  inScriptRun,
  inToolCall,
  type WireCall,
} from '../../lib/wireTrace';
import { TestMcpServer } from '../helpers/TestMcpServer';
import { sapConnection, stand, until } from './scriptRuns/runHarness';

/** The prefix of a `[WIRE …]` line, or `undefined` for any other line. */
function prefixOf(line: string): string | undefined {
  if (!line.startsWith('[WIRE ')) return undefined;
  const end = line.indexOf('] ');
  return end < 0 ? undefined : line.slice('[WIRE '.length, end);
}

/** The prefix's `name=value` pairs. */
function fieldsOf(prefix: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const pair of prefix.split(' ')) {
    const at = pair.indexOf('=');
    fields[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return fields;
}

/** A connection answering `200 OK` with a body, named `sessionId` on its wire. */
function answering(sessionId: string | null): IAbapConnection {
  return {
    async connect() {},
    async getBaseUrl() {
      return 'https://sap.example.invalid';
    },
    getSessionId() {
      return sessionId;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      _options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      // A recorded body is text; `T` is the caller's view of it.
      return {
        data: '<ok/>' as T,
        status: 200,
        statusText: 'OK',
        headers: {},
      };
    },
  };
}

const REQUEST: IAbapRequestOptions = {
  method: 'POST',
  url: '/sap/bc/adt/oo/classes/zc',
  timeout: 0,
  params: { version: 'active' },
  headers: { Accept: 'text/plain' },
  data: '<body/>',
};

let written: string[] = [];
const saved: Record<string, string | undefined> = {};
const SWITCHES = [
  'DEBUG_HTTP_WIRE',
  'DEBUG_CONNECTORS',
  'DEBUG_HTTP_BODY_CHARS',
] as const;

beforeEach(() => {
  written = [];
  for (const name of SWITCHES) saved[name] = process.env[name];
  process.env.DEBUG_HTTP_WIRE = 'true';
  delete process.env.DEBUG_CONNECTORS;
  delete process.env.DEBUG_HTTP_BODY_CHARS;
  mock.method(process.stderr, 'write', (chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  });
});
afterEach(() => {
  mock.restoreAll();
  for (const name of SWITCHES) {
    const value = saved[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  resetProcessLatchForTests();
});

/** Every wire line written, split at its newline. */
function wireLines(): string[] {
  return written
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('[WIRE '));
}

describe('a wire line names its connection, exchange and call', () => {
  it('every line of one exchange carries the one prefix, in the pinned form', async () => {
    const connection = withHttpWireLog(answering('cid-A'));
    await inToolCall(7, () => connection.makeAdtRequest(REQUEST));
    const lines = wireLines();
    assert.equal(lines.length, 6, lines.join('\n'));
    const prefix = prefixOf(lines[0] ?? '');
    assert.ok(prefix !== undefined);
    const x = fieldsOf(prefix).x;
    assert.match(x ?? '', /^[1-9][0-9]*$/);
    const call = fieldsOf(prefix).call;
    assert.match(call ?? '', /^[1-9][0-9]*$/);
    assert.equal(
      prefix,
      `conn="cid-A" x=${x} try=- rid=- call=${call} rpc=7 run=- run_call=- run_phase=-`,
    );
    assert.deepEqual(lines, [
      `[WIRE ${prefix}] POST /sap/bc/adt/oo/classes/zc`,
      `[WIRE ${prefix}] params {"version":"active"}`,
      `[WIRE ${prefix}] headers {"Accept":"text/plain"}`,
      `[WIRE ${prefix}] body <body/>`,
      `[WIRE ${prefix}] → 200 OK`,
      `[WIRE ${prefix}] → body <ok/>`,
    ]);
  });

  it('the request id the caller states is on every line; a string JSON-RPC id is a JSON string', async () => {
    const connection = withHttpWireLog(answering('cid-B'));
    await inToolCall('req-1', () =>
      connection.makeAdtRequest({
        ...REQUEST,
        headers: { 'SAP-ADT-Request-Id': 'abc123' },
      }),
    );
    const prefixes = new Set(wireLines().map(prefixOf));
    assert.equal(prefixes.size, 1, [...prefixes].join('\n'));
    const [prefix] = [...prefixes];
    assert.ok(prefix !== undefined);
    assert.equal(fieldsOf(prefix).rid, '"abc123"');
    assert.equal(fieldsOf(prefix).rpc, '"req-1"');
  });

  it('outside any call: call, rpc, run, run_call and run_phase are -', async () => {
    await withHttpWireLog(answering('cid-C')).makeAdtRequest(REQUEST);
    for (const line of wireLines()) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.call, '-', line);
      assert.equal(fields.rpc, '-', line);
      assert.equal(fields.run, '-', line);
      assert.equal(fields.run_call, '-', line);
      assert.equal(fields.run_phase, '-', line);
    }
  });

  it('inside a script run: the run handle, the script call number and the starting call', async () => {
    const connection = withHttpWireLog(answering('cid-D'));
    let started: WireCall | undefined;
    await inToolCall(3, () => {
      started = currentWireCall();
      return inScriptRun(currentCallOrigin(), 'run-h', 2, () =>
        connection.makeAdtRequest(REQUEST),
      );
    });
    assert.ok(wireLines().length > 0);
    for (const line of wireLines()) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.call, String(started?.call), line);
      assert.equal(fields.rpc, '3', line);
      assert.equal(fields.run_phase, '-', line);
      assert.equal(fields.run, '"run-h"', line);
      assert.equal(fields.run_call, '2', line);
    }
  });

  it('a noLog exchange: both quiet lines carry the prefix', async () => {
    const connection = withHttpWireLog(answering('cid-E'));
    await inToolCall(9, () =>
      connection.makeAdtRequest({ ...REQUEST, noLog: true }),
    );
    const lines = wireLines();
    assert.equal(lines.length, 2, lines.join('\n'));
    const prefix = prefixOf(lines[0] ?? '');
    assert.ok(prefix !== undefined);
    assert.equal(fieldsOf(prefix).rpc, '9');
    assert.deepEqual(lines, [
      `[WIRE ${prefix}] POST /sap/bc/adt/oo/classes/zc`,
      `[WIRE ${prefix}] → 200 5 bytes`,
    ]);
  });

  it('a thrown exchange: its lines carry the prefix', async () => {
    const failing: IAbapConnection = {
      ...answering('cid-F'),
      async makeAdtRequest() {
        throw Object.assign(new Error('refused'), {
          response: { status: 500, data: '<exc/>' },
        });
      },
    };
    await assert.rejects(withHttpWireLog(failing).makeAdtRequest(REQUEST));
    const prefixes = new Set(wireLines().map(prefixOf));
    assert.equal(prefixes.size, 1, wireLines().join('\n'));
    assert.ok(wireLines().some((line) => line.includes('] → threw 500')));
  });

  for (const [label, first, second] of [
    ['two connections with no id of their own', null, null],
    ['two connections stating the same id', 'same', 'same'],
    ['two connections with ids of their own', 'cid-1', 'cid-2'],
  ] as const) {
    it(`${label}: their exchanges never share a prefix`, async () => {
      const a = withHttpWireLog(answering(first));
      const b = withHttpWireLog(answering(second));
      await inToolCall(1, () =>
        Promise.all([
          a.makeAdtRequest(REQUEST),
          b.makeAdtRequest(REQUEST),
          a.makeAdtRequest(REQUEST),
        ]),
      );
      const prefixes = wireLines().map(prefixOf);
      const distinct = new Set(prefixes);
      // Three exchanges, six lines each, one prefix each.
      assert.equal(prefixes.length, 18);
      assert.equal(distinct.size, 3, [...distinct].join('\n'));
      if (first === null) {
        const conns = new Set(
          [...distinct].map((prefix) => fieldsOf(prefix ?? '').conn),
        );
        assert.equal(conns.size, 2, [...conns].join(' '));
      }
    });
  }
});

/** A fake ICF on 127.0.0.1: every request a session and a `200`. */
async function fakeIcf() {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, {
        'content-type': 'text/plain',
        'x-csrf-token': 'csrf-placeholder',
        'set-cookie': 'SAP_SESSIONID_X01_100=s1; path=/',
      });
      res.end('ok');
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('DEBUG_CONNECTORS: the connection’s own lines on stderr, with the prefix', () => {
  it('a connection built with a silent logger writes its lines, its exchange named as the wire names it', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    const icf = await fakeIcf();
    const silent = {
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    };
    try {
      const connection = createAbapConnection(
        { url: icf.url, client: '100', authType: 'basic', username: 'U' },
        credentialFromDestination(new BasicAuthProvider('U', 'password')),
        silent,
        undefined,
        undefined,
        'onprem',
      );
      try {
        await connection.connect();
        await inToolCall(5, () =>
          connection.makeAdtRequest({
            method: 'GET',
            url: '/sap/bc/adt/x',
            timeout: 0,
          }),
        );
      } finally {
        await connection.disconnect?.();
        await connection.flushGoodbye?.().catch(() => undefined);
      }
      const lines = written.join('').split('\n');
      const conn = `"${connection.getSessionId()}"`;
      const wire = lines.filter((line) => line.startsWith('[WIRE '));
      assert.ok(wire.length > 0, lines.join('\n'));
      const prefix = prefixOf(wire[0] ?? '');
      assert.ok(prefix !== undefined);
      assert.equal(fieldsOf(prefix).conn, conn);
      const connector = lines.filter((line) => line.startsWith('[CONN '));
      assert.ok(connector.length > 0, lines.join('\n'));
      // The request's own line: inside the exchange, with its prefix.
      assert.ok(
        connector.some(
          (line) =>
            line.startsWith(`[CONN ${prefix}] DEBUG `) &&
            line.includes('/sap/bc/adt/x'),
        ),
        connector.join('\n'),
      );
      // Every line names the connection — but those it wrote while it was
      // being built, before it existed to be named: `conn=-`.
      for (const line of connector) {
        assert.ok(
          line.startsWith(`[CONN conn=${conn} `) ||
            line.startsWith('[CONN conn=- x=- '),
          line,
        );
      }
      assert.ok(
        connector.some((line) => line.startsWith(`[CONN conn=${conn} `)),
      );
    } finally {
      await icf.close();
    }
  });

  it('alone, without the wire log: the request’s line still carries its exchange’s x', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    delete process.env.DEBUG_HTTP_WIRE;
    const icf = await fakeIcf();
    try {
      const connection = createAbapConnection(
        { url: icf.url, client: '100', authType: 'basic', username: 'U' },
        credentialFromDestination(new BasicAuthProvider('U', 'password')),
        undefined,
        undefined,
        undefined,
        'onprem',
      );
      try {
        await connection.connect();
        await inToolCall(6, () =>
          connection.makeAdtRequest({
            method: 'GET',
            url: '/sap/bc/adt/y',
            timeout: 0,
          }),
        );
      } finally {
        await connection.disconnect?.();
        await connection.flushGoodbye?.().catch(() => undefined);
      }
      const request = written
        .join('')
        .split('\n')
        .filter(
          (line) => line.startsWith('[CONN ') && line.includes('/sap/bc/adt/y'),
        );
      assert.ok(request.length > 0, written.join(''));
      for (const line of request) {
        const fields = fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? '');
        assert.match(fields.x ?? '', /^[1-9][0-9]*$/, line);
        assert.equal(fields.rpc, '6', line);
      }
    } finally {
      await icf.close();
    }
  });

  it('off: no connection line', async () => {
    const icf = await fakeIcf();
    try {
      const connection = createAbapConnection(
        { url: icf.url, client: '100', authType: 'basic', username: 'U' },
        credentialFromDestination(new BasicAuthProvider('U', 'password')),
        undefined,
        undefined,
        undefined,
        'onprem',
      );
      await connection.connect();
      await connection.disconnect?.();
      await connection.flushGoodbye?.().catch(() => undefined);
      // A line of this connection's own: the earlier case's logoff may
      // still be writing.
      assert.equal(
        written.join('').includes(`[CONN conn="${connection.getSessionId()}"`),
        false,
        written.join(''),
      );
    } finally {
      await icf.close();
    }
  });
});

/** A fake ICF on 127.0.0.1 answering each request as `answer` says. */
async function scriptedIcf(
  answer: (
    method: string,
    url: string,
  ) => { status: number; body: string; headers?: Record<string, string> },
) {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const { status, body, headers } = answer(req.method ?? '', req.url ?? '');
      res.writeHead(status, {
        'content-type': 'text/plain',
        'x-csrf-token': 'csrf-placeholder',
        'set-cookie': 'SAP_SESSIONID_X01_100=s1; path=/',
        ...headers,
      });
      res.end(body);
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** A connection to `url` built as the server builds one, its request run in call `rpc`. */
async function oneRequest(
  url: string,
  rpc: number,
  request: IAbapRequestOptions,
): Promise<IAbapConnection> {
  const connection = createAbapConnection(
    { url, client: '100', authType: 'basic', username: 'U' },
    credentialFromDestination(new BasicAuthProvider('U', 'password')),
    undefined,
    undefined,
    undefined,
    'onprem',
  );
  try {
    await connection.connect();
    await inToolCall(rpc, () => connection.makeAdtRequest(request)).catch(
      () => undefined,
    );
  } finally {
    await connection.disconnect?.();
    await connection.flushGoodbye?.().catch(() => undefined);
  }
  return connection;
}

describe('the connection’s own resend: every request it sends for an exchange numbered', () => {
  it('a CSRF refusal, the token fetched, the request sent again: try 1, 2, 3 on one x', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    let posts = 0;
    const icf = await scriptedIcf((method) => {
      if (method !== 'POST') return { status: 200, body: 'ok' };
      posts += 1;
      return posts === 1
        ? { status: 403, body: 'CSRF token validation failed' }
        : { status: 200, body: 'created' };
    });
    try {
      await oneRequest(icf.url, 51, {
        method: 'POST',
        url: '/sap/bc/adt/z',
        timeout: 0,
        data: '<z/>',
      });
    } finally {
      await icf.close();
    }
    assert.equal(posts, 2);
    const lines = written
      .join('')
      .split('\n')
      .filter(
        (line) =>
          fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? '').rpc === '51',
      );
    const fields = lines.map((line) =>
      fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? ''),
    );
    assert.equal(new Set(fields.map((f) => f.x)).size, 1, lines.join('\n'));
    const at = (fragment: string) =>
      lines
        .filter((line) => line.includes(fragment))
        .map((line) => fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? '').try);
    // The request as the caller gave it: before any send.
    assert.deepEqual(at('] POST /sap/bc/adt/z'), ['-'], lines.join('\n'));
    // The connection's line on the refusal of the first attempt.
    assert.deepEqual(
      at('CSRF token validation failed, fetching new token'),
      ['1'],
      lines.join('\n'),
    );
    // The answer: the third request sent for it (attempt, fetch, resend).
    assert.deepEqual(at('] → 200'), ['3'], lines.join('\n'));
  });
});

describe('a syntax check the connection replays on a fresh session (connection 25.3.0, withCheckRelogon)', () => {
  it('every line of the replay carries the original call and exchange; conn the original connection, try not counting the replacement', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    let posts = 0;
    const seen: string[] = [];
    const icf = await scriptedIcf((method, url) => {
      seen.push(`${method} ${url.split('?', 1)[0]}`);
      if (method === 'POST' && url.startsWith('/sap/bc/adt/checkruns')) {
        posts += 1;
        // The first check: a CSRF refusal that brings another session
        // cookie — the session replaced; the replay's check answers.
        if (posts === 1)
          return {
            status: 403,
            body: 'CSRF token validation failed',
            headers: { 'set-cookie': 'SAP_SESSIONID_X01_100=s2; path=/' },
          };
        return { status: 200, body: '<chkrun:checkRunReports/>' };
      }
      return { status: 200, body: 'ok' };
    });
    try {
      await oneRequest(icf.url, 81, {
        method: 'POST',
        url: '/sap/bc/adt/checkruns?reporters=abapCheckRun',
        timeout: 0,
        data: '<chkrun:checkObjectList/>',
      });
    } finally {
      await icf.close();
    }
    // The replay happened: a logon of its own (the discovery) and the check
    // sent again, after the replaced session's logoff.
    assert.deepEqual(seen, [
      'GET /sap/bc/adt/core/discovery',
      'POST /sap/bc/adt/checkruns',
      'GET /sap/public/bc/icf/logoff',
      'GET /sap/bc/adt/core/discovery',
      'POST /sap/bc/adt/checkruns',
    ]);
    const lines = written
      .join('')
      .split('\n')
      .filter((line) => line.startsWith('[WIRE ') || line.startsWith('[CONN '));
    const fieldsOfLine = (line: string) =>
      fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? '');
    const call = lines.filter((line) => fieldsOfLine(line).rpc === '81');
    const first = fieldsOfLine(call[0] ?? '');
    // The connection's own id on its first request: the original's.
    const original = first.conn ?? '';
    assert.match(original, /^"[0-9a-f-]{36}"$/);
    // The replay's lines, from the loss on: the replacement's logon, its
    // check, its answer.
    const lost = call.findIndex((line) =>
      line.includes('Session lost: the session cookie changed under us'),
    );
    assert.ok(lost > 0, call.join('\n'));
    const replay = call.slice(lost);
    const resent = replay.filter((line) =>
      line.includes('Executing POST request to: /sap/bc/adt/checkruns'),
    );
    assert.equal(resent.length, 1, replay.join('\n'));
    // The resent check is the replacement's: its own connection id in the
    // connection's tag, not the original's.
    const tagged = (resent[0] ?? '').indexOf('ADT[');
    const replacementId = (resent[0] ?? '').slice(tagged + 4, tagged + 40);
    assert.notEqual(`"${replacementId}"`, original);
    assert.ok(
      replay.some((line) => line.includes('CSRF token obtained')),
      replay.join('\n'),
    );
    assert.ok(replay.some((line) => line.includes('] → 200 OK')));
    // Every line of the call, the replay's included: the one call, the one
    // exchange, and — the documented gap — the original connection's conn,
    // and its try: 1, the original's one send; the replacement's logon and
    // resent check are not counted.
    for (const line of call) {
      const fields = fieldsOfLine(line);
      assert.equal(fields.conn, original, line);
      assert.equal(fields.x, first.x, line);
      assert.equal(fields.call, first.call, line);
      assert.equal(fields.rpc, '81', line);
    }
    for (const line of replay) assert.equal(fieldsOfLine(line).try, '1', line);
    assert.match(first.x ?? '', /^[1-9][0-9]*$/);
    assert.match(first.call ?? '', /^[1-9][0-9]*$/);
  });
});

describe('a thrown exchange names the attempt that produced what it threw', () => {
  it('403, the CSRF token fetched, the resend refused 500, the 403 rethrown: the record says try=1 and 403', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    let posts = 0;
    const icf = await scriptedIcf((method) => {
      if (method !== 'POST') return { status: 200, body: 'ok' };
      posts += 1;
      return posts === 1
        ? { status: 403, body: 'CSRF token validation failed' }
        : { status: 500, body: 'dump' };
    });
    try {
      await oneRequest(icf.url, 71, {
        method: 'POST',
        url: '/sap/bc/adt/z',
        timeout: 0,
        data: '<z/>',
      });
    } finally {
      await icf.close();
    }
    assert.equal(posts, 2);
    const threw = written
      .join('')
      .split('\n')
      .filter(
        (line) =>
          line.startsWith('[WIRE ') &&
          fieldsOf(prefixOf(line) ?? '').rpc === '71' &&
          line.includes('] → threw '),
      );
    assert.equal(threw.length, 1, written.join(''));
    const line = threw[0] ?? '';
    assert.equal(fieldsOf(prefixOf(line) ?? '').try, '1', line);
    assert.ok(line.includes('] → threw 403 '), line);
  });
});

describe('countSends', () => {
  it('installed twice on one transport, one send counts once', async () => {
    const transport = {
      async send(_request: string): Promise<void> {},
    };
    const connection: IAbapConnection = {
      ...answering('cid-T'),
      async makeAdtRequest<T = unknown, D = unknown>(): Promise<
        IAdtWireResponse<T, D>
      > {
        await transport.send('x');
        return { data: '' as T, status: 200, statusText: 'OK', headers: {} };
      },
    };
    countSends(connection, transport);
    countSends(connection, transport);
    await inToolCall(72, () =>
      withHttpWireLog(connection).makeAdtRequest({
        method: 'GET',
        url: '/t',
        timeout: 0,
      }),
    );
    const answer = wireLines().filter((l) => l.includes('] → 200'));
    assert.equal(answer.length, 1);
    assert.equal(fieldsOf(prefixOf(answer[0] ?? '') ?? '').try, '1');
  });
});

describe('a refusal’s body on the connection’s line: never beyond the configured limit', () => {
  const BODY = `<exc>\n${'y'.repeat(294)}`;
  for (const [label, env, conn, wire] of [
    [
      'DEBUG_CONNECTORS alone (no wire log): its size alone',
      { DEBUG_CONNECTORS: 'true' },
      undefined,
      undefined,
    ],
    [
      'DEBUG_HTTP_BODY_CHARS=0: its size alone, on both',
      {
        DEBUG_CONNECTORS: 'true',
        DEBUG_HTTP_WIRE: 'true',
        DEBUG_HTTP_BODY_CHARS: '0',
      },
      undefined,
      '(300 chars, not logged)',
    ],
    [
      'DEBUG_HTTP_BODY_CHARS=5: five characters, then its size, its line break escaped beyond',
      {
        DEBUG_CONNECTORS: 'true',
        DEBUG_HTTP_WIRE: 'true',
        DEBUG_HTTP_BODY_CHARS: '5',
      },
      '<exc>',
      '<exc>… (300 chars)',
    ],
  ] as const) {
    it(label, async () => {
      delete process.env.DEBUG_HTTP_WIRE;
      for (const [name, value] of Object.entries(env))
        process.env[name] = value;
      const icf = await scriptedIcf((_method, url) =>
        url.startsWith('/sap/bc/adt/refused')
          ? { status: 500, body: BODY }
          : { status: 200, body: 'ok' },
      );
      try {
        await oneRequest(icf.url, 61, {
          method: 'GET',
          url: '/sap/bc/adt/refused',
          timeout: 0,
        });
      } finally {
        await icf.close();
      }
      const all = written.join('');
      assert.equal(all.includes('y'.repeat(6)), false, all);
      const mine = all
        .split('\n')
        .filter(
          (line) =>
            fieldsOf(prefixOf(`[WIRE ${line.slice(6)}`) ?? '').rpc === '61',
        );
      // The connection's refusal line: its preview bounded by the
      // connection itself (`http`), none without the wire log.
      const failed = mine.filter(
        (line) =>
          line.startsWith('[CONN ') && line.includes('"type":"REQUEST_ERROR"'),
      );
      assert.ok(failed.length > 0, mine.join('\n'));
      for (const line of failed) {
        if (conn === undefined)
          assert.equal(line.includes('"data":'), false, line);
        else assert.ok(line.includes(`"data":${JSON.stringify(conn)}`), line);
      }
      const bodies = mine.filter((line) => line.includes('] → body '));
      if (wire === undefined) assert.deepEqual(bodies, []);
      else
        assert.deepEqual(
          bodies.map((line) => line.slice(line.indexOf('] → body ') + 9)),
          [wire],
        );
    });
  }
});

describe('through a server: the tools/call id and the script run handle', () => {
  const servers: TestMcpServer[] = [];
  const clients: Client[] = [];
  afterEach(async () => {
    for (const client of clients.splice(0)) await client.close();
    for (const server of servers.splice(0)) await server.terminalClose();
  });

  it('a tool call’s requests carry its number and JSON-RPC id; a run’s its handle, call number and phase', async () => {
    const s = stand();
    // The call each logoff of a run's connection ran in: its cleanup's.
    const loggedOff: Array<WireCall | undefined> = [];
    const server = new TestMcpServer({
      connection: withHttpWireLog(sapConnection('starting', 'SAP_USER')),
      freshConnection: async () =>
        loggingOffIn(
          withHttpWireLog(sapConnection('run', 'SAP_USER')),
          loggedOff,
        ),
      systemType: 'onprem',
      logger: noopLogger,
      exposition: ['readonly', 'high'],
      scriptRunPrincipal: 'ALICE',
      scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
    });
    servers.push(server);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    // The ids the client gave its `tools/call`s, in order.
    const callIds: Array<string | number> = [];
    const send = clientSide.send.bind(clientSide);
    clientSide.send = (message: JSONRPCMessage, options) => {
      if ('method' in message && message.method === 'tools/call') {
        if ('id' in message) callIds.push(message.id);
      }
      return send(message, options);
    };
    const client = new Client({ name: 'wire', version: '1' });
    clients.push(client);
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

    await client.callTool({
      name: 'GetClass',
      arguments: { class_name: 'ZC' },
    });
    const modelCall = callIds[0];
    assert.ok(modelCall !== undefined);
    const modelLines = wireLines();
    assert.ok(modelLines.length > 0, 'the call sent nothing');
    for (const line of modelLines) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.rpc, JSON.stringify(modelCall), line);
      assert.match(fields.call ?? '', /^[1-9][0-9]*$/, line);
      assert.equal(fields.run, '-', line);
    }

    written = [];
    const at = s.runner.children.length;
    const started = client.callTool({
      name: 'RunScript',
      arguments: { script: 'return 1', wait: false },
    });
    await until(() => s.runner.children.length === at + 1);
    const child = s.runner.children[at];
    assert.ok(child !== undefined);
    child.ready();
    const answer = (await started) as { content: { text: string }[] };
    const handle = (
      JSON.parse(answer.content[0]?.text ?? '{}') as { handle?: string }
    ).handle;
    assert.ok(handle !== undefined, JSON.stringify(answer));
    const startCall = callIds[1];
    assert.ok(startCall !== undefined);
    // The startup's lines (the owner check reads the system information on
    // the run's connection): the run, its phase, the call that started it.
    // The call's own lines before the run existed (the system information
    // on the instance's connection) carry it alone; the run's its handle.
    const callLines = wireLines();
    const startLines = callLines.filter(
      (line) => fieldsOf(prefixOf(line) ?? '').run !== '-',
    );
    assert.ok(startLines.length > 0, 'the startup sent nothing');
    for (const line of callLines) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.rpc, JSON.stringify(startCall), line);
    }
    const startSeq = fieldsOf(prefixOf(startLines[0] ?? '') ?? '').call;
    assert.match(startSeq ?? '', /^[1-9][0-9]*$/);
    assert.notEqual(
      startSeq,
      fieldsOf(prefixOf(modelLines[0] ?? '') ?? '').call,
    );
    for (const line of startLines) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.run, JSON.stringify(handle), line);
      assert.equal(fields.run_call, '-', line);
      assert.equal(fields.run_phase, '"start"', line);
      assert.equal(fields.rpc, JSON.stringify(startCall), line);
      assert.equal(fields.call, startSeq, line);
    }
    written = [];
    child.call(1, 'GetClass', { class_name: 'ZC' });
    await until(() =>
      child.sent.some((sent) => sent.type === 'answer' && sent.id === 1),
    );
    child.done(0);
    const runLines = wireLines();
    assert.ok(runLines.length > 0, 'the run sent nothing');
    for (const line of runLines) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.run, JSON.stringify(handle), line);
      assert.equal(fields.run_call, '1', line);
      assert.equal(fields.rpc, JSON.stringify(startCall), line);
      assert.equal(fields.call, startSeq, line);
      assert.equal(fields.run_phase, '-', line);
    }
    // Ended by itself: its cleanup is the run's, in the call that started it.
    await until(() => loggedOff.length > 0);
    assert.deepEqual(
      loggedOff.map((call) => ({ ...call })),
      [
        {
          call: Number(startSeq),
          rpc: startCall,
          run: handle,
          runCall: undefined,
          runPhase: 'cleanup',
        },
      ],
    );
  });

  it('a run stopped by StopScript: its cleanup is the run’s, in the stopping call', async () => {
    const s = stand();
    const loggedOff: Array<WireCall | undefined> = [];
    const server = new TestMcpServer({
      connection: withHttpWireLog(sapConnection('starting', 'SAP_USER')),
      freshConnection: async () =>
        loggingOffIn(
          withHttpWireLog(sapConnection('run', 'SAP_USER')),
          loggedOff,
        ),
      systemType: 'onprem',
      logger: noopLogger,
      exposition: ['readonly', 'high'],
      scriptRunPrincipal: 'ALICE',
      scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
    });
    servers.push(server);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const callIds: Array<string | number> = [];
    const send = clientSide.send.bind(clientSide);
    clientSide.send = (message: JSONRPCMessage, options) => {
      if ('method' in message && message.method === 'tools/call') {
        if ('id' in message) callIds.push(message.id);
      }
      return send(message, options);
    };
    const client = new Client({ name: 'wire', version: '1' });
    clients.push(client);
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

    const at = s.runner.children.length;
    const started = client.callTool({
      name: 'RunScript',
      arguments: { script: 'return 1', wait: false },
    });
    await until(() => s.runner.children.length === at + 1);
    s.runner.children[at]?.ready();
    const answer = (await started) as { content: { text: string }[] };
    const handle = (
      JSON.parse(answer.content[0]?.text ?? '{}') as { handle?: string }
    ).handle;
    assert.ok(handle !== undefined, JSON.stringify(answer));
    const startSeq = fieldsOf(prefixOf(wireLines()[0] ?? '') ?? '').call;
    written = [];
    await client.callTool({ name: 'StopScript', arguments: { handle } });
    const stopCall = callIds[1];
    assert.ok(stopCall !== undefined);
    await until(() => loggedOff.length > 0);
    const [cleanup] = loggedOff;
    assert.equal(cleanup?.run, handle);
    assert.equal(cleanup?.runPhase, 'cleanup');
    assert.equal(cleanup?.runCall, undefined);
    assert.equal(cleanup?.rpc, stopCall);
    assert.notEqual(String(cleanup?.call), startSeq);
  });
});

/** `connection`, its every logoff recording the call it ran in. */
function loggingOffIn<T extends IAbapConnection>(
  connection: T,
  calls: Array<WireCall | undefined>,
): T {
  const disconnect = connection.disconnect?.bind(connection);
  connection.disconnect = async () => {
    calls.push(currentWireCall());
    await disconnect?.();
  };
  return connection;
}

describe('two calls in flight at once on one connection', () => {
  it('each exchange’s lines carry its own call, and its own try', async () => {
    // Both requests held until both were sent; the second answered first.
    // The first is resent once (two sends of its transport), the second not.
    const transport = {
      sent: 0,
      async send(_request: string): Promise<void> {
        this.sent += 1;
      },
    };
    const gates: Array<() => void> = [];
    const connection: IAbapConnection = {
      ...answering('cid-P'),
      async makeAdtRequest<T = unknown, D = unknown>(
        options: IAbapRequestOptions,
      ): Promise<IAdtWireResponse<T, D>> {
        await transport.send(options.url);
        await new Promise<void>((resolve) => gates.push(resolve));
        if (options.url.endsWith('/resent')) await transport.send(options.url);
        return {
          data: options.url as T,
          status: 200,
          statusText: 'OK',
          headers: {},
        };
      },
    };
    countSends(connection, transport);
    const wired = withHttpWireLog(connection);
    const first = inToolCall(21, () =>
      wired.makeAdtRequest({ method: 'GET', url: '/a/resent', timeout: 0 }),
    );
    const second = inToolCall(22, () =>
      wired.makeAdtRequest({ method: 'GET', url: '/b/once', timeout: 0 }),
    );
    await until(() => gates.length === 2);
    gates[1]?.();
    await second;
    gates[0]?.();
    await first;
    assert.equal(transport.sent, 3);
    const lines = wireLines();
    const of = (rpc: string) =>
      lines.filter((line) => fieldsOf(prefixOf(line) ?? '').rpc === rpc);
    const a = of('21');
    const b = of('22');
    assert.equal(a.length + b.length, lines.length, lines.join('\n'));
    assert.deepEqual(
      a.map((line) => line.slice(line.indexOf('] ') + 2)),
      ['GET /a/resent', '→ 200 OK', '→ body /a/resent'],
    );
    assert.deepEqual(
      b.map((line) => line.slice(line.indexOf('] ') + 2)),
      ['GET /b/once', '→ 200 OK', '→ body /b/once'],
    );
    const fa = a.map((line) => fieldsOf(prefixOf(line) ?? ''));
    const fb = b.map((line) => fieldsOf(prefixOf(line) ?? ''));
    // One call and one exchange per request, never the other's.
    assert.equal(new Set(fa.map((f) => `${f.call} ${f.x}`)).size, 1);
    assert.equal(new Set(fb.map((f) => `${f.call} ${f.x}`)).size, 1);
    assert.notEqual(fa[0]?.call, fb[0]?.call);
    assert.notEqual(fa[0]?.x, fb[0]?.x);
    // The request line before any send; the answer the last attempt's.
    assert.deepEqual(
      fa.map((f) => f.try),
      ['-', '2', '2'],
    );
    assert.deepEqual(
      fb.map((f) => f.try),
      ['-', '1', '1'],
    );
  });
});

describe('one record, one line', () => {
  it('a body holding line breaks and control characters is written on its one line, escaped', async () => {
    const connection: IAbapConnection = {
      ...answering('cid-M'),
      async makeAdtRequest<T = unknown, D = unknown>(): Promise<
        IAdtWireResponse<T, D>
      > {
        return {
          data: 'one\ntwo\r\nthree\u0007\u2028end' as T,
          status: 200,
          statusText: 'OK',
          headers: {},
        };
      },
    };
    await inToolCall(31, () =>
      withHttpWireLog(connection).makeAdtRequest({
        ...REQUEST,
        data: 'a\nb',
      }),
    );
    const all = written
      .join('')
      .split('\n')
      .filter((line) => line !== '');
    // Every line written is a wire line: none continues a payload.
    for (const line of all) assert.ok(line.startsWith('[WIRE '), line);
    const bodies = all.map((line) => line.slice(line.indexOf('] ') + 2));
    assert.ok(bodies.includes('body a\\nb'), bodies.join(' | '));
    assert.ok(
      bodies.includes('→ body one\\ntwo\\r\\nthree\\u0007\\u2028end'),
      bodies.join(' | '),
    );
  });

  it('a backslash is escaped too: a literal backslash-n never reads as a line break', async () => {
    const connection: IAbapConnection = {
      ...answering('cid-N'),
      async makeAdtRequest<T = unknown, D = unknown>(): Promise<
        IAdtWireResponse<T, D>
      > {
        // The two characters `\` `n`, then a real line break.
        return {
          data: 'lit\\n|real\n|end' as T,
          status: 200,
          statusText: 'OK',
          headers: {},
        };
      },
    };
    await inToolCall(32, () =>
      withHttpWireLog(connection).makeAdtRequest({
        method: 'GET',
        url: '/x',
        timeout: 0,
      }),
    );
    const bodies = written
      .join('')
      .split('\n')
      .filter((line) => line.includes('] → body '))
      .map((line) => line.slice(line.indexOf('] → body ') + 9));
    // The literal reads `\\n`, the line break `\n`: never the same.
    assert.deepEqual(bodies, ['lit\\\\n|real\\n|end']);
  });

  it('a surrogate pair cut by the limit: the lone half escaped, so the record reads back', async () => {
    process.env.DEBUG_HTTP_BODY_CHARS = '1';
    const connection: IAbapConnection = {
      ...answering('cid-S'),
      async makeAdtRequest<T = unknown, D = unknown>(): Promise<
        IAdtWireResponse<T, D>
      > {
        return { data: '😀' as T, status: 200, statusText: 'OK', headers: {} };
      },
    };
    await inToolCall(33, () =>
      withHttpWireLog(connection).makeAdtRequest({
        method: 'GET',
        url: '/s',
        timeout: 0,
      }),
    );
    const bodies = written
      .join('')
      .split('\n')
      .filter((line) => line.includes('] → body '))
      .map((line) => line.slice(line.indexOf('] → body ') + 9));
    assert.deepEqual(bodies, ['\\ud83d… (2 chars)']);
  });
});

describe('a tool a registry registers itself', () => {
  it('runs in its call: its number and its JSON-RPC id', async () => {
    const seen: Array<WireCall | undefined> = [];
    const registry: IHandlersRegistry = {
      registerAllTools(server) {
        server.registerTool('Peek', { description: 'peeks' }, async () => {
          seen.push(currentWireCall());
          return { content: [{ type: 'text', text: 'ok' }] };
        });
      },
      registerTool() {},
      getRegisteredTools: () => ['Peek'],
    };
    class Instance extends BaseMcpServer {
      constructor() {
        super({ name: 'wire-registry', version: '1.0.0', logger: noopLogger });
        this.registerHandlers(registry);
      }
    }
    const server = new Instance();
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const callIds: Array<string | number> = [];
    const send = clientSide.send.bind(clientSide);
    clientSide.send = (message: JSONRPCMessage, options) => {
      if ('method' in message && message.method === 'tools/call') {
        if ('id' in message) callIds.push(message.id);
      }
      return send(message, options);
    };
    const client = new Client({ name: 'wire', version: '1' });
    try {
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      await client.callTool({ name: 'Peek', arguments: {} });
      await client.callTool({ name: 'Peek', arguments: {} });
    } finally {
      await client.close();
      await server.close();
    }
    assert.equal(seen.length, 2);
    assert.deepEqual(
      seen.map((call) => call?.rpc),
      callIds,
    );
    assert.equal(typeof seen[0]?.call, 'number');
    assert.notEqual(seen[0]?.call, seen[1]?.call);
  });
});

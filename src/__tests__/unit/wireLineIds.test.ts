/**
 * Every `DEBUG_HTTP_WIRE` line of one exchange carries one prefix naming
 * its connection, its exchange and the tool call or script run that made
 * it (`wireTrace.ts`), so the bench pairs a request with its answer and
 * with its call exactly:
 *
 *   `[WIRE conn=<id> x=<n> rid=<id>|- call=<id>|- run=<handle>|- run_call=<n>|-] …`
 *
 * Pinned here: the form, on every line of an exchange (the `noLog` quiet
 * one included); two connections never share a prefix, not even with the
 * same `sap-adt-connection-id`; a request in a `tools/call` carries the
 * call's JSON-RPC id, one in a script run the run's handle and the
 * script's call number; `DEBUG_CONNECTORS` puts the connection's own lines
 * on stderr with the same prefix. Runs in the unit suite; a fake ICF on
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
import { resetProcessLatchForTests } from '../../lib/activeTools';
import {
  createAbapConnection,
  withHttpWireLog,
} from '../../lib/connectionFactory';
import { credentialFromDestination } from '../../lib/credentialSources';
import { noopLogger } from '../../lib/handlerLogger';
import { inScriptRun, inToolCall } from '../../lib/wireTrace';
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
const SWITCHES = ['DEBUG_HTTP_WIRE', 'DEBUG_CONNECTORS'] as const;

beforeEach(() => {
  written = [];
  for (const name of SWITCHES) saved[name] = process.env[name];
  process.env.DEBUG_HTTP_WIRE = 'true';
  delete process.env.DEBUG_CONNECTORS;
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
    assert.equal(prefix, `conn="cid-A" x=${x} rid=- call=7 run=- run_call=-`);
    assert.deepEqual(lines, [
      `[WIRE ${prefix}] POST /sap/bc/adt/oo/classes/zc`,
      `[WIRE ${prefix}] params {"version":"active"}`,
      `[WIRE ${prefix}] headers {"Accept":"text/plain"}`,
      `[WIRE ${prefix}] body <body/>`,
      `[WIRE ${prefix}] → 200 OK`,
      `[WIRE ${prefix}] → body <ok/>`,
    ]);
  });

  it('the request id the caller states is on every line; a string call id is a JSON string', async () => {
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
    assert.equal(fieldsOf(prefix).call, '"req-1"');
  });

  it('outside any call: call, run and run_call are -', async () => {
    await withHttpWireLog(answering('cid-C')).makeAdtRequest(REQUEST);
    for (const line of wireLines()) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.call, '-', line);
      assert.equal(fields.run, '-', line);
      assert.equal(fields.run_call, '-', line);
    }
  });

  it('inside a script run: the run handle, the script call number and the starting call', async () => {
    const connection = withHttpWireLog(answering('cid-D'));
    await inScriptRun(3, 'run-h', 2, () => connection.makeAdtRequest(REQUEST));
    for (const line of wireLines()) {
      const fields = fieldsOf(prefixOf(line) ?? '');
      assert.equal(fields.call, '3', line);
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
    assert.equal(fieldsOf(prefix).call, '9');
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
        assert.equal(fields.call, '6', line);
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

describe('through a server: the tools/call id and the script run handle', () => {
  const servers: TestMcpServer[] = [];
  const clients: Client[] = [];
  afterEach(async () => {
    for (const client of clients.splice(0)) await client.close();
    for (const server of servers.splice(0)) await server.terminalClose();
  });

  it('a tool call’s requests carry its JSON-RPC id; a run’s carry its handle and call number', async () => {
    const s = stand();
    const server = new TestMcpServer({
      connection: withHttpWireLog(sapConnection('starting', 'SAP_USER')),
      freshConnection: async () =>
        withHttpWireLog(sapConnection('run', 'SAP_USER')),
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
      assert.equal(fields.call, JSON.stringify(modelCall), line);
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
      assert.equal(fields.call, JSON.stringify(startCall), line);
    }
  });
});

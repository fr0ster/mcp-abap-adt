/**
 * The RFC wire names its exchange and its call as the HTTP wire does
 * (`wireTrace.ts`): with `DEBUG_RFC_WIRE`, every line the connection's
 * `RfcTransport` writes reaches stderr — whatever logger the server built
 * the connection with, a silent one included — as `[WIRE <prefix>] <LEVEL>
 * <message>`, the prefix naming the connection, the exchange (`x`, one per
 * request), and the tool call or script run that made it; the caller's
 * logger still gets each line. With `DEBUG_CONNECTORS` alone, the
 * connection's lines (`[CONN <prefix>]`) carry the exchange's `x` too.
 *
 * The real `RfcTransport` over a conversation answering a fixed document,
 * inside a connection the factory builds (connection's `createConnection`
 * replaced on its module, as `rfcWireLogging.test.ts` does): what is
 * asserted is what the published transport writes. Nothing leaves the
 * process.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { RfcTransport } from '@mcp-abap-adt/connection';
import type { IAbapRequestOptions } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import { createAbapConnection } from '../../lib/connectionFactory';
import { credentialFromSapConfig } from '../../lib/credentialSources';
import {
  currentCallOrigin,
  inScriptRun,
  inToolCall,
} from '../../lib/wireTrace';
import { connectionCreate as createConnectionModule } from '../helpers/packageFiles';
import { stateSystemKind } from '../helpers/systemKind';

const conversation = () => ({
  open: async () => {},
  close: async () => {},
  alive: true,
  call: async () => ({
    STATUS_LINE: 'HTTP/1.1 200 OK',
    MESSAGE_BODY: '<answer/>',
    HEADER_FIELDS: [{ NAME: 'content-type', VALUE: 'application/xml' }],
  }),
});

// The connection the factory builds: its requests go through a real
// RfcTransport given the spec's wire logger and options.
mock.method(
  createConnectionModule,
  'createConnection',
  (spec: createConnectionModule.ConnectionSpec) => {
    const transport = new RfcTransport(
      conversation as never,
      spec.wireLogger ?? null,
      spec.transport === 'rfc' ? spec.rfc : undefined,
    );
    const opened = transport.open();
    return {
      transport,
      getSessionId: () => 'rfc-conn-1',
      makeAdtRequest: async (options: IAbapRequestOptions) => {
        await opened;
        spec.logger?.debug(`Executing ${options.method} request`);
        // A refusal's line as connection 25.3.0 writes it: its body
        // previewed in the meta's `data` only with the wire log on, at most
        // min(200, the limit) characters; none at all otherwise.
        if (options.url.endsWith('/refused')) {
          const rfc = spec.transport === 'rfc' ? spec.rfc : undefined;
          const limit =
            rfc?.logWire === true
              ? Math.min(200, rfc.maxLoggedBodyChars ?? 2000)
              : 0;
          spec.logger?.error('Request failed: 500', {
            status: 500,
            ...(limit > 0 ? { data: REFUSAL_BODY.slice(0, limit) } : {}),
          });
          throw new Error('refused');
        }
        // A connection that previews past the limit: the server's own clip
        // on the `[CONN]` line is what bounds it.
        if (options.url.endsWith('/overshown')) {
          spec.logger?.error('Request failed: 500', {
            status: 500,
            data: REFUSAL_BODY.slice(0, 200),
          });
          throw new Error('refused');
        }
        return transport.send({
          url: options.url,
          method: options.method,
          data: options.data,
          headers: options.headers ?? {},
        } as never);
      },
    };
  },
);

const rfcConfig = {
  url: 'https://example.invalid',
  client: '100',
  connectionType: 'rfc' as const,
  authType: 'basic' as const,
  username: 'SAPUSER01',
  password: 'irrelevant',
  ashost: 'example.invalid',
  sysnr: '00',
};
const credential = credentialFromSapConfig(rfcConfig as never);

/** A refusal's body: two lines, 300 characters. */
const REFUSAL_BODY = `<exc>\n${'x'.repeat(294)}`;

const REQUEST: IAbapRequestOptions = {
  method: 'POST',
  url: '/sap/bc/adt/packages',
  timeout: 0,
  headers: { 'Content-Type': 'application/xml' },
  data: '<pak:package/>',
};

/** A logger that keeps what it was told. */
function recorder(): ILogger & { readonly lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    debug: (message) => lines.push(message),
    info: (message) => lines.push(message),
    warn: (message) => lines.push(message),
    error: (message) => lines.push(message),
  };
}

let written: string[] = [];
const SWITCHES = [
  'DEBUG_RFC_WIRE',
  'DEBUG_CONNECTORS',
  'DEBUG_HTTP_WIRE',
  'DEBUG_RFC_BODY_CHARS',
] as const;
const saved: Record<string, string | undefined> = {};
let stderr: ReturnType<typeof mock.method> | undefined;

beforeEach(() => {
  stateSystemKind();
  written = [];
  for (const name of SWITCHES) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  stderr = mock.method(
    process.stderr,
    'write',
    (chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    },
  );
});
afterEach(() => {
  // Only stderr: the factory's createConnection stays replaced.
  stderr?.mock.restore();
  for (const name of SWITCHES) {
    const value = saved[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

/** The lines written with `tag`, split at their newline. */
function tagged(tag: 'WIRE' | 'CONN'): string[] {
  return written
    .join('')
    .split('\n')
    .filter((line) => line.startsWith(`[${tag} `));
}

/** The prefix's `name=value` pairs. */
function fieldsOf(line: string): Record<string, string> {
  const end = line.indexOf('] ');
  const fields: Record<string, string> = {};
  for (const pair of line.slice(line.indexOf(' ') + 1, end).split(' ')) {
    const at = pair.indexOf('=');
    fields[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return fields;
}

describe('DEBUG_RFC_WIRE: the transport’s lines name the exchange and the call', () => {
  it('a silent logger: the RFC lines reach stderr, each with the call’s prefix, the caller’s logger told too', async () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    const mine = recorder();
    const connection = createAbapConnection(
      rfcConfig as never,
      credential,
      mine,
      undefined,
      undefined,
      'onprem',
    );
    await inToolCall(7, () => connection.makeAdtRequest(REQUEST));
    await inToolCall(8, () => connection.makeAdtRequest(REQUEST));
    const lines = tagged('WIRE');
    const headers = lines.filter((line) => line.includes('] HEADERS:'));
    const bodies = lines.filter((line) => line.includes('] RESPONSE BODY:'));
    assert.equal(headers.length, 2, lines.join('\n'));
    assert.equal(bodies.length, 2, lines.join('\n'));
    const [first, second] = headers.map(fieldsOf);
    assert.ok(first !== undefined && second !== undefined);
    assert.equal(first.conn, '"rfc-conn-1"');
    assert.equal(first.rpc, '7');
    assert.equal(second.rpc, '8');
    assert.match(first.call ?? '', /^[1-9][0-9]*$/);
    assert.notEqual(first.call, second.call);
    // Inside the transport's send: the exchange's first request.
    assert.equal(first.try, '1');
    assert.match(first.x ?? '', /^[1-9][0-9]*$/);
    assert.notEqual(first.x, second.x);
    // Every line of one exchange carries its one prefix.
    for (const line of lines.filter((l) => fieldsOf(l).rpc === '7')) {
      assert.equal(fieldsOf(line).x, first.x, line);
    }
    assert.ok(
      mine.lines.some((line) => line.includes('] HEADERS:')),
      mine.lines.join('\n'),
    );
  });

  it('inside a script run: its handle and call number', async () => {
    process.env.DEBUG_RFC_WIRE = 'true';
    const connection = createAbapConnection(
      rfcConfig as never,
      credential,
      undefined,
      undefined,
      undefined,
      'onprem',
    );
    await inToolCall(3, () =>
      inScriptRun(currentCallOrigin(), 'run-h', 2, () =>
        connection.makeAdtRequest(REQUEST),
      ),
    );
    // The exchange's lines: the conversation opened at the build is no
    // exchange's and no call's (`x=- … call=-`).
    const lines = tagged('WIRE').filter((line) => fieldsOf(line).x !== '-');
    assert.ok(lines.length > 0, written.join(''));
    for (const line of lines) {
      const fields = fieldsOf(line);
      assert.equal(fields.rpc, '3', line);
      assert.match(fields.call ?? '', /^[1-9][0-9]*$/, line);
      assert.equal(fields.run, '"run-h"', line);
      assert.equal(fields.run_call, '2', line);
    }
  });

  it('off: no RFC line, and the caller’s logger untouched', async () => {
    const mine = recorder();
    const connection = createAbapConnection(
      rfcConfig as never,
      credential,
      mine,
      undefined,
      undefined,
      'onprem',
    );
    await connection.makeAdtRequest(REQUEST);
    assert.equal(written.join('').includes('HEADERS:'), false);
    assert.equal(tagged('WIRE').length, 0);
  });
});

describe('DEBUG_CONNECTORS alone: the connection’s lines carry the exchange’s x', () => {
  it('over RFC', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    const connection = createAbapConnection(
      rfcConfig as never,
      credential,
      undefined,
      undefined,
      undefined,
      'onprem',
    );
    await inToolCall(4, () => connection.makeAdtRequest(REQUEST));
    const executing = tagged('CONN').filter((line) =>
      line.includes('Executing POST request'),
    );
    assert.equal(executing.length, 1, written.join(''));
    const fields = fieldsOf(executing[0] ?? '');
    assert.match(fields.x ?? '', /^[1-9][0-9]*$/);
    assert.equal(fields.rpc, '4');
    // Written before the transport sent anything: no try yet.
    assert.equal(fields.try, '-');
  });
});

describe('a refusal’s body on the connection’s line: never beyond the configured limit', () => {
  for (const [label, env, shown] of [
    [
      'DEBUG_CONNECTORS alone (no wire log): no body, no size',
      { DEBUG_CONNECTORS: 'true' },
      undefined,
    ],
    [
      'DEBUG_RFC_BODY_CHARS=0: no body, no size',
      {
        DEBUG_CONNECTORS: 'true',
        DEBUG_RFC_WIRE: 'true',
        DEBUG_RFC_BODY_CHARS: '0',
      },
      undefined,
    ],
    [
      'DEBUG_RFC_BODY_CHARS=5: five characters',
      {
        DEBUG_CONNECTORS: 'true',
        DEBUG_RFC_WIRE: 'true',
        DEBUG_RFC_BODY_CHARS: '5',
      },
      '<exc>',
    ],
  ] as const) {
    it(label, async () => {
      for (const [name, value] of Object.entries(env))
        process.env[name] = value;
      const connection = createAbapConnection(
        rfcConfig as never,
        credential,
        undefined,
        undefined,
        undefined,
        'onprem',
      );
      await assert.rejects(
        inToolCall(41, () =>
          connection.makeAdtRequest({ ...REQUEST, url: '/sap/bc/adt/refused' }),
        ),
      );
      const all = written.join('');
      const failed = all
        .split('\n')
        .filter((line) => line.includes('Request failed: 500'));
      assert.ok(failed.length > 0, all);
      const meta =
        shown === undefined
          ? ' {"status":500}'
          : ` {"status":500,"data":${JSON.stringify(shown)}}`;
      for (const line of failed) assert.ok(line.endsWith(meta), line);
      assert.equal(all.includes('x'.repeat(6)), false, all);
    });
  }

  it('a connection previewing past the limit: the [CONN] line clips it (DEBUG_RFC_BODY_CHARS=0: its size alone)', async () => {
    process.env.DEBUG_CONNECTORS = 'true';
    process.env.DEBUG_RFC_WIRE = 'true';
    process.env.DEBUG_RFC_BODY_CHARS = '0';
    const connection = createAbapConnection(
      rfcConfig as never,
      credential,
      undefined,
      undefined,
      undefined,
      'onprem',
    );
    await assert.rejects(
      inToolCall(42, () =>
        connection.makeAdtRequest({ ...REQUEST, url: '/sap/bc/adt/overshown' }),
      ),
    );
    const all = written.join('');
    const failed = all
      .split('\n')
      .filter((line) => line.includes('Request failed: 500'));
    assert.ok(failed.length > 0, all);
    for (const line of failed) {
      assert.ok(
        line.endsWith(' {"status":500,"data":"(200 chars, not logged)"}'),
        line,
      );
    }
    assert.equal(all.includes('x'.repeat(6)), false, all);
  });
});

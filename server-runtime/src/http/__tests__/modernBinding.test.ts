/**
 * The 2026-07-28 Streamable HTTP binding (MCP Tasks spec §1, §7.2, §7.8):
 * a POST is modern when its method is `server/discover` or its `_meta`
 * claims a version; a claim of another version is answered `-32022` in
 * band; a modern request needs `MCP-Protocol-Version`, `Mcp-Method` and
 * `Mcp-Name` agreeing with its body (`400` `-32020` in fixed words); a
 * modern batch is `400` `-32600`; `GET` `405`; `server/discover` answers
 * without `x-sap-*` headers; every other POST is served as before, byte for
 * byte, and so is every POST under `protocol: 'legacy'`.
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0 over
 * real sockets, beside the ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import {
  SERVER_INFO_META,
  TASKS_EXTENSION,
} from '@mcp-abap-adt/lib/embeddable';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { ServerCapabilitiesSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { ScriptRunHandlersGroup } from '../../../../src/lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import { deliveredCapabilities } from '../../protocol/listen';
import { POOL_CLOSED_WORDS } from '../InstancePool';
import { decodeMcpName } from '../modernRoute';
import {
  errorOfPosted,
  jsonOfPosted,
  MODERN,
  modernHeaders,
  modernMeta,
  type Posted,
  post,
  resultOfPosted,
} from './modernClient';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

/** A marker sent in a header and in a body: no answer may echo it. */
const HEADER_MARK = 'HDR-MARK-91c4';
const BODY_MARK = 'BODY_MARK_5e27';

const INITIALIZE = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'http-binding', version: '0' },
};

let stands: HttpStand[] = [];

/** A stand with an owner of script runs (fake children) and its tools. */
async function standWith(
  server: { protocol?: 'auto' | 'legacy' } = {},
  systemTypeEnv?: string | null,
): Promise<HttpStand> {
  const owner = new ScriptRunOwner({
    store: new RecordingStore([]),
    runner: fakeRunner([]),
  });
  const s = await httpStand({
    server: { scriptRunOwner: owner, ...server },
    groups: [new ScriptRunHandlersGroup(placeholder)],
    ...(systemTypeEnv !== undefined && { systemTypeEnv }),
  });
  stands.push(s);
  return s;
}

let nextId = 1;

/** A modern request body of `method`. */
function modern(
  method: string,
  params: Record<string, unknown> = {},
  version = MODERN,
) {
  return {
    jsonrpc: '2.0',
    id: nextId++,
    method,
    params: { ...params, _meta: modernMeta(false, version) },
  };
}

/** A legacy request body of `method`. */
function legacy(method: string, params: Record<string, unknown> = {}) {
  return { jsonrpc: '2.0', id: nextId++, method, params };
}

beforeEach(() => {
  mock.method(console, 'error', () => {});
});

afterEach(async () => {
  await turns(20);
  for (const s of stands) await s.close();
  stands = [];
  mock.restoreAll();
});

/** The answer without its request id, to compare two requests' answers. */
const withoutId = (posted: Posted) => {
  const { id: _id, ...rest } = JSON.parse(posted.text);
  return { status: posted.status, rest };
};

describe('server/discover', () => {
  it('answers without any x-sap-* header: the 2026-07-28 result', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      modern('server/discover'),
      modernHeaders('server/discover'),
    );
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.deepEqual(result.supportedVersions, [MODERN]);
    assert.equal(result.ttlMs, 0);
    assert.equal(result.cacheScope, 'private');
    assert.deepEqual(
      Reflect.get(Object(result.capabilities), 'extensions'),
      { [TASKS_EXTENSION]: {} },
      'a script-run owner and its tools: the tasks extension',
    );
  });

  it('states what a legacy initialize states: instructions, capabilities (listChanged only where delivered), serverInfo', async () => {
    const s = await standWith();
    const discovered = resultOfPosted(
      await post(
        s.url,
        modern('server/discover'),
        modernHeaders('server/discover'),
      ),
    );
    const initialized = resultOfPosted(
      await post(
        s.url,
        legacy('initialize', INITIALIZE),
        basicHeaders(s.standIn.url),
      ),
    );
    const { extensions: _extensions, ...capabilities } = Object(
      discovered.capabilities,
    );
    // No UseProfile on this stand: no list change is ever delivered, so
    // discover states none; everything else is initialize's.
    assert.deepEqual(
      capabilities,
      deliveredCapabilities(
        ServerCapabilitiesSchema.parse(initialized.capabilities),
        false,
      ),
    );
    assert.equal(
      ServerCapabilitiesSchema.parse(capabilities).tools?.listChanged,
      false,
    );
    assert.equal(discovered.instructions, initialized.instructions);
    assert.ok(typeof initialized.instructions === 'string');
    assert.deepEqual(
      Reflect.get(Object(discovered._meta), SERVER_INFO_META),
      initialized.serverInfo,
    );
  });

  it("protocol 'legacy': served as before — the SDK transport's own refusal of the 2026 header", async () => {
    const off = await standWith({ protocol: 'legacy' });
    const on = await standWith();
    // With the x-sap-* headers: the request reaches the SDK transport.
    const refused = await post(off.url, modern('server/discover'), {
      ...basicHeaders(off.standIn.url),
      ...modernHeaders('server/discover'),
    });
    assert.equal(refused.status, 400, refused.text);
    assert.ok(
      refused.text.includes('Unsupported protocol version'),
      refused.text,
    );
    // A request that claims no version is legacy on either server: the
    // same SDK refusal of the header, byte for byte.
    const claimless = await post(on.url, legacy('tools/list'), {
      ...basicHeaders(on.standIn.url),
      ...modernHeaders('tools/list'),
    });
    assert.deepEqual(withoutId(refused), withoutId(claimless));
  });
});

describe('an unsupported version', () => {
  for (const withHeader of [false, true]) {
    it(`a 2027 claim is -32022 in band, never -32020 (header ${withHeader ? 'sent' : 'absent'})`, async () => {
      const s = await standWith();
      const posted = await post(
        s.url,
        modern('tools/list', {}, '2027-01-01'),
        withHeader ? modernHeaders('tools/list') : {},
      );
      assert.equal(posted.status, 200, posted.text);
      assert.deepEqual(errorOfPosted(posted), {
        code: -32022,
        message: 'Unsupported protocol version: 2027-01-01',
        data: { supported: [MODERN], requested: '2027-01-01' },
      });
    });
  }
});

describe('the binding headers', () => {
  const call = (name: string) =>
    modern('tools/call', { name, arguments: { id: 'X' } });
  const faults: Array<[string, () => Record<string, string>, string]> = [
    [
      'MCP-Protocol-Version absent',
      () => ({ 'mcp-method': 'tools/call', 'mcp-name': BODY_MARK }),
      'the MCP-Protocol-Version header must name 2026-07-28',
    ],
    [
      'MCP-Protocol-Version different',
      () => ({
        ...modernHeaders('tools/call', BODY_MARK),
        'mcp-protocol-version': HEADER_MARK,
      }),
      'the MCP-Protocol-Version header must name 2026-07-28',
    ],
    [
      'Mcp-Method absent',
      () => ({ 'mcp-protocol-version': MODERN, 'mcp-name': BODY_MARK }),
      "the Mcp-Method header must name the body's method",
    ],
    [
      'Mcp-Method different',
      () => modernHeaders(HEADER_MARK, BODY_MARK),
      "the Mcp-Method header must name the body's method",
    ],
    [
      'Mcp-Name absent',
      () => modernHeaders('tools/call'),
      'the Mcp-Name header is missing',
    ],
    [
      'Mcp-Name different',
      () => modernHeaders('tools/call', HEADER_MARK),
      "the Mcp-Name header does not name the body's target",
    ],
    [
      'Mcp-Name an invalid sentinel',
      () => modernHeaders('tools/call', '=?base64?!!?='),
      'the Mcp-Name header is not a valid Base64 sentinel',
    ],
  ];
  for (const [what, headers, words] of faults) {
    it(`${what}: 400, -32020, fixed words echoing nothing sent`, async () => {
      const s = await standWith();
      const posted = await post(s.url, call(BODY_MARK), {
        ...basicHeaders(s.standIn.url),
        ...headers(),
      });
      assert.equal(posted.status, 400, posted.text);
      const error = errorOfPosted(posted);
      assert.deepEqual(error, { code: -32020, message: words });
      assert.ok(!posted.text.includes(HEADER_MARK), posted.text);
      assert.ok(!posted.text.includes(BODY_MARK), posted.text);
      assert.deepEqual(s.standIn.requests, []);
    });
  }

  it('Mcp-Name as a Base64 sentinel of the tool name is accepted', async () => {
    const s = await standWith();
    const sentinel = `=?base64?${Buffer.from('ProbeAdt').toString('base64')}?=`;
    const posted = await post(
      s.url,
      modern('tools/call', { name: 'ProbeAdt', arguments: { id: 'B64' } }),
      {
        ...basicHeaders(s.standIn.url),
        ...modernHeaders('tools/call', sentinel),
      },
    );
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.notEqual(result.isError, true, posted.text);
  });

  it('decodeMcpName: plain as it is, canonical Base64 of UTF-8 decoded, anything else undefined', () => {
    assert.equal(decodeMcpName('ProbeAdt'), 'ProbeAdt');
    assert.equal(
      decodeMcpName(
        `=?base64?${Buffer.from('Hello, 世界').toString('base64')}?=`,
      ),
      'Hello, 世界',
    );
    assert.equal(decodeMcpName('=?base64?!!?='), undefined);
    // Not canonical: the padding missing.
    assert.equal(decodeMcpName('=?base64?QQ?='), undefined);
    // Not UTF-8.
    assert.equal(
      decodeMcpName(
        `=?base64?${Buffer.from([0xff, 0xfe]).toString('base64')}?=`,
      ),
      undefined,
    );
    assert.equal(decodeMcpName('=?base64?='), undefined);
  });
});

describe('batches and methods', () => {
  it('a batch holding a modern element: 400, -32600', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      [legacy('tools/list'), modern('tools/list')],
      { ...basicHeaders(s.standIn.url), ...modernHeaders('tools/list') },
    );
    assert.equal(posted.status, 400, posted.text);
    assert.deepEqual(errorOfPosted(posted), {
      code: -32600,
      message: 'batches are not served on the 2026-07-28 era',
    });
  });

  it('no/such-method: 404 with -32601, as the binding requires of a method the server does not implement', async () => {
    const s = await standWith();
    const method = 'no/such-method';
    const body = modern(method);
    const posted = await post(s.url, body, {
      ...basicHeaders(s.standIn.url),
      ...modernHeaders(method),
    });
    assert.equal(posted.status, 404, posted.text);
    assert.equal(jsonOfPosted(posted).id, body.id);
    assert.equal(errorOfPosted(posted).code, -32601);
  });

  it('subscriptions/listen is served: without notifications -32602; with them, acknowledged with nothing outside a long session and closed', async () => {
    const s = await standWith();
    const method = 'subscriptions/listen';
    const bare = modern(method);
    const refused = await post(s.url, bare, {
      ...basicHeaders(s.standIn.url),
      ...modernHeaders(method),
    });
    assert.equal(refused.status, 200, refused.text);
    assert.equal(errorOfPosted(refused).code, -32602);
    const body = modern(method, { notifications: { toolsListChanged: true } });
    const listened = await post(s.url, body, {
      ...basicHeaders(s.standIn.url),
      ...modernHeaders(method),
    });
    assert.equal(listened.status, 200, listened.text);
    const messages = listened.text
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice('data: '.length)));
    assert.deepEqual(messages[0]?.params?.notifications, {});
    assert.equal(messages[1]?.id, body.id);
    assert.equal(messages[1]?.result?.resultType, 'complete');
  });

  it('GET: 405', async () => {
    const s = await standWith();
    const response = await fetch(s.url, {
      headers: modernHeaders('server/discover'),
    });
    assert.equal(response.status, 405);
    await response.text();
  });
});

describe('modern requests through the pool', () => {
  it('tools/list carries resultType and the cache fields', async () => {
    const s = await standWith();
    const posted = await post(s.url, modern('tools/list'), {
      ...basicHeaders(s.standIn.url),
      ...modernHeaders('tools/list'),
    });
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.equal(result.ttlMs, 0);
    assert.equal(result.cacheScope, 'private');
    assert.ok(Array.isArray(result.tools) && result.tools.length > 0);
  });

  it('a refused tools/call answers with resultType, no cache fields', async () => {
    const s = await standWith({}, null);
    // The server's refusal line goes to stderr: asserted here, never printed.
    const written: string[] = [];
    mock.method(process.stderr, 'write', (chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    const posted = await post(
      s.url,
      modern('tools/call', { name: 'ProbeAdt', arguments: { id: 'NO_KIND' } }),
      {
        ...basicHeaders(s.standIn.url),
        ...modernHeaders('tools/call', 'ProbeAdt'),
      },
    );
    assert.equal(posted.status, 200, posted.text);
    const result = resultOfPosted(posted);
    assert.equal(result.resultType, 'complete');
    assert.equal(result.isError, true);
    assert.ok(posted.text.includes('system_type_required'), posted.text);
    assert.equal(result.ttlMs, undefined);
    assert.deepEqual(s.standIn.requests, []);
    assert.deepEqual(written, ['[MCP] system_type_required\n']);
  });

  it('ping answers without any x-sap-* header, as on the legacy path', async () => {
    const s = await standWith();
    const posted = await post(s.url, modern('ping'), modernHeaders('ping'));
    assert.equal(posted.status, 200, posted.text);
    assert.equal(resultOfPosted(posted).resultType, 'complete');
    assert.deepEqual(s.standIn.requests, []);
  });

  it('tools/list without x-sap-* headers is still refused: only ping is exempt', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      modern('tools/list'),
      modernHeaders('tools/list'),
    );
    assert.notEqual(posted.status, 200, posted.text);
  });

  it('a modern notification: 202, no body', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
        params: { _meta: modernMeta() },
      },
      {
        ...basicHeaders(s.standIn.url),
        ...modernHeaders('notifications/initialized'),
      },
    );
    assert.equal(posted.status, 202);
    assert.equal(posted.text, '');
  });
});

describe('a notification whose body claims no version (agy)', () => {
  it('takes the era of its MCP-Protocol-Version header: 202, no body', async () => {
    const s = await standWith();
    // agy's roots/list_changed: the 2026-07-28 header, no _meta claim.
    const posted = await post(
      s.url,
      { jsonrpc: '2.0', method: 'notifications/roots/list_changed' },
      {
        ...basicHeaders(s.standIn.url),
        ...modernHeaders('notifications/roots/list_changed'),
      },
    );
    assert.equal(posted.status, 202, posted.text);
    assert.equal(posted.text, '');
  });

  it('a body claim the header contradicts is still refused: another version 400 -32022', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      {
        jsonrpc: '2.0',
        method: 'notifications/roots/list_changed',
        params: { _meta: modernMeta(false, '2027-01-01') },
      },
      {
        ...basicHeaders(s.standIn.url),
        ...modernHeaders('notifications/roots/list_changed'),
      },
    );
    assert.equal(posted.status, 400, posted.text);
    assert.equal(errorOfPosted(posted).code, -32022);
  });

  it('a request claiming nothing stays legacy whatever its header (pinned above); a notification with no 2026-07-28 header and no claim stays legacy too', async () => {
    const s = await standWith();
    const posted = await post(
      s.url,
      { jsonrpc: '2.0', method: 'notifications/roots/list_changed' },
      basicHeaders(s.standIn.url),
    );
    assert.equal(posted.status, 202, posted.text);
  });
});

describe('admission during the shutdown', () => {
  /** A `tasks/get` of an id no session holds. */
  const taskGet = () => ({
    jsonrpc: '2.0',
    id: nextId++,
    method: 'tasks/get',
    params: { taskId: 'no-such-task', _meta: modernMeta(true) },
  });

  it('server/discover and tasks/get are answered before it, 503 after it — as a legacy POST', async () => {
    const s = await standWith();
    const headers = basicHeaders(s.standIn.url);
    const before = [
      await post(
        s.url,
        modern('server/discover'),
        modernHeaders('server/discover'),
      ),
      await post(s.url, taskGet(), {
        ...headers,
        ...modernHeaders('tasks/get', 'no-such-task'),
      }),
    ];
    for (const posted of before) assert.equal(posted.status, 200, posted.text);

    s.mcp.beginShutdown();
    const after = [
      await post(
        s.url,
        modern('server/discover'),
        modernHeaders('server/discover'),
      ),
      await post(s.url, taskGet(), {
        ...headers,
        ...modernHeaders('tasks/get', 'no-such-task'),
      }),
      await post(s.url, legacy('tools/list'), headers),
    ];
    for (const posted of after) {
      assert.deepEqual(
        { status: posted.status, text: posted.text },
        { status: 503, text: POOL_CLOSED_WORDS },
      );
    }
  });
});

describe('legacy POSTs', () => {
  it("initialize and tools/list are answered byte for byte as under protocol 'legacy'", async () => {
    const on = await standWith();
    const off = await standWith({ protocol: 'legacy' });
    const answers: Posted[][] = [];
    for (const s of [on, off]) {
      const headers = basicHeaders(s.standIn.url);
      const pair: Posted[] = [
        await post(
          s.url,
          { ...legacy('initialize', INITIALIZE), id: 1 },
          headers,
        ),
        await post(s.url, { ...legacy('tools/list'), id: 2 }, headers),
      ];
      answers.push(pair);
    }
    assert.equal(answers[0]?.[0]?.status, 200);
    assert.deepEqual(answers[0], answers[1]);
  });
});

describe('the list changes discover states', () => {
  const declared = {
    tools: { listChanged: true },
    prompts: { listChanged: true },
    resources: { listChanged: true },
  };

  it('own prompts change the prompt list alone; a switch the tools and the prompts; nothing the resources', () => {
    for (const [switched, own, tools, prompts] of [
      [false, false, false, false],
      [false, true, false, true],
      [true, false, true, true],
    ] as const) {
      assert.deepEqual(deliveredCapabilities(declared, switched, own), {
        tools: { listChanged: tools },
        prompts: { listChanged: prompts },
        resources: { listChanged: false },
      });
    }
  });
});

/**
 * The 2026-07-28 shim on a stdio-like connection (spec §1, §2): the era
 * pinned by the first request that decides it; on legacy every message the
 * SDK's own, byte for byte; on modern `server/discover` answered from the
 * instance, `-32022` for another version, the SDK's results stamped,
 * `subscriptions/listen` served (acknowledged, held open, its list changes
 * stamped, ended by a cancel and the close), any other server notification
 * dropped.
 *
 * Runs in the unit suite: real instances (an inspection-only `StdioServer`,
 * or a plain SDK `McpServer` serving every stamped method) over the SDK's
 * in-memory transport, the client side sending raw JSON-RPC; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  CLIENT_CAPABILITIES_META,
  PROTOCOL_VERSION_META,
  type ProtocolEra,
  SERVER_INFO_META,
  type ServerDiscovery,
} from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet, registryOf } from '@mcp-abap-adt/lib/tool-set';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  McpServer,
  ResourceTemplate,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import { StdioServer } from '../../stdio/StdioServer';
import { ModernEraShim, type ShimTarget } from '../ModernEraShim';
import { errorOf, RawClient, resultOf } from './rawClient';

const MODERN = '2026-07-28';
/** The `_meta` key a listen's messages are stamped with. */
const SUBSCRIPTION_ID = 'io.modelcontextprotocol/subscriptionId';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

/** `_meta` claiming `version`. */
const claiming = (version: string) => ({
  _meta: { [PROTOCOL_VERSION_META]: version },
});

const INITIALIZE = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'shim-test', version: '0' },
};

/** An inspection-only stdio server: listed, every tool call refused `inspection_only`. */
function inspectionServer(): StdioServer {
  return new StdioServer(
    registryOf(fullToolSet, 'stdio', { dataTools: false }),
    undefined,
    { systemType: 'onprem', protocol: 'legacy' },
  );
}

/** A spy over `server`: every era it is told, in order. */
function spying(server: ShimTarget): {
  readonly target: ShimTarget;
  readonly eras: ProtocolEra[];
} {
  const eras: ProtocolEra[] = [];
  return {
    eras,
    target: {
      discovery: () => server.discovery(),
      setRequestEra: (era) => {
        eras.push(era);
        server.setRequestEra(era);
      },
      scriptRunTasks: () => server.scriptRunTasks(),
      servesScriptTasks: () => server.servesScriptTasks(),
    },
  };
}

/**
 * An inspection-only server behind the shim (`shimmed`) or bare, and its
 * raw client; `close` ends both.
 */
async function connected(
  shimmed: boolean,
  era: 'first-request' | 'modern' = 'first-request',
) {
  const server = inspectionServer();
  const spy = spying(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await server.start(
    undefined,
    shimmed
      ? new ModernEraShim(serverSide, {
          era,
          target: spy.target,
        })
      : serverSide,
  );
  return {
    server,
    client,
    eras: spy.eras,
    close: () => server.close(),
  };
}

/** A tool of the core set, refused in inspection-only mode. */
const TOOL_CALL = { name: 'GetProgram', arguments: { program_name: 'ZSHIM' } };

describe('the era pinned by initialize', () => {
  it('initialize pins legacy, byte-identical', async () => {
    const sequences: string[][] = [];
    // The refused tool call writes the server's own stderr line, once per
    // connection: asserted here, never printed.
    const written: string[] = [];
    mock.method(process.stderr, 'write', (chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    for (const shimmed of [false, true]) {
      const side = await connected(shimmed);
      try {
        await side.client.request('initialize', INITIALIZE);
        await side.client.notify('notifications/initialized');
        await side.client.request('tools/list');
        await side.client.request('prompts/list');
        const call = await side.client.request('tools/call', TOOL_CALL);
        assert.ok(JSON.stringify(resultOf(call)).includes('inspection_only'));
        const discover = await side.client.request('server/discover');
        assert.equal(errorOf(discover).code, -32601);
        sequences.push(side.client.received.map((m) => JSON.stringify(m)));
      } finally {
        await side.close();
      }
    }
    mock.restoreAll();
    assert.deepEqual(written, [
      '[MCP] inspection_only\n',
      '[MCP] inspection_only\n',
    ]);
    const [bare, shimmed] = sequences;
    assert.ok(bare !== undefined && shimmed !== undefined);
    assert.equal(shimmed.length, bare.length);
    shimmed.forEach((line, index) => {
      assert.equal(line, bare[index], `message ${index}`);
    });
  });

  it('a server notification arrives on legacy', async () => {
    const side = await connected(true);
    try {
      await side.client.request('initialize', INITIALIZE);
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.ok(
        side.client.received.some(
          (m) =>
            'method' in m && m.method === 'notifications/tools/list_changed',
        ),
      );
    } finally {
      await side.close();
    }
  });
});

describe('the modern era', () => {
  it('server/discover pins modern, and alone keeps it modern', async () => {
    const side = await connected(true);
    try {
      const discovery: ServerDiscovery = side.server.discovery();
      const answer = resultOf(await side.client.request('server/discover'));
      assert.deepEqual(answer, {
        resultType: 'complete',
        supportedVersions: [MODERN],
        capabilities: { ...discovery.capabilities, extensions: {} },
        instructions: discovery.instructions,
        ttlMs: 0,
        cacheScope: 'private',
        _meta: { [SERVER_INFO_META]: discovery.serverInfo },
      });
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
      const again = resultOf(await side.client.request('server/discover'));
      assert.deepEqual(again.supportedVersions, [MODERN]);
      // A notification travels only on a listen: none is open.
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.equal(
        side.client.received.some(
          (m) =>
            'method' in m && m.method === 'notifications/tools/list_changed',
        ),
        false,
      );
      assert.deepEqual(side.eras, ['modern']);
    } finally {
      await side.close();
    }
  });

  it('an initialize after server/discover (the client fell back) pins legacy again: its notifications reach it', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      const initialized = resultOf(
        await side.client.request('initialize', INITIALIZE),
      );
      assert.equal(initialized.protocolVersion, '2025-06-18');
      assert.deepEqual(side.eras, ['modern', 'legacy']);
      await side.client.notify('notifications/initialized');
      // Legacy: the SDK's answer as it is, never stamped.
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal('resultType' in listed, false);
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.ok(
        side.client.received.some(
          (m) =>
            'method' in m && m.method === 'notifications/tools/list_changed',
        ),
      );
      // Legacy from now on: server/discover is no method of it.
      const discover = await side.client.request('server/discover');
      assert.equal(errorOf(discover).code, -32601);
    } finally {
      await side.close();
    }
  });

  it('modern from the start (an HTTP modern POST): an initialize pins nothing again', async () => {
    const side = await connected(true, 'modern');
    try {
      await side.client.request('initialize', INITIALIZE);
      assert.deepEqual(side.eras, ['modern']);
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
    } finally {
      await side.close();
    }
  });

  it('a modern _meta claim pins modern', async () => {
    const side = await connected(true);
    try {
      const listed = resultOf(
        await side.client.request('tools/list', claiming(MODERN)),
      );
      assert.equal(listed.resultType, 'complete');
      assert.equal(listed.ttlMs, 0);
      assert.equal(listed.cacheScope, 'private');
      assert.deepEqual(side.eras, ['modern']);
    } finally {
      await side.close();
    }
  });

  it('another version is -32022', async () => {
    const side = await connected(true);
    try {
      const expected = {
        code: -32022,
        message: 'Unsupported protocol version: 2027-01-01',
        data: { supported: [MODERN], requested: '2027-01-01' },
      };
      const first = await side.client.request(
        'tools/list',
        claiming('2027-01-01'),
      );
      assert.deepEqual(errorOf(first), expected);
      await side.client.request('server/discover');
      const pinned = await side.client.request(
        'tools/list',
        claiming('2027-01-01'),
      );
      assert.deepEqual(errorOf(pinned), expected);
    } finally {
      await side.close();
    }
  });

  it('subscriptions/listen without notifications is -32602, and the next request is answered', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      const listen = await side.client.request('subscriptions/listen', {});
      assert.equal(errorOf(listen).code, -32602);
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
    } finally {
      await side.close();
    }
  });

  it('subscriptions/listen is acknowledged, held open, gets its list changes stamped, ends on cancel and at the close', async () => {
    const side = await connected(true);
    const notes = (method: string) =>
      side.client.received.filter((m) => 'method' in m && m.method === method);
    try {
      await side.client.request('server/discover');
      // Never answered while it is open: not awaited.
      void side.client.request('subscriptions/listen', {
        notifications: { toolsListChanged: true, promptsListChanged: true },
      });
      void side.client.request('subscriptions/listen', {
        notifications: { toolsListChanged: true },
      });
      await side.client.request('tools/list');
      const acks = notes('notifications/subscriptions/acknowledged');
      assert.deepEqual(
        acks.map((m) => ('params' in m ? m.params : undefined)),
        [
          // This server lists no prompt: only what it delivers is honored.
          {
            notifications: { toolsListChanged: true },
            _meta: { [SUBSCRIPTION_ID]: 2 },
          },
          {
            notifications: { toolsListChanged: true },
            _meta: { [SUBSCRIPTION_ID]: 3 },
          },
        ],
      );
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.deepEqual(
        notes('notifications/tools/list_changed').map((m) =>
          'params' in m ? m.params?._meta?.[SUBSCRIPTION_ID] : undefined,
        ),
        [2, 3],
      );
      // A cancelled listen receives nothing more.
      await side.client.notify('notifications/cancelled', { requestId: 3 });
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.deepEqual(
        notes('notifications/tools/list_changed').map((m) =>
          'params' in m ? m.params?._meta?.[SUBSCRIPTION_ID] : undefined,
        ),
        [2, 3, 2],
      );
      assert.equal(
        side.client.received.some((m) => !('method' in m) && m.id === 2),
        false,
        'an open listen was answered',
      );
    } finally {
      await side.close();
    }
    // The close ends the open one with its empty result, stamped; the
    // cancelled one gets nothing.
    const closed = side.client.received.filter(
      (m) => !('method' in m) && (m.id === 2 || m.id === 3),
    );
    assert.deepEqual(closed.map(resultOf), [
      {
        resultType: 'complete',
        _meta: {
          [SUBSCRIPTION_ID]: 2,
          [SERVER_INFO_META]: side.server.discovery().serverInfo,
        },
      },
    ]);
  });

  it('a listen asking for nothing the server delivers is acknowledged and closed at once', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      const listen = await side.client.request('subscriptions/listen', {
        notifications: { toolsListChanged: false },
      });
      assert.deepEqual(resultOf(listen).resultType, 'complete');
      const ack = side.client.received.find(
        (m) =>
          'method' in m &&
          m.method === 'notifications/subscriptions/acknowledged',
      );
      assert.ok(ack !== undefined && 'params' in ack);
      assert.deepEqual(ack.params?.notifications, {});
    } finally {
      await side.close();
    }
  });

  it('server notifications are dropped on modern', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      await side.server.server.notification({
        method: 'notifications/tools/list_changed',
      });
      await side.client.request('tools/list');
      assert.deepEqual(
        side.client.received.filter((m) => 'method' in m),
        [],
      );
    } finally {
      await side.close();
    }
  });

  it('a stray notification is passed', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      const before = side.client.received.length;
      await side.client.notify('notifications/roots/list_changed');
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
      // The one message since is the answer to tools/list.
      assert.equal(side.client.received.length, before + 1);
    } finally {
      await side.close();
    }
  });

  it('the instance is told the era once, at the pin', async () => {
    const modern = await connected(true);
    try {
      await modern.client.request('server/discover');
      await modern.client.request('tools/list');
      await modern.client.request('server/discover');
      assert.deepEqual(modern.eras, ['modern']);
    } finally {
      await modern.close();
    }
    const legacy = await connected(true);
    try {
      await legacy.client.request('initialize', INITIALIZE);
      await legacy.client.request('tools/list');
      assert.deepEqual(legacy.eras, ['legacy']);
    } finally {
      await legacy.close();
    }
  });

  it('an unclaimed first request is passed as it is, nothing pinned', async () => {
    const side = await connected(true);
    try {
      const plain = resultOf(await side.client.request('tools/list'));
      assert.ok(!('resultType' in plain));
      assert.deepEqual(side.eras, []);
      await side.client.request('server/discover');
      assert.deepEqual(side.eras, ['modern']);
      const stamped = resultOf(await side.client.request('tools/list'));
      assert.equal(stamped.resultType, 'complete');
    } finally {
      await side.close();
    }
  });

  it('a modern request naming the tasks extension is served like any other', async () => {
    const side = await connected(true);
    try {
      const listed = resultOf(
        await side.client.request('tools/list', {
          _meta: {
            [PROTOCOL_VERSION_META]: MODERN,
            [CLIENT_CAPABILITIES_META]: {
              extensions: { 'io.modelcontextprotocol/tasks': {} },
            },
          },
        }),
      );
      assert.equal(listed.resultType, 'complete');
    } finally {
      await side.close();
    }
  });
});

/**
 * A plain SDK server serving every stamped method — a tool, a prompt, a
 * resource and a resource template — behind the shim, pinned modern.
 */
async function stampingStand() {
  const server = new McpServer({ name: 'stamp', version: '1.0.0' });
  server.registerTool('echo', { description: 'echo' }, async () => ({
    content: [{ type: 'text', text: 'ok' }],
  }));
  server.registerPrompt('hello', { description: 'hello' }, () => ({
    messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }],
  }));
  server.registerResource(
    'one',
    'mem://one',
    { mimeType: 'text/plain' },
    async (uri) => ({ contents: [{ uri: uri.href, text: '1' }] }),
  );
  server.registerResource(
    'tpl',
    new ResourceTemplate('mem://t/{id}', { list: undefined }),
    {},
    async (uri) => ({ contents: [{ uri: uri.href, text: 't' }] }),
  );
  const target: ShimTarget = {
    discovery: () => ({
      serverInfo: { name: 'stamp', version: '1.0.0' },
      instructions: undefined,
      capabilities: {},
    }),
    setRequestEra: () => {},
    scriptRunTasks: () => undefined,
    servesScriptTasks: () => false,
  };
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await server.connect(
    new ModernEraShim(serverSide, { era: 'first-request', target }),
  );
  await client.request('server/discover');
  return { client, close: () => server.close() };
}

describe('stamping on modern', () => {
  const CACHEABLE: ReadonlyArray<[string, Record<string, unknown>]> = [
    ['tools/list', {}],
    ['prompts/list', {}],
    ['resources/list', {}],
    ['resources/templates/list', {}],
    ['resources/read', { uri: 'mem://one' }],
  ];
  const UNCACHED: ReadonlyArray<[string, Record<string, unknown>]> = [
    ['tools/call', { name: 'echo', arguments: {} }],
    ['prompts/get', { name: 'hello' }],
  ];

  for (const [method, params] of CACHEABLE) {
    it(`${method}: resultType and the cache fields`, async () => {
      const stand = await stampingStand();
      try {
        const result = resultOf(await stand.client.request(method, params));
        assert.equal(result.resultType, 'complete');
        assert.equal(result.ttlMs, 0);
        assert.equal(result.cacheScope, 'private');
      } finally {
        await stand.close();
      }
    });
  }

  for (const [method, params] of UNCACHED) {
    it(`${method}: resultType, no cache fields`, async () => {
      const stand = await stampingStand();
      try {
        const result = resultOf(await stand.client.request(method, params));
        assert.equal(result.resultType, 'complete');
        assert.ok(!('ttlMs' in result));
        assert.ok(!('cacheScope' in result));
      } finally {
        await stand.close();
      }
    });
  }

  it('an error answer carries neither', async () => {
    const stand = await stampingStand();
    try {
      const answer = await stand.client.request('prompts/get', {
        name: 'nobody',
      });
      const error = errorOf(answer);
      assert.ok(!('result' in answer));
      assert.ok(!('resultType' in error));
      assert.ok(!('ttlMs' in error));
    } finally {
      await stand.close();
    }
  });
});

describe("the inner transport's session ID", () => {
  for (const sessionId of ['S-inner-1', undefined]) {
    it(`reaches a handler's extra as the inner transport has it (${sessionId ?? 'none'})`, async () => {
      const server = new McpServer({ name: 'session', version: '1.0.0' });
      server.registerTool(
        'session',
        { description: 'session' },
        async (extra) => ({
          content: [{ type: 'text', text: extra.sessionId ?? 'none' }],
        }),
      );
      const target: ShimTarget = {
        discovery: () => ({
          serverInfo: { name: 'session', version: '1.0.0' },
          instructions: undefined,
          capabilities: {},
        }),
        setRequestEra: () => {},
        scriptRunTasks: () => undefined,
        servesScriptTasks: () => false,
      };
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      if (sessionId !== undefined) serverSide.sessionId = sessionId;
      const client = new RawClient(clientSide);
      await client.start();
      await server.connect(
        new ModernEraShim(serverSide, { era: 'modern', target }),
      );
      try {
        const result = resultOf(
          await client.request('tools/call', {
            name: 'session',
            arguments: {},
          }),
        );
        assert.deepEqual(result.content, [
          { type: 'text', text: sessionId ?? 'none' },
        ]);
      } finally {
        await server.close();
      }
    });
  }
});

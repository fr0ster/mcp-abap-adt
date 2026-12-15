/**
 * The 2026-07-28 shim on a stdio-like connection (spec §1, §2): the era
 * pinned by the first request that decides it; on legacy every message the
 * SDK's own, byte for byte; on modern `server/discover` answered from the
 * instance, `-32022` for another version, the SDK's results stamped,
 * `subscriptions/listen` refused, server notifications dropped.
 *
 * Runs in the unit suite: real instances (an inspection-only `StdioServer`,
 * or a plain SDK `McpServer` serving every stamped method) over the SDK's
 * in-memory transport, the client side sending raw JSON-RPC; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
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
import type {
  JSONRPCMessage,
  RequestId,
} from '@modelcontextprotocol/sdk/types.js';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import { StdioServer } from '../../stdio/StdioServer';
import { ModernEraShim, type ShimTarget } from '../ModernEraShim';

const MODERN = '2026-07-28';

afterEach(() => {
  resetProcessLatchForTests();
});

/** The client's end of a connection: raw JSON-RPC out, every message in recorded. */
class RawClient {
  readonly received: JSONRPCMessage[] = [];
  readonly #transport: InMemoryTransport;
  readonly #waiting = new Map<RequestId, (message: JSONRPCMessage) => void>();
  #nextId = 1;

  constructor(transport: InMemoryTransport) {
    this.#transport = transport;
    transport.onmessage = (message) => {
      this.received.push(message);
      if (!('method' in message) && message.id !== undefined) {
        this.#waiting.get(message.id)?.(message);
        this.#waiting.delete(message.id);
      }
    };
  }

  start(): Promise<void> {
    return this.#transport.start();
  }

  /** Sends request `method` and answers its response. */
  request(method: string, params?: Record<string, unknown>) {
    const id = this.#nextId++;
    const answered = new Promise<JSONRPCMessage>((resolve) => {
      this.#waiting.set(id, resolve);
    });
    return this.#transport
      .send({
        jsonrpc: '2.0',
        id,
        method,
        ...(params !== undefined && { params }),
      })
      .then(() => answered);
  }

  notify(method: string, params?: Record<string, unknown>): Promise<void> {
    return this.#transport.send({
      jsonrpc: '2.0',
      method,
      ...(params !== undefined && { params }),
    });
  }
}

/** The `result` of a response, else a failure naming what came. */
function resultOf(message: JSONRPCMessage): Record<string, unknown> {
  assert.ok('result' in message, `a result: ${JSON.stringify(message)}`);
  return message.result;
}

/** The `error` of a response, else a failure naming what came. */
function errorOf(message: JSONRPCMessage) {
  assert.ok('error' in message, `an error: ${JSON.stringify(message)}`);
  return message.error;
}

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
    },
  };
}

/**
 * An inspection-only server behind the shim (`shimmed`) or bare, and its
 * raw client; `close` ends both.
 */
async function connected(shimmed: boolean) {
  const server = inspectionServer();
  const spy = spying(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await server.start(
    undefined,
    shimmed
      ? new ModernEraShim(serverSide, {
          era: 'first-request',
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
  it('server/discover pins modern', async () => {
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
      // A later initialize goes to the SDK as it is; the era stays modern.
      const initialized = resultOf(
        await side.client.request('initialize', INITIALIZE),
      );
      assert.equal(initialized.protocolVersion, '2025-06-18');
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
      const again = resultOf(await side.client.request('server/discover'));
      assert.deepEqual(again.supportedVersions, [MODERN]);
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

  it('subscriptions/listen is -32601, and the next request is answered', async () => {
    const side = await connected(true);
    try {
      await side.client.request('server/discover');
      const listen = await side.client.request('subscriptions/listen', {});
      assert.equal(errorOf(listen).code, -32601);
      const listed = resultOf(await side.client.request('tools/list'));
      assert.equal(listed.resultType, 'complete');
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

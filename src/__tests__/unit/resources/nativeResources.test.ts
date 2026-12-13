/**
 * The native MCP resources (spec §5): `resources/list` and `resources/read`
 * answer what `ListResources` and `ReadResource` answer — the store's
 * resources of the session and the providers' entries on stdio, the
 * providers' alone over HTTP and SSE —, each served only where its tool is
 * in the model's view (access parity); otherwise the method is not found.
 * No subscription, no paging. On a server instance (`BaseMcpServer`) and
 * on `HandlerExporter`'s `registerOnServer()` path.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, a memory store; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpServer as SdkMcpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import {
  MemoryResourceStore,
  standaloneResourceStore,
} from '../../../../server-runtime/src/resourceStore';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  defineTool,
  type HandlerEntry,
  type IHandlersRegistry,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import type { ResourceProvider } from '../../../lib/resources/providers';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { sapConnection, stand } from '../scriptRuns/runHarness';
import {
  fakeProvider,
  GUIDE_INDEX_TEXT,
  GUIDE_INDEX_URI,
  GUIDE_PREFIX,
  GUIDE_SCRIPT_URI,
  ProviderServer,
} from './providerStand';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

/** MCP's "resource not found". */
const RESOURCE_NOT_FOUND = -32002;

const registry = (denied: readonly string[] = []) =>
  registryOf(
    fullToolSet,
    'stdio',
    { dataTools: false },
    denied.map((entry) => parseDeniedEntry(entry, 'test')),
  );

/** An owner of script runs keeping a memory store of resources. */
function ownerWithStore() {
  const s = stand();
  Object.assign(s.owner, { resources: new MemoryResourceStore() });
  return s.owner;
}

interface Connected {
  readonly client: Client;
  /** A tool's answer, its first text read as JSON. */
  call(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ isError: boolean; payload: Record<string, unknown> }>;
  close(): Promise<void>;
}

async function connected(server: McpServer): Promise<Connected> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'native', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    client,
    call: async (name, args) => {
      const raw = await client.callTool({ name, arguments: args });
      const content = Array.isArray(raw.content) ? raw.content : [];
      const first = content[0];
      const text =
        first !== undefined && 'text' in first && typeof first.text === 'string'
          ? first.text
          : '{}';
      return { isError: raw.isError === true, payload: JSON.parse(text) };
    },
    close: async () => {
      await client.close().catch(() => undefined);
    },
  };
}

/** The JSON-RPC error code `request` rejected with. */
async function errorCodeOf(request: Promise<unknown>): Promise<number> {
  try {
    await request;
  } catch (error) {
    assert.ok(error instanceof McpError, String(error));
    return error.code;
  }
  assert.fail('the request was answered');
}

/** The URIs and descriptions of `ListResources`' listing. */
function toolListing(
  payload: Record<string, unknown>,
): { uri: string; description: string | undefined }[] {
  const resources = payload.resources;
  assert.ok(Array.isArray(resources));
  return resources.map((entry: { uri: string; description?: string }) => ({
    uri: entry.uri,
    description: entry.description,
  }));
}

describe('native resources on a server instance', () => {
  it('serve resources/list only where ListResources is in the model view', async () => {
    const session = await connected(
      new ProviderServer({
        registry: registry(['ListResources']),
        providers: [fakeProvider()],
      }),
    );
    try {
      assert.equal(
        await errorCodeOf(session.client.listResources()),
        ErrorCode.MethodNotFound,
      );
      const read = await session.client.readResource({ uri: GUIDE_INDEX_URI });
      assert.equal(read.contents[0]?.uri, GUIDE_INDEX_URI);
    } finally {
      await session.close();
    }
  });

  it('serve resources/read only where ReadResource is in the model view', async () => {
    const session = await connected(
      new ProviderServer({
        registry: registry(['ReadResource']),
        providers: [fakeProvider()],
      }),
    );
    try {
      assert.equal(
        await errorCodeOf(
          session.client.readResource({ uri: GUIDE_INDEX_URI }),
        ),
        ErrorCode.MethodNotFound,
      );
      const listed = await session.client.listResources();
      assert.ok(listed.resources.some((each) => each.uri === GUIDE_INDEX_URI));
    } finally {
      await session.close();
    }
  });

  it('serve neither, and no resources capability, without resource tools', async () => {
    const session = await connected(
      new ProviderServer({ registry: registry() }),
    );
    try {
      assert.equal(
        session.client.getServerCapabilities()?.resources,
        undefined,
      );
      assert.equal(
        await errorCodeOf(session.client.listResources()),
        ErrorCode.MethodNotFound,
      );
    } finally {
      await session.close();
    }
  });

  it('list what ListResources lists without a key, written resources included, where the host opts in to stdio', async () => {
    const session = await connected(
      new ProviderServer({
        registry: registry(),
        owner: ownerWithStore(),
        providers: [fakeProvider()],
        nativeResources: 'stdio',
      }),
    );
    try {
      const written = await session.call('WriteResource', {
        text: 'mine',
        description: 'my own',
      });
      assert.equal(written.isError, false, JSON.stringify(written.payload));
      const tool = toolListing(
        (await session.call('ListResources', {})).payload,
      );
      const native = (await session.client.listResources()).resources;
      assert.deepEqual(
        native.map((each) => ({
          uri: each.uri,
          description: each.description,
        })),
        tool,
      );
      assert.ok(tool.some((each) => each.uri === written.payload.uri));
      for (const each of native) assert.equal(each.name, each.uri);
      assert.deepEqual(
        native.map((each) => each.mimeType),
        ['text/plain', 'text/markdown', 'text/javascript'],
      );
      const read = await session.client.readResource({
        uri: String(written.payload.uri),
      });
      assert.deepEqual(read.contents, [
        { uri: written.payload.uri, mimeType: 'text/plain', text: 'mine' },
      ]);
    } finally {
      await session.close();
    }
  });

  it("read a provider's URI: its text and MIME type", async () => {
    const session = await connected(
      new ProviderServer({ registry: registry(), providers: [fakeProvider()] }),
    );
    try {
      const read = await session.client.readResource({ uri: GUIDE_INDEX_URI });
      assert.deepEqual(read.contents, [
        {
          uri: GUIDE_INDEX_URI,
          mimeType: 'text/markdown',
          text: GUIDE_INDEX_TEXT,
        },
      ]);
      assert.equal(
        await errorCodeOf(
          session.client.readResource({ uri: `${GUIDE_PREFIX}absent` }),
        ),
        RESOURCE_NOT_FOUND,
      );
    } finally {
      await session.close();
    }
  });

  it('read a library-like script its provider does not list', async () => {
    const listed = fakeProvider();
    const library: ResourceProvider = {
      prefix: listed.prefix,
      list: (view) =>
        listed.list(view).filter((entry) => entry.kind !== 'script'),
      read: (uri, view) => listed.read(uri, view),
    };
    const session = await connected(
      new ProviderServer({ registry: registry(), providers: [library] }),
    );
    try {
      const uris = (await session.client.listResources()).resources.map(
        (each) => each.uri,
      );
      assert.deepEqual(uris, [GUIDE_INDEX_URI]);
      const read = await session.client.readResource({ uri: GUIDE_SCRIPT_URI });
      assert.equal(read.contents[0]?.mimeType, 'text/javascript');
    } finally {
      await session.close();
    }
  });

  it('serve the providers alone where the host states http', async () => {
    const session = await connected(
      new ProviderServer({
        registry: registry(),
        owner: ownerWithStore(),
        providers: [fakeProvider()],
        nativeResources: 'http',
      }),
    );
    try {
      const written = await session.call('WriteResource', {
        text: 'mine',
        description: 'my own',
      });
      assert.equal(written.isError, false, JSON.stringify(written.payload));
      const uris = (await session.client.listResources()).resources.map(
        (each) => each.uri,
      );
      assert.deepEqual(uris, [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI]);
      assert.equal(
        await errorCodeOf(
          session.client.readResource({ uri: String(written.payload.uri) }),
        ),
        RESOURCE_NOT_FOUND,
      );
    } finally {
      await session.close();
    }
  });
});

describe('native resources in the default mode: the providers alone', () => {
  let directory: string;
  let scripts: string;
  before(async () => {
    directory = await mkdtemp(join(tmpdir(), 'native-default-'));
    scripts = await mkdtemp(join(tmpdir(), 'native-operator-'));
    await writeFile(join(scripts, 'operator.js'), 'return "operator"');
  });
  after(async () => {
    await rm(directory, { recursive: true, force: true });
    await rm(scripts, { recursive: true, force: true });
  });

  it('list no global and read no global or operator entry', async () => {
    const s = stand();
    Object.assign(s.owner, {
      resources: standaloneResourceStore({
        directory,
        scriptDirectory: scripts,
      }),
    });
    const session = await connected(
      new ProviderServer({
        registry: registry(),
        owner: s.owner,
        providers: [fakeProvider()],
      }),
    );
    try {
      const global = await session.call('WriteResource', {
        text: 'return 1',
        kind: 'script',
        scope: 'global',
        description: 'a global script',
      });
      assert.equal(global.payload.scope, 'global', JSON.stringify(global));
      const operator = await session.call('ReadResource', {
        uri: 'mcp-abap://scripts/operator.js',
      });
      assert.equal(
        operator.payload.scope,
        'operator',
        JSON.stringify(operator),
      );
      const uris = (await session.client.listResources()).resources.map(
        (each) => each.uri,
      );
      assert.deepEqual(uris, [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI]);
      for (const uri of [
        String(global.payload.uri),
        'mcp-abap://scripts/operator.js',
      ]) {
        assert.equal(
          await errorCodeOf(session.client.readResource({ uri })),
          RESOURCE_NOT_FOUND,
          uri,
        );
      }
    } finally {
      await session.close();
    }
  });
});

describe("a custom registry's own resource tools", () => {
  it('leave resources/list unserved where the registry registered its own ListResources', async () => {
    const registry: IHandlersRegistry = {
      registerAllTools(server) {
        server.registerTool(
          'ListResources',
          { description: "The embedder's own listing" },
          async () => ({
            content: [{ type: 'text', text: '{"resources":[]}' }],
          }),
        );
      },
      registerTool() {},
      getRegisteredTools: () => ['ListResources'],
    };
    const session = await connected(
      new ProviderServer({
        registry,
        owner: ownerWithStore(),
        providers: [fakeProvider()],
        nativeResources: 'stdio',
      }),
    );
    try {
      const own = await session.call('ListResources', {});
      assert.deepEqual(own.payload, { resources: [] });
      assert.equal(
        await errorCodeOf(session.client.listResources()),
        ErrorCode.MethodNotFound,
      );
      const read = await session.client.readResource({ uri: GUIDE_INDEX_URI });
      assert.equal(read.contents[0]?.uri, GUIDE_INDEX_URI);
    } finally {
      await session.close();
    }
  });
});

/** A handler group of its own serving ListResources and ReadResource, not through the server's port. */
class OwnResourceTools extends BaseHandlerGroup {
  protected groupName = 'OwnResourceTools';
  getHandlers(): HandlerEntry[] {
    return [
      defineTool(
        {
          name: 'ListResources',
          description: "The embedder's own listing",
          inputSchema: z.object({}),
        },
        async () => ({ content: [{ type: 'json', json: { resources: [] } }] }),
      ),
      defineTool(
        {
          name: 'ReadResource',
          description: "The embedder's own read",
          inputSchema: z.object({ uri: z.string() }),
        },
        async () => ({ content: [{ type: 'json', json: { text: 'own' } }] }),
      ),
    ];
  }
}

describe("a handler group's own resource tools", () => {
  it('leave both native methods unserved where a group of the registry serves its own ListResources and ReadResource', async () => {
    const session = await connected(
      new ProviderServer({
        // Its own resource tools in place of the server's: the registry's
        // policy leaves out the server's resource group.
        registry: new CompositeHandlersRegistry(
          [new OwnResourceTools(noConnectionContext())],
          true,
          (groups) =>
            groups.filter((group) => !(group instanceof ResourceHandlersGroup)),
        ),
        owner: ownerWithStore(),
        providers: [fakeProvider()],
        nativeResources: 'stdio',
      }),
    );
    try {
      const own = await session.call('ListResources', {});
      assert.deepEqual(own.payload, { resources: [] });
      assert.equal(
        await errorCodeOf(session.client.listResources()),
        ErrorCode.MethodNotFound,
      );
      assert.equal(
        await errorCodeOf(
          session.client.readResource({ uri: GUIDE_INDEX_URI }),
        ),
        ErrorCode.MethodNotFound,
      );
    } finally {
      await session.close();
    }
  });
});

describe("native resources on HandlerExporter's registerOnServer()", () => {
  function exporter(): HandlerExporter {
    const owner = ownerWithStore();
    return new HandlerExporter({
      systemType: 'onprem',
      scriptRuns: {
        owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
      resourceProviders: [fakeProvider()],
    });
  }

  it('read back through resources/read what WriteResource wrote on the same server', async () => {
    const handlers = exporter();
    const server = new SdkMcpServer(
      { name: 'embedder', version: '1.0.0' },
      { instructions: handlers.instructions() },
    );
    handlers.registerOnServer(server, () => sapConnection('from', 'RUN_USER'));
    handlers.registerNativeResources(server, 'stdio');
    const session = await connected(server);
    try {
      assert.equal(session.client.getInstructions(), handlers.instructions());
      const written = await session.call('WriteResource', {
        text: 'kept',
        description: 'written by the model',
      });
      assert.equal(written.isError, false, JSON.stringify(written.payload));
      const read = await session.client.readResource({
        uri: String(written.payload.uri),
      });
      assert.deepEqual(read.contents, [
        {
          uri: written.payload.uri,
          mimeType: 'text/plain',
          text: 'kept',
        },
      ]);
      const uris = (await session.client.listResources()).resources.map(
        (each) => each.uri,
      );
      assert.deepEqual(uris, [
        written.payload.uri,
        GUIDE_INDEX_URI,
        GUIDE_SCRIPT_URI,
      ]);
    } finally {
      await session.close();
    }
  });

  it('serve the providers alone on http', async () => {
    const handlers = exporter();
    const server = new SdkMcpServer({ name: 'embedder', version: '1.0.0' });
    handlers.registerOnServer(server, () => sapConnection('from', 'RUN_USER'));
    handlers.registerNativeResources(server, 'http');
    const session = await connected(server);
    try {
      const written = await session.call('WriteResource', {
        text: 'kept',
        description: 'written by the model',
      });
      assert.equal(written.isError, false, JSON.stringify(written.payload));
      const uris = (await session.client.listResources()).resources.map(
        (each) => each.uri,
      );
      assert.deepEqual(uris, [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI]);
      assert.equal(
        await errorCodeOf(
          session.client.readResource({ uri: String(written.payload.uri) }),
        ),
        RESOURCE_NOT_FOUND,
      );
    } finally {
      await session.close();
    }
  });
});

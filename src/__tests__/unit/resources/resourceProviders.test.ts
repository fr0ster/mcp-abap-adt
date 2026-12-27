/**
 * Resource providers on the paths that serve calls (spec §1): a provider's
 * entries are listed after the store's, read from the provider, never
 * discarded, and a provider `script` entry runs by its URI — from the
 * model, nested from a script whose view has `ReadResource` (and refused
 * when it lacks it), on a server instance and through an exporter's
 * `registerOnServer()` and `getHandlerEntries()`. Without a store the
 * providers alone are served by `ListResources` and `ReadResource`.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, injected fake connections, the runner's children fakes
 * (`runHarness.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type {
  IHandlersRegistry,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { uriRunnable } from '../../../lib/resources/providerView';
import type { ScriptToolAnswer } from '../../../lib/scriptRuns/scriptTools';
import { fullToolSet } from '../../../lib/toolSet';
import { registryOf, tinyToolSet } from '../../helpers/tinySets';
import { clientOf } from '../backgroundRuns/harness';
import {
  type FakeChild,
  type Stand,
  sapConnection,
  stand,
  until,
} from '../scriptRuns/runHarness';
import {
  fakeProvider,
  GUIDE_INDEX_TEXT,
  GUIDE_INDEX_URI,
  GUIDE_SCRIPT_TEXT,
  GUIDE_SCRIPT_URI,
  ProviderServer,
} from './providerStand';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

/** A stand whose owner keeps a memory store of resources. */
function standWithStore(): Stand {
  const s = stand();
  Object.assign(s.owner, { resources: new MemoryResourceStore() });
  return s;
}

/** The child at `index`, readied, its program sent. */
async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The program a child was started with. */
function programOf(child: FakeChild): string | undefined {
  for (const message of child.sent) {
    if (message.type === 'start') return message.script;
  }
  return undefined;
}

/** The answer of the script's call `name(args)` as call `id` of `child`. */
async function scriptCall(
  child: FakeChild,
  id: number,
  name: string,
  args: ToolArgs,
): Promise<{ isError: boolean; payload: Record<string, unknown> }> {
  child.call(id, name, args);
  let found: ScriptToolAnswer | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  const text = found.content[0]?.text ?? '{}';
  return { isError: found.isError === true, payload: JSON.parse(text) };
}

const registry = (denied: readonly string[] = []) =>
  registryOf(
    fullToolSet,
    'stdio',
    { dataTools: false },
    denied.map((entry) => parseDeniedEntry(entry, 'test')),
  );

describe('a provider on a server instance', () => {
  it('lists its entries after the store, reads them, refuses discarding them', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({
        registry: registry(),
        owner: s.owner,
        providers: [provider],
      }),
    );
    try {
      const written = await client.call('WriteResource', {
        text: 'mine',
        description: 'my own',
      });
      assert.equal(written.isError, false);
      const listing = await client.call('ListResources', {});
      assert.deepEqual(listing.payload.resources, [
        {
          uri: written.payload.uri,
          description: 'my own',
          kind: 'transfer',
          scope: 'session',
          bytes: 4,
        },
        {
          uri: GUIDE_INDEX_URI,
          description: 'The guides: what to call and how',
          kind: 'catalog',
          scope: 'provider',
          bytes: Buffer.byteLength(GUIDE_INDEX_TEXT),
        },
        {
          uri: GUIDE_SCRIPT_URI,
          description: 'A script that greets',
          kind: 'script',
          scope: 'provider',
          bytes: Buffer.byteLength(GUIDE_SCRIPT_TEXT),
        },
      ]);
      const read = await client.call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.isError, false);
      assert.equal(read.payload.text, GUIDE_INDEX_TEXT);
      assert.equal(read.payload.kind, 'catalog');
      assert.equal(read.payload.mime_type, 'text/markdown');
      const unknown = await client.call('ReadResource', {
        uri: `${GUIDE_INDEX_URI}-none`,
      });
      assert.equal(unknown.payload.error, 'resource_not_available');
      const discard = await client.call('DiscardResource', {
        uri: GUIDE_INDEX_URI,
      });
      assert.equal(discard.isError, true);
      assert.equal(discard.payload.error, 'resource_not_available');
      // Still there.
      assert.equal(
        (await client.call('ReadResource', { uri: GUIDE_INDEX_URI })).payload
          .text,
        GUIDE_INDEX_TEXT,
      );
      // The provider is asked with a view whose model tools run scripts.
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.ok(view.modelTools.has('RunScript'));
    } finally {
      await client.close();
    }
  });

  it('refuses a catalog written by WriteResource: the schema takes no such kind', async () => {
    const s = standWithStore();
    const client = await clientOf(
      new ProviderServer({
        registry: registry(),
        owner: s.owner,
        providers: [fakeProvider()],
      }),
    );
    try {
      const written = await client.call('WriteResource', {
        kind: 'catalog',
        text: 'not mine to write',
      });
      assert.equal(written.isError, true);
      assert.ok(
        written.content.some((part) => part.text.includes('kind')),
        JSON.stringify(written.content),
      );
      assert.deepEqual(
        (await client.call('ListResources', { query: 'not mine' })).payload
          .resources,
        [],
      );
    } finally {
      await client.close();
    }
  });

  it('runs a provider script by its URI, from the model and nested from a script', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({
        registry: registry(),
        owner: s.owner,
        providers: [provider],
      }),
    );
    try {
      const view = () => {
        const last = provider.views.at(-1);
        assert.ok(last !== undefined);
        return last;
      };
      await client.call('ListResources', {});
      assert.equal(uriRunnable(view(), 'model'), true);
      assert.equal(uriRunnable(view(), 'script'), true);
      const start = client.call('RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
        wait: false,
      });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      assert.equal(programOf(top), GUIDE_SCRIPT_TEXT);
      // The same, nested: the script's own RunScript reads it.
      const nested = scriptCall(top, 1, 'RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      const sub = await running(s, 1);
      assert.equal(programOf(sub), GUIDE_SCRIPT_TEXT);
      sub.done('inner');
      assert.equal((await nested).isError, false);
      // A script cannot discard it either.
      const discard = await scriptCall(top, 2, 'DiscardResource', {
        uri: GUIDE_SCRIPT_URI,
      });
      assert.equal(discard.isError, true);
      assert.equal(discard.payload.error, 'resource_not_available');
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('refuses the run by URI where ReadResource is not served, as uriRunnable says', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({
        registry: registry(['ReadResource']),
        owner: s.owner,
        providers: [provider],
      }),
    );
    try {
      await client.call('ListResources', {});
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.equal(uriRunnable(view, 'model'), false);
      assert.equal(uriRunnable(view, 'script'), false);
      const refused = await client.call('RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      assert.equal(refused.payload.error, 'resource_not_available');
      assert.equal(s.runner.children.length, 0);
      // From a script: its view lacks ReadResource.
      const start = client.call('RunScript', { script: 'top', wait: false });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      const nested = await scriptCall(top, 1, 'RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      assert.equal(nested.isError, true);
      assert.equal(nested.payload.error, 'resource_not_available');
      assert.equal(s.runner.children.length, 1);
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('runs by URI from the model where only its view has ReadResource, and refuses it nested', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    // tiny: the ceiling keeps ReadResource for the model; the deny reaches
    // the script view alone.
    const client = await clientOf(
      new ProviderServer({
        registry: registryOf(tinyToolSet, 'stdio', { dataTools: false }, [
          parseDeniedEntry('ReadResource', 'test'),
        ]),
        owner: s.owner,
        providers: [provider],
      }),
    );
    try {
      await client.call('ListResources', {});
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.ok(view.modelTools.has('ReadResource'));
      assert.equal(view.scriptTools.has('ReadResource'), false);
      assert.equal(uriRunnable(view, 'model'), true);
      assert.equal(uriRunnable(view, 'script'), false);
      const start = client.call('RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
        wait: false,
      });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      assert.equal(programOf(top), GUIDE_SCRIPT_TEXT);
      const nested = await scriptCall(top, 1, 'RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      assert.equal(nested.isError, true);
      assert.equal(nested.payload.error, 'resource_not_available');
      assert.equal(s.runner.children.length, 1);
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('refuses a nested run by URI where no script runs a script, as uriRunnable says', async () => {
    const s = stand({ scriptNestingDepth: 0 });
    Object.assign(s.owner, { resources: new MemoryResourceStore() });
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({
        registry: registry(),
        owner: s.owner,
        providers: [provider],
      }),
    );
    try {
      await client.call('ListResources', {});
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.equal(uriRunnable(view, 'model'), true);
      assert.equal(uriRunnable(view, 'script'), false);
      const start = client.call('RunScript', { script: 'top', wait: false });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      const nested = await scriptCall(top, 1, 'RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      assert.equal(nested.isError, true);
      assert.equal(nested.payload.error, 'script_nesting_depth');
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('a plain registry with compact script-run tools stated: the view is compact, HandlerScript runs by URI', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({
        registry: new CompositeHandlersRegistry([]),
        owner: s.owner,
        providers: [provider],
        scriptRunTools: { tools: 'compact', scope: 'all' },
      }),
    );
    try {
      // Compact's resources are HandlerResource's (2026-12-27).
      await client.call('HandlerResource', { action: 'list' });
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.equal(view.setKind, 'compact');
      assert.ok(view.modelTools.has('HandlerScript'));
      assert.equal(uriRunnable(view, 'model'), true);
      const start = client.call('HandlerScript', {
        action: 'run',
        runs: [{ script_uri: GUIDE_SCRIPT_URI }],
        wait: false,
      });
      const top = await running(s, 0);
      const runs = (await start).payload.runs;
      assert.ok(Array.isArray(runs) && runs.length === 1);
      assert.equal(Reflect.get(Object(runs[0]), 'state'), 'running');
      assert.equal(programOf(top), GUIDE_SCRIPT_TEXT);
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('leaves a resource tool a registry of its own registered to that registry', async () => {
    const provider = fakeProvider();
    const registry: IHandlersRegistry = {
      registerAllTools(server) {
        server.registerTool(
          'ReadResource',
          {
            description: "The embedder's own read",
            inputSchema: { uri: z.string() },
          },
          async () => ({
            content: [{ type: 'text', text: 'the embedder read' }],
          }),
        );
      },
      registerTool() {},
      getRegisteredTools: () => ['ReadResource'],
    };
    const client = await clientOf(
      new ProviderServer({ registry, providers: [provider] }),
    );
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      assert.equal(names.filter((name) => name === 'ReadResource').length, 1);
      assert.ok(names.includes('ListResources'));
      const read = await client.call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.payload.text, 'the embedder read');
      const listing = await client.call('ListResources', {});
      assert.equal(listing.isError, false);
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.equal(
        view.modelTools.get('ReadResource')?.description,
        "The embedder's own read",
      );
    } finally {
      await client.close();
    }
  });

  it("serves its own ReadResource where the registry's registration of that name threw and was caught", async () => {
    const provider = fakeProvider();
    const registry: IHandlersRegistry = {
      registerAllTools(server) {
        try {
          server.registerTool(
            'ReadResource',
            {
              get description(): string {
                throw new Error('the registry refused its own tool');
              },
            },
            async () => ({ content: [{ type: 'text', text: 'never' }] }),
          );
        } catch {
          // The registry goes on without it.
        }
      },
      registerTool() {},
      getRegisteredTools: () => [],
    };
    const client = await clientOf(
      new ProviderServer({ registry, providers: [provider] }),
    );
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      assert.ok(names.includes('ReadResource'));
      const read = await client.call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.payload.text, GUIDE_INDEX_TEXT);
    } finally {
      await client.close();
    }
  });

  it('serves the providers alone without a store: listing and reading, no writing', async () => {
    const provider = fakeProvider();
    const client = await clientOf(
      new ProviderServer({ registry: registry(), providers: [provider] }),
    );
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      assert.ok(names.includes('ListResources'));
      assert.ok(names.includes('ReadResource'));
      for (const name of ['WriteResource', 'WriteScript', 'DiscardResource']) {
        assert.equal(names.includes(name), false, name);
      }
      const listing = await client.call('ListResources', {});
      assert.deepEqual(
        Array.isArray(listing.payload.resources)
          ? listing.payload.resources.map((entry: { uri: string }) => entry.uri)
          : listing.payload,
        [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI],
      );
      const read = await client.call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.payload.text, GUIDE_INDEX_TEXT);
      const other = await client.call('ReadResource', {
        uri: 'mcp-abap://resource/ffffffffffffffffffffffffffffffff',
      });
      assert.equal(other.payload.error, 'resource_not_available');
    } finally {
      await client.close();
    }
  });

  it('serves no resource tool without a store and without providers, as before', async () => {
    const client = await clientOf(new ProviderServer({ registry: registry() }));
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      assert.equal(names.includes('ListResources'), false);
      assert.equal(names.includes('ReadResource'), false);
    } finally {
      await client.close();
    }
  });
});

describe("a provider through an exporter's paths", () => {
  /** The exporter over `s`, with the provider. */
  function exporterOf(s: Stand, provider: ReturnType<typeof fakeProvider>) {
    return new HandlerExporter({
      systemType: 'onprem',
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
      resourceProviders: [provider],
    });
  }

  it('registerOnServer(): lists, reads and runs a provider script by URI, nested too', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    const starting = sapConnection('from', 'RUN_USER');
    exporterOf(s, provider).registerOnServer(server, () => starting);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const call = async (name: string, args: ToolArgs) => {
      const raw = await client.callTool({ name, arguments: args });
      const content = Array.isArray(raw.content) ? raw.content : [];
      const first = content[0];
      const text =
        first !== undefined && 'text' in first && typeof first.text === 'string'
          ? first.text
          : '{}';
      return { isError: raw.isError === true, payload: JSON.parse(text) };
    };
    try {
      const listing = await call('ListResources', { query: 'guide' });
      assert.deepEqual(
        listing.payload.resources.map((entry: { uri: string }) => entry.uri),
        [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI],
      );
      const read = await call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.payload.text, GUIDE_INDEX_TEXT);
      assert.equal(read.payload.kind, 'catalog');
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      assert.ok(view.modelTools.has('RunScript'));
      assert.equal(
        (await call('DiscardResource', { uri: GUIDE_INDEX_URI })).payload.error,
        'resource_not_available',
      );
      const start = call('RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
        wait: false,
      });
      const top = await running(s, 0);
      assert.equal((await start).payload.state, 'running');
      assert.equal(programOf(top), GUIDE_SCRIPT_TEXT);
      const nested = scriptCall(top, 1, 'RunScript', {
        script_uri: GUIDE_SCRIPT_URI,
      });
      const sub = await running(s, 1);
      assert.equal(programOf(sub), GUIDE_SCRIPT_TEXT);
      sub.done('inner');
      assert.equal((await nested).isError, false);
      top.done('outer');
    } finally {
      await client.close();
    }
  });

  it('getHandlerEntries(): lists, reads and runs a provider script by URI, nested too', async () => {
    const s = standWithStore();
    const provider = fakeProvider();
    const entries = exporterOf(s, provider).getHandlerEntries();
    const starting = sapConnection('from', 'RUN_USER');
    const call = async (name: string, args: ToolArgs) => {
      const entry = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(entry !== undefined, `${name} is handed out`);
      let raw: unknown;
      try {
        raw = await entry.call(
          { connection: starting, logger: noopLogger },
          args,
        );
      } catch (error) {
        assert.ok(error instanceof ServerRefusal, String(error));
        return { isError: true, payload: { error: error.serverRefusal } };
      }
      const content = Reflect.get(Object(raw), 'content');
      const first = Array.isArray(content) ? content[0] : undefined;
      const json = Reflect.get(Object(first), 'json');
      const text = Reflect.get(Object(first), 'text');
      return {
        isError: Reflect.get(Object(raw), 'isError') === true,
        payload: json ?? JSON.parse(typeof text === 'string' ? text : '{}'),
      };
    };
    const listing = await call('ListResources', {});
    assert.deepEqual(
      listing.payload.resources.map((entry: { uri: string }) => entry.uri),
      [GUIDE_INDEX_URI, GUIDE_SCRIPT_URI],
    );
    assert.equal(
      (await call('ReadResource', { uri: GUIDE_INDEX_URI })).payload.text,
      GUIDE_INDEX_TEXT,
    );
    const view = provider.views.at(-1);
    assert.ok(view !== undefined);
    assert.ok(view.modelTools.has('RunScript'));
    assert.equal(
      (await call('DiscardResource', { uri: GUIDE_INDEX_URI })).payload.error,
      'resource_not_available',
    );
    const start = call('RunScript', {
      script_uri: GUIDE_SCRIPT_URI,
      wait: false,
    });
    const top = await running(s, 0);
    assert.equal((await start).payload.state, 'running');
    assert.equal(programOf(top), GUIDE_SCRIPT_TEXT);
    const nested = scriptCall(top, 1, 'RunScript', {
      script_uri: GUIDE_SCRIPT_URI,
    });
    const sub = await running(s, 1);
    assert.equal(programOf(sub), GUIDE_SCRIPT_TEXT);
    sub.done('inner');
    assert.equal((await nested).isError, false);
    top.done('outer');
  });

  it('without script runs and a store: the providers alone, listed and read', async () => {
    const provider = fakeProvider();
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      resourceProviders: [provider],
    });
    const entries = exporter.getHandlerEntries();
    const names = entries.map((entry) => entry.toolDefinition.name);
    assert.ok(names.includes('ListResources'));
    assert.ok(names.includes('ReadResource'));
    for (const name of ['WriteResource', 'WriteScript', 'DiscardResource']) {
      assert.equal(names.includes(name), false, name);
    }
    const read = entries.find(
      (entry) => entry.toolDefinition.name === 'ReadResource',
    );
    assert.ok(read !== undefined);
    const answer = await read.call(
      { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
      { uri: GUIDE_INDEX_URI },
    );
    const part = Reflect.get(Object(Reflect.get(Object(answer), 'content')), 0);
    assert.equal(
      Reflect.get(Object(Reflect.get(Object(part), 'json')), 'text'),
      GUIDE_INDEX_TEXT,
    );
    const view = provider.views.at(-1);
    assert.ok(view !== undefined);
    assert.equal(view.scriptTools.size, 0);
    assert.equal(view.sessionKeys, undefined);
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    exporter.registerOnServer(server, () => sapConnection('from', 'RUN_USER'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const listed = (await client.listTools()).tools.map((tool) => tool.name);
      assert.ok(listed.includes('ListResources'));
      assert.ok(listed.includes('ReadResource'));
      assert.equal(listed.includes('WriteResource'), false);
    } finally {
      await client.close();
    }
  });
});

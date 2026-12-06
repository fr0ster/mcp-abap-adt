/**
 * `HandlerExporterOptions.scriptRuns` with a resource store
 * (`owner.resources`): the exporter serves the four resource tools as a
 * server does — on `getHandlerEntries()` and `registerOnServer()`, each
 * call bound to the long session that entry list or registration began;
 * RunScript takes `script_uri` where ReadResource is served; a script's
 * resource calls reach the store under the run's session. A registry
 * (`createRegistry()`) is left to its hosting server, which adds the
 * resource tools itself.
 *
 * Runs in the unit suite on a fake runner child (`scriptRuns/runHarness.ts`),
 * an in-memory resource store and fake connections; nothing leaves the
 * process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../embeddable/EmbeddableMcpServer';
import { parseDeniedEntry } from '../../lib/access/deniedActions';
import { ServerRefusal } from '../../lib/auth/serverRefusal';
import { noopLogger } from '../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../lib/handlers/interfaces';
import type { IScriptTools } from '../../lib/scriptRuns/scriptTools';
import { clientOf } from './backgroundRuns/harness';
import {
  type FakeChild,
  type Stand,
  sapConnection,
  stand,
  until,
} from './scriptRuns/runHarness';

const RESOURCE_TOOLS = [
  'DiscardResource',
  'ListResources',
  'ReadResource',
  'WriteResource',
];

const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };

/** A stand whose owner holds an in-memory resource store. */
function withStore(): Stand {
  const s = stand();
  Object.assign(s.owner, { resources: new MemoryResourceStore() });
  return s;
}

function exporterOf(
  s: Stand,
  options: Partial<HandlerExporterOptions> & { tools?: IScriptTools } = {},
): HandlerExporter {
  const { tools, ...rest } = options;
  return new HandlerExporter({
    systemType: 'onprem',
    ...rest,
    scriptRuns: {
      owner: s.owner,
      tools: tools ?? admitAll,
      freshConnection: async () => sapConnection('run', 'RUN_USER', s.events),
    },
  });
}

/** The document a tool answered: an entry's `json` part, or a registered tool's text. */
function documentOf(answer: unknown): Record<string, unknown> {
  const part = (
    answer as { content: { type: string; json?: unknown; text?: string }[] }
  ).content[0];
  assert.ok(part !== undefined);
  if (part.type === 'json') return part.json as Record<string, unknown>;
  assert.ok(part.text !== undefined);
  return JSON.parse(part.text) as Record<string, unknown>;
}

function caller(entries: HandlerEntry[]) {
  return (name: string, args: Record<string, unknown> = {}) => {
    const entry = entries.find((e) => e.toolDefinition.name === name);
    assert.ok(entry !== undefined, `${name} is handed out`);
    return entry.call(
      { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
      args as never,
    );
  };
}

const refusedWith = (code: string) => (thrown: unknown) =>
  thrown instanceof ServerRefusal && thrown.serverRefusal === code;

/** The answer the child got to its call `id`. */
async function answerTo(
  child: FakeChild,
  id: number,
): Promise<{ content: { text: string }[]; isError?: boolean }> {
  let found: { content: { text: string }[]; isError?: boolean } | undefined;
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
  return found;
}

/**
 * How a start that must be refused settled: its rejection, or its answer.
 * A run it started anyway is made ready, so the call settles and the case
 * fails on its assertions instead of waiting forever.
 */
async function settledBeforeAnyRun(
  s: Stand,
  start: () => Promise<unknown>,
): Promise<{ rejected: unknown } | { answered: unknown }> {
  const before = s.runner.children.length;
  let outcome: { rejected: unknown } | { answered: unknown } | undefined;
  const settled = start().then(
    (answered) => {
      outcome = { answered };
    },
    (rejected: unknown) => {
      outcome = { rejected };
    },
  );
  await until(() => outcome !== undefined || s.runner.children.length > before);
  for (const child of s.runner.children.slice(before)) child.ready();
  await settled;
  assert.equal(s.runner.children.length, before, 'no run was started');
  assert.ok(outcome !== undefined);
  return outcome;
}

/** Starts `start()`'s run, its child ready: the child. */
async function started(
  s: Stand,
  start: () => Promise<unknown>,
): Promise<FakeChild> {
  const before = s.runner.children.length;
  const answer = start();
  await until(() => s.runner.children.length === before + 1);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  assert.equal(documentOf(await answer).state, 'running');
  return child;
}

describe('getHandlerEntries with a resource store', () => {
  const names = (exporter: HandlerExporter) =>
    exporter.getHandlerEntries().map((e) => e.toolDefinition.name);

  it('hands out the four resource tools with a store, none without', () => {
    const without = names(exporterOf(stand()));
    for (const name of RESOURCE_TOOLS) {
      assert.equal(without.includes(name), false);
    }
    const listed = names(exporterOf(withStore()));
    assert.deepEqual(
      listed.filter((name) => !without.includes(name)).sort(),
      RESOURCE_TOOLS,
    );
  });

  it('a denied resource tool is not handed out; denied ReadResource leaves RunScript without script_uri', async () => {
    const s = withStore();
    const exporter = exporterOf(s, {
      deniedActions: [
        parseDeniedEntry('ReadResource', 'test'),
        parseDeniedEntry('DiscardResource', 'test'),
      ],
    });
    const entries = exporter.getHandlerEntries();
    const listed = entries.map((e) => e.toolDefinition.name);
    assert.equal(listed.includes('ReadResource'), false);
    assert.equal(listed.includes('DiscardResource'), false);
    assert.ok(listed.includes('WriteResource'));
    assert.ok(listed.includes('ListResources'));
    const call = caller(entries);
    const { uri } = documentOf(
      await call('WriteResource', { kind: 'script', text: 'return 1' }),
    );
    const outcome = await settledBeforeAnyRun(s, () =>
      call('RunScript', { script_uri: uri }),
    );
    assert.ok(
      'rejected' in outcome &&
        refusedWith('resource_not_available')(outcome.rejected),
    );
  });

  it("a write is read back in its entry list's session; another entry list's session does not see it", async () => {
    const exporter = exporterOf(withStore());
    const call = caller(exporter.getHandlerEntries());
    const written = documentOf(
      await call('WriteResource', { text: 'kept', kind: 'transfer' }),
    );
    assert.equal(written.scope, 'session');
    const read = documentOf(await call('ReadResource', { uri: written.uri }));
    assert.equal(read.text, 'kept');
    const listed = documentOf(await call('ListResources'));
    assert.deepEqual(
      (listed.resources as { uri: string }[]).map((r) => r.uri),
      [written.uri],
    );
    const elsewhere = caller(exporter.getHandlerEntries());
    await assert.rejects(
      elsewhere('ReadResource', { uri: written.uri }),
      refusedWith('resource_not_available'),
    );
    assert.deepEqual(
      documentOf(await elsewhere('ListResources')).resources,
      [],
    );
  });

  it('RunScript by script_uri starts the stored script; a resource of another kind is refused resource_kind_mismatch', async () => {
    const s = withStore();
    const call = caller(exporterOf(s).getHandlerEntries());
    const script = documentOf(
      await call('WriteResource', { kind: 'script', text: 'return 42' }),
    );
    const transfer = documentOf(
      await call('WriteResource', { kind: 'transfer', text: 'return 0' }),
    );
    const outcome = await settledBeforeAnyRun(s, () =>
      call('RunScript', { script_uri: transfer.uri }),
    );
    assert.ok(
      'rejected' in outcome &&
        refusedWith('resource_kind_mismatch')(outcome.rejected),
    );
    const child = await started(s, () =>
      call('RunScript', { script_uri: script.uri }),
    );
    assert.deepEqual(child.sent[0], { type: 'start', script: 'return 42' });
    child.done(42);
  });

  it("a script's resource calls reach the store under the run's session", async () => {
    const s = withStore();
    const call = caller(exporterOf(s).getHandlerEntries());
    const child = await started(s, () =>
      call('RunScript', { script: 'return 1' }),
    );
    child.call(1, 'WriteResource', { kind: 'transfer', text: 'from script' });
    const written = await answerTo(child, 1);
    assert.notEqual(written.isError, true, written.content[0]?.text);
    const { uri } = JSON.parse(written.content[0]?.text ?? '{}');
    child.call(2, 'ReadResource', { uri });
    const read = await answerTo(child, 2);
    assert.notEqual(read.isError, true, read.content[0]?.text);
    assert.equal(JSON.parse(read.content[0]?.text ?? '{}').text, 'from script');
    // The session that started the run reads what the script wrote.
    assert.equal(
      documentOf(await call('ReadResource', { uri })).text,
      'from script',
    );
    child.done(1);
  });

  it("a script's resource call is admitted as read-only, as on the server", async () => {
    const s = withStore();
    const seen: { name: string; readOnly: boolean }[] = [];
    const call = caller(
      exporterOf(s, {
        tools: {
          admit: ({ name, readOnly }) => {
            seen.push({ name, readOnly });
            return { allowed: true };
          },
        },
      }).getHandlerEntries(),
    );
    const child = await started(s, () =>
      call('RunScript', { script: 'return 1' }),
    );
    child.call(1, 'WriteResource', { kind: 'transfer', text: 'x' });
    await answerTo(child, 1);
    assert.deepEqual(seen, [{ name: 'WriteResource', readOnly: true }]);
    child.done(1);
  });
});

describe('registerOnServer with a resource store', () => {
  async function onServer(exporter: HandlerExporter) {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    let asked = 0;
    exporter.registerOnServer(server, () => {
      asked += 1;
      return sapConnection('from', 'RUN_USER') as IAbapConnection;
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return {
      call: (name: string, args: Record<string, unknown> = {}) =>
        client.callTool({ name, arguments: args }),
      names: async () =>
        (await client.listTools()).tools.map((tool) => tool.name),
      asked: () => asked,
      close: () => client.close(),
    };
  }

  it('registers the four resource tools with a store, none without; a denied one is not registered', async () => {
    const plain = await onServer(exporterOf(stand()));
    const full = await onServer(exporterOf(withStore()));
    const denied = await onServer(
      exporterOf(withStore(), {
        deniedActions: [parseDeniedEntry('WriteResource', 'test')],
      }),
    );
    try {
      const before = await plain.names();
      for (const name of RESOURCE_TOOLS) {
        assert.equal(before.includes(name), false);
      }
      const after = await full.names();
      assert.deepEqual(
        after.filter((name) => !before.includes(name)).sort(),
        RESOURCE_TOOLS,
      );
      const withoutWrite = await denied.names();
      assert.equal(withoutWrite.includes('WriteResource'), false);
      assert.ok(withoutWrite.includes('ReadResource'));
    } finally {
      await plain.close();
      await full.close();
      await denied.close();
    }
  });

  it("a write is read back on the server's session, asking no provider; another server's session does not see it", async () => {
    const exporter = exporterOf(withStore());
    const one = await onServer(exporter);
    const two = await onServer(exporter);
    try {
      const written = documentOf(
        await one.call('WriteResource', { kind: 'transfer', text: 'kept' }),
      );
      const read = documentOf(
        await one.call('ReadResource', { uri: written.uri }),
      );
      assert.equal(read.text, 'kept');
      assert.equal(one.asked(), 0);
      const there = await two.call('ReadResource', { uri: written.uri });
      assert.equal(there.isError, true);
      assert.equal(documentOf(there).error, 'resource_not_available');
    } finally {
      await one.close();
      await two.close();
    }
  });

  it("RunScript by script_uri starts the stored script, and the script's resource calls reach the server's session", async () => {
    const s = withStore();
    const served = await onServer(exporterOf(s));
    try {
      const script = documentOf(
        await served.call('WriteResource', {
          kind: 'script',
          text: 'return 7',
        }),
      );
      const transfer = documentOf(
        await served.call('WriteResource', { kind: 'transfer', text: 'x' }),
      );
      const outcome = await settledBeforeAnyRun(s, () =>
        served.call('RunScript', { script_uri: transfer.uri }),
      );
      assert.ok('answered' in outcome);
      assert.equal(
        documentOf(outcome.answered).error,
        'resource_kind_mismatch',
      );
      const child = await started(s, () =>
        served.call('RunScript', { script_uri: script.uri }),
      );
      assert.deepEqual(child.sent[0], { type: 'start', script: 'return 7' });
      child.call(1, 'ReadResource', { uri: transfer.uri });
      const read = await answerTo(child, 1);
      assert.notEqual(read.isError, true, read.content[0]?.text);
      assert.equal(JSON.parse(read.content[0]?.text ?? '{}').text, 'x');
      child.done(7);
    } finally {
      await served.close();
    }
  });
});

describe('createRegistry with a resource store', () => {
  it('the hosting server adds the resource tools once, the denied ones left out', async () => {
    const s = withStore();
    const registry = exporterOf(s, {
      deniedActions: [parseDeniedEntry('DiscardResource', 'test')],
    }).createRegistry();
    const client = await clientOf(
      new EmbeddableMcpServer({
        connection: sapConnection('starting', 'RUN_USER'),
        systemType: 'onprem',
        handlersRegistry: registry,
      }),
    );
    try {
      const listed = (await client.list()).tools.map((tool) => tool.name);
      for (const name of ['ReadResource', 'WriteResource', 'ListResources']) {
        assert.equal(listed.filter((n) => n === name).length, 1, name);
      }
      assert.equal(listed.includes('DiscardResource'), false);
    } finally {
      await client.close();
    }
  });
});

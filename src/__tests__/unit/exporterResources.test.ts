/**
 * `HandlerExporterOptions.scriptRuns` with a resource store
 * (`owner.resources`): the exporter serves the resource tools as a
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
import { parseDeniedEntry } from '../../lib/access/deniedActions';
import { ServerRefusal } from '../../lib/auth/serverRefusal';
import {
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../../lib/capabilities/capabilityMap';
import { noopLogger } from '../../lib/handlerLogger';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../lib/handlers/interfaces';
import { runWithRequestSignal } from '../../lib/requestSignal';
import { ResourceHandlersGroup } from '../../lib/resources/group';
import type { IScriptTools } from '../../lib/scriptRuns/scriptTools';
import { LiveSessionKeys, type SessionKey } from '../../lib/state/sessionKeys';
import { TestMcpServer } from '../helpers/TestMcpServer';
import { clientOf } from './backgroundRuns/harness';
import {
  deferred,
  type FakeChild,
  type Stand,
  sapConnection,
  stand,
  until,
} from './scriptRuns/runHarness';

/** The map of a system no discovery was adopted for, as a run's start carries it. */
const NO_CAPABILITIES = capabilitiesJson(UNKNOWN_CAPABILITIES);

const RESOURCE_TOOLS = [
  'DiscardResource',
  'ListResources',
  'ReadResource',
  'WriteResource',
  'WriteScript',
];

const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };

/** A stand whose owner holds an in-memory resource store. */
function withStore(): Stand {
  const s = stand();
  Object.assign(s.owner, { resources: new MemoryResourceStore() });
  return s;
}

/**
 * A stand whose owner holds an in-memory resource store that records its
 * writes and session ends, and a registry of live keys over both stores
 * that records the keys it begins and retires.
 */
function recorded() {
  const s = stand();
  const resources = new MemoryResourceStore();
  const calls: string[] = [];
  const write = resources.write.bind(resources);
  resources.write = (key, input) => {
    calls.push('write');
    return write(key, input);
  };
  const end = resources.endSession.bind(resources);
  resources.endSession = (key) => {
    calls.push('endSession');
    return end(key);
  };
  Object.assign(s.owner, { resources });
  const keys = new LiveSessionKeys({ stores: [s.store, resources] });
  const begun: SessionKey[] = [];
  const retired: SessionKey[] = [];
  const begin = keys.begin.bind(keys);
  keys.begin = () => {
    const key = begin();
    begun.push(key);
    return key;
  };
  const retire = keys.retire.bind(keys);
  keys.retire = (key) => {
    retired.push(key);
    return retire(key);
  };
  return { s, resources, calls, keys, begun, retired };
}

function exporterOf(
  s: Stand,
  options: Partial<HandlerExporterOptions> & {
    tools?: IScriptTools;
    keys?: LiveSessionKeys;
  } = {},
): HandlerExporter {
  const { tools, keys, ...rest } = options;
  return new HandlerExporter({
    systemType: 'onprem',
    ...rest,
    scriptRuns: {
      owner: s.owner,
      tools: tools ?? admitAll,
      ...(keys !== undefined ? { keys } : {}),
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

  it('hands out the resource tools with a store, none without', () => {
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
      call('RunScript', { wait: false, script_uri: uri }),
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
      call('RunScript', { wait: false, script_uri: transfer.uri }),
    );
    assert.ok(
      'rejected' in outcome &&
        refusedWith('resource_kind_mismatch')(outcome.rejected),
    );
    const child = await started(s, () =>
      call('RunScript', { wait: false, script_uri: script.uri }),
    );
    assert.deepEqual(child.sent[0], {
      type: 'start',
      script: 'return 42',
      parallelCalls: 16,
      rfc: { connected: false, modules: [] },
      temporaryObjects: {
        allowed: false,
        package: '',
        prefix: '',
        refused: 'no-permission',
      },
      writes: false,
      capabilities: NO_CAPABILITIES,
    });
    child.done(42);
  });

  it('WriteScript saves a script that RunScript starts by its uri, args with it (#455)', async () => {
    const s = withStore();
    const call = caller(exporterOf(s).getHandlerEntries());
    const saved = documentOf(
      await call('WriteScript', { script: 'return args.n * 2' }),
    );
    assert.equal(saved.kind, 'script');
    const read = documentOf(await call('ReadResource', { uri: saved.uri }));
    assert.equal(read.mime_type, 'text/javascript');
    assert.equal(read.text, 'return args.n * 2');
    const child = await started(s, () =>
      call('RunScript', {
        wait: false,
        script_uri: saved.uri,
        args: { n: 21 },
      }),
    );
    assert.deepEqual(child.sent[0], {
      type: 'start',
      script: 'return args.n * 2',
      args: { n: 21 },
      parallelCalls: 16,
      rfc: { connected: false, modules: [] },
      temporaryObjects: {
        allowed: false,
        package: '',
        prefix: '',
        refused: 'no-permission',
      },
      writes: false,
      capabilities: NO_CAPABILITIES,
    });
    child.done(42);
  });

  it("a script's resource calls reach the store under the run's session", async () => {
    const s = withStore();
    const call = caller(exporterOf(s).getHandlerEntries());
    const child = await started(s, () =>
      call('RunScript', { wait: false, script: 'return 1' }),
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
      call('RunScript', { wait: false, script: 'return 1' }),
    );
    child.call(1, 'WriteResource', { kind: 'transfer', text: 'x' });
    await answerTo(child, 1);
    child.call(2, 'WriteScript', { script: 'return 2' });
    const saved = await answerTo(child, 2);
    assert.notEqual(saved.isError, true, saved.content[0]?.text);
    assert.equal(JSON.parse(saved.content[0]?.text ?? '{}').kind, 'script');
    assert.deepEqual(seen, [
      { name: 'WriteResource', readOnly: true },
      { name: 'WriteScript', readOnly: true },
    ]);
    child.done(1);
  });
});

/**
 * `exporter` registered on `server` (a fresh one by default) behind an
 * in-process client, with a provider that counts its calls.
 */
async function onServer(
  exporter: HandlerExporter,
  server = new McpServer({ name: 'embedder', version: '1.0.0' }),
) {
  let asked = 0;
  exporter.registerOnServer(server, () => {
    asked += 1;
    return sapConnection('from', 'RUN_USER') as IAbapConnection;
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'embedder-client', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    server,
    call: (name: string, args: Record<string, unknown> = {}) =>
      client.callTool({ name, arguments: args }),
    names: async () =>
      (await client.listTools()).tools.map((tool) => tool.name),
    asked: () => asked,
    close: () => client.close(),
  };
}

describe('registerOnServer with a resource store', () => {
  it('registers the resource tools with a store, none without; a denied one is not registered', async () => {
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
        served.call('RunScript', { wait: false, script_uri: transfer.uri }),
      );
      assert.ok('answered' in outcome);
      assert.equal(
        documentOf(outcome.answered).error,
        'resource_kind_mismatch',
      );
      const child = await started(s, () =>
        served.call('RunScript', { wait: false, script_uri: script.uri }),
      );
      assert.deepEqual(child.sent[0], {
        type: 'start',
        script: 'return 7',
        parallelCalls: 16,
        rfc: { connected: false, modules: [] },
        temporaryObjects: {
          allowed: false,
          package: '',
          prefix: '',
          refused: 'no-permission',
        },
        writes: false,
        capabilities: NO_CAPABILITIES,
      });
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
      new TestMcpServer({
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

/** Only the script-run and resource tools: a second registration reaches them. */
const scriptAndResourceToolsOnly = {
  includeReadOnly: false,
  includeHighLevel: false,
  includeSystem: false,
  includeSearch: false,
} as const;

const NOT_A_TOOL_OF_THIS_CHANNEL = (name: string) => ({
  content: [
    {
      type: 'text',
      text: `${name} is not a tool of this channel; nothing was sent`,
    },
  ],
  isError: true,
});

describe('a resource session ends with its long session', () => {
  it('an aborted request: the resource call does not reach the store', async () => {
    const r = recorded();
    const call = caller(exporterOf(r.s, { keys: r.keys }).getHandlerEntries());
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      runWithRequestSignal(controller.signal, () =>
        call('WriteResource', { kind: 'transfer', text: 'never' }),
      ),
      { message: 'The request was cancelled.' },
    );
    assert.deepEqual(r.calls, []);
  });

  it("the resource port runs in the request's signal: a store failure after the abort answers the abort, not resource_store_unavailable", async () => {
    const r = recorded();
    const call = caller(exporterOf(r.s, { keys: r.keys }).getHandlerEntries());
    const held = deferred<never>();
    let asked = false;
    r.resources.write = () => {
      asked = true;
      return held.promise;
    };
    const controller = new AbortController();
    const written = runWithRequestSignal(controller.signal, () =>
      call('WriteResource', { kind: 'transfer', text: 'late' }),
    );
    const rejected = assert.rejects(written, {
      message: 'The request was cancelled.',
    });
    await until(() => asked);
    controller.abort();
    held.reject(new Error('the store failed'));
    await rejected;
  });

  it("endSession(entries): a kept entry's resource call is refused state_unavailable, and the session's resources are gone", async () => {
    const r = recorded();
    const exporter = exporterOf(r.s, { keys: r.keys });
    const entries = exporter.getHandlerEntries();
    const call = caller(entries);
    const { uri } = documentOf(
      await call('WriteResource', { kind: 'transfer', text: 'kept' }),
    );
    const key = r.begun[0];
    assert.ok(key !== undefined && typeof uri === 'string');
    await exporter.endSession(entries);
    assert.ok(r.calls.includes('endSession'));
    assert.equal(await r.resources.read(key, uri), undefined);
    await assert.rejects(
      call('ReadResource', { uri }),
      refusedWith('state_unavailable'),
    );
  });

  it('closing a registered server ends its session: its resources are gone', async () => {
    const r = recorded();
    const served = await onServer(exporterOf(r.s, { keys: r.keys }));
    const { uri } = documentOf(
      await served.call('WriteResource', { kind: 'transfer', text: 'kept' }),
    );
    const key = r.begun[0];
    assert.ok(key !== undefined && typeof uri === 'string');
    assert.ok(await r.resources.read(key, uri));
    await served.close();
    await until(() => r.calls.includes('endSession'));
    assert.deepEqual(r.retired, [key]);
    assert.equal(await r.resources.read(key, uri), undefined);
  });
});

describe('DiscardResource on the exporter', () => {
  it('discards a resource of its session: answered with the URI, then not available', async () => {
    const call = caller(exporterOf(withStore()).getHandlerEntries());
    const { uri } = documentOf(
      await call('WriteResource', { kind: 'transfer', text: 'gone soon' }),
    );
    assert.deepEqual(documentOf(await call('DiscardResource', { uri })), {
      discarded: uri,
    });
    await assert.rejects(
      call('ReadResource', { uri }),
      refusedWith('resource_not_available'),
    );
  });
});

describe('a denied resource tool is not in the run map', () => {
  const deniedWrite = {
    deniedActions: [parseDeniedEntry('WriteResource', 'test')],
  };

  it('getHandlerEntries: a script calling a denied WriteResource is refused, nothing written', async () => {
    const r = recorded();
    const call = caller(
      exporterOf(r.s, { ...deniedWrite, keys: r.keys }).getHandlerEntries(),
    );
    const child = await started(r.s, () =>
      call('RunScript', { wait: false, script: 'return 1' }),
    );
    child.call(1, 'WriteResource', { kind: 'transfer', text: 'x' });
    assert.deepEqual(
      await answerTo(child, 1),
      NOT_A_TOOL_OF_THIS_CHANNEL('WriteResource'),
    );
    assert.deepEqual(r.calls, []);
    child.done(1);
  });

  it('getHandlerEntries: a denied WriteScript is not handed out, and a script calling it is refused, nothing written', async () => {
    const r = recorded();
    const entries = exporterOf(r.s, {
      deniedActions: [parseDeniedEntry('WriteScript', 'test')],
      keys: r.keys,
    }).getHandlerEntries();
    assert.equal(
      entries.some((entry) => entry.toolDefinition.name === 'WriteScript'),
      false,
    );
    const call = caller(entries);
    const child = await started(r.s, () =>
      call('RunScript', { wait: false, script: 'return 1' }),
    );
    child.call(1, 'WriteScript', { script: 'x' });
    assert.deepEqual(
      await answerTo(child, 1),
      NOT_A_TOOL_OF_THIS_CHANNEL('WriteScript'),
    );
    assert.deepEqual(r.calls, []);
    child.done(1);
  });

  it('registerOnServer: a script calling a denied WriteResource is refused, nothing written', async () => {
    const r = recorded();
    const served = await onServer(
      exporterOf(r.s, { ...deniedWrite, keys: r.keys }),
    );
    try {
      const child = await started(r.s, () =>
        served.call('RunScript', { wait: false, script: 'return 1' }),
      );
      child.call(1, 'WriteResource', { kind: 'transfer', text: 'x' });
      assert.deepEqual(
        await answerTo(child, 1),
        NOT_A_TOOL_OF_THIS_CHANNEL('WriteResource'),
      );
      assert.deepEqual(r.calls, []);
      child.done(1);
    } finally {
      await served.close();
    }
  });

  it('registerOnServer: a denied WriteScript is not registered, and a script calling it is refused, nothing written', async () => {
    const r = recorded();
    const served = await onServer(
      exporterOf(r.s, {
        deniedActions: [parseDeniedEntry('WriteScript', 'test')],
        keys: r.keys,
      }),
    );
    try {
      assert.equal((await served.names()).includes('WriteScript'), false);
      const child = await started(r.s, () =>
        served.call('RunScript', { wait: false, script: 'return 1' }),
      );
      child.call(1, 'WriteScript', { script: 'x' });
      assert.deepEqual(
        await answerTo(child, 1),
        NOT_A_TOOL_OF_THIS_CHANNEL('WriteScript'),
      );
      assert.deepEqual(r.calls, []);
      child.done(1);
    } finally {
      await served.close();
    }
  });
});

describe('registerOnServer with a resource store: a name the server already has', () => {
  const SCRIPT_TOOL_NAME_TAKEN =
    'a script tool could not be registered: the server already has a tool of its name';

  for (const taken of ['DiscardResource', 'GetScriptRun']) {
    it(`${taken} taken: no resource or script tool of this registration stays, and its session key is retired`, async () => {
      const r = recorded();
      const server = new McpServer({ name: 'embedder', version: '1.0.0' });
      server.registerTool(
        taken,
        { description: "the embedder's own" },
        async () => ({ content: [{ type: 'text', text: 'mine' }] }),
      );
      assert.throws(
        () =>
          exporterOf(r.s, { keys: r.keys }).registerOnServer(server, () =>
            sapConnection('from', 'RUN_USER'),
          ),
        { message: SCRIPT_TOOL_NAME_TAKEN },
      );
      assert.equal(r.begun.length, 1);
      assert.deepEqual(r.retired, r.begun);
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'embedder-client', version: '1.0.0' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      try {
        const tools = (await client.listTools()).tools;
        for (const name of [
          ...RESOURCE_TOOLS,
          'RunScript',
          'StopScript',
          'GetScriptRun',
        ]) {
          if (name === taken) continue;
          assert.equal(
            tools.some((tool) => tool.name === name),
            false,
            name,
          );
        }
        assert.equal(
          tools.find((tool) => tool.name === taken)?.description,
          "the embedder's own",
        );
        assert.ok(tools.some((tool) => tool.name === 'GetClass'));
      } finally {
        await client.close();
      }
    });
  }

  it('registered twice on one server: the second throws, no second key is minted or retired, and the first registration keeps its resources', async () => {
    const r = recorded();
    const exporter = exporterOf(r.s, {
      ...scriptAndResourceToolsOnly,
      keys: r.keys,
    });
    const served = await onServer(exporter);
    try {
      const { uri } = documentOf(
        await served.call('WriteResource', { kind: 'transfer', text: 'first' }),
      );
      assert.throws(
        () =>
          exporter.registerOnServer(served.server, () =>
            sapConnection('from', 'RUN_USER'),
          ),
        { message: SCRIPT_TOOL_NAME_TAKEN },
      );
      assert.equal(r.begun.length, 1);
      assert.deepEqual(r.retired, []);
      assert.equal(
        documentOf(await served.call('ReadResource', { uri })).text,
        'first',
      );
    } finally {
      await served.close();
    }
  });
});

describe('registerOnServer twice with the library tools listed', () => {
  it("the second throws at the library tools (the SDK's duplicate name), before any key is minted; the first keeps its resources", async () => {
    const r = recorded();
    const exporter = exporterOf(r.s, { keys: r.keys });
    const served = await onServer(exporter);
    try {
      const { uri } = documentOf(
        await served.call('WriteResource', { kind: 'transfer', text: 'first' }),
      );
      assert.throws(
        () =>
          exporter.registerOnServer(served.server, () =>
            sapConnection('from', 'RUN_USER'),
          ),
        (thrown: unknown) =>
          thrown instanceof Error &&
          thrown.message.includes('is already registered'),
      );
      assert.equal(r.begun.length, 1);
      assert.deepEqual(r.retired, []);
      assert.equal(
        documentOf(await served.call('ReadResource', { uri })).text,
        'first',
      );
    } finally {
      await served.close();
    }
  });
});

describe('createRegistry with a resource store: served by the hosting server', () => {
  it('the registry holds no resource tool; the server writes, reads and starts a script by script_uri', async () => {
    const s = withStore();
    const registry = exporterOf(s).createRegistry();
    assert.equal(
      registry
        .getHandlerGroups()
        .some((group) => group instanceof ResourceHandlersGroup),
      false,
    );
    const handled = registry
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .map((entry) => entry.toolDefinition.name);
    for (const name of RESOURCE_TOOLS) {
      assert.equal(handled.includes(name), false, name);
    }
    const client = await clientOf(
      new TestMcpServer({
        connection: sapConnection('starting', 'RUN_USER'),
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
        systemType: 'onprem',
        handlersRegistry: registry,
      }),
    );
    try {
      const written = await client.call('WriteResource', {
        kind: 'script',
        text: 'return 5',
      });
      assert.equal(written.isError, false);
      const uri = written.payload.uri;
      assert.equal(
        (await client.call('ReadResource', { uri })).payload.text,
        'return 5',
      );
      const start = client.call('RunScript', { wait: false, script_uri: uri });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      assert.equal((await start).payload.state, 'running');
      assert.deepEqual(child.sent[0], {
        type: 'start',
        script: 'return 5',
        parallelCalls: 16,
        rfc: { connected: false, modules: [] },
        temporaryObjects: {
          allowed: false,
          package: '',
          prefix: '',
          refused: 'no-permission',
        },
        writes: false,
        capabilities: NO_CAPABILITIES,
      });
      child.done(5);
    } finally {
      await client.close();
    }
  });
});

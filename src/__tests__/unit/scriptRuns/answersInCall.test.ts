/**
 * A script run answers in its call (owner, 2026-12-23: MCP tools are
 * synchronous): a `RunScript` / `HandlerScript` `run` whose request `_meta`
 * lists the MCP tasks extension — a client capability, sent on every
 * request — waits for its run and answers its document, with no `_meta`,
 * as every waiting call does; its cancellation stops the run; `wait: false`
 * answers the start's handle document; `RunScripts`, the legacy era and
 * the exporter's path alike.
 *
 * Runs in the unit suite: real instances (`TestMcpServer`, an exporter's
 * `registerOnServer`) and an SDK `Client` over the in-memory transport,
 * the runner's children fakes (`runHarness.ts`); nothing leaves the
 * process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  CLIENT_CAPABILITIES_META,
  type ProtocolEra,
} from '../../../lib/protocol/modern';
import { startDocument } from '../../../lib/scriptRuns/answers';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { IScriptTools } from '../../../lib/scriptRuns/scriptTools';
import type {
  ScriptRunStartInput,
  StartAnswer,
} from '../../../lib/scriptRuns/start';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  settledWithin,
  turns,
  until,
} from './runHarness';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

/** A request `_meta` listing the tasks extension, as a client may on every request. */
const TASKS_META = {
  [CLIENT_CAPABILITIES_META]: {
    extensions: { 'io.modelcontextprotocol/tasks': {} },
  },
};

const NAMES = {
  full: { run: 'RunScript', runs: 'RunScripts', get: 'GetScriptRun' },
  compact: {
    run: 'HandlerScript',
    runs: 'HandlerScript',
    get: 'HandlerScript',
  },
} as const;

/** The arguments of several runs through `tools`' run tool: compact's `run` action. */
function severalArgs(
  tools: 'full' | 'compact',
  runs: readonly Record<string, unknown>[],
): Record<string, unknown> {
  return tools === 'compact' ? { action: 'run', runs } : { runs };
}

/** An instance of `tools` with an owner on fake children, its era set, and an SDK client. */
async function stand(tools: 'full' | 'compact', era: ProtocolEra) {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const runner = fakeRunner(events);
  const owner = new ScriptRunOwner({ store, runner });
  const starts: StartAnswer[] = [];
  const start = owner.start.bind(owner);
  mock.method(owner, 'start', async (input: ScriptRunStartInput) => {
    const answer = await start(input);
    if ('handle' in answer) starts.push(answer);
    return answer;
  });
  const server = new TestMcpServer({
    connection: sapConnection('starting', 'EMBEDDED_SAP'),
    freshConnection: async () => sapConnection('run', 'EMBEDDED_SAP'),
    systemType: 'onprem',
    scriptRuns: { owner, tools, scope: 'all' },
  });
  server.setRequestEra(era);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'task-start', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return {
    events,
    store,
    runner,
    owner,
    starts,
    names: NAMES[tools],
    call: (
      name: string,
      args: Record<string, unknown>,
      meta?: Record<string, unknown>,
    ): Promise<CallToolResult> =>
      client.callTool({
        name,
        arguments: args,
        ...(meta !== undefined ? { _meta: meta } : {}),
      }) as Promise<CallToolResult>,
    /** A call the client cancels with its own signal (`notifications/cancelled`). */
    cancellable: (
      name: string,
      args: Record<string, unknown>,
      meta: Record<string, unknown>,
    ) => {
      const controller = new AbortController();
      const done = client
        .callTool({ name, arguments: args, _meta: meta }, undefined, {
          signal: controller.signal,
        })
        .then(
          (answer) => ({ answer }),
          (error: unknown) => ({ error }),
        );
      return { cancel: () => controller.abort(), done };
    },
    close: async () => {
      owner.killAll();
      await client.close();
    },
  };
}

type Stand = Awaited<ReturnType<typeof stand>>;

/** The child at `index`, readied. */
async function ready(s: { runner: { children: FakeChild[] } }, index: number) {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The JSON document of an answer's one text. */
function documentOf(result: CallToolResult): Record<string, unknown> {
  const part = result.content[0];
  assert.ok(part !== undefined && part.type === 'text', JSON.stringify(result));
  const document: unknown = JSON.parse(part.text);
  assert.ok(typeof document === 'object' && document !== null);
  return { ...document };
}

/** Whether `pending` is still unsettled after a few turns. */
async function stillPending(pending: Promise<unknown>): Promise<boolean> {
  let settled = false;
  pending.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  await turns(50);
  return !settled;
}

/** A call that must wait for its run: pending while the child runs, its run document once it ended. */
async function blocks(
  s: Stand,
  pending: Promise<CallToolResult>,
  index: number,
): Promise<CallToolResult> {
  const child = await ready(s, index);
  assert.equal(await stillPending(pending), true, 'the call waits');
  child.done(7);
  const result = await pending;
  assert.equal('_meta' in result, false, JSON.stringify(result));
  return result;
}

describe('a script run answers in its call: listing the tasks extension asks for nothing', () => {
  // Compact's one run is its `run` with a list of one: the case below.
  for (const tools of ['full'] as const) {
    it(`${NAMES[tools].run} waits for its run: its document, no _meta`, async () => {
      const s = await stand(tools, 'modern');
      try {
        const result = await blocks(
          s,
          s.call(s.names.run, { script: 'return 1' }, TASKS_META),
          0,
        );
        const started = s.starts[0];
        assert.ok(started !== undefined);
        const document = documentOf(result);
        assert.equal(document.handle, started.handle);
        assert.equal(document.state, 'finished');
        assert.equal(document.result, 7);
        assert.ok('ended_at' in document);
      } finally {
        await s.close();
      }
    });
  }

  for (const tools of ['full', 'compact'] as const) {
    it(`${NAMES[tools].runs} waits for its runs`, async () => {
      const s = await stand(tools, 'modern');
      try {
        const result = await blocks(
          s,
          s.call(
            s.names.runs,
            severalArgs(tools, [{ script: 'a' }]),
            TASKS_META,
          ),
          0,
        );
        const runs = documentOf(result).runs;
        assert.ok(Array.isArray(runs) && runs.length === 1);
        assert.equal(runs[0].state, 'finished');
      } finally {
        await s.close();
      }
    });
  }

  it('a cancelled RunScript call stops the run it waits for', async () => {
    const s = await stand('full', 'modern');
    try {
      const call = s.cancellable(
        'RunScript',
        { script: 'return 1' },
        TASKS_META,
      );
      await ready(s, 0);
      const started = s.starts[0];
      assert.ok(started !== undefined);
      call.cancel();
      assert.ok('error' in (await call.done));
      const ended = await settledWithin(started.ended());
      assert.equal(ended.state, 'stopped', JSON.stringify(ended));
    } finally {
      await s.close();
    }
  });

  it('wait:false answers the handle document, no _meta', async () => {
    const s = await stand('full', 'modern');
    try {
      const pending = s.call(
        'RunScript',
        { script: 'return 1', wait: false },
        TASKS_META,
      );
      const child = await ready(s, 0);
      const result = await settledWithin(pending);
      assert.equal('_meta' in result, false, JSON.stringify(result));
      const started = s.starts[0];
      assert.ok(started !== undefined);
      assert.deepEqual(documentOf(result), { ...startDocument(started) });
      child.done(1);
      assert.equal((await started.ended()).state, 'finished');
    } finally {
      await s.close();
    }
  });

  it('in the legacy era too', async () => {
    const s = await stand('full', 'legacy');
    try {
      const result = await blocks(
        s,
        s.call('RunScript', { script: 'return 1' }, TASKS_META),
        0,
      );
      assert.equal(documentOf(result).state, 'finished');
    } finally {
      await s.close();
    }
  });
});

describe("HandlerExporter's RunScript", () => {
  it('waits for its run', async () => {
    const events: string[] = [];
    const store = new RecordingStore(events);
    const runner = fakeRunner(events);
    const owner = new ScriptRunOwner({ store, runner });
    const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      scriptRuns: {
        owner,
        tools: admitAll,
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
    });
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    exporter.registerOnServer(server, () => sapConnection('from', 'RUN_USER'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'embedder-client', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const pending = client.callTool({
        name: 'RunScript',
        arguments: { script: 'return 1' },
        _meta: TASKS_META,
      });
      const child = await ready({ runner }, 0);
      assert.equal(await stillPending(pending), true, 'the call waits');
      child.done(3);
      const result = await pending;
      assert.equal('_meta' in result, false, JSON.stringify(result));
      assert.ok(JSON.stringify(result.content).includes('finished'));
    } finally {
      owner.killAll();
      await client.close();
    }
  });
});

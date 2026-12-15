/**
 * A script run started as an MCP task (MCP Tasks spec §4, §7.3, §7.6): a
 * modern-era `RunScript` / `HandlerScriptRun` whose request `_meta` names
 * the tasks extension starts its run as `wait: false` does and answers the
 * start's document carrying the server-private marker
 * (`SCRIPT_TASK_MARKER`) — through every answer type down to the SDK's
 * result. Everything else keeps the waiting call: no flag, `wait: false`,
 * a start already ended, a script's own `RunScript`, the exporter's path,
 * the tools of several runs, and the legacy era.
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
  SCRIPT_TASK_MARKER,
  TASKS_EXTENSION,
} from '../../../lib/protocol/modern';
import { runAsTaskRequest } from '../../../lib/requestTask';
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

/** A request `_meta` naming the tasks extension. */
const TASKS_META = {
  [CLIENT_CAPABILITIES_META]: { extensions: { [TASKS_EXTENSION]: {} } },
};

const NAMES = {
  full: { run: 'RunScript', runs: 'RunScripts', get: 'GetScriptRun' },
  compact: {
    run: 'HandlerScriptRun',
    runs: 'HandlerScriptRuns',
    get: 'HandlerScriptGet',
  },
} as const;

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

describe('a run started as a task', () => {
  for (const tools of ['full', 'compact'] as const) {
    it(`with the flag, ${NAMES[tools].run} starts as wait:false and its answer carries the marker`, async () => {
      const s = await stand(tools, 'modern');
      try {
        const pending = s.call(s.names.run, { script: 'return 1' }, TASKS_META);
        const child = await ready(s, 0);
        const result = await settledWithin(pending);
        const started = s.starts[0];
        assert.ok(started !== undefined);
        // Through CallAnswer, plainToolAnswer and the SDK: the marker came.
        assert.deepEqual(result._meta, {
          [SCRIPT_TASK_MARKER]: {
            handle: started.handle,
            started_at: started.started_at,
          },
        });
        assert.deepEqual(documentOf(result), {
          ...startDocument(started),
        });
        assert.equal(documentOf(result).state, 'running');
        // The list tool finds it.
        const listed = documentOf(await s.call(s.names.get, {}));
        assert.deepEqual(
          Array.isArray(listed.runs)
            ? listed.runs.map((run: { handle: string }) => run.handle)
            : undefined,
          [started.handle],
        );
        // It runs on, unwaited: its own end.
        child.done(1);
        assert.equal((await started.ended()).state, 'finished');
      } finally {
        await s.close();
      }
    });
  }

  it('without the flag, RunScript blocks', async () => {
    const s = await stand('full', 'modern');
    try {
      const result = await blocks(
        s,
        s.call('RunScript', { script: 'return 1' }),
        0,
      );
      const document = documentOf(result);
      assert.equal(document.state, 'finished');
      assert.equal(document.result, 7);
    } finally {
      await s.close();
    }
  });

  it('wait:false keeps the handle answer', async () => {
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
    } finally {
      await s.close();
    }
  });

  it('a start that already ended answers the blocking result', async () => {
    const s = await stand('full', 'modern');
    try {
      const pending = s.call('RunScript', { script: 'return 1' }, TASKS_META);
      await until(() => s.runner.children.length > 0);
      // The runner's process dies before it is ready: the start fails.
      s.runner.children[0]?.exit(1);
      const result = await settledWithin(pending);
      assert.equal('_meta' in result, false, JSON.stringify(result));
      const document = documentOf(result);
      assert.equal(document.state, 'failed');
      assert.equal(document.handle, s.starts[0]?.handle);
      assert.ok('ended_at' in document);
    } finally {
      await s.close();
    }
  });

  it("a script's own RunScript inside a task run blocks", async () => {
    const s = await stand('full', 'modern');
    try {
      const pending = s.call('RunScript', { script: 'top' }, TASKS_META);
      const top = await ready(s, 0);
      const answered = await settledWithin(pending);
      assert.ok(answered._meta !== undefined);
      // The script's call, as a real child's message arrives: inside the
      // task request's scope (its IPC events were set up there).
      runAsTaskRequest(() => top.call(1, 'RunScript', { script: 'sub' }));
      const sub = await ready(s, 1);
      await turns(50);
      assert.equal(
        top.sent.some((message) => message.type === 'answer'),
        false,
        'the sub-run is waited for',
      );
      sub.done(5);
      let answer: unknown;
      await until(() => {
        for (const message of top.sent) {
          if (message.type === 'answer' && message.id === 1) {
            answer = message.result;
            return true;
          }
        }
        return false;
      });
      assert.ok(typeof answer === 'object' && answer !== null);
      assert.equal('_meta' in answer, false, JSON.stringify(answer));
      assert.ok(JSON.stringify(answer).includes('finished'));
      top.done(1);
    } finally {
      await s.close();
    }
  });

  for (const tools of ['full', 'compact'] as const) {
    it(`${NAMES[tools].runs} never becomes a task`, async () => {
      const s = await stand(tools, 'modern');
      try {
        const result = await blocks(
          s,
          s.call(s.names.runs, { runs: [{ script: 'a' }] }, TASKS_META),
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

  it('the flag needs the modern era', async () => {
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
  it('never becomes a task', async () => {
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

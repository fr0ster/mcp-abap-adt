/**
 * Script runs as MCP tasks through the 2026-07-28 shim (MCP Tasks spec §3,
 * §4, §7): `server/discover` names the extension where a task tool is
 * served; a modern `RunScript` / `HandlerScriptRun` naming the extension is
 * answered as a task, its marker never leaving the shim; `tasks/get`,
 * `tasks/cancel` and `tasks/update` answer from the instance's runs, a task
 * that is not available alike; the legacy era is untouched.
 *
 * Runs in the unit suite: real instances (`TestMcpServer` with an owner of
 * script runs on fake runner children, `runHarness.ts`; a plain SDK
 * `McpServer` for the marker cases) behind the shim over the SDK's
 * in-memory transport, the client side sending raw JSON-RPC; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  CLIENT_CAPABILITIES_META,
  DISCARDED_TASK_WORDS,
  PROTOCOL_VERSION_META,
  SCRIPT_TASK_MARKER,
  TASKS_EXTENSION,
} from '@mcp-abap-adt/lib/embeddable';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { TestMcpServer } from '../../../../src/__tests__/helpers/TestMcpServer';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  settledWithin,
  turns,
  until,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import type { IAccessChecks } from '../../../../src/lib/access/accessChecks';
import { resetProcessLatchForTests } from '../../../../src/lib/activeTools';
import { noopLogger } from '../../../../src/lib/handlerLogger';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import { fullToolSet, registryOf } from '../../../../src/lib/toolSet';
import { ModernEraShim, type ShimTarget } from '../ModernEraShim';
import { errorOf, RawClient, resultOf } from './rawClient';

afterEach(() => {
  resetProcessLatchForTests();
});

const MODERN = '2026-07-28';
const NOT_FOUND = {
  code: -32602,
  message: 'Failed to retrieve task: Task not found',
};
const FIXED_CLOCK = '2026-12-15T09:00:00.000Z';

/** A modern request's `_meta`, naming the tasks extension or not (the bench self-check's). */
function meta(withTasks: boolean) {
  return {
    [PROTOCOL_VERSION_META]: MODERN,
    'io.modelcontextprotocol/clientInfo': { name: 'shim-tasks', version: '0' },
    [CLIENT_CAPABILITIES_META]: withTasks
      ? { extensions: { [TASKS_EXTENSION]: {} } }
      : {},
  };
}

const INITIALIZE = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'shim-tasks', version: '0' },
};

interface StandOptions {
  /** The script-run tools served; `none`: no owner at all. */
  readonly tools?: 'full' | 'compact' | 'none';
  /** A registry whose model view holds no task tool (an owner given). */
  readonly withoutTaskTool?: boolean;
  readonly structuredContent?: boolean;
  readonly accessChecks?: IAccessChecks;
  /** `started_at` / `ended_at` of every run fixed. */
  readonly fixedClock?: boolean;
  /** An owner another instance already uses. */
  readonly owner?: OwnerStand;
}

type OwnerStand = ReturnType<typeof ownerStand>;

function ownerStand(fixedClock = false) {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const runner = fakeRunner(events);
  const owner = new ScriptRunOwner({
    store,
    runner,
    ...(fixedClock ? { now: () => new Date(FIXED_CLOCK) } : {}),
  });
  return { events, store, runner, owner };
}

/** An instance behind the shim, its raw client started, the tasks the shim created recorded. */
async function stand(options: StandOptions = {}) {
  const tools = options.tools ?? 'full';
  const runs = options.owner ?? ownerStand(options.fixedClock === true);
  const server = new TestMcpServer({
    logger: noopLogger,
    connection: sapConnection('starting', 'EMBEDDED_SAP'),
    freshConnection: async () => sapConnection('run', 'EMBEDDED_SAP'),
    systemType: 'onprem',
    ...(options.withoutTaskTool === true
      ? {
          handlersRegistry: registryOf(
            fullToolSet,
            'stdio',
            { dataTools: false },
            [],
            undefined,
            { modelCeiling: new Set(['GetScriptRun', 'GetProgram']) },
          ),
        }
      : {}),
    ...(tools === 'none'
      ? {}
      : { scriptRuns: { owner: runs.owner, tools, scope: 'all' as const } }),
    ...(options.structuredContent === true ? { structuredContent: true } : {}),
    ...(options.accessChecks !== undefined
      ? { accessChecks: options.accessChecks }
      : {}),
  });
  const created: string[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await server.connect(
    new ModernEraShim(serverSide, {
      era: 'first-request',
      target: server,
      onTaskCreated: (taskId) => created.push(taskId),
    }),
  );
  return {
    ...runs,
    server,
    client,
    created,
    names:
      tools === 'compact'
        ? {
            run: 'HandlerScriptRun',
            get: 'HandlerScriptGet',
            stop: 'HandlerScriptStop',
          }
        : { run: 'RunScript', get: 'GetScriptRun', stop: 'StopScript' },
    close: async () => {
      runs.owner.killAll();
      await server.close();
    },
  };
}

type Stand = Awaited<ReturnType<typeof stand>>;

/** The child at `index`, readied, its program sent. */
async function ready(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** A modern `tools/call` of the run tool. */
function runCall(
  s: Stand,
  withTasks: boolean,
  args: Record<string, unknown> = { script: 'return 1' },
) {
  return s.client.request('tools/call', {
    name: s.names.run,
    arguments: args,
    _meta: meta(withTasks),
  });
}

/** A run started as a task: its task answer, its id and its child. */
async function startTask(s: Stand) {
  const index = s.runner.children.length;
  const pending = runCall(s, true);
  const child = await ready(s, index);
  const answer = resultOf(await settledWithin(pending));
  const taskId = answer.taskId;
  assert.equal(typeof taskId, 'string', JSON.stringify(answer));
  return { answer, taskId: String(taskId), child };
}

/** A modern `tasks/*` of `taskId`. */
function taskRequest(s: Stand, method: string, taskId: unknown) {
  return s.client.request(method, { taskId, _meta: meta(true) });
}

/** A modern `tools/call`'s result, blocking until `child` (at `index`) answers `value`. */
async function blockingRun(s: Stand, value: unknown, log: string[]) {
  const index = s.runner.children.length;
  const pending = runCall(s, false);
  const child = await ready(s, index);
  child.done(value, log);
  return resultOf(await pending);
}

/** The JSON document of a tool result's one text. */
function documentOf(result: Record<string, unknown>): Record<string, unknown> {
  const content = result.content;
  assert.ok(Array.isArray(content), JSON.stringify(result));
  const text: unknown = content[0]?.text;
  assert.equal(typeof text, 'string');
  return JSON.parse(String(text));
}

/** No message the client received carries the marker. */
function markerNowhere(s: { client: RawClient }): void {
  for (const message of s.client.received) {
    assert.ok(
      !JSON.stringify(message).includes(SCRIPT_TASK_MARKER),
      JSON.stringify(message),
    );
  }
}

/** The state of the run `taskId`, as the owner answers it. */
async function runOf(s: Stand, taskId: string) {
  const key = s.server.sessionKey;
  assert.ok(key !== undefined);
  return s.store.get(key, taskId);
}

describe('server/discover and the tasks extension', () => {
  it('discover advertises the extension only where a task tool is served', async () => {
    const served = await stand();
    try {
      const answer = resultOf(
        await served.client.request('server/discover', { _meta: meta(true) }),
      );
      assert.ok(typeof answer.capabilities === 'object');
      assert.deepEqual(Reflect.get(Object(answer.capabilities), 'extensions'), {
        [TASKS_EXTENSION]: {},
      });
    } finally {
      await served.close();
    }
    for (const [options, tool, args] of [
      [{ tools: 'none' }, 'GetProgram', { program_name: 'ZSHIM' }],
      [{ withoutTaskTool: true }, 'GetScriptRun', {}],
    ] as const) {
      const s = await stand(options);
      try {
        const answer = resultOf(
          await s.client.request('server/discover', { _meta: meta(true) }),
        );
        assert.deepEqual(
          Reflect.get(Object(answer.capabilities), 'extensions'),
          {},
        );
        assert.equal(s.server.servesScriptTasks(), false);
        // Another tool still answers, stamped.
        const call = resultOf(
          await s.client.request('tools/call', {
            name: tool,
            arguments: args,
            _meta: meta(true),
          }),
        );
        assert.equal(call.resultType, 'complete');
        assert.deepEqual(
          errorOf(await taskRequest(s, 'tasks/get', 'T-anything')),
          NOT_FOUND,
        );
      } finally {
        await s.close();
      }
    }
  });
});

describe('a run as a task', () => {
  it('a legacy RunScript naming the extension blocks', async () => {
    const results: string[] = [];
    for (const withTasks of [true, false]) {
      const s = await stand({ fixedClock: true });
      try {
        await s.client.request('initialize', INITIALIZE);
        await s.client.notify('notifications/initialized');
        const pending = s.client.request('tools/call', {
          name: 'RunScript',
          arguments: { script: 'return 1' },
          ...(withTasks ? { _meta: meta(true) } : {}),
        });
        const child = await ready(s, 0);
        await turns(50);
        assert.equal(s.created.length, 0);
        child.done(9);
        const message = await pending;
        const handle = documentOf(resultOf(message)).handle;
        assert.equal(typeof handle, 'string');
        // The handle is the store's own each run: compared as a placeholder.
        results.push(JSON.stringify(message).split(String(handle)).join('H'));
      } finally {
        await s.close();
      }
    }
    assert.equal(results[0], results[1]);
    assert.ok(results[0]?.includes('finished'));
  });

  for (const tools of ['full', 'compact'] as const) {
    it(`tools/call → task (${tools})`, async () => {
      const s = await stand({ tools });
      try {
        const { answer, taskId, child } = await startTask(s);
        const run = await runOf(s, taskId);
        assert.ok(run !== undefined, 'the task id is the run handle');
        assert.deepEqual(answer, {
          resultType: 'task',
          taskId,
          status: 'working',
          createdAt: run.started_at,
          lastUpdatedAt: run.started_at,
          ttlMs: null,
          pollIntervalMs: 10000,
        });
        assert.deepEqual(s.created, [taskId]);
        child.done(1);
        await until(() => s.store.finished.length === 1);
        await taskRequest(s, 'tasks/get', taskId);
        markerNowhere(s);
      } finally {
        await s.close();
      }
    });
  }

  describe('tasks/get per state', () => {
    for (const structuredContent of [false, true]) {
      it(`working, then completed with the blocking call's result (structured content ${structuredContent})`, async () => {
        const s = await stand({ structuredContent, fixedClock: true });
        try {
          const { taskId, child } = await startTask(s);
          const working = resultOf(await taskRequest(s, 'tasks/get', taskId));
          assert.equal(working.status, 'working');
          assert.equal(working.resultType, 'complete');
          assert.equal(working.taskId, taskId);
          assert.equal(working.lastUpdatedAt, working.createdAt);
          assert.equal(working.ttlMs, null);
          assert.equal(working.pollIntervalMs, 10000);
          assert.equal('result' in working, false);
          child.done({ answer: 42 }, ['a line']);
          await until(() => s.store.finished.length === 1);
          const completed = resultOf(await taskRequest(s, 'tasks/get', taskId));
          assert.equal(completed.status, 'completed');
          assert.equal(completed.resultType, 'complete');
          // The same script run, waited for: its result, the handle aside.
          const blocking = await blockingRun(s, { answer: 42 }, ['a line']);
          const blockingHandle = String(documentOf(blocking).handle);
          const same = (value: unknown, handle: string) =>
            JSON.parse(JSON.stringify(value).split(handle).join('H'));
          assert.deepEqual(
            same(completed.result, taskId),
            same(blocking, blockingHandle),
          );
          markerNowhere(s);
        } finally {
          await s.close();
        }
      });
    }

    it('a failed script: completed, with its run document', async () => {
      const s = await stand();
      try {
        const { taskId, child } = await startTask(s);
        child.failed('boom');
        await until(() => s.store.finished.length === 1);
        const completed = resultOf(await taskRequest(s, 'tasks/get', taskId));
        assert.equal(completed.status, 'completed');
        const result = completed.result;
        assert.ok(typeof result === 'object' && result !== null);
        const document = documentOf({ ...result });
        assert.equal(document.state, 'failed');
        assert.equal(document.handle, taskId);
      } finally {
        await s.close();
      }
    });

    it('after tasks/cancel: cancelled', async () => {
      const s = await stand();
      try {
        const { taskId } = await startTask(s);
        resultOf(await taskRequest(s, 'tasks/cancel', taskId));
        const cancelled = resultOf(await taskRequest(s, 'tasks/get', taskId));
        assert.equal(cancelled.status, 'cancelled');
        assert.equal('result' in cancelled, false);
      } finally {
        await s.close();
      }
    });
  });

  it('tasks/cancel: a running task is stopped; an ended one is acked and kept', async () => {
    const s = await stand();
    try {
      const running = await startTask(s);
      assert.deepEqual(
        resultOf(await taskRequest(s, 'tasks/cancel', running.taskId)),
        { resultType: 'complete' },
      );
      const stopped = await runOf(s, running.taskId);
      assert.equal(stopped?.state, 'stopped');
      assert.equal(stopped?.stopped_by, 'stop');
      assert.deepEqual(running.child.kills, ['SIGKILL']);

      const ended = await startTask(s);
      ended.child.done(5);
      await until(() => s.store.finished.length === 2);
      assert.deepEqual(
        resultOf(await taskRequest(s, 'tasks/cancel', ended.taskId)),
        { resultType: 'complete' },
      );
      const kept = resultOf(
        await s.client.request('tools/call', {
          name: 'GetScriptRun',
          arguments: { handle: ended.taskId },
          _meta: meta(true),
        }),
      );
      assert.equal(documentOf(kept).state, 'finished');
    } finally {
      await s.close();
    }
  });

  it("tasks/update acks the caller's task", async () => {
    const s = await stand();
    try {
      const { taskId, child } = await startTask(s);
      assert.deepEqual(resultOf(await taskRequest(s, 'tasks/update', taskId)), {
        resultType: 'complete',
      });
      assert.deepEqual(child.kills, []);
      child.done(1);
    } finally {
      await s.close();
    }
  });

  it('a task whose ended run StopScript discarded: cancelled with the discard named, no result; another session gets not found', async () => {
    const shared = ownerStand();
    const s = await stand({ owner: shared });
    const other = await stand({ owner: shared });
    try {
      const ended = await startTask(s);
      ended.child.done(1);
      await until(() => s.store.finished.length === 1);
      const stopped = resultOf(
        await s.client.request('tools/call', {
          name: 'StopScript',
          arguments: { handle: ended.taskId },
          _meta: meta(true),
        }),
      );
      assert.deepEqual(documentOf(stopped), {
        handle: ended.taskId,
        state: 'discarded',
      });
      const got = resultOf(await taskRequest(s, 'tasks/get', ended.taskId));
      assert.equal(got.status, 'cancelled');
      assert.equal(got.statusMessage, DISCARDED_TASK_WORDS);
      assert.equal('result' in got, false);
      assert.equal(got.taskId, ended.taskId);
      // Cancel and update ack it, as for any ended task.
      for (const method of ['tasks/cancel', 'tasks/update']) {
        assert.deepEqual(resultOf(await taskRequest(s, method, ended.taskId)), {
          resultType: 'complete',
        });
      }
      // Another session: not found, as an unknown task.
      for (const method of ['tasks/get', 'tasks/cancel', 'tasks/update']) {
        assert.equal(
          JSON.stringify(
            errorOf(await taskRequest(other, method, ended.taskId)),
          ),
          JSON.stringify(NOT_FOUND),
        );
      }
    } finally {
      await other.close();
      await s.close();
    }
  });

  it('not found, alike: unknown, another session’s, no or a non-string taskId', async () => {
    const shared = ownerStand();
    const s = await stand({ owner: shared });
    const other = await stand({ owner: shared });
    try {
      const mine = await startTask(s);
      const errors: unknown[] = [];
      for (const method of ['tasks/get', 'tasks/cancel', 'tasks/update']) {
        errors.push(errorOf(await taskRequest(s, method, 'T-unknown')));
        errors.push(errorOf(await taskRequest(other, method, mine.taskId)));
        errors.push(errorOf(await taskRequest(s, method, 42)));
        errors.push(
          errorOf(await s.client.request(method, { _meta: meta(true) })),
        );
      }
      for (const error of errors) {
        assert.equal(JSON.stringify(error), JSON.stringify(NOT_FOUND));
      }
      // Another session's ask touched nothing.
      assert.deepEqual(mine.child.kills, []);
      mine.child.done(1);
    } finally {
      await other.close();
      await s.close();
    }
  });

  it('tasks/* on a legacy connection are passed to the SDK (-32601)', async () => {
    const s = await stand();
    try {
      await s.client.request('initialize', INITIALIZE);
      for (const method of ['tasks/get', 'tasks/cancel', 'tasks/update']) {
        const answer = await s.client.request(method, { taskId: 'T-x' });
        assert.equal(errorOf(answer).code, -32601);
      }
    } finally {
      await s.close();
    }
  });

  it('notifications/cancelled for the answered call is ignored', async () => {
    const s = await stand();
    try {
      const pending = runCall(s, true);
      const child = await ready(s, 0);
      const answered = await settledWithin(pending);
      assert.ok('id' in answered);
      await s.client.notify('notifications/cancelled', {
        requestId: answered.id,
      });
      await turns(50);
      assert.deepEqual(child.kills, []);
      const taskId = String(resultOf(answered).taskId);
      const view = resultOf(await taskRequest(s, 'tasks/get', taskId));
      assert.equal(view.status, 'working');
      child.done(1);
    } finally {
      await s.close();
    }
  });

  it('access follows the starting tool (§7.5): tasks/get and tasks/cancel ask no verdict of GetScriptRun or StopScript', async () => {
    // A strategy that refuses the two tools whenever it is asked of them,
    // and records every tool it is asked of.
    const asked: string[] = [];
    const accessChecks: IAccessChecks = {
      check: async (call) => {
        asked.push(call.tool);
        return call.tool === 'GetScriptRun' || call.tool === 'StopScript'
          ? {
              allowed: false,
              code: 'package_not_allowed',
              argument: 'handle',
              value: 'refused',
            }
          : { allowed: true };
      },
    };
    const s = await stand({ accessChecks });
    try {
      const { taskId } = await startTask(s);
      const before = [...asked];
      assert.equal(
        resultOf(await taskRequest(s, 'tasks/get', taskId)).status,
        'working',
      );
      assert.deepEqual(resultOf(await taskRequest(s, 'tasks/cancel', taskId)), {
        resultType: 'complete',
      });
      assert.equal((await runOf(s, taskId))?.state, 'stopped');
      assert.equal(
        resultOf(await taskRequest(s, 'tasks/get', taskId)).status,
        'cancelled',
      );
      // The starting call's admission covers them: no verdict asked.
      assert.deepEqual(asked, before);
    } finally {
      await s.close();
    }
  });

  it("stdin's close stops the task's run: the shutdown's owner.killAll(), host_shutdown", async () => {
    const s = await stand();
    try {
      const { taskId, child } = await startTask(s);
      // What the stdio shutdown runs in the tick of stdin's close
      // (`installShutdown`, its script runs' step): the owner's killAll.
      s.owner.killAll();
      await until(() => s.store.finished.length === 1);
      assert.ok(child.kills.includes('SIGKILL'));
      const run = await runOf(s, taskId);
      assert.equal(run?.stopped_by, 'host_shutdown');
      assert.equal(
        resultOf(await taskRequest(s, 'tasks/get', taskId)).status,
        'cancelled',
      );
    } finally {
      await s.close();
    }
  });
});

/**
 * A plain SDK server whose tools answer the marker themselves — `RunScript`
 * and `Echo` — behind the shim: the marker is stripped wherever no task is
 * answered.
 */
async function markingStand() {
  const server = new McpServer({ name: 'marking', version: '1.0.0' });
  const marked = async () => ({
    content: [{ type: 'text' as const, text: 'marked' }],
    _meta: {
      [SCRIPT_TASK_MARKER]: { handle: 'H-marked', started_at: FIXED_CLOCK },
      other: 'kept',
    },
  });
  server.registerTool('RunScript', { description: 'marks' }, marked);
  server.registerTool('Echo', { description: 'marks' }, marked);
  const target: ShimTarget = {
    discovery: () => ({
      serverInfo: { name: 'marking', version: '1.0.0' },
      instructions: undefined,
      capabilities: {},
    }),
    setRequestEra: () => {},
    scriptRunTasks: () => undefined,
    servesScriptTasks: () => true,
  };
  const created: string[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new RawClient(clientSide);
  await client.start();
  await server.connect(
    new ModernEraShim(serverSide, {
      era: 'first-request',
      target,
      onTaskCreated: (taskId) => created.push(taskId),
    }),
  );
  return { client, created, close: () => server.close() };
}

describe('the marker never leaves the shim', () => {
  it('a modern call without the extension, and another tool with it: stamped, unmarked', async () => {
    const s = await markingStand();
    try {
      for (const [name, withTasks] of [
        ['RunScript', false],
        ['Echo', true],
      ] as const) {
        const result = resultOf(
          await s.client.request('tools/call', {
            name,
            arguments: {},
            _meta: meta(withTasks),
          }),
        );
        assert.equal(result.resultType, 'complete');
        assert.deepEqual(result._meta, { other: 'kept' });
      }
      assert.deepEqual(s.created, []);
      markerNowhere(s);
    } finally {
      await s.close();
    }
  });

  it('a legacy call naming the extension: unmarked', async () => {
    const s = await markingStand();
    try {
      await s.client.request('initialize', INITIALIZE);
      const result = resultOf(
        await s.client.request('tools/call', {
          name: 'RunScript',
          arguments: {},
          _meta: meta(true),
        }),
      );
      assert.equal('resultType' in result, false);
      assert.deepEqual(result._meta, { other: 'kept' });
      markerNowhere(s);
    } finally {
      await s.close();
    }
  });

  it('a modern RunScript naming the extension answers its marker as a task', async () => {
    const s = await markingStand();
    try {
      const result = resultOf(
        await s.client.request('tools/call', {
          name: 'RunScript',
          arguments: {},
          _meta: meta(true),
        }),
      );
      assert.equal(result.resultType, 'task');
      assert.equal(result.taskId, 'H-marked');
      assert.deepEqual(s.created, ['H-marked']);
      markerNowhere(s);
    } finally {
      await s.close();
    }
  });
});

/** A transport the case drives: what the shim writes, recorded. */
function drivenTransport() {
  const written: JSONRPCMessage[] = [];
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (message) => {
      written.push(message);
    },
  };
  return { transport, written };
}

describe('notifications/cancelled drops the request it names', () => {
  it('a later answer to that id goes unstamped and is never a task', async () => {
    const { transport, written } = drivenTransport();
    const shim = new ModernEraShim(transport, {
      era: 'first-request',
      target: {
        discovery: () => ({
          serverInfo: { name: 'driven', version: '1.0.0' },
          instructions: undefined,
          capabilities: {},
        }),
        setRequestEra: () => {},
        scriptRunTasks: () => undefined,
        servesScriptTasks: () => true,
      },
    });
    const passed: JSONRPCMessage[] = [];
    shim.onmessage = (message) => passed.push(message);
    const receive = transport.onmessage;
    assert.ok(receive !== undefined);
    const call = (id: number) =>
      receive({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'RunScript', arguments: {}, _meta: meta(true) },
      });
    const marked = {
      content: [],
      _meta: {
        [SCRIPT_TASK_MARKER]: { handle: 'H-1', started_at: FIXED_CLOCK },
      },
    };
    call(1);
    call(2);
    receive({
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 1 },
    });
    // The notification itself reaches the SDK.
    assert.equal(passed.length, 3);
    await shim.send({ jsonrpc: '2.0', id: 1, result: marked });
    await shim.send({ jsonrpc: '2.0', id: 2, result: { content: [] } });
    assert.deepEqual(written, [
      { jsonrpc: '2.0', id: 1, result: { content: [] } },
      {
        jsonrpc: '2.0',
        id: 2,
        result: { resultType: 'complete', content: [] },
      },
    ]);
  });
});

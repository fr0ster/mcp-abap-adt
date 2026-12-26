/**
 * A script runs scripts on a server instance (spec "A script runs
 * scripts"), from the MCP client down: a run the model starts reaches the
 * script-run tools only where its own view — the script view — keeps them,
 * whatever the model's view or a set's model ceiling (tiny) holds; its
 * sub-run sees that same script view; and a client's cancellation of a
 * waiting `RunScript` / `HandlerScript` `run` stops its run and so its tree.
 * The cancellation cases cover the shared server's handling of the SDK's
 * request signal over the in-memory transport — no stdio transport
 * runs here.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, injected recording connections, the runner's children fakes
 * speaking its wire (`runHarness.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import {
  type DeniedActions,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import type { ToolAccessOptions } from '../../../lib/access/toolAccess';
import {
  activeTools,
  latch,
  resetProcessLatchForTests,
} from '../../../lib/activeTools';
import { scriptNestingDepthWords } from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { closeInstance } from '../../../lib/instanceClose';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import type { ScriptRunAnswer } from '../../../lib/scriptRuns/contract';
import { scriptExcludedWords } from '../../../lib/scriptRuns/exclusions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { IScriptTools } from '../../../lib/scriptRuns/scriptTools';
import type { ScriptRunStartInput } from '../../../lib/scriptRuns/start';
import { logOffAtOnce } from '../../../lib/shutdownSequence';
import {
  compactToolSetOf,
  fullToolSet,
  type ToolSet,
} from '../../../lib/toolSet';
import { registryOf, tinyToolSet } from '../../helpers/tinySets';
import {
  deferred,
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  turns,
  until,
} from './runHarness';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

class NestingServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    owner: ScriptRunOwner,
    transportCloseEndsSession: boolean,
    strategy?: IScriptTools,
  ) {
    super({
      name: 'script-runs-nesting',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: owner,
      transportCloseEndsSession,
      ...(strategy !== undefined ? { scriptRunStrategy: strategy } : {}),
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }
}

interface Options {
  readonly denied?: readonly string[];
  readonly access?: ToolAccessOptions;
  readonly scriptNestingDepth?: number;
  /** `false`: the host connects a transport per request (Streamable HTTP). */
  readonly transportCloseEndsSession?: boolean;
  /** The strategy a script's calls meet; absent, none. */
  readonly strategy?: IScriptTools;
}

/** An instance of `set` with an owner on fake children, and a client on it. */
async function stand(set: ToolSet, options: Options = {}) {
  const events: string[] = [];
  const runner = fakeRunner(events);
  const store = new RecordingStore(events);
  const owner = new ScriptRunOwner({
    store,
    runner,
    ...(options.scriptNestingDepth !== undefined
      ? { scriptNestingDepth: options.scriptNestingDepth }
      : {}),
  });
  const starting = sapConnection('starting', 'EMBEDDED_SAP', events);
  registerFreshConnectionFactory(starting, async () =>
    sapConnection('run', 'EMBEDDED_SAP', events),
  );
  const denied: DeniedActions = (options.denied ?? []).map((entry) =>
    parseDeniedEntry(entry, 'test'),
  );
  const server = new NestingServer(
    starting,
    registryOf(
      set,
      'stdio',
      { dataTools: false },
      denied,
      undefined,
      options.access,
    ),
    owner,
    options.transportCloseEndsSession !== false,
    options.strategy,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'nesting', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  // Every run the owner starts, as it ends: read from the run itself.
  const ends: Promise<ScriptRunAnswer>[] = [];
  const start = owner.start.bind(owner);
  mock.method(owner, 'start', async (input: ScriptRunStartInput) => {
    const answer = await start(input);
    if ('ended' in answer) ends.push(answer.ended());
    return answer;
  });
  return { events, runner, owner, client, server, store, ends };
}

type Stand = Awaited<ReturnType<typeof stand>>;

/** The child at `index`, readied, its program sent. */
async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** The text `child` got as the answer to its call `id`, and whether it is an error. */
async function answerTo(
  child: FakeChild,
  id: number,
): Promise<{ isError: boolean; text: string }> {
  let found: { isError: boolean; text: string } | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = {
          isError: message.result.isError === true,
          text: message.result.content[0]?.text ?? '',
        };
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

const listed = async (s: Stand) =>
  (await s.client.listTools()).tools.map((tool) => tool.name).sort();

describe('tiny: the model starts a run, the run starts scripts by its own view', () => {
  it('the script view holds the run tools: a sub-run starts, and a third level is refused at depth 1', async () => {
    const s = await stand(tinyToolSet, { scriptNestingDepth: 1 });
    try {
      // The model's tools are the ceiling's: the script runs alone here.
      assert.deepEqual(await listed(s), [
        'GetScriptRun',
        'RunScript',
        'RunScripts',
        'StopScript',
      ]);
      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'top' },
      });
      const top = await running(s, 0);
      // Several runs in one call are the model's: excluded from a script.
      top.call(1, 'RunScripts', { runs: [{ script: 'sub' }] });
      assert.equal(
        (await answerTo(top, 1)).text,
        scriptExcludedWords('RunScripts'),
      );
      top.call(2, 'RunScript', { script: 'sub' });
      const sub = await running(s, 1);
      // The sub-run reaches the core set, as its parent does — never the
      // model's ceiling.
      sub.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      assert.equal((await answerTo(sub, 1)).isError, false);
      sub.call(2, 'RunScript', { script: 'deeper' });
      const refused = await answerTo(sub, 2);
      assert.equal(refused.isError, true);
      assert.deepEqual(JSON.parse(refused.text), {
        error: 'script_nesting_depth',
        message: scriptNestingDepthWords(1),
      });
      assert.equal(s.runner.children.length, 2);
      sub.done('inner');
      const answered = await answerTo(top, 2);
      assert.equal(answered.isError, false);
      assert.equal(JSON.parse(answered.text).result, 'inner');
      top.done('outer');
      const answer = await call;
      assert.notEqual(answer.isError, true);
      assert.match(JSON.stringify(answer.content), /outer/);
    } finally {
      await s.client.close();
    }
  });

  it('the script view denies the run tools: the model still starts a run, and that run is refused a nested start', async () => {
    const s = await stand(tinyToolSet, { denied: ['RunScript'] });
    try {
      // No list reaches a ceiling tool: the model keeps both.
      const names = await listed(s);
      assert.ok(names.includes('RunScript'));
      assert.ok(names.includes('RunScripts'));
      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'top' },
      });
      const top = await running(s, 0);
      // The deny is the script view's: neither tool is in the run's map.
      for (const [id, tool, args] of [
        [1, 'RunScript', { script: 'sub' }],
        [2, 'RunScripts', { runs: [{ script: 'sub' }] }],
      ] as const) {
        top.call(id, tool, args);
        const refused = await answerTo(top, id);
        assert.equal(refused.isError, true, tool);
        assert.ok(
          refused.text.includes(`Tool ${tool} not found`),
          refused.text,
        );
      }
      await turns();
      assert.equal(s.runner.children.length, 1);
      // What the script view keeps is still the run's.
      top.call(3, 'GetClass', { class_name: 'ZCL_ONE' });
      assert.equal((await answerTo(top, 3)).isError, false);
      top.done('alone');
      assert.notEqual((await call).isError, true);
    } finally {
      await s.client.close();
    }
  });
});

describe('a sub-run sees its parent’s script view, never the model’s', () => {
  it('a tool the model may call and scripts may not is refused in the run and in its sub-run', async () => {
    // The ceiling names GetClass for the model; the deny closes it for
    // scripts (no list reaches a ceiling tool).
    const s = await stand(fullToolSet, {
      denied: ['GetClass'],
      access: { modelCeiling: new Set(['RunScript', 'GetClass']) },
    });
    try {
      assert.deepEqual(await listed(s), [
        'GetClass',
        'RunScript',
        'RunScripts',
      ]);
      const direct = await s.client.callTool({
        name: 'GetClass',
        arguments: { class_name: 'ZCL_ONE' },
      });
      assert.notEqual(direct.isError, true);
      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'top' },
      });
      const top = await running(s, 0);
      top.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const inRun = await answerTo(top, 1);
      assert.ok(inRun.text.includes('Tool GetClass not found'), inRun.text);
      top.call(2, 'RunScript', { script: 'sub' });
      const sub = await running(s, 1);
      sub.call(1, 'GetClass', { class_name: 'ZCL_ONE' });
      const inSub = await answerTo(sub, 1);
      assert.equal(inSub.isError, true);
      assert.ok(inSub.text.includes('Tool GetClass not found'), inSub.text);
      // What the script view holds, the sub-run reaches: a tool outside the
      // model's ceiling.
      sub.call(2, 'GetInterface', { interface_name: 'ZIF_ONE' });
      assert.equal((await answerTo(sub, 2)).isError, false);
      sub.done();
      await answerTo(top, 2);
      top.done();
      await call;
    } finally {
      await s.client.close();
    }
  });
});

for (const [kind, set, tool] of [
  ['core', fullToolSet, 'RunScript'],
  ['compact', compactSet, 'HandlerScript'],
] as const) {
  describe(`${tool} in wait mode: the client's cancellation`, () => {
    /**
     * The arguments of one run of `script`: `RunScript`'s own, or compact's
     * `HandlerScript` `run` with a list of one (`wait` beside it).
     */
    function one(script: string, wait?: boolean): Record<string, unknown> {
      const waits = wait === undefined ? {} : { wait };
      return kind === 'core'
        ? { script, ...waits }
        : { action: 'run', runs: [{ script }], ...waits };
    }

    /**
     * The states of the session's runs as the model lists them: a waiting
     * compact run is the call's alone (no handle, no session record).
     */
    async function listedStates(s: Stand): Promise<string[]> {
      const read = await s.client.callTool({
        name: kind === 'core' ? 'GetScriptRun' : tool,
        arguments: kind === 'core' ? {} : { action: 'list' },
      });
      const runs = JSON.parse(
        (read.content as Array<{ text: string }>)[0]?.text ?? '{}',
      ).runs as Array<{ state: string }>;
      return runs.map((run) => run.state);
    }

    /** A waiting call of `tool`, cancelled by the client's own signal. */
    function waitingCall(s: Stand, args: Record<string, unknown>) {
      const controller = new AbortController();
      const done = s.client
        .callTool({ name: tool, arguments: args }, undefined, {
          signal: controller.signal,
        })
        .then(
          (answer) => ({ answer }),
          (error: unknown) => ({ error }),
        );
      return { cancel: () => controller.abort(), done };
    }

    it(`the shared server, over an in-memory transport: a cancelled ${tool} stops its run and the tree below it, and the instance serves the next call`, async () => {
      const s = await stand(set, { scriptNestingDepth: 2 });
      const before = activeTools().length;
      try {
        // The client's first request after `initialize` is not id 0.
        await s.client.listTools();
        const call = waitingCall(s, one('top'));
        const top = await running(s, 0);
        top.call(1, tool, one('one'));
        const first = await running(s, 1);
        first.call(1, tool, one('two'));
        const two = await running(s, 2);
        call.cancel();
        await until(() =>
          [top, first, two].every((child) => child.kills.length > 0),
        );
        await until(() => s.owner.heldRuns() === 0);
        await until(() => activeTools().length === before);
        assert.equal(s.owner.liveChildren(), 0);
        // Each run's own connection logged off.
        assert.equal(
          s.events.filter((event) => event === 'logoff run').length,
          3,
          `${kind}: ${s.events.join(', ')}`,
        );
        assert.ok('error' in (await call.done));
        // Core's stopped run is the session's: read by the model as
        // stopped. Compact's waiting run was the call's alone.
        assert.deepEqual(
          await listedStates(s),
          kind === 'core' ? ['stopped'] : [],
        );
        // The next call is served.
        const next = s.client.callTool({
          name: tool,
          arguments: one('return 3'),
        });
        const child = await running(s, 3);
        child.done(3);
        const answer = await next;
        assert.notEqual(answer.isError, true);
        assert.match(JSON.stringify(answer.content), /finished/);
      } finally {
        await s.client.close();
      }
    });

    it(`a ${tool} cancelled while its runner is not ready yet: stopped at once, and no program is ever sent`, async () => {
      const s = await stand(set);
      try {
        await s.client.listTools();
        const call = waitingCall(s, one('top'));
        // Forked, not yet ready: the start is pending.
        await until(() => s.runner.children.length === 1);
        const top = s.runner.children[0];
        assert.ok(top !== undefined);
        call.cancel();
        // Stopped by the cancellation alone, before any `ready`.
        await until(() => top.kills.length > 0);
        await until(() => s.owner.heldRuns() === 0);
        assert.equal(
          top.sent.some((message) => message.type === 'start'),
          false,
        );
        assert.ok('error' in (await call.done));
        assert.deepEqual(
          await listedStates(s),
          kind === 'core' ? ['stopped'] : [],
        );
      } finally {
        await s.client.close();
      }
    });

    it(`a ${tool} with wait: false cancelled while its start is still resolving: the start's signal is not aborted, and the run goes on`, async () => {
      const gate = deferred();
      let resolving: AbortSignal | undefined;
      // The start asks the strategy for the embedder's tools with the
      // call's signal; the answer is held.
      const strategy: IScriptTools = {
        admit: () => ({ allowed: true }),
        embedderTools: {
          list: async (_caller, { signal }) => {
            resolving = signal;
            await gate.promise;
            return { tools: [], call: () => ({ content: [] }) };
          },
        },
      };
      const s = await stand(set, { strategy });
      try {
        await s.client.listTools();
        const call = waitingCall(s, one('top', false));
        await until(() => resolving !== undefined);
        call.cancel();
        await turns();
        assert.equal(resolving?.aborted, false);
        gate.resolve();
        // The start went on: the run is forked, readied and runs.
        const top = await running(s, 0);
        await turns();
        assert.deepEqual(top.kills, []);
        top.done('ended');
        await until(() => s.owner.heldRuns() === 0);
        assert.equal(top.exitCode, 0);
        await call.done;
      } finally {
        await s.client.close();
      }
    });

    it(`a run started with wait: false goes on whatever becomes of the call`, async () => {
      const s = await stand(set);
      try {
        await s.client.listTools();
        const call = waitingCall(s, one('top', false));
        const top = await running(s, 0);
        const started = await call.done;
        assert.ok('answer' in started);
        // The call answered: a late abort of its signal stops nothing.
        call.cancel();
        await turns();
        assert.deepEqual(top.kills, []);
        top.done('ended');
        await until(() => s.owner.heldRuns() === 0);
        assert.equal(top.exitCode, 0);
      } finally {
        await s.client.close();
      }
    });

    it(`an instance with transportCloseEndsSession false (Streamable HTTP): an aborted SDK signal stops no run of ${tool}`, async () => {
      const s = await stand(set, { transportCloseEndsSession: false });
      try {
        await s.client.listTools();
        const call = waitingCall(s, one('top'));
        const top = await running(s, 0);
        call.cancel();
        await turns();
        assert.deepEqual(top.kills, [], `${kind}: the run was not stopped`);
        top.done('ended');
        await until(() => s.owner.heldRuns() === 0);
        assert.equal(top.exitCode, 0);
        await call.done;
      } finally {
        await s.client.close();
      }
    });
  });
}

describe('a waiting RunScript whose run is already running when its session or the host ends', () => {
  /** A waiting call whose run is held and running. */
  async function held(s: Stand) {
    const done = s.client
      .callTool({ name: 'RunScript', arguments: { script: 'top' } })
      .then(
        (answer) => ({ answer }),
        (error: unknown) => ({ error }),
      );
    const top = await running(s, 0);
    return { top, done };
  }

  /** The one run's end. */
  async function endOf(s: Stand): Promise<ScriptRunAnswer> {
    await until(() => s.ends.length === 1);
    const end = s.ends[0];
    assert.ok(end !== undefined);
    return end;
  }

  it('the session closes (closeInstance): the run is recorded session_closed, not stopped by its call’s own abort', async () => {
    const s = await stand(fullToolSet);
    try {
      const { top, done } = await held(s);
      // The instance's close itself, as a host calls it for a session's
      // end: its script runs are cut before its calls are interrupted, so
      // the run is stopped by the session's end and not by the abort of
      // its waiting call.
      const closed = closeInstance(s.server);
      const answer = await endOf(s);
      assert.equal(answer.state, 'stopped');
      assert.equal(answer.stopped_by, 'session_closed');
      assert.ok(top.kills.includes('SIGKILL'));
      await closed;
      await done;
    } finally {
      await s.client.close();
    }
  });

  it('the host shuts down (logOffAtOnce): the run is recorded host_shutdown, not stopped by its call’s own abort', async () => {
    const s = await stand(fullToolSet);
    try {
      const { top, done } = await held(s);
      // The shutdown's first tick: the latch, then the logoffs at once —
      // the script runs are killed before every live call is interrupted.
      latch();
      const logoffs = logOffAtOnce(s.owner);
      const answer = await endOf(s);
      assert.equal(answer.state, 'stopped');
      assert.equal(answer.stopped_by, 'host_shutdown');
      assert.ok(top.kills.includes('SIGKILL'));
      await logoffs;
      await done;
    } finally {
      await s.client.close();
    }
  });
});

describe('a waiting RunScript whose reservation is pending when its session or the host ends', () => {
  /** A waiting call whose reservation the store has not answered yet. */
  async function reserving(s: Stand) {
    const reservation = deferred();
    s.store.reserveGate = reservation.promise;
    const done = s.client
      .callTool({ name: 'RunScript', arguments: { script: 'top' } })
      .then(
        (answer) => ({ answer }),
        (error: unknown) => ({ error }),
      );
    await until(() => s.events.includes('reserve'));
    return { reservation, done };
  }

  /** The one run's end, once the reservation was answered. */
  async function endOf(s: Stand): Promise<ScriptRunAnswer> {
    await until(() => s.ends.length === 1);
    const end = s.ends[0];
    assert.ok(end !== undefined);
    return end;
  }

  it('the session closes: the run is stopped session_closed, not by its call’s own abort', async () => {
    const s = await stand(fullToolSet);
    const { reservation, done } = await reserving(s);
    // The client closes its transport: the session ends, and the waiting
    // call's signal is aborted with it.
    await s.client.close();
    await turns();
    reservation.resolve();
    const answer = await endOf(s);
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.stopped_by, 'session_closed');
    assert.equal(s.events.includes('fork'), false);
    await done;
  });

  it('the host shuts down: the run is stopped host_shutdown, not by its call’s own abort', async () => {
    const s = await stand(fullToolSet);
    try {
      const { reservation, done } = await reserving(s);
      // The shutdown's first tick: the latch, then the logoffs at once,
      // which interrupt every live call.
      latch();
      const logoffs = logOffAtOnce(s.owner);
      await turns();
      reservation.resolve();
      const answer = await endOf(s);
      assert.equal(answer.state, 'stopped');
      assert.equal(answer.stopped_by, 'host_shutdown');
      assert.equal(s.events.includes('fork'), false);
      await logoffs;
      await done;
    } finally {
      await s.client.close();
    }
  });
});

/**
 * The debugger in a script on a server instance (spec "The debugger in a
 * script"), from the MCP client down: the model debugs on the instance's
 * debug session, a script's calls on its run's own. Neither sees the
 * other's handle, and the run's cleanup ends the run's session alone: the
 * model's session on the server — its handle, its connections, what it
 * knows armed — is as it was.
 *
 * That is the server's state, not SAP's: on a system the two share the SAP
 * user's one debugging slot (the stopListener is the user's, whoever
 * listens), so the two fake worlds here say nothing of what the model's
 * listener on SAP survives. Isolation is the consumer's — another SAP user,
 * or no parallel debugging.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, injected recording connections, the runner's children fakes
 * speaking its wire (`runHarness.ts`), the debugger's port fakes — one
 * world for the model's debugger, one for the runs'. Nothing leaves the
 * process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  createDebuggerInstance,
  type DebuggerInstance,
  type DebuggerPorts,
} from '../../../lib/debugger/DebuggerInstance';
import {
  type BreakpointConflict,
  resolveDebuggerIds,
} from '../../../lib/debugger/ids';
import * as debuggerPorts from '../../../lib/debugger/ports';
import { noopLogger } from '../../../lib/handlerLogger';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import {
  STATE_HANDLE_NOT_THE_RUNS_WORDS,
  scriptExcludedWords,
} from '../../../lib/scriptRuns/exclusions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { fullToolSet, type ToolSet } from '../../../lib/toolSet';
import { registryOf, tinyToolSet } from '../../helpers/tinySets';
import { fakeWorld, LISTEN_NOTHING } from '../debugger/fakes';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  until,
} from './runHarness';

afterEach(() => resetProcessLatchForTests());

type World = ReturnType<typeof fakeWorld>;

/** A debugger's ports over `world`'s fakes. */
/** The live AMDP ports as the package ships them, read before the mock below. */
const liveAmdpPorts = debuggerPorts.liveAmdpPorts;

/**
 * The world the runs' debuggers work on. A run's debugger is made with the
 * live ports (`runDebugger`); the stand replaces them at the module
 * boundary with the ports of the stand made last. The model's debugger is
 * given its own ports (`debuggerFor` below) and never reads these.
 */
const runsOn: { world: World | undefined } = { world: undefined };
mock.method(debuggerPorts, 'liveDebugPorts', () => {
  assert.ok(runsOn.world !== undefined, 'no stand was made');
  return portsOf(runsOn.world).abap;
});

function portsOf(world: World): DebuggerPorts {
  return {
    abap: {
      openConnection: (_origin: HandlerContext, session) =>
        world.ports.openConnection('origin', session),
      closeConnection: (connection) => world.ports.closeConnection(connection),
      dropConnection: (connection) => world.ports.dropConnection(connection),
      abapDebugger: (connection, mode) =>
        world.ports.abapDebugger(connection, mode),
      requestUser: () => world.ports.requestUser('origin'),
      run: (connection, target, debuggee) =>
        world.ports.run(connection, target, debuggee),
    },
    amdp: liveAmdpPorts(),
  };
}

/** An instance whose own debugger works on `model`; its runs' work on the mocked live ports. */
class DebuggingServer extends BaseMcpServer {
  private own: DebuggerInstance | undefined;

  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    owner: ScriptRunOwner,
    private readonly model: World,
    private readonly policy?: BreakpointConflict,
    /** What the instance's own debugger resolved (a header of a model's request). */
    private readonly modelPolicy?: BreakpointConflict,
  ) {
    super({
      name: 'script-runs-debugger',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: owner,
      transportCloseEndsSession: true,
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }

  protected override debuggerFor(): DebuggerInstance {
    if (this.own === undefined) {
      const own = this.modelPolicy ?? this.policy;
      this.own = createDebuggerInstance(resolveDebuggerIds(), {
        ports: portsOf(this.model),
        ...(own !== undefined ? { breakpointConflict: own } : {}),
      });
      this.state.attach(this.own);
    }
    return this.own;
  }

  protected override debuggerOptions() {
    return this.policy !== undefined ? { breakpointConflict: this.policy } : {};
  }
}

async function stand(
  set: ToolSet = fullToolSet,
  denied: readonly string[] = [],
  policy?: BreakpointConflict,
  modelPolicy?: BreakpointConflict,
) {
  const events: string[] = [];
  const runner = fakeRunner(events);
  const owner = new ScriptRunOwner({
    store: new RecordingStore(events),
    runner,
  });
  const starting = sapConnection('starting', 'EMBEDDED_SAP', events);
  registerFreshConnectionFactory(starting, async () =>
    sapConnection('run', 'EMBEDDED_SAP', events),
  );
  const model = fakeWorld();
  const runs = fakeWorld();
  runsOn.world = runs;
  const server = new DebuggingServer(
    starting,
    registryOf(
      set,
      'stdio',
      { dataTools: false },
      denied.map((entry) => parseDeniedEntry(entry, 'test')),
    ),
    owner,
    model,
    policy,
    modelPolicy,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'debugging', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { events, runner, client, model, runs };
}

/** A tool answer's text, and whether it is an error. */
function read(raw: unknown): { isError: boolean; text: string } {
  assert.ok(typeof raw === 'object' && raw !== null);
  const content: unknown = Reflect.get(raw, 'content');
  assert.ok(Array.isArray(content));
  const first: unknown = content[0];
  const text: unknown =
    typeof first === 'object' && first !== null
      ? Reflect.get(first, 'text')
      : undefined;
  assert.ok(typeof text === 'string');
  return { isError: Reflect.get(raw, 'isError') === true, text };
}

/** The handle a start answered. */
function handleIn(text: string): string {
  const parsed: unknown = JSON.parse(text);
  assert.ok(typeof parsed === 'object' && parsed !== null);
  const handle: unknown = Reflect.get(parsed, 'state_handle');
  assert.ok(typeof handle === 'string' && handle !== '', text);
  return handle;
}

/** The answer `child` got to its call `id`. */
async function answerTo(child: FakeChild, id: number) {
  const find = () =>
    child.sent.find((sent) => sent.type === 'answer' && sent.id === id);
  await until(() => find() !== undefined);
  const answer = find();
  assert.ok(answer?.type === 'answer');
  return read(answer.result);
}

const stops = (world: World) =>
  world.calls.filter((call) => call === 'stopListener').length;

describe("the model's debug session and a run's are apart on the server", () => {
  it("a run's debugger is its own: its cleanup works on its session, the model's keeps its handle and its connections", async () => {
    const s = await stand();
    try {
      // The model starts its own session, on the instance.
      const starting = s.client.callTool({
        name: 'DebugStartListener',
        arguments: { breakpoints: [{ statement: 'WRITE' }] },
      });
      await until(() => s.model.polls.length === 1);
      s.model.polls[0]?.resolve(LISTEN_NOTHING());
      const modelHandle = handleIn(read(await starting).text);
      assert.equal(s.runs.calls.length, 0);

      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'debug' },
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      await until(() => child.sent.some((sent) => sent.type === 'start'));
      // The model's handle is not the run's.
      child.call(1, 'DebugListBreakpoints', { state_handle: modelHandle });
      const foreign = await answerTo(child, 1);
      assert.equal(foreign.isError, true);
      assert.equal(foreign.text, STATE_HANDLE_NOT_THE_RUNS_WORDS);
      // The run starts its own session: another debugger, another handle.
      const sentByModel = s.model.calls.length;
      child.call(2, 'DebugStartListener', {
        breakpoints: [{ statement: 'WRITE' }],
      });
      await until(() => s.runs.polls.length === 1);
      s.runs.polls[0]?.resolve(LISTEN_NOTHING());
      const started = await answerTo(child, 2);
      assert.equal(started.isError, false, started.text);
      const runHandle = handleIn(started.text);
      assert.notEqual(runHandle, modelHandle);
      assert.equal(s.model.calls.length, sentByModel);
      // The run's handle is no handle of the instance.
      const byModel = read(
        await s.client.callTool({
          name: 'DebugListBreakpoints',
          arguments: { state_handle: runHandle },
        }),
      );
      assert.equal(byModel.isError, true);
      assert.ok(byModel.text.includes('state is not available'));

      // The run ends: its session is cleaned up; nothing is sent on the
      // model's connections and its state stays.
      child.done('done');
      const answer = read(await call);
      assert.equal(answer.isError, false, answer.text);
      assert.equal(stops(s.runs), 1);
      assert.equal(s.runs.closed.length, s.runs.opened.length);
      assert.equal(stops(s.model), 0);
      assert.equal(s.model.closed.length, 0);
      const still = read(
        await s.client.callTool({
          name: 'DebugListBreakpoints',
          arguments: { state_handle: modelHandle },
        }),
      );
      assert.equal(still.isError, false, still.text);
      assert.ok(still.text.includes('ID1'), still.text);
      // The model's own stop ends its session.
      const stopped = read(
        await s.client.callTool({
          name: 'DebugStop',
          arguments: { state_handle: modelHandle },
        }),
      );
      assert.equal(stopped.isError, false, stopped.text);
      assert.equal(stops(s.model), 1);
    } finally {
      await s.client.close();
    }
  });

  it('tiny: the model is served no debugger, its script debugs — under the usual deny', async () => {
    const s = await stand(tinyToolSet, ['DebugStep']);
    try {
      const offered = (await s.client.listTools()).tools.map(
        (tool) => tool.name,
      );
      assert.deepEqual(
        offered.filter((name) => name.includes('Debug')),
        [],
      );
      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'debug' },
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      await until(() => child.sent.some((sent) => sent.type === 'start'));
      child.call(1, 'DebugStartListener', {
        breakpoints: [{ statement: 'WRITE' }],
      });
      await until(() => s.runs.polls.length === 1);
      s.runs.polls[0]?.resolve(LISTEN_NOTHING());
      const started = await answerTo(child, 1);
      assert.equal(started.isError, false, started.text);
      const handle = handleIn(started.text);
      // Denied: not a tool of the script's view.
      child.call(2, 'DebugStep', { state_handle: handle, action: 'over' });
      const denied = await answerTo(child, 2);
      assert.equal(denied.isError, true);
      assert.ok(denied.text.includes('Tool DebugStep not found'), denied.text);
      // The debug batch is no tool of a script, here as anywhere.
      child.call(3, 'DebugBatchBegin', {});
      const batch = await answerTo(child, 3);
      assert.equal(batch.text, scriptExcludedWords('DebugBatchBegin'));
      child.done('done');
      const answer = read(await call);
      assert.equal(answer.isError, false, answer.text);
      assert.equal(stops(s.runs), 1);
      // The instance's own debugger was never made.
      assert.equal(s.model.calls.length, 0);
    } finally {
      await s.client.close();
    }
  });

  for (const policy of ['refuse-if-held', undefined] as const) {
    it(`the embedder's breakpoint-conflict policy (${policy ?? 'none stated'}) holds for a run's take-over as for the model's`, async () => {
      const s = await stand(fullToolSet, [], policy);
      try {
        const call = s.client.callTool({
          name: 'RunScript',
          arguments: { script: 'debug' },
        });
        await until(() => s.runner.children.length === 1);
        const child = s.runner.children[0];
        assert.ok(child !== undefined);
        child.ready();
        await until(() => child.sent.some((sent) => sent.type === 'start'));
        child.call(1, 'DebugTakeOverListener', {
          breakpoints: [{ statement: 'WRITE' }],
        });
        await until(() => s.runs.polls.length === 1);
        s.runs.polls[0]?.resolve(LISTEN_NOTHING());
        const started = await answerTo(child, 1);
        assert.equal(started.isError, false, started.text);
        // Under refuse-if-held a take-over still asks whether another IDE
        // holds the user; under replace (the default) it does not.
        assert.equal(
          s.runs.calls.includes('checkListener'),
          policy === 'refuse-if-held',
          s.runs.calls.join(', '),
        );
        child.done('done');
        await call;
      } finally {
        await s.client.close();
      }
    });
  }

  it("a policy the model's debugger resolved for an earlier request is not the run's: the host's stated one is", async () => {
    const s = await stand(fullToolSet, [], 'refuse-if-held', 'replace');
    try {
      // The model's debugger exists, made under another policy.
      const starting = s.client.callTool({
        name: 'DebugStartListener',
        arguments: { breakpoints: [{ statement: 'WRITE' }] },
      });
      await until(() => s.model.polls.length === 1);
      s.model.polls[0]?.resolve(LISTEN_NOTHING());
      await starting;
      const call = s.client.callTool({
        name: 'RunScript',
        arguments: { script: 'debug' },
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      await until(() => child.sent.some((sent) => sent.type === 'start'));
      child.call(1, 'DebugTakeOverListener', {
        breakpoints: [{ statement: 'WRITE' }],
      });
      await until(() => s.runs.polls.length === 1);
      s.runs.polls[0]?.resolve(LISTEN_NOTHING());
      await answerTo(child, 1);
      assert.ok(
        s.runs.calls.includes('checkListener'),
        s.runs.calls.join(', '),
      );
      child.done('done');
      await call;
    } finally {
      await s.client.close();
    }
  });
});

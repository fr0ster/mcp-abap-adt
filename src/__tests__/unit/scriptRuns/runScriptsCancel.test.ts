/**
 * The client's cancellation reaches a `RunScripts` / `HandlerScriptRuns`
 * call (spec: "Cancelling the call"): on an instance whose transport's close
 * ends its session — stdio, an SSE stream, an embedder's connected
 * transport — a client's `notifications/cancelled` for the call stops every
 * script of it, running or queued, and logs their connections off; the
 * instance serves the next call. On an instance whose host connects a
 * transport per request (Streamable HTTP: `transportCloseEndsSession:
 * false`), the SDK aborts the request's signal at a client's disconnect,
 * which must not stop the call: there it is not joined, and the scripts run
 * to their end.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, the runner's children fakes speaking its wire
 * (`runHarness.ts`). The client's own request ids start at 0 with
 * `initialize`, so the call cancelled here never has id 0 (SDK 1.32.1 does
 * not abort `extra.signal` for a cancellation of request id 0).
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { SseServer } from '../../../../server-runtime/src/sse/SseServer';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import {
  activeTools,
  resetProcessLatchForTests,
} from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import type { ScriptRunAnswer } from '../../../lib/scriptRuns/contract';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { ScriptRunStartInput } from '../../../lib/scriptRuns/start';
import {
  compactToolSetOf,
  fullToolSet,
  registryOf,
  type ToolSet,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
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

/**
 * Every run the owner starts, as it ends: its answer (`ended()`), read from
 * the run itself — what a call's run ends as, though the cancelled call
 * answers nothing.
 */
function recordedEnds(owner: ScriptRunOwner): Promise<ScriptRunAnswer>[] {
  const ends: Promise<ScriptRunAnswer>[] = [];
  const start = owner.start.bind(owner);
  mock.method(owner, 'start', async (input: ScriptRunStartInput) => {
    const answer = await start(input);
    if ('ended' in answer) ends.push(answer.ended());
    return answer;
  });
  return ends;
}

/** Each recorded run ended `stopped` by the call's stop. */
async function allStopped(
  ends: readonly Promise<ScriptRunAnswer>[],
  count: number,
): Promise<void> {
  assert.equal(ends.length, count);
  const answers = await Promise.all(ends);
  assert.deepEqual(
    answers.map((answer) => [answer.state, answer.stopped_by]),
    answers.map(() => ['stopped', 'stop']),
  );
}

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

class CancelServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    owner: ScriptRunOwner,
    transportCloseEndsSession: boolean,
  ) {
    super({
      name: 'script-runs-cancel',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: owner,
      transportCloseEndsSession,
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }
}

/** An instance with an owner on fake children, and a client on it. */
async function stand(
  set: ToolSet,
  transportCloseEndsSession: boolean,
  scriptRunsParallel?: number,
) {
  const events: string[] = [];
  const runner = fakeRunner(events);
  const owner = new ScriptRunOwner({
    store: new RecordingStore(events),
    runner,
    ...(scriptRunsParallel !== undefined ? { scriptRunsParallel } : {}),
  });
  const ends = recordedEnds(owner);
  const starting = sapConnection('starting', 'EMBEDDED_SAP', events);
  registerFreshConnectionFactory(starting, async () =>
    sapConnection('run', 'EMBEDDED_SAP', events),
  );
  const server = new CancelServer(
    starting,
    registryOf(set, 'stdio', { dataTools: false }),
    owner,
    transportCloseEndsSession,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'run-scripts-cancel', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  // What reached the server, in order: the SDK aborts a request's signal
  // in the same tick its cancellation is handed over.
  const received: JSONRPCMessage[] = [];
  const handle = serverSide.onmessage;
  serverSide.onmessage = (message, extra) => {
    received.push(message);
    handle?.(message, extra);
  };
  return { events, runner, client, received, ends };
}

type Stand = Pick<
  Awaited<ReturnType<typeof stand>>,
  'runner' | 'client' | 'received'
>;

/** A call of `tool` over `scripts`, cancelled by the client's own signal. */
function cancellableCall(s: Stand, tool: string, scripts: readonly string[]) {
  const controller = new AbortController();
  const done = s.client
    .callTool(
      {
        name: tool,
        arguments: { runs: scripts.map((script) => ({ script })) },
      },
      undefined,
      { signal: controller.signal },
    )
    .then(
      (answer) => ({ answer }),
      (error: unknown) => ({ error }),
    );
  return { cancel: () => controller.abort(), done };
}

/** `count` children forked from `from` on, readied, each with its program sent. */
async function running(
  s: Stand,
  count: number,
  from = 0,
): Promise<FakeChild[]> {
  await until(() => s.runner.children.length >= from + count);
  const children = s.runner.children.slice(from, from + count);
  for (const child of children) child.ready();
  await until(() =>
    children.every((child) =>
      child.sent.some((message) => message.type === 'start'),
    ),
  );
  return children;
}

const cancelReceived = (s: Stand) =>
  s.received.some(
    (message) =>
      'method' in message && message.method === 'notifications/cancelled',
  );

const logoffs = (s: { readonly events: readonly string[] }) =>
  s.events.filter((event) => event === 'logoff run').length;

for (const [kind, set, tool] of [
  ['core', fullToolSet, 'RunScripts'],
  ['compact', compactSet, 'HandlerScriptRuns'],
] as const) {
  describe(`${tool}: the client's cancellation`, () => {
    it(`stdio and SSE: a cancelled ${tool} stops every script, logs their connections off, and the instance serves the next call`, async () => {
      const s = await stand(set, true);
      const before = activeTools().length;
      try {
        const call = cancellableCall(s, tool, ['wait 1', 'wait 2']);
        // Both scripts run and wait on a gate that never opens.
        const children = await running(s, 2);
        call.cancel();
        await until(() =>
          children.every(
            (child) => child.kills.length > 0 || child.exitCode !== null,
          ),
        );
        for (const child of children) {
          assert.ok(child.kills.length > 0, `${kind}: a script was killed`);
        }
        await allStopped(s.ends, 2);
        await until(() => logoffs(s) === 2);
        await until(() => activeTools().length === before);
        // The client's own call ended with its abort; no answer came.
        const ended = await call.done;
        assert.ok('error' in ended);
        // The next call is served.
        const next = s.client.callTool({
          name: tool,
          arguments: { runs: [{ script: 'return 3' }] },
        });
        const [child] = await running(s, 1, 2);
        assert.ok(child !== undefined);
        child.done(3);
        const answer = await next;
        assert.notEqual(answer.isError, true);
        assert.match(JSON.stringify(answer.content), /finished/);
      } finally {
        await s.client.close();
      }
    });

    it(`stdio and SSE: a cancelled ${tool} over its bound stops the running script; the queued ones never start`, async () => {
      const s = await stand(set, true, 1);
      const before = activeTools().length;
      try {
        const call = cancellableCall(s, tool, ['wait 1', 'wait 2', 'wait 3']);
        const [first] = await running(s, 1);
        assert.ok(first !== undefined);
        // The bound holds the other two in the queue.
        await turns();
        assert.equal(s.runner.children.length, 1);
        call.cancel();
        await until(() => first.kills.length > 0);
        await allStopped(s.ends, 1);
        await until(() => logoffs(s) === 1);
        await until(() => activeTools().length === before);
        assert.ok('error' in (await call.done));
        // The queued ones were never forked.
        await turns();
        assert.equal(s.runner.children.length, 1);
        assert.equal(s.ends.length, 1);
      } finally {
        await s.client.close();
      }
    });

    it(`an instance with transportCloseEndsSession false (Streamable HTTP): an aborted SDK signal stops no script of ${tool}`, async () => {
      const s = await stand(set, false);
      const before = activeTools().length;
      try {
        const call = cancellableCall(s, tool, ['wait 1', 'wait 2']);
        const children = await running(s, 2);
        // The call and its runs, live.
        const live = activeTools().length;
        assert.ok(live > before);
        // The SDK aborts the request's signal as a disconnect would.
        call.cancel();
        await until(() => cancelReceived(s));
        await turns();
        for (const child of children) {
          assert.deepEqual(child.kills, [], `${kind}: no script was stopped`);
        }
        assert.equal(activeTools().length, live);
        for (const child of children) child.done('ended');
        await until(() => activeTools().length === before);
        for (const child of children) assert.equal(child.exitCode, 0);
        await call.done;
      } finally {
        await s.client.close();
      }
    });
  });
}

describe('RunScripts over SSE: the client cancellation', () => {
  let standIn: AdtStandIn;
  beforeEach(async () => {
    standIn = await adtStandIn();
    mock.method(console, 'error', () => {});
  });
  afterEach(async () => {
    mock.restoreAll();
    await standIn.close();
  });

  it('a cancelled RunScripts stops every script and logs their connections off; the stream serves the next call', async () => {
    const events: string[] = [];
    const runner = fakeRunner(events);
    const owner = new ScriptRunOwner({
      store: new RecordingStore(events),
      runner,
    });
    const ends = recordedEnds(owner);
    const sse = new SseServer(
      registryOf(fullToolSet, 'sse', { dataTools: false }),
      {
        host: '127.0.0.1',
        port: 0,
        scriptRunOwner: owner,
        systemType: 'onprem',
      },
    );
    await sse.start();
    const port = sse.listeningPort();
    assert.ok(port !== undefined);
    const client = new Client({ name: 'run-scripts-cancel', version: '1.0.0' });
    try {
      await client.connect(
        new SSEClientTransport(new URL(`http://127.0.0.1:${port}/sse`), {
          requestInit: {
            headers: {
              'x-sap-url': standIn.url,
              'x-sap-client': '100',
              'x-sap-login': 'CANCEL_USER',
              'x-sap-password': 'cancel-password',
            },
          },
        }),
      );
      const s = { events, runner, client, received: [] };
      const call = cancellableCall(s, 'RunScripts', ['wait 1', 'wait 2']);
      const children = await running(s, 2);
      const before = standIn.logoffs();
      call.cancel();
      await until(() => children.every((child) => child.kills.length > 0));
      await allStopped(ends, 2);
      await until(() => standIn.logoffs() >= before + 2);
      // Exactly the two runs' connections: the stream's own is not logged off.
      await turns();
      assert.equal(standIn.logoffs(), before + 2);
      assert.ok('error' in (await call.done));
      const next = client.callTool({
        name: 'RunScripts',
        arguments: { runs: [{ script: 'return 3' }] },
      });
      const [child] = await running(s, 1, 2);
      assert.ok(child !== undefined);
      child.done(3);
      const answer = await next;
      assert.notEqual(answer.isError, true);
      assert.match(JSON.stringify(answer.content), /finished/);
    } finally {
      await client.close();
      await sse.stop().catch(() => undefined);
    }
  });
});

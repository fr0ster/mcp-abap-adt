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
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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
import express from 'express';
import { SseServer } from '../../../../server-runtime/src/sse/SseServer';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import type { IHttpApplication } from '../../../embeddable/IHttpApplication';
import {
  activeTools,
  resetProcessLatchForTests,
} from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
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
  resetProcessLatchForTests();
});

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
async function stand(set: ToolSet, transportCloseEndsSession: boolean) {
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
  return { events, runner, client, received };
}

type Stand = Awaited<ReturnType<typeof stand>>;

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

const logoffs = (s: Stand) =>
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
          assert.ok(child.kills.length > 0, `${kind}: a script was stopped`);
        }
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

    it(`Streamable HTTP: the SDK's aborted signal does not stop ${tool}; its scripts run to their end`, async () => {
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
    const sse = new SseServer(
      registryOf(fullToolSet, 'sse', { dataTools: false }),
      {
        scriptRunOwner: owner,
        systemType: 'onprem',
      },
    );
    const app = express();
    app.use(express.json());
    sse.registerRoutes(app as unknown as IHttpApplication);
    const http = await new Promise<Server>((resolve) => {
      const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const client = new Client({ name: 'run-scripts-cancel', version: '1.0.0' });
    try {
      await client.connect(
        new SSEClientTransport(
          new URL(
            `http://127.0.0.1:${(http.address() as AddressInfo).port}/sse`,
          ),
          {
            requestInit: {
              headers: {
                'x-sap-url': standIn.url,
                'x-sap-client': '100',
                'x-sap-login': 'CANCEL_USER',
                'x-sap-password': 'cancel-password',
              },
            },
          },
        ),
      );
      const s = { events, runner, client, received: [] };
      const call = cancellableCall(s, 'RunScripts', ['wait 1', 'wait 2']);
      const children = await running(s, 2);
      const before = standIn.logoffs();
      call.cancel();
      await until(() => children.every((child) => child.kills.length > 0));
      await until(() => standIn.logoffs() >= before + 2);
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
      await new Promise<void>((resolve) => {
        http.closeAllConnections();
        http.close(() => resolve());
      });
    }
  });
});

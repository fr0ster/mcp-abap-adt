/**
 * A client's cancellation of a waiting script run on Streamable HTTP, inside
 * a long session (owner, 2026-12-23: the long session keeps the same MCP
 * instance and the same SAP connections, so a cancel reaches the waiting
 * call as on stdio):
 *
 * - a `notifications/cancelled` POST carrying the long session's
 *   `x-mcp-state-handle` is routed to that session's instance at once (not
 *   queued behind the call it cancels) and aborts the call of that
 *   `requestId` alone: the run stops, the call answers with it, the session
 *   lives on; an unknown `requestId` or another session's handle stops
 *   nothing, with the same answer (`202`);
 * - a cancel that comes while its call still queues behind another call of
 *   the session is kept until the call starts, which then ends at once:
 *   no run, nothing sent to SAP (owner, 2026-12-24); a kept cancel is
 *   dropped with the call's POST and with the session's end;
 * - a cancel read once the shutdown began is answered `503`, as every POST;
 * - the close of the response of the POST that carries the `tools/call`
 *   aborts that call alone: the run stops, the session lives on.
 *
 * Both eras: the 2026-07-28 binding and the legacy JSON-RPC POST. Outside a
 * long session nothing changes (`modernScriptRuns.test.ts`).
 *
 * Runs in `npm test`: the real Streamable HTTP server on 127.0.0.1:0 over
 * real sockets, an owner of script runs whose children are fakes
 * (`runHarness.ts`), beside the ADT stand-in; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import net from 'node:net';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { STATE_UNAVAILABLE_WORDS } from '@mcp-abap-adt/lib/state';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { CANCELLED_BEFORE_START_WORDS } from '../../../../src/embeddable/BaseMcpServer';
import { ScriptRunHandlersGroup } from '../../../../src/lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
import { POOL_CLOSED_WORDS } from '../InstancePool';
import {
  modernHeaders,
  modernMeta,
  type Posted,
  post,
  resultOfPosted,
} from './modernClient';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
  until,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

type Era = 'modern' | 'legacy';

let s: HttpStand;
let runner: ReturnType<typeof fakeRunner>;
let nextId = 1;

/** The server's log lines (`console.error`), in order. */
let logged: string[];

beforeEach(async () => {
  logged = [];
  mock.method(console, 'error', (...parts: unknown[]) => {
    logged.push(parts.map(String).join(' '));
  });
  const events: string[] = [];
  runner = fakeRunner(events);
  s = await httpStand({
    stateIdleMinutes: 30,
    server: {
      scriptRunOwner: new ScriptRunOwner({
        store: new RecordingStore(events),
        runner,
      }),
    },
    groups: [new ScriptRunHandlersGroup(placeholder)],
  });
});

afterEach(async () => {
  for (const child of runner.children) child.exit(0);
  await turns(20);
  await s.close();
  mock.restoreAll();
});

const sap = () => basicHeaders(s.standIn.url);

async function open(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false, opened.text);
  return String(JSON.parse(opened.text).state_handle);
}

/** The headers of a POST of `method` in `era`, in the long session `handle` when given. */
function headersOf(
  era: Era,
  method: string,
  handle: string | undefined,
  name?: string,
): Record<string, string> {
  return {
    ...sap(),
    ...(era === 'modern' && modernHeaders(method, name)),
    ...(handle !== undefined && { 'x-mcp-state-handle': handle }),
  };
}

/** A body's `params`, with the modern `_meta` in that era. */
function paramsOf(
  era: Era,
  params: Record<string, unknown>,
): Record<string, unknown> {
  return era === 'modern' ? { ...params, _meta: modernMeta(true) } : params;
}

/** A waiting `RunScript` in the long session `handle`: its request id, its answer, and a way to drop its POST. */
function waitingRun(
  era: Era,
  handle: string,
  id: number = nextId++,
): { id: number; posted: Promise<Posted | 'dropped'>; drop: () => void } {
  return toolPost(era, handle, 'RunScript', { script: 'return 1' }, id);
}

/** A `tools/call` of `name` in the long session `handle`: its request id, its answer, and a way to drop its POST. */
function toolPost(
  era: Era,
  handle: string,
  name: string,
  args: Record<string, unknown>,
  id: number = nextId++,
): { id: number; posted: Promise<Posted | 'dropped'>; drop: () => void } {
  const controller = new AbortController();
  const posted = fetch(s.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headersOf(era, 'tools/call', handle, name),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: paramsOf(era, {
        name,
        arguments: { ...args, state_handle: handle },
      }),
    }),
    signal: controller.signal,
  }).then(
    async (response): Promise<Posted> => ({
      status: response.status,
      text: await response.text(),
    }),
    (): 'dropped' => 'dropped',
  );
  return { id, posted, drop: () => controller.abort() };
}

/** A `notifications/cancelled` of `requestId`, carrying `handle` when given. */
function cancel(
  era: Era,
  requestId: number,
  handle: string | undefined,
): Promise<Posted> {
  return post(
    s.url,
    {
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: paramsOf(era, { requestId, reason: 'the user stopped it' }),
    },
    headersOf(era, 'notifications/cancelled', handle),
  );
}

/** The child at `index`, readied, its program sent. */
async function ready(index: number): Promise<FakeChild> {
  await until(() => runner.children.length > index);
  const child = runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/**
 * Until the server has admitted the POST of request `id`: its arrival line
 * is logged in the tick it is filed with the long session's instance.
 */
async function admitted(id: number): Promise<void> {
  await until(() =>
    logged.some(
      (line) => line.includes(`(id=${id})`) && !line.endsWith('completed'),
    ),
  );
}

/** A tool answer of `era` that is an error: its text. */
function errorTextOf(era: Era, posted: Posted): string {
  const result = resultOfPosted(posted);
  if (era === 'modern') assert.equal(result.resultType, 'complete');
  assert.equal(result.isError, true, posted.text);
  const content = result.content;
  assert.ok(Array.isArray(content), posted.text);
  return String(content[0]?.text);
}

/** The run document a tool answer of `era` carries. */
function runDocumentOf(era: Era, posted: Posted): Record<string, unknown> {
  // Both eras answer a JSON-RPC result; the modern one stamped.
  const result = resultOfPosted(posted);
  if (era === 'modern') assert.equal(result.resultType, 'complete');
  const content = result.content;
  assert.ok(Array.isArray(content), posted.text);
  return JSON.parse(String(content[0]?.text));
}

/** The long session `handle` still serves: a run in it answers in its call. */
async function sessionLivesOn(era: Era, handle: string): Promise<void> {
  const index = runner.children.length;
  const next = waitingRun(era, handle);
  const child = await ready(index);
  child.done(9);
  const posted = await next.posted;
  assert.notEqual(posted, 'dropped');
  if (posted === 'dropped') return;
  assert.equal(posted.status, 200, posted.text);
  const document = runDocumentOf(era, posted);
  assert.equal(document.state, 'finished', posted.text);
  assert.equal(document.result, 9);
}

for (const era of ['modern', 'legacy'] as const) {
  describe(`a cancel in a long session (${era})`, () => {
    it('notifications/cancelled with the session handle stops the run its request waits for; the call answers it stopped; the session survives', async () => {
      const handle = await open();
      const index = runner.children.length;
      const run = waitingRun(era, handle);
      const child = await ready(index);
      const cancelled = await cancel(era, run.id, handle);
      assert.equal(cancelled.status, 202, cancelled.text);
      await until(() => child.kills.length > 0);
      const posted = await run.posted;
      assert.notEqual(posted, 'dropped');
      if (posted === 'dropped') return;
      assert.equal(runDocumentOf(era, posted).state, 'stopped', posted.text);
      await sessionLivesOn(era, handle);
    });

    it("another session's handle, or an unknown requestId, stops nothing: the same 202, the run ends as it would", async () => {
      const handle = await open();
      const other = await open();
      const index = runner.children.length;
      const run = waitingRun(era, handle);
      const child = await ready(index);
      const elsewhere = await cancel(era, run.id, other);
      const unknown = await cancel(era, run.id + 1000, handle);
      assert.equal(elsewhere.status, 202, elsewhere.text);
      assert.equal(unknown.status, 202, unknown.text);
      assert.equal(elsewhere.text, unknown.text);
      await turns(40);
      assert.deepEqual(child.kills, []);
      child.done(7);
      const posted = await run.posted;
      assert.notEqual(posted, 'dropped');
      if (posted === 'dropped') return;
      const document = runDocumentOf(era, posted);
      assert.equal(document.state, 'finished', posted.text);
      assert.equal(document.result, 7);
    });

    it('a cancel that comes while its call queues behind another call of the session ends that call at once: no run, nothing sent to SAP; a later call with another id runs', async () => {
      const handle = await open();
      const index = runner.children.length;
      const ahead = waitingRun(era, handle);
      const child = await ready(index);
      const queued = waitingRun(era, handle);
      await admitted(queued.id);
      const cancelled = await cancel(era, queued.id, handle);
      assert.equal(cancelled.status, 202, cancelled.text);
      // The call ahead is not touched: it ends as it would.
      await turns(20);
      assert.deepEqual(child.kills, []);
      child.done(5);
      const first = await ahead.posted;
      assert.notEqual(first, 'dropped');
      if (first === 'dropped') return;
      assert.equal(runDocumentOf(era, first).result, 5, first.text);
      // What the call ahead sent at its end (its run's cleanup) is in.
      await turns(20);
      const sent = s.standIn.requests.map((r) => r.url);
      // The queued call answers without starting a run: no child is made.
      const posted = await Promise.race([
        queued.posted,
        until(() => runner.children.length > index + 1).then(
          (): 'started' => 'started',
        ),
      ]);
      assert.notEqual(posted, 'started', 'the cancelled call started a run');
      assert.notEqual(posted, 'dropped');
      if (posted === 'started' || posted === 'dropped') return;
      assert.equal(errorTextOf(era, posted), CANCELLED_BEFORE_START_WORDS);
      assert.equal(runner.children.length, index + 1);
      assert.deepEqual(
        s.standIn.requests.map((r) => r.url),
        sent,
      );
      await sessionLivesOn(era, handle);
    });

    it('a cancel kept for a queued call that starts no waiting run is dropped with its POST: a later call of the same id runs', async () => {
      const handle = await open();
      const index = runner.children.length;
      const ahead = waitingRun(era, handle);
      const child = await ready(index);
      // A `wait: false` start is never cancelled: it takes no kept cancel.
      const queued = toolPost(era, handle, 'RunScript', {
        script: 'return 2',
        wait: false,
      });
      await admitted(queued.id);
      assert.equal((await cancel(era, queued.id, handle)).status, 202);
      child.done(1);
      assert.notEqual(await ahead.posted, 'dropped');
      // Its start answers once its run is running.
      const background = await ready(index + 1);
      const started = await queued.posted;
      assert.notEqual(started, 'dropped');
      if (started === 'dropped') return;
      assert.equal(resultOfPosted(started).isError, undefined, started.text);
      background.done(2);
      // The same id again, after that POST ended: nothing of the cancel is left.
      const again = waitingRun(era, handle, queued.id);
      const next = await ready(index + 2);
      next.done(3);
      const posted = await again.posted;
      assert.notEqual(posted, 'dropped');
      if (posted === 'dropped') return;
      const document = runDocumentOf(era, posted);
      assert.equal(document.state, 'finished', posted.text);
      assert.equal(document.result, 3);
    });

    it('a cancel kept for a call queued behind the session close ends with the session: the call is not available, no run', async () => {
      const handle = await open();
      const index = runner.children.length;
      const ahead = waitingRun(era, handle);
      const child = await ready(index);
      const close = toolPost(era, handle, 'SessionClose', {});
      await admitted(close.id);
      const queued = waitingRun(era, handle);
      await admitted(queued.id);
      assert.equal((await cancel(era, queued.id, handle)).status, 202);
      child.done(4);
      assert.notEqual(await ahead.posted, 'dropped');
      const closed = await close.posted;
      assert.notEqual(closed, 'dropped');
      if (closed === 'dropped') return;
      assert.equal(resultOfPosted(closed).isError, undefined, closed.text);
      const posted = await queued.posted;
      assert.notEqual(posted, 'dropped');
      if (posted === 'dropped') return;
      assert.equal(errorTextOf(era, posted), STATE_UNAVAILABLE_WORDS);
      assert.equal(runner.children.length, index + 1);
    });

    it("the close of the call's own POST stops its run; the session survives", async () => {
      const handle = await open();
      const index = runner.children.length;
      const run = waitingRun(era, handle);
      const child = await ready(index);
      run.drop();
      assert.equal(await run.posted, 'dropped');
      await until(() => child.kills.length > 0);
      await sessionLivesOn(era, handle);
    });
  });
}

/**
 * A `notifications/cancelled` POST sent in two halves on its own socket:
 * its headers and half its body now, the rest at `finish` — accepted before
 * the shutdown, read after it.
 */
function halfCancel(
  era: Era,
  requestId: number,
  handle: string,
): {
  sent: Promise<void>;
  finish(): Promise<{ status: number; body: string }>;
} {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    method: 'notifications/cancelled',
    params: paramsOf(era, { requestId, reason: 'the user stopped it' }),
  });
  const half = Math.floor(body.length / 2);
  const socket = net.connect(s.port, '127.0.0.1');
  let received = '';
  socket.on('data', (chunk) => {
    received += chunk.toString('utf8');
  });
  const ended = new Promise<void>((r) => socket.on('close', () => r()));
  const lines = [
    `POST ${new URL(s.url).pathname} HTTP/1.1`,
    `Host: 127.0.0.1:${s.port}`,
    'Content-Type: application/json',
    'Accept: application/json, text/event-stream',
    `Content-Length: ${Buffer.byteLength(body)}`,
    'Connection: close',
    ...Object.entries(headersOf(era, 'notifications/cancelled', handle)).map(
      ([k, v]) => `${k}: ${v}`,
    ),
  ];
  const sent = new Promise<void>((resolve) => {
    socket.on('connect', () => {
      socket.write(`${lines.join('\r\n')}\r\n\r\n${body.slice(0, half)}`, () =>
        resolve(),
      );
    });
  });
  return {
    sent,
    finish: async () => {
      socket.write(body.slice(half));
      await ended;
      const status = Number(received.split(' ')[1]);
      const at = received.indexOf('\r\n\r\n');
      return { status, body: at >= 0 ? received.slice(at + 4) : '' };
    },
  };
}

for (const era of ['modern', 'legacy'] as const) {
  it(`a cancel read after the shutdown began is refused as every POST then is: 503 (${era})`, async () => {
    const handle = await open();
    const index = runner.children.length;
    const run = waitingRun(era, handle);
    const child = await ready(index);
    const late = halfCancel(era, run.id, handle);
    await late.sent;
    // Accepted: the server has read its headers and waits for the body.
    await new Promise((r) => setTimeout(r, 100));
    s.processLike.emit('SIGTERM');
    const answered = await late.finish();
    assert.equal(answered.status, 503, answered.body);
    assert.equal(answered.body, POOL_CLOSED_WORDS);
    // The shutdown stops the run itself (`host_shutdown`).
    await until(() => child.kills.length > 0);
    await run.posted;
  });
}

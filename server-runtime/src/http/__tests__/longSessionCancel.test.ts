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
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
} from '../../../../src/__tests__/unit/scriptRuns/runHarness';
import { ScriptRunHandlersGroup } from '../../../../src/lib/handlers/groups/ScriptRunHandlersGroup';
import { ScriptRunOwner } from '../../../../src/lib/scriptRuns/owner';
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

beforeEach(async () => {
  mock.method(console, 'error', () => {});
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
): { id: number; posted: Promise<Posted | 'dropped'>; drop: () => void } {
  const id = nextId++;
  const controller = new AbortController();
  const posted = fetch(s.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headersOf(era, 'tools/call', handle, 'RunScript'),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: paramsOf(era, {
        name: 'RunScript',
        arguments: { script: 'return 1', state_handle: handle },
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

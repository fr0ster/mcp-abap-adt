import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, type Mock, mock } from 'node:test';
import * as z from 'zod';
import { assertMatchObject } from '../../../../src/__tests__/helpers/assertions';

/**
 * Batch mode over Streamable HTTP (spec §2, "How each transport reaches
 * it"): every request is an MCP session of its own, so a batch is the pooled
 * instance's, and the client's calls reach it by the instance's handle — the
 * `x-mcp-state-handle` request header first, else the `tools/call`'s
 * `state_handle` argument, which the debugger tools keep. `HandlerBatch` begin
 * runs inside a long session (spec §1.2) and answers its handle; a call
 * without it reaches a new instance, where no batch is open. Every call goes over real HTTP to a server whose
 * per-request connections talk to the ADT stand-in; the envelope is answered
 * part by part, each part naming the inner request it answers.
 */

import { BaseMcpServer } from '@mcp-abap-adt/lib/embeddable';
import type { HandlerContext, IHandlerGroup } from '@mcp-abap-adt/lib/handlers';
import type { InstanceState } from '@mcp-abap-adt/lib/state';
import { CompactReadOnlyHandlersGroup } from '../../../../compact-readonly-entries/src/group';
import {
  envelopeResponse,
  innerRequests,
} from '../../../../src/__tests__/helpers/batchEnvelope';
import { CompactBatchHandlersGroup } from '../../../../src/lib/compact/batch/group';
import { CompactSessionHandlersGroup } from '../../../../src/lib/compact/session/group';
import { SESSION_ACTIONS_ON } from '../../../../src/lib/compact/session/handleHandlerSession';
import { InstancePool } from '../InstancePool.js';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
  until,
} from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;

/** `EchoHandle`: answers the handle of the instance the call reached; touches no system. */
const echoGroup: IHandlerGroup = {
  getName: () => 'echo-handle',
  registerHandlers: () => {},
  getHandlers: () => [
    {
      toolDefinition: {
        name: 'EchoHandle',
        description: 'answers the handle of the instance it ran on',
        inputSchema: z.object({ state_handle: z.string().optional() }),
      } as never,
      // Two parameters: the registration hands `(context, args)` only then.
      call: (async (context: { state: InstanceState }, _args: unknown) => ({
        content: [{ type: 'text', text: context.state.handle }],
      })) as never,
    },
  ],
} as unknown as IHandlerGroup;

let s: HttpStand;

const isEnvelope = (url: string) => url.includes('/communication/batch');
const envelopes = () => s.standIn.requests.filter((r) => isEnvelope(r.url));
const programReads = () =>
  s.standIn.requests.filter((r) => r.url.includes('/programs/programs/'));
/** What the stand-in answered the part reading `program`'s source: the part, not the call's arguments. */
const partOf = (program: string) =>
  `answered GET /sap/bc/adt/programs/programs/${program.toLowerCase()}/source/main`;
const poolSize = () =>
  (s.mcp as unknown as { pool: { size(): number } }).pool.size();

let consoleError: Mock<typeof console.error>;

beforeEach(async () => {
  consoleError = mock.method(console, 'error', () => {});
  s = await httpStand({
    server: { batch: { keepRawParts: false } },
    groups: [
      echoGroup,
      new CompactReadOnlyHandlersGroup(placeholder),
      new CompactBatchHandlersGroup(placeholder),
      new CompactSessionHandlersGroup(placeholder, SESSION_ACTIONS_ON.http),
    ],
  });
  // Each part answers `200` with the inner request it answers, so an answer
  // tells which recorded call it belongs to.
  s.standIn.respond(
    (r) => isEnvelope(r.url) && r.method === 'POST',
    (r) => {
      const parts = innerRequests({
        url: r.url,
        method: r.method,
        headers: { 'content-type': r.contentType ?? '' },
        data: r.body,
        timeout: 0,
      });
      const answer = envelopeResponse(
        parts.map((part) => ({
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'text/plain' },
          body: `answered ${part.method} ${part.url}`,
        })),
      );
      return {
        status: answer.status,
        headers: answer.headers as Record<string, string>,
        text: String(answer.data),
      };
    },
  );
});

afterEach(async () => {
  await s.close();
  mock.restoreAll();
});

/** The basic connection's headers, with the handle in `x-mcp-state-handle`. */
const withHeader = (handle: string) => ({
  ...basicHeaders(s.standIn.url),
  'x-mcp-state-handle': handle,
});

/** A long session opened: its handle. */
async function session(): Promise<string> {
  const opened = await s.call('HandlerSession', { action: 'open' });
  assert.equal(opened.isError, false);
  return (JSON.parse(opened.text) as { state_handle: string }).state_handle;
}

/** `HoldState` inside a long session of its own: the session's handle. */
async function held(id: string): Promise<string> {
  const handle = await session();
  const answer = await s.call('HoldState', { id }, withHeader(handle));
  assert.equal(answer.isError, false);
  assert.equal(answer.text, handle);
  return handle;
}

async function begin(): Promise<string> {
  const handle = await session();
  const begun = await s.call(
    'HandlerBatch',
    { action: 'begin' },
    withHeader(handle),
  );
  assert.equal(begun.status, 200);
  assert.equal(begun.isError, false);
  const answer = JSON.parse(begun.text) as {
    batch: string;
    state_handle: string;
  };
  assert.equal(answer.batch, 'on');
  assert.equal(answer.state_handle, handle);
  return answer.state_handle;
}

it('the header routes to the pooled instance, ahead of the tools/call argument', async () => {
  const a = await held('A');
  const b = await held('B');
  assert.notEqual(a, b);
  assert.equal(poolSize(), 2);

  // The header alone.
  assert.equal((await s.call('EchoHandle', {}, withHeader(a))).text, a);
  // Both: the header wins over the argument.
  assert.equal(
    (await s.call('EchoHandle', { state_handle: b }, withHeader(a))).text,
    a,
  );
  // A header the pool does not know: a new instance, whatever the argument.
  const fresh = (
    await s.call('EchoHandle', { state_handle: b }, withHeader('unknown'))
  ).text;
  assert.ok(![a, b].includes(fresh));
  assert.equal(poolSize(), 2);
});

it("a debugger tool's argument still routes", async () => {
  const a = await held('A');
  // No header: the `state_handle` argument, as the debugger tools send it.
  assert.equal((await s.call('EchoHandle', { state_handle: a })).text, a);
  // The state's own tool, by its argument: the complete stop reaches it.
  const stopped = await s.call('StopState', { state_handle: a });
  assert.equal(stopped.isError, false);
  await until(() => poolSize() === 0);
});

it("HandlerBatch begin inside a long session answers the session's handle; a later call with the header is recorded there", async () => {
  const handle = await begin();
  // The long session: the instance stays in the pool between requests.
  assert.equal(poolSize(), 1);

  const recorded = await s.call(
    'HandlerRead',
    { object_type: 'PROGRAM', object_name: 'PROG_A' },
    withHeader(handle),
  );
  assert.deepStrictEqual(recorded, { status: 200, text: '', isError: false });
  // Recorded, not sent.
  assert.deepStrictEqual(programReads(), []);
  assert.deepStrictEqual(envelopes(), []);

  const ended = await s.call(
    'HandlerBatch',
    { action: 'end' },
    withHeader(handle),
  );
  assert.equal(ended.isError, false);
  assertMatchObject(JSON.parse(ended.text), {
    recorded: 1,
    sent: 1,
    received: 1,
  });
  assert.equal(envelopes().filter((r) => r.method === 'POST').length, 1);

  const answers = await s.call(
    'HandlerBatch',
    { action: 'answers', number: 1 },
    withHeader(handle),
  );
  assert.equal(answers.isError, false);
  assert.ok(answers.text.includes(partOf('PROG_A')));
  // The handle is a bearer value: no log line names it.
  const logged = consoleError.mock.calls
    .flatMap((call) => call.arguments)
    .map(String);
  assert.ok(!logged.join('\n').includes(handle));
  assert.ok(!s.stderr.join('\n').includes(handle));
});

it('no header → a fresh instance: HandlerBatch answers no answer with that number', async () => {
  const handle = await begin();
  await s.call(
    'HandlerRead',
    { object_type: 'PROGRAM', object_name: 'PROG_A' },
    withHeader(handle),
  );
  const ended = await s.call(
    'HandlerBatch',
    { action: 'end' },
    withHeader(handle),
  );
  assertMatchObject(JSON.parse(ended.text), { recorded: 1 });
  // With the header, the answer is there.
  assert.ok(
    (
      await s.call(
        'HandlerBatch',
        { action: 'answers', number: 1 },
        withHeader(handle),
      )
    ).text.includes(partOf('PROG_A')),
  );

  // Without it, a new instance, where no batch ran.
  const lost = await s.call('HandlerBatch', { action: 'answers', number: 1 });
  assert.ok(lost.text.includes('no answer with that number'));
  assert.ok(!lost.text.includes(partOf('PROG_A')));
});

it('a call without the header while a batch is open is not recorded there', async () => {
  const handle = await begin();
  const direct = await s.call('HandlerRead', {
    object_type: 'PROGRAM',
    object_name: 'PROG_D',
  });
  assert.equal(direct.status, 200);
  // Sent at once, on a new instance.
  {
    const urls = programReads().map((r) => r.url);
    assert.equal(urls.length, 1);
    assert.ok(urls[0]?.includes('/prog_d/'));
  }
  const ended = await s.call(
    'HandlerBatch',
    { action: 'end' },
    withHeader(handle),
  );
  assertMatchObject(JSON.parse(ended.text), {
    recorded: 0,
    sent: 0,
    received: 0,
  });
});

it('a dropped HandlerBatch end request keeps its answers', async () => {
  const handle = await begin();
  await s.call(
    'HandlerRead',
    { object_type: 'PROGRAM', object_name: 'PROG_A' },
    withHeader(handle),
  );
  const held = s.standIn.hold((r) => isEnvelope(r.url) && r.method === 'POST');

  const client = new AbortController();
  const dropped = fetch(s.url, {
    method: 'POST',
    signal: client.signal,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...withHeader(handle),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 9100,
      method: 'tools/call',
      params: { name: 'HandlerBatch', arguments: { action: 'end' } },
    }),
  }).catch(() => 'dropped');
  await held.arrived;
  client.abort();
  assert.equal(await dropped, 'dropped');
  await turns(20);

  // The next call with the header waits for the batch end's lease, then reads
  // what came.
  const reading = s.call(
    'HandlerBatch',
    { action: 'answers', number: 1 },
    withHeader(handle),
  );
  await turns(20);
  held.release();
  const answers = await reading;
  assert.equal(answers.isError, false);
  assert.ok(answers.text.includes(partOf('PROG_A')));
  assert.equal(envelopes().filter((r) => r.method === 'POST').length, 1);
});

it('two requests with the same header at once: both recorded, numbered in arrival order', async (t) => {
  const handle = await begin();

  // The first request holds the instance's lease until told to go on.
  let entered!: () => void;
  const leaseHeld = new Promise<void>((r) => {
    entered = r;
  });
  let goOn!: () => void;
  const released = new Promise<void>((r) => {
    goOn = r;
  });
  const connect = BaseMcpServer.prototype.connect;
  let connects = 0;
  t.mock.method(
    BaseMcpServer.prototype,
    'connect',
    async function (
      this: BaseMcpServer,
      ...args: Parameters<BaseMcpServer['connect']>
    ) {
      connects += 1;
      if (connects === 1) {
        entered();
        await released;
      }
      return connect.apply(this, args);
    },
  );
  const serve = InstancePool.prototype.serve;
  let served = 0;
  t.mock.method(
    InstancePool.prototype,
    'serve',
    function (this: InstancePool<never>, ...args: Parameters<typeof serve>) {
      served += 1;
      return serve.apply(this, args);
    },
  );

  const first = s.call(
    'HandlerRead',
    { object_type: 'PROGRAM', object_name: 'PROG_A' },
    withHeader(handle),
  );
  await leaseHeld;
  const second = s.call(
    'HandlerRead',
    { object_type: 'PROGRAM', object_name: 'PROG_B' },
    withHeader(handle),
  );
  // Both are at the pool; the second waits for the lease.
  await until(() => served === 2);
  await turns(20);
  assert.equal(connects, 1);

  goOn();
  assert.deepStrictEqual(await first, {
    status: 200,
    text: '',
    isError: false,
  });
  assert.deepStrictEqual(await second, {
    status: 200,
    text: '',
    isError: false,
  });
  assert.deepStrictEqual(programReads(), []);

  const ended = await s.call(
    'HandlerBatch',
    { action: 'end' },
    withHeader(handle),
  );
  assertMatchObject(JSON.parse(ended.text), {
    recorded: 2,
    sent: 2,
    received: 2,
  });
  const one = await s.call(
    'HandlerBatch',
    { action: 'answers', number: 1 },
    withHeader(handle),
  );
  const two = await s.call(
    'HandlerBatch',
    { action: 'answers', number: 2 },
    withHeader(handle),
  );
  assert.ok(one.text.includes(partOf('PROG_A')));
  assert.ok(!one.text.includes(partOf('PROG_B')));
  assert.ok(two.text.includes(partOf('PROG_B')));
  assert.ok(!two.text.includes(partOf('PROG_A')));
});

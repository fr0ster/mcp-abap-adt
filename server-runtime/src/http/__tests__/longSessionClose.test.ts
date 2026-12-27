/**
 * The long session's close over Streamable HTTP (spec §2, "Close"):
 * `SessionClose` (and the compact `HandlerSession` with `action: 'close'`)
 * runs on the instance the pool found by the handle and answers that the
 * session is closed, naming what it held. Once that answer is written the
 * pool removes the instance from its index and starts the instance close
 * (`closeInstance`) on it in the same tick: every connection it owns logged
 * off once, an open batch and its answers dropped with nothing sent. From
 * then on the handle answers `state is not available` at once, whether or
 * not SAP answered the logoff; the shutdown still awaits that logoff's
 * answer. Every call goes over real HTTP to the ADT stand-in.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
import { BaseMcpServer } from '@mcp-abap-adt/lib/embeddable';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { isLogoff } from '../../../../src/__tests__/helpers/adtStandIn';
import { assertMatchObject } from '../../../../src/__tests__/helpers/assertions';
import { LONG_SESSION_LOCKED_WORDS } from '../../../../src/lib/auth/serverRefusal';
import { CompactBatchHandlersGroup } from '../../../../src/lib/compact/batch/group';
import { CompactSessionHandlersGroup } from '../../../../src/lib/compact/session/group';
import { SESSION_ACTIONS_ON } from '../../../../src/lib/compact/session/handleHandlerSession';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import { isClosing } from '../../../../src/lib/instanceClose';
import { type HttpStand, httpStand, turns, until } from './shutdown/harness';

const placeholder = { connection: undefined } as unknown as HandlerContext;
const NOT_AVAILABLE = 'state is not available';
const LOCK = { object_type: 'CLASS', object_name: 'ZCL_LOCKED' };

let s: HttpStand;
let errorLines: string[];

interface PoolInternals {
  size(): number;
  index: Map<string, { instance: object }>;
}
const pool = () => (s.mcp as unknown as { pool: PoolInternals }).pool;
const poolSize = () => pool().size();
const probes = () =>
  s.standIn.requests.filter((r) => r.url.startsWith('/sap/bc/adt/probe/'));
const envelopes = () =>
  s.standIn.requests.filter(
    (r) => r.url.includes('/communication/batch') && r.method === 'POST',
  );

beforeEach(async () => {
  errorLines = [];
  mock.method(console, 'error', (...args: unknown[]) => {
    errorLines.push(args.map(String).join(' '));
  });
  s = await httpStand({
    server: { batch: { keepRawParts: false } },
    groups: [
      new CompactModifyHandlersGroup(placeholder),
      new CompactBatchHandlersGroup(placeholder),
      new LongSessionHandlersGroup(placeholder),
      new CompactSessionHandlersGroup(placeholder, SESSION_ACTIONS_ON.http),
    ],
  });
});

afterEach(async () => {
  await turns(20);
  await s.close();
  mock.restoreAll();
});

const handleOf = (text: string): string =>
  (JSON.parse(text) as { state_handle: string }).state_handle;

async function openSession(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false);
  return handleOf(opened.text);
}

/**
 * Records, for each handle the pool's index lets go, whether the instance
 * close had begun on its instance by the end of that tick's microtasks.
 */
function watchUnindexing(): Array<{ closing: boolean }> {
  const seen: Array<{ closing: boolean }> = [];
  const index = pool().index;
  const remove = index.delete.bind(index);
  index.delete = (handle: string) => {
    const instance = index.get(handle)?.instance;
    const record = { closing: false };
    seen.push(record);
    queueMicrotask(() => {
      record.closing = instance !== undefined && isClosing(instance);
    });
    return remove(handle);
  };
  return seen;
}

it('SessionClose answers that the session is closed and names what it held; the instance is unindexed and closed in that tick; every SAP session logged off once', async () => {
  const handle = await openSession();
  const probed = await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  assert.equal(probed.isError, false);
  assert.equal(s.standIn.logoffs(), 0);
  const unindexed = watchUnindexing();

  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false);
  assert.deepStrictEqual(JSON.parse(closed.text), {
    closed: true,
    held: { locks: 0, batch: false, envelopes: 0, debug_session: false },
  });

  await until(() => poolSize() === 0);
  assert.deepStrictEqual(unindexed, [{ closing: true }]);
  await until(() => s.standIn.logoffs() > 0);
  await turns(20);
  const sessions = [
    ...new Set(
      s.standIn.requests.filter((r) => !isLogoff(r.url)).map((r) => r.session),
    ),
  ];
  assert.deepStrictEqual(s.standIn.loggedOff().sort(), sessions.sort());
});

it('a later call carrying the closed handle answers state is not available; nothing is created or sent', async () => {
  const handle = await openSession();
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  await s.call('SessionClose', { state_handle: handle });
  await until(() => s.standIn.logoffs() === 1);
  const sent = s.standIn.requests.length;

  const after = await s.call('ProbeAdt', { id: 'two', state_handle: handle });
  assert.deepStrictEqual(after, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  const again = await s.call('SessionClose', { state_handle: handle });
  assert.deepStrictEqual(again, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  await turns(20);
  assert.equal(s.standIn.requests.length, sent);
  assert.equal(poolSize(), 0);
});

it('the compact HandlerSession close closes the session as SessionClose does', async () => {
  const opened = await s.call('HandlerSession', { action: 'open' });
  const handle = handleOf(opened.text);
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  const closed = await s.call('HandlerSession', {
    action: 'close',
    state_handle: handle,
  });
  assert.equal(closed.isError, false);
  assert.deepStrictEqual(JSON.parse(closed.text), {
    closed: true,
    held: { locks: 0, batch: false, envelopes: 0, debug_session: false },
  });
  await until(() => s.standIn.logoffs() === 1);
  assert.equal(poolSize(), 0);
  const after = await s.call('ProbeAdt', { id: 'two', state_handle: handle });
  assert.equal(after.text, NOT_AVAILABLE);
});

it("a contract tool that declares no state_handle of its own takes the host's: HandlerTransport with state_handle is not refused by its contract", async () => {
  const opened = await s.call('HandlerSession', { action: 'open' });
  const handle = handleOf(opened.text);
  const sorted = await s.call('HandlerTransport', {
    action: 'sort_and_compress',
    transport_number: 'E19K900001',
    state_handle: handle,
  });
  assert.equal(
    sorted.text.includes('is not an argument'),
    false,
    `refused by its contract: ${sorted.text}`,
  );
  // The contract still judges what it declares, with the handle beside it.
  const bare = await s.call('HandlerTransport', {
    action: 'sort_and_compress',
    state_handle: handle,
  });
  assert.equal(bare.isError, true);
  assert.equal(
    bare.text.includes('transport_number is required for sort_and_compress'),
    true,
    bare.text,
  );
  assert.equal(bare.text.includes('state_handle'), false, bare.text);
  await s.call('HandlerSession', { action: 'close', state_handle: handle });
});

it('close without a handle, or with an unknown one, answers state is not available and sends nothing', async () => {
  const bare = await s.call('SessionClose', {});
  assert.deepStrictEqual(bare, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  const compactBare = await s.call('HandlerSession', { action: 'close' });
  assert.deepStrictEqual(compactBare, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  const unknown = await s.call('SessionClose', {
    state_handle: '0123456789ABCDEF0123456789ABCDEF',
  });
  assert.deepStrictEqual(unknown, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  await turns(20);
  assert.deepStrictEqual(s.standIn.requests, []);
  assert.equal(poolSize(), 0);
});

it('close runs at once while a batch is open: the batch and its recorded call are dropped with nothing sent', async () => {
  const handle = await openSession();
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  const begun = await s.call('HandlerBatch', {
    action: 'begin',
    state_handle: handle,
  });
  assert.equal(begun.isError, false);
  assert.equal(handleOf(begun.text), handle);
  const recorded = await s.call('HandlerWrite', {
    action: 'lock',
    ...LOCK,
    state_handle: handle,
  });
  assert.equal(recorded.isError, false);

  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false);
  assert.deepStrictEqual(JSON.parse(closed.text), {
    closed: true,
    held: { locks: 0, batch: true, envelopes: 0, debug_session: false },
  });
  await until(() => s.standIn.logoffs() === 1);
  await turns(20);
  assert.deepStrictEqual(envelopes(), []);
  assert.equal(
    s.standIn.requests.some((r) => r.url.includes('_action=LOCK')),
    false,
  );
  const answers = await s.call('HandlerBatch', {
    action: 'answers',
    number: 1,
    state_handle: handle,
  });
  assert.equal(answers.text, NOT_AVAILABLE);
});

it('a call queued on the instance behind close is refused: state is not available, nothing sent', async () => {
  const handle = await openSession();
  const held = s.standIn.hold((r) => r.url.includes('/probe/first'));
  const first = s.call('ProbeAdt', { id: 'first', state_handle: handle });
  await held.arrived;
  const logged = (tool: string) =>
    errorLines.some((l) => l.includes(`tools/call -> ${tool} (id=`));
  const closing = s.call('SessionClose', { state_handle: handle });
  await until(() => logged('SessionClose'));
  await turns(5);
  const queued = s.call('ProbeAdt', { id: 'queued', state_handle: handle });
  await until(
    () =>
      errorLines.filter((l) => l.includes('tools/call -> ProbeAdt (id='))
        .length === 2,
  );
  await turns(5);
  held.release();

  assert.equal((await first).isError, false);
  assertMatchObject(JSON.parse((await closing).text), { closed: true });
  assert.deepStrictEqual(await queued, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  await until(() => s.standIn.logoffs() === 1);
  assert.deepStrictEqual(
    probes().map((r) => r.url),
    ['/sap/bc/adt/probe/first'],
  );
});

it('with the logoff written but never answered, the handle is refused at once and the shutdown awaits that close', async () => {
  const handle = await openSession();
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  const logoff = s.standIn.hold((r) => isLogoff(r.url));

  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false);
  await logoff.arrived;

  const after = await s.call('ProbeAdt', { id: 'two', state_handle: handle });
  assert.deepStrictEqual(after, {
    status: 200,
    text: NOT_AVAILABLE,
    isError: true,
  });
  assert.equal(poolSize(), 0);

  let exited = false;
  void s.exited.then(() => {
    exited = true;
  });
  s.processLike.emit('SIGTERM');
  await turns(50);
  assert.equal(exited, false);

  logoff.release();
  assert.equal(await s.exited, 0);
  assert.equal(s.standIn.logoffs(), 1);
});

it('an embedder stop awaits a running instance close whose logoff is not answered yet', async () => {
  const handle = await openSession();
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  const logoff = s.standIn.hold((r) => isLogoff(r.url));
  await s.call('SessionClose', { state_handle: handle });
  await logoff.arrived;

  let stopped = false;
  const stopping = s.mcp.stop().then(() => {
    stopped = true;
  });
  await turns(50);
  assert.equal(stopped, false);

  logoff.release();
  await stopping;
  assert.equal(stopped, true);
});

it('close while the session holds a lock is refused, naming the lock and how to release it: nothing stopped or logged off; after the unlock it closes', async () => {
  const handle = handleOf((await s.call('SessionOpen', {})).text);
  const locked = await s.call('HandlerWrite', {
    action: 'lock',
    ...LOCK,
    state_handle: handle,
  });
  assert.equal(locked.isError, false);
  const { lock_handle } = JSON.parse(locked.text) as { lock_handle: string };
  assert.equal(poolSize(), 1);

  for (const [tool, args] of [
    ['SessionClose', {}],
    ['HandlerSession', { action: 'close' }],
  ] as const) {
    const refused = await s.call(tool, { ...args, state_handle: handle });
    assert.equal(refused.isError, true, refused.text);
    assert.deepEqual(JSON.parse(refused.text), {
      error: 'long_session_locked',
      message: LONG_SESSION_LOCKED_WORDS,
      locks: [{ object_type: 'CLASS', object_name: 'ZCL_LOCKED', lock_handle }],
    });
  }
  await turns(20);
  assert.equal(s.standIn.logoffs(), 0);
  assert.equal(poolSize(), 1);
  assert.equal(
    (await s.call('ProbeAdt', { id: 'after', state_handle: handle })).isError,
    false,
  );

  const unlocked = await s.call('HandlerWrite', {
    action: 'unlock',
    ...LOCK,
    lock_handle,
    state_handle: handle,
  });
  assert.equal(unlocked.isError, false, unlocked.text);
  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false, closed.text);
  assert.deepStrictEqual(JSON.parse(closed.text), {
    closed: true,
    held: { locks: 0, batch: false, envelopes: 0, debug_session: false },
  });
  await until(() => s.standIn.logoffs() === 1);
  assert.equal(poolSize(), 0);
});

it('a function include is listed as the unlock takes it: the listed fields, copied into the unlock, release it, then the close goes through', async () => {
  const handle = handleOf((await s.call('SessionOpen', {})).text);
  const include = {
    object_type: 'FUNCTION_INCLUDE',
    object_name: 'LZMCP_FGTOP',
    parent_name: 'ZMCP_FG',
  };
  const locked = await s.call('HandlerWrite', {
    action: 'lock',
    ...include,
    state_handle: handle,
  });
  assert.equal(locked.isError, false, locked.text);
  const refused = await s.call('SessionClose', { state_handle: handle });
  assert.equal(refused.isError, true, refused.text);
  const [entry, ...others] = JSON.parse(refused.text).locks as Array<
    Record<string, string>
  >;
  assert.deepEqual(others, []);
  const { lock_handle } = JSON.parse(locked.text) as { lock_handle: string };
  assert.deepEqual(entry, { ...include, lock_handle });

  const unlocked = await s.call('HandlerWrite', {
    action: 'unlock',
    ...entry,
    state_handle: handle,
  });
  assert.equal(unlocked.isError, false, unlocked.text);
  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false, closed.text);
});

it('a close whose batch was the only thing held beside the session: the pool runs no disposal on the closed instance', async (t) => {
  const handle = handleOf((await s.call('SessionOpen', {})).text);
  const begun = await s.call('HandlerBatch', {
    action: 'begin',
    state_handle: handle,
  });
  assert.equal(begun.isError, false);
  assert.equal(handleOf(begun.text), handle);
  assert.equal(poolSize(), 1);
  const dispose = t.mock.method(BaseMcpServer.prototype, 'dispose');

  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.deepStrictEqual(JSON.parse(closed.text), {
    closed: true,
    held: { locks: 0, batch: true, envelopes: 0, debug_session: false },
  });
  await until(() => poolSize() === 0);
  await turns(20);
  assert.equal(dispose.mock.callCount(), 0);
  assert.deepStrictEqual(envelopes(), []);
});

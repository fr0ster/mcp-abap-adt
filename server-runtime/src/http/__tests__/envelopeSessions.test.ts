import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
/**
 * Read envelopes and batch recording are state of the Streamable HTTP long
 * session (spec §2.1, §2.2, §6):
 *
 * - an envelope belongs to its long session alone: a later call of that
 *   session carrying other `x-sap-*` credential headers names it;
 * - another long session's call naming it gets `envelope_unavailable`, the
 *   same answer as an unknown handle;
 * - `--batch-open-envelopes` counts per long session: one session at its
 *   bound leaves another's creates untouched;
 * - the recorded batch and its call end with the session (the idle bound):
 *   nothing sent, the instance's batch empty.
 *
 * Runs in `npm test` over real sockets against the ADT stand-in; no system.
 * The idle bound's timer is held here and run by `advance`; every other
 * timer is the real one.
 */
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { CompactBatchHandlersGroup } from '../../../../src/lib/compact/batch/group';
import { EnvelopeHandlersGroup } from '../../../../src/lib/handlers/groups/EnvelopeHandlersGroup';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import {
  basicHeaders,
  type HttpStand,
  httpStand,
  turns,
} from './shutdown/harness';

const MINUTE = 60_000;
const placeholder = { connection: undefined } as unknown as HandlerContext;
const LOCK = { object_type: 'CLASS', object_name: 'ZCL_LOCKED' };

let s: HttpStand;

interface Held {
  fn: () => void;
  due: number;
  handle: object;
}
let held: Held[];
let now: number;
const realSetTimeout = global.setTimeout;
const realClearTimeout = global.clearTimeout;

function advance(ms: number): void {
  now += ms;
  for (const h of [...held].sort((x, y) => x.due - y.due)) {
    if (h.due <= now) {
      held = held.filter((x) => x !== h);
      h.fn();
    }
  }
}

beforeEach(async () => {
  held = [];
  now = 0;
  mock.method(console, 'error', () => {});
  s = await httpStand({
    stateIdleMinutes: 30,
    server: { batch: { keepRawParts: false, openEnvelopes: 1 } },
    groups: [
      new LongSessionHandlersGroup(placeholder),
      new EnvelopeHandlersGroup(placeholder),
      new CompactModifyHandlersGroup(placeholder),
      new CompactBatchHandlersGroup(placeholder),
    ],
  });
  global.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
    if (typeof ms === 'number' && ms >= MINUTE) {
      const handle = { unref() {}, ref() {} };
      held.push({ fn, due: now + ms, handle });
      return handle;
    }
    return (realSetTimeout as (...a: unknown[]) => unknown)(fn, ms, ...rest);
  }) as unknown as typeof setTimeout;
  global.clearTimeout = ((handle: object) => {
    const before = held.length;
    held = held.filter((h) => h.handle !== handle);
    if (held.length === before) realClearTimeout(handle as never);
  }) as unknown as typeof clearTimeout;
});

afterEach(async () => {
  global.setTimeout = realSetTimeout;
  global.clearTimeout = realClearTimeout;
  await turns(20);
  await s.close();
  mock.restoreAll();
});

const settle = () => turns(40);
const handleOf = (text: string): string =>
  (JSON.parse(text) as { state_handle: string }).state_handle;
const errorOf = (text: string): string | undefined =>
  (JSON.parse(text) as { error?: string }).error;

async function openSession(): Promise<string> {
  const opened = await s.call('SessionOpen', {});
  assert.equal(opened.isError, false);
  return handleOf(opened.text);
}

async function createEnvelope(
  handle: string,
  headers?: Record<string, string>,
): Promise<string> {
  const created = await s.call(
    'CreateReadEnvelope',
    { state_handle: handle },
    headers,
  );
  assert.equal(created.isError, false, created.text);
  return (JSON.parse(created.text) as { envelope_handle: string })
    .envelope_handle;
}

const batchPosts = () =>
  s.standIn.requests.filter(
    (r) => r.url.includes('/communication/batch') && r.method === 'POST',
  );

interface PoolInternals {
  index: Map<string, { instance: { batch?: { holdsState(): boolean } } }>;
}
const instanceOf = (handle: string) =>
  (s.mcp as unknown as { pool: PoolInternals }).pool.index.get(handle)
    ?.instance;

it("an envelope is accepted by a later call of its long session with another password of the session's user; another user or another client reaches nothing", async () => {
  const session = await openSession();
  const envelope = await createEnvelope(session);
  const base = basicHeaders(s.standIn.url);
  const renewed = { ...base, 'x-sap-password': 'other-password' };
  const listed = await s.call(
    'ListReadEnvelopes',
    { state_handle: session },
    renewed,
  );
  assert.equal(listed.isError, false, listed.text);
  assert.deepStrictEqual(JSON.parse(listed.text), [
    { envelope_handle: envelope, recorded: 0 },
  ]);
  for (const foreign of [
    { ...base, 'x-sap-login': 'OTHER_USER' },
    { ...base, 'x-sap-client': '200' },
  ]) {
    const refused = await s.call(
      'ListReadEnvelopes',
      { state_handle: session },
      foreign,
    );
    assert.equal(refused.isError, true, refused.text);
    assert.equal(refused.text, 'state is not available');
  }
  const executed = await s.call(
    'ExecuteReadEnvelope',
    { envelope_handle: envelope, state_handle: session },
    renewed,
  );
  assert.equal(executed.isError, false, executed.text);
  assert.deepStrictEqual(JSON.parse(executed.text), []);
});

it("another long session's call naming the envelope gets envelope_unavailable, the answer of an unknown handle; the envelope stays its own session's", async () => {
  const one = await openSession();
  const two = await openSession();
  const envelope = await createEnvelope(one);
  for (const tool of ['ExecuteReadEnvelope', 'DiscardReadEnvelope']) {
    const foreign = await s.call(tool, {
      envelope_handle: envelope,
      state_handle: two,
    });
    const unknown = await s.call(tool, {
      envelope_handle: 'F'.repeat(32),
      state_handle: two,
    });
    assert.equal(errorOf(unknown.text), 'envelope_unavailable', tool);
    assert.deepStrictEqual(foreign, unknown, tool);
  }
  const listedTwo = await s.call('ListReadEnvelopes', { state_handle: two });
  assert.deepStrictEqual(JSON.parse(listedTwo.text), []);
  const listedOne = await s.call('ListReadEnvelopes', { state_handle: one });
  assert.deepStrictEqual(JSON.parse(listedOne.text), [
    { envelope_handle: envelope, recorded: 0 },
  ]);
  assert.deepStrictEqual(batchPosts(), []);
});

it('--batch-open-envelopes counts per long session: one session at its bound, another still creates', async () => {
  const one = await openSession();
  const two = await openSession();
  await createEnvelope(one);
  const refused = await s.call('CreateReadEnvelope', { state_handle: one });
  assert.equal(errorOf(refused.text), 'envelope_limit');
  // The bound is the other session's own: its first create is accepted.
  await createEnvelope(two);
  const refusedTwo = await s.call('CreateReadEnvelope', { state_handle: two });
  assert.equal(errorOf(refusedTwo.text), 'envelope_limit');
});

it('the batch recording and its recorded call end with the long session (the idle bound): nothing sent, the batch empty', async () => {
  const session = await openSession();
  const begun = await s.call('HandlerBatch', {
    action: 'begin',
    state_handle: session,
  });
  assert.equal(begun.isError, false, begun.text);
  const recorded = await s.call('HandlerLock', {
    ...LOCK,
    state_handle: session,
  });
  assert.equal(recorded.isError, false, recorded.text);
  const batch = instanceOf(session)?.batch;
  assert.ok(batch);
  assert.equal(batch.holdsState(), true);

  advance(30 * MINUTE);
  await settle();
  assert.equal(batch.holdsState(), false);
  assert.deepStrictEqual(batchPosts(), []);
  assert.equal(
    s.standIn.requests.some((r) => r.url.includes('_action=LOCK')),
    false,
  );
});

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
/**
 * The Streamable HTTP long session's key (spec §1.1): minted at its
 * `SessionOpen`, kept by every call carrying its handle, retired at its end
 * — `SessionClose`, or the idle bound — which drops the session's state from
 * every store the host's registry holds. A call outside a long session mints
 * none; a second `SessionOpen` is another long session with its own key.
 *
 * Runs in `npm test` over real sockets against the ADT stand-in; no system.
 * The bound's timer is held here and run by `advance`; every other timer is
 * the real one.
 */
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  LiveSessionKeys,
  type SessionKey,
  type SessionScopedStore,
} from '@mcp-abap-adt/lib/state';
import { LongSessionHandlersGroup } from '../../../../src/lib/handlers/groups/LongSessionHandlersGroup';
import { type HttpStand, httpStand, turns } from './shutdown/harness';

const MINUTE = 60_000;
const placeholder = { connection: undefined } as unknown as HandlerContext;

class RecordingKeys extends LiveSessionKeys {
  readonly begun: SessionKey[] = [];
  override begin(): SessionKey {
    const key = super.begin();
    this.begun.push(key);
    return key;
  }
}

const ended: SessionKey[] = [];
const store: SessionScopedStore = {
  endSession: async (key) => {
    ended.push(key);
  },
};

let s: HttpStand;
let keys: RecordingKeys;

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
  ended.length = 0;
  mock.method(console, 'error', () => {});
  keys = new RecordingKeys({ stores: [store] });
  s = await httpStand({
    stateIdleMinutes: 30,
    server: { liveSessionKeys: keys },
    groups: [new LongSessionHandlersGroup(placeholder)],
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
  await s.close();
  mock.restoreAll();
});

const settle = () => turns(40);
const handleOf = (text: string): string =>
  (JSON.parse(text) as { state_handle: string }).state_handle;

function onlyKey(): SessionKey {
  assert.equal(keys.begun.length, 1);
  const [key] = keys.begun;
  assert.ok(key);
  return key;
}

it('a call outside a long session mints no key', async () => {
  const probed = await s.call('ProbeAdt', { id: 'one' });
  assert.equal(probed.isError, false);
  await settle();
  assert.deepStrictEqual(keys.begun, []);
});

it('SessionOpen mints the key; its calls keep it; SessionClose retires it and ends its store state', async () => {
  const handle = handleOf((await s.call('SessionOpen', {})).text);
  const key = onlyKey();
  assert.equal(keys.isLive(key), true);
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  await s.call('SessionOpen', { state_handle: handle });
  assert.equal(keys.begun.length, 1);
  assert.equal(keys.isLive(key), true);

  const closed = await s.call('SessionClose', { state_handle: handle });
  assert.equal(closed.isError, false);
  await settle();
  assert.equal(keys.isLive(key), false);
  assert.deepStrictEqual(ended, [key]);
});

it('the idle bound ends the long session: its key retired and its store state ended', async () => {
  const handle = handleOf((await s.call('SessionOpen', {})).text);
  await s.call('ProbeAdt', { id: 'one', state_handle: handle });
  const key = onlyKey();
  advance(30 * MINUTE);
  await settle();
  assert.equal(s.standIn.logoffs(), 1);
  assert.equal(keys.isLive(key), false);
  assert.deepStrictEqual(ended, [key]);
});

it('two SessionOpens are two long sessions: two keys, and one close ends only its own', async () => {
  const one = handleOf((await s.call('SessionOpen', {})).text);
  await s.call('SessionOpen', {});
  assert.equal(keys.begun.length, 2);
  const [first, second] = keys.begun;
  assert.ok(first && second);
  assert.notEqual(first, second);
  await s.call('SessionClose', { state_handle: one });
  await settle();
  assert.deepStrictEqual(ended, [first]);
  assert.equal(keys.isLive(second), true);
});

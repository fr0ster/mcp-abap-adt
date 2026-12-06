/**
 * The SSE long session's key (spec §1.1, "SSE and the idle bound"): the
 * client's SSE connection is one long session — its key minted with the
 * connection's instance, live until the connection closes. The idle bound
 * ends the held SAP state (the lock, logged off) and nothing else: the key
 * stays live and what the session keeps in a store stays. The connection's
 * close retires the key and drops the session's state from every store; a
 * reconnect is a new long session with a new key and inherits nothing.
 *
 * Runs in `npm test` against the ADT stand-in; no system. The bound's timer
 * is held here and run by `expire()`; every other timer is the real one.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { CompactModifyHandlersGroup } from '@mcp-abap-adt/compact-modify';
import { noConnectionContext } from '@mcp-abap-adt/lib/handlers';
import { LiveSessionKeys, type SessionKey } from '@mcp-abap-adt/lib/state';
import { isLogoff } from '../../../../src/__tests__/helpers/adtStandIn';
import { type SseStand, sseStand, turns, until } from './shutdown/harness';

const MINUTE = 60_000;

/** A store of one record per key, as a session resource store keeps them. */
function recordStore() {
  const records = new Map<SessionKey, string>();
  const ended: SessionKey[] = [];
  return {
    records,
    ended,
    endSession: async (key: SessionKey) => {
      ended.push(key);
      records.delete(key);
    },
  };
}

/** The registry the host hands its instances, recording each key it mints. */
class RecordingKeys extends LiveSessionKeys {
  readonly begun: SessionKey[] = [];
  override begin(): SessionKey {
    const key = super.begin();
    this.begun.push(key);
    return key;
  }
}

let s: SseStand;
let store: ReturnType<typeof recordStore>;
let keys: RecordingKeys;
let bound: Array<{ run: () => void; timer: ReturnType<typeof setTimeout> }>;
const realSetTimeout = global.setTimeout;
const realClearTimeout = global.clearTimeout;

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  bound = [];
  mock.method(
    global,
    'setTimeout',
    (
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...rest: unknown[]
    ) => {
      if (typeof ms === 'number' && ms === 30 * MINUTE) {
        const timer = realSetTimeout(() => {}, ms);
        timer.unref();
        bound.push({ run: () => callback(...rest), timer });
        return timer;
      }
      return realSetTimeout(callback, ms, ...rest);
    },
  );
  mock.method(global, 'clearTimeout', (timer?: NodeJS.Timeout) => {
    bound = bound.filter((each) => each.timer !== timer);
    realClearTimeout(timer);
  });
  store = recordStore();
  keys = new RecordingKeys({ stores: [store] });
  s = await sseStand({
    server: { stateIdleMinutes: 30, liveSessionKeys: keys },
    groups: [new CompactModifyHandlersGroup(noConnectionContext())],
  });
});

afterEach(async () => {
  mock.restoreAll();
  await s.close();
});

function expire(): void {
  const last = bound.pop();
  if (last === undefined) throw new Error('no idle bound is armed');
  realClearTimeout(last.timer);
  last.run();
}

const logoffs = () => s.standIn.requests.filter((r) => isLogoff(r.url)).length;

/** The one key minted since `from`. */
function keyMinted(from: number): SessionKey {
  const minted = keys.begun.slice(from);
  assert.equal(minted.length, 1);
  const [key] = minted;
  assert.ok(key);
  return key;
}

it('the idle bound ends the lock and keeps the session: its key live, its kept state kept; the close then drops all of it', async () => {
  const connection = await s.open();
  const key = keyMinted(0);
  assert.equal(keys.isLive(key), true);
  // What the session keeps in a store, through the one port.
  await keys.operate(key, async () => {
    store.records.set(key, 'kept answer');
  });
  await connection.call(
    'HandlerLock',
    { object_type: 'CLASS', object_name: 'ZCL_KEYS' },
    1,
  );
  assert.equal((await connection.answer(1)).isError, false);
  await turns(20);

  expire();
  await until(() => logoffs() === 1);
  await turns(20);
  // Held SAP state ended; the long session did not.
  assert.equal(keys.isLive(key), true);
  assert.deepStrictEqual(store.ended, []);
  assert.equal(
    await keys.operate(key, async () => store.records.get(key)),
    'kept answer',
  );

  connection.close();
  await until(() => store.ended.length === 1);
  assert.deepStrictEqual(store.ended, [key]);
  assert.equal(keys.isLive(key), false);
  assert.equal(store.records.has(key), false);
});

it('a reconnect is a new long session: a new key, and nothing of the old one', async () => {
  const first = await s.open();
  const old = keyMinted(0);
  await keys.operate(old, async () => {
    store.records.set(old, 'old');
  });
  first.close();
  await until(() => store.ended.length === 1);

  await s.open();
  const fresh = keyMinted(1);
  assert.notEqual(fresh, old);
  assert.equal(keys.isLive(fresh), true);
  assert.equal(keys.isLive(old), false);
  assert.equal(
    await keys.operate(fresh, async () => store.records.get(fresh)),
    undefined,
  );
  assert.deepStrictEqual([...store.records.keys()], []);
});

it('two connections are two long sessions: two keys, and one close ends only its own', async () => {
  const one = await s.open();
  const first = keyMinted(0);
  await s.open();
  const second = keyMinted(1);
  assert.notEqual(first, second);
  one.close();
  await until(() => store.ended.length === 1);
  assert.deepStrictEqual(store.ended, [first]);
  assert.equal(keys.isLive(second), true);
});

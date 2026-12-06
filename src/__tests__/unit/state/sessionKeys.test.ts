/**
 * The live session keys and the one port to the stores (spec §1.1, §2.3,
 * §2.4): a key is minted when a long session begins and retired when it
 * ends; an ordinary store operation passes only under a live key — an
 * unknown and a retired key are refused alike, `state_unavailable`, the
 * operation never called — and the server's own cleanup alone reaches a
 * retired key, in the order: runs stopped, operations in flight settled,
 * then each store's `endSession`. Runs in `npm test`; no system.
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { serverRefusalOf } from '../../../lib/auth/serverRefusal';
import {
  LiveSessionKeys,
  SESSION_KEY_DRAW_WORDS,
  type SessionKey,
  type SessionScopedStore,
} from '../../../lib/state/sessionKeys';

const turns = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

/**
 * A store of session records and global ones, as a resource store keeps
 * them: `write` under a key (global when `global`), `endSession` drops the
 * key's session records and leaves the globals.
 */
function memoryStore(order: string[] = []) {
  const session = new Map<SessionKey, string[]>();
  const globals: string[] = [];
  const store = {
    write: async (key: SessionKey, text: string, global = false) => {
      if (global) globals.push(text);
      else session.set(key, [...(session.get(key) ?? []), text]);
    },
    read: async (key: SessionKey) => [...(session.get(key) ?? []), ...globals],
    endSession: async (key: SessionKey) => {
      order.push('endSession');
      session.delete(key);
    },
    sessionKeys: () => [...session.keys()],
    globals: () => [...globals],
  };
  return store satisfies SessionScopedStore;
}

async function refusalOf(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return serverRefusalOf(error);
  }
  assert.fail('the operation was not refused');
}

const STATE_UNAVAILABLE = {
  code: 'state_unavailable',
  words: 'the session this run belonged to has ended',
};

it('a key is 128 random bits, never shown as anything else, and live from its begin', () => {
  const keys = new LiveSessionKeys();
  const one = keys.begin();
  const two = keys.begin();
  assert.match(one, /^[0-9a-f]{32}$/);
  assert.notEqual(one, two);
  assert.equal(keys.isLive(one), true);
  assert.equal(keys.isLive(two), true);
});

it('a key drawn while live is drawn again: no two live sessions share one', () => {
  let draws = 0;
  const source = () => {
    draws += 1;
    return Buffer.alloc(16, draws < 3 ? 1 : draws);
  };
  const keys = new LiveSessionKeys({ randomSource: source });
  const one = keys.begin();
  const two = keys.begin();
  assert.notEqual(one, two);
  assert.equal(draws, 3);
});

it('the port refuses an unknown key for every ordinary operation, the store never called', async () => {
  const store = memoryStore();
  const keys = new LiveSessionKeys({ stores: [store] });
  const unknown = 'f'.repeat(32) as SessionKey;
  let called = 0;
  const operations: Array<() => Promise<unknown>> = [
    () => store.write(unknown, 'a'),
    () => store.read(unknown),
    () => store.write(unknown, 'g', true),
  ];
  for (const operation of operations) {
    const refusal = await refusalOf(
      keys.operate(unknown, () => {
        called += 1;
        return operation();
      }),
    );
    assert.deepStrictEqual(refusal, STATE_UNAVAILABLE);
  }
  assert.equal(called, 0);
  assert.deepStrictEqual(store.sessionKeys(), []);
  assert.deepStrictEqual(store.globals(), []);
});

it("the port refuses a retired key for every ordinary operation, and still runs endSession for it — the server's own cleanup", async () => {
  const order: string[] = [];
  const store = memoryStore(order);
  const keys = new LiveSessionKeys({ stores: [store] });
  const key = keys.begin();
  await keys.operate(key, () => store.write(key, 'kept until the end'));
  const retired = keys.retire(key);
  assert.ok(retired);
  assert.equal(keys.isLive(key), false);
  let called = 0;
  const operations: Array<() => Promise<unknown>> = [
    () => store.write(key, 'late'),
    () => store.read(key),
    () => store.write(key, 'late global', true),
  ];
  for (const operation of operations) {
    const refusal = await refusalOf(
      keys.operate(key, () => {
        called += 1;
        return operation();
      }),
    );
    assert.deepStrictEqual(refusal, STATE_UNAVAILABLE);
  }
  assert.equal(called, 0);
  await retired.end(async () => {});
  assert.deepStrictEqual(order, ['endSession']);
  assert.deepStrictEqual(store.sessionKeys(), []);
  assert.deepStrictEqual(store.globals(), []);
});

it('a key is retired once: a second retirement finds nothing, and a second end joins the first', async () => {
  const order: string[] = [];
  const keys = new LiveSessionKeys({ stores: [memoryStore(order)] });
  const key = keys.begin();
  const retired = keys.retire(key);
  assert.ok(retired);
  assert.equal(keys.retire(key), undefined);
  const first = retired.end(async () => {});
  assert.equal(
    retired.end(async () => {}),
    first,
  );
  await first;
  assert.deepStrictEqual(order, ['endSession']);
});

it("a new session inherits nothing: another key, and the ended one's records gone", async () => {
  const store = memoryStore();
  const keys = new LiveSessionKeys({ stores: [store] });
  const first = keys.begin();
  await keys.operate(first, () => store.write(first, 'first'));
  await keys.retire(first)?.end(async () => {});
  const second = keys.begin();
  assert.notEqual(second, first);
  assert.deepStrictEqual(
    await keys.operate(second, () => store.read(second)),
    [],
  );
});

it('the end leaves the globals: a global written in the session stays for every other', async () => {
  const store = memoryStore();
  const keys = new LiveSessionKeys({ stores: [store] });
  const one = keys.begin();
  const other = keys.begin();
  await keys.operate(one, () => store.write(one, 'session'));
  await keys.operate(one, () => store.write(one, 'global', true));
  await keys.retire(one)?.end(async () => {});
  assert.deepStrictEqual(store.sessionKeys(), []);
  assert.deepStrictEqual(await keys.operate(other, () => store.read(other)), [
    'global',
  ]);
});

it('the end runs in order: runs stopped, operations in flight settled, then endSession — the late write is dropped, nothing of the key survives', async () => {
  const order: string[] = [];
  const store = memoryStore(order);
  const keys = new LiveSessionKeys({ stores: [store] });
  const key = keys.begin();
  // A run's write in flight when the session ends: it completes.
  let finishWrite: () => void = () => {};
  const inFlight = keys.operate(
    key,
    () =>
      new Promise<void>((resolve) => {
        finishWrite = () => {
          order.push('write done');
          void store.write(key, 'answer').then(resolve);
        };
      }),
  );
  const retired = keys.retire(key);
  assert.ok(retired);
  let stopRuns: () => void = () => {};
  const ended = retired.end(
    () =>
      new Promise<void>((resolve) => {
        stopRuns = () => {
          order.push('runs stopped');
          resolve();
        };
      }),
  );
  await turns();
  assert.deepStrictEqual(order, []);
  stopRuns();
  await turns();
  // Runs stopped, the write still in flight: no endSession yet.
  assert.deepStrictEqual(order, ['runs stopped']);
  finishWrite();
  await inFlight;
  await ended;
  assert.deepStrictEqual(order, ['runs stopped', 'write done', 'endSession']);
  assert.deepStrictEqual(store.sessionKeys(), []);
});

it("the session ends while a run starts: the start's record, written in flight, is dropped by the end", async () => {
  const store = memoryStore();
  const keys = new LiveSessionKeys({ stores: [store] });
  const key = keys.begin();
  let reserve: () => void = () => {};
  const starting = keys.operate(
    key,
    () =>
      new Promise<void>((resolve) => {
        reserve = () => void store.write(key, 'reserved').then(resolve);
      }),
  );
  const ended = keys.retire(key)?.end(async () => {});
  reserve();
  await starting;
  await ended;
  assert.deepStrictEqual(store.sessionKeys(), []);
});

it('a global write in flight when the session ends completes and stays', async () => {
  const store = memoryStore();
  const keys = new LiveSessionKeys({ stores: [store] });
  const key = keys.begin();
  let land: () => void = () => {};
  const writing = keys.operate(
    key,
    () =>
      new Promise<void>((resolve) => {
        land = () => void store.write(key, 'global', true).then(resolve);
      }),
  );
  const ended = keys.retire(key)?.end(async () => {});
  land();
  await writing;
  await ended;
  assert.deepStrictEqual(store.globals(), ['global']);
});

it('an operation in flight that fails still settles the wait, and its failure is its caller’s', async () => {
  const order: string[] = [];
  const keys = new LiveSessionKeys({ stores: [memoryStore(order)] });
  const key = keys.begin();
  let fail: () => void = () => {};
  const failing = keys.operate(
    key,
    () =>
      new Promise<void>((_, reject) => {
        fail = () => reject(new Error('store down'));
      }),
  );
  const rejected = assert.rejects(failing, /store down/);
  const ended = keys.retire(key)?.end(async () => {});
  await turns();
  assert.deepStrictEqual(order, []);
  fail();
  await rejected;
  await ended;
  assert.deepStrictEqual(order, ['endSession']);
});

it("one store's failed endSession does not skip the others; it is reported in fixed words", async () => {
  const errors: string[] = [];
  const order: string[] = [];
  const failing: SessionScopedStore = {
    endSession: async () => {
      throw new Error('secret-bearing text');
    },
  };
  const keys = new LiveSessionKeys({
    stores: [failing, memoryStore(order)],
    logger: { error: (message) => errors.push(message) },
  });
  const key = keys.begin();
  await keys.retire(key)?.end(async () => {});
  assert.deepStrictEqual(order, ['endSession']);
  assert.deepStrictEqual(errors, [
    "session end: a store could not drop the ended session's state",
  ]);
});

it('a run stop that fails changes nothing of the end', async () => {
  const order: string[] = [];
  const keys = new LiveSessionKeys({ stores: [memoryStore(order)] });
  const key = keys.begin();
  await keys.retire(key)?.end(async () => {
    throw new Error('stop failed');
  });
  assert.deepStrictEqual(order, ['endSession']);
});

it('two registries share nothing: a key of one is not live in the other', () => {
  const one = new LiveSessionKeys();
  const two = new LiveSessionKeys();
  const key = one.begin();
  assert.equal(two.isLive(key), false);
  assert.equal(two.retire(key), undefined);
});

it('a random source that answers the wrong length is refused at once, never drawn from again', () => {
  let draws = 0;
  const keys = new LiveSessionKeys({
    randomSource: () => {
      draws += 1;
      return Buffer.alloc(8, draws);
    },
  });
  assert.throws(() => keys.begin(), { message: SESSION_KEY_DRAW_WORDS });
  assert.equal(draws, 1);
});

/**
 * An instance's long session and its key (spec §1.1, §2.4):
 *
 * - an instance that is its long session (stdio's, an SSE connection's, an
 *   embedder's) gets its key from the host's registry at construction; one
 *   with a `longSession` (Streamable HTTP) only when the session opens; the
 *   routing server (`beginsLongSession: false`) never;
 * - the key lives as long as the session: a handle redraw of the instance's
 *   state and the end of one part of the state (a lock released) keep it;
 * - the session's end retires it first, stops the session's runs, then ends
 *   its state in each store — the instance close, and an HTTP long session
 *   let go by the state's disposal (the idle bound's, the pool's), whose end
 *   the terminal close awaits.
 *
 * Runs in `npm test`; no system and no connection.
 */

import assert from 'node:assert/strict';
import { beforeEach, it } from 'node:test';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { closeInstance } from '../../../lib/instanceClose';
import type { HeldLocks } from '../../../lib/state/heldLocks';
import type { StatePart } from '../../../lib/state/InstanceState';
import {
  LongSession,
  type LongSessionPort,
} from '../../../lib/state/longSession';
import {
  LiveSessionKeys,
  type SessionKey,
  type SessionScopedStore,
} from '../../../lib/state/sessionKeys';

const silent = { info() {}, debug() {}, warn() {}, error() {} };

const turns = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

class RecordingKeys extends LiveSessionKeys {
  readonly begun: SessionKey[] = [];
  override begin(): SessionKey {
    const key = super.begin();
    this.begun.push(key);
    return key;
  }
}

/** What the end did, in order. */
let order: string[];
/** Lets the session's script runs finish stopping (the last stop asked). */
let runsStop: () => void;
/** Every stop asked, in order. */
let stops: Array<() => void>;

function recordingStore(): SessionScopedStore {
  return {
    endSession: async (key) => {
      order.push(`endSession ${key.length}`);
    },
  };
}

class TestServer extends BaseMcpServer {
  constructor(
    keys: LiveSessionKeys,
    extra: { longSession?: LongSession; beginsLongSession?: false } = {},
  ) {
    super({
      name: 'session-key-test',
      systemType: 'onprem',
      version: '1.0.0',
      logger: silent,
      stateLogger: { error() {} },
      liveSessionKeys: keys,
      ...extra,
    });
  }
  locks(): HeldLocks {
    return this.heldLocks;
  }
  /** The session tools' port, as `SessionOpen` reaches it. */
  port(): LongSessionPort {
    const port = (this as unknown as { longSessionPort?: LongSessionPort })
      .longSessionPort;
    assert.ok(port);
    return port;
  }
  /** The session's script runs stop when the test lets them. */
  override cutScriptRuns(): Promise<void> {
    order.push('runs stopping');
    return new Promise((resolve) => {
      runsStop = () => {
        order.push('runs stopped');
        resolve();
      };
      stops.push(runsStop);
    });
  }
}

/** A part that holds until `empty()`. */
function part() {
  let holding = true;
  const listeners: Array<() => void> = [];
  const self: StatePart & { empty(): void } = {
    holdsState: () => holding,
    pending: () => false,
    failures: () => [],
    observe: (listener) => {
      listeners.push(listener);
    },
    dispose: async () => {
      self.empty();
    },
    empty: () => {
      holding = false;
      for (const listener of listeners) listener();
    },
  };
  return self;
}

beforeEach(() => {
  resetProcessLatchForTests();
  order = [];
  runsStop = () => {};
  stops = [];
});

it("an instance that is its long session gets its key from the host's registry at its start", () => {
  const keys = new RecordingKeys();
  const server = new TestServer(keys);
  assert.deepStrictEqual(keys.begun, [server.sessionKey]);
  assert.ok(server.sessionKey !== undefined && keys.isLive(server.sessionKey));
});

it('the routing server begins no long session: no key', () => {
  const keys = new RecordingKeys();
  const server = new TestServer(keys, { beginsLongSession: false });
  assert.equal(server.sessionKey, undefined);
  assert.deepStrictEqual(keys.begun, []);
});

it('two instances of one host are two long sessions: two keys', () => {
  const keys = new RecordingKeys();
  const one = new TestServer(keys);
  const two = new TestServer(keys);
  assert.notEqual(one.sessionKey, two.sessionKey);
  assert.equal(keys.begun.length, 2);
});

it('a handle redraw keeps the key', () => {
  const keys = new RecordingKeys();
  const server = new TestServer(keys);
  const key = server.sessionKey;
  const handle = server.stateHandle;
  const held = part();
  server.state.attach(held);
  server.state.endWhenEmpty();
  held.empty();
  assert.notEqual(server.stateHandle, handle);
  assert.equal(server.sessionKey, key);
  assert.ok(key !== undefined && keys.isLive(key));
});

it('ending one part of the state keeps the session: a lock released, its key the same and live', () => {
  const keys = new RecordingKeys({ stores: [recordingStore()] });
  const server = new TestServer(keys);
  const key = server.sessionKey;
  server.locks().hold('LOCK_HANDLE');
  server.locks().release('LOCK_HANDLE');
  assert.equal(server.holdsState(), false);
  assert.equal(server.sessionKey, key);
  assert.ok(key !== undefined && keys.isLive(key));
  assert.deepStrictEqual(order, []);
});

it("the instance close retires the key first, then the session's store state ends only after its runs stopped", async () => {
  const keys = new RecordingKeys({ stores: [recordingStore()] });
  const server = new TestServer(keys);
  const key = server.sessionKey;
  assert.ok(key);
  const closing = closeInstance(server);
  // Retired in the close's tick: an ordinary operation is refused at once.
  assert.equal(keys.isLive(key), false);
  assert.equal(server.sessionKey, undefined);
  await turns();
  assert.deepStrictEqual(order, ['runs stopping']);
  runsStop();
  await closing;
  assert.deepStrictEqual(order, [
    'runs stopping',
    'runs stopped',
    'endSession 32',
  ]);
});

it('a long session given to the instance gets its key at its open, not before; an open session opened again keeps it', () => {
  const keys = new RecordingKeys();
  const server = new TestServer(keys, { longSession: new LongSession() });
  assert.equal(server.sessionKey, undefined);
  server.port().open();
  const key = server.sessionKey;
  assert.deepStrictEqual(keys.begun, [key]);
  server.port().open();
  assert.deepStrictEqual(keys.begun, [key]);
});

it("an HTTP long session let go by the state's disposal ends: key retired, runs stopped, then the store state — the terminal close awaits it", async () => {
  const keys = new RecordingKeys({ stores: [recordingStore()] });
  const server = new TestServer(keys, { longSession: new LongSession() });
  server.port().open();
  const key = server.sessionKey;
  assert.ok(key);
  await server.dispose();
  assert.equal(keys.isLive(key), false);
  assert.equal(server.sessionKey, undefined);
  let closed = false;
  const terminal = server.terminalClose().then(() => {
    closed = true;
  });
  await turns();
  assert.equal(closed, false);
  assert.deepStrictEqual(order, ['runs stopping']);
  runsStop();
  await terminal;
  assert.deepStrictEqual(order, [
    'runs stopping',
    'runs stopped',
    'endSession 32',
  ]);
});

it('a reopened HTTP instance is a new long session: a new key', async () => {
  const keys = new RecordingKeys();
  const server = new TestServer(keys, { longSession: new LongSession() });
  server.port().open();
  const first = server.sessionKey;
  const disposed = server.dispose();
  runsStop();
  await disposed;
  server.port().open();
  assert.notEqual(server.sessionKey, first);
  assert.equal(keys.begun.length, 2);
});

it('an HTTP instance whose long sessions ended twice on their own: the terminal close awaits both ends, not only the last', async () => {
  const keys = new RecordingKeys({ stores: [recordingStore()] });
  const server = new TestServer(keys, { longSession: new LongSession() });
  server.port().open();
  await server.dispose();
  server.port().open();
  await server.dispose();
  assert.equal(stops.length, 2);
  let closed = false;
  const terminal = server.terminalClose().then(() => {
    closed = true;
  });
  stops[1]?.();
  await turns();
  assert.equal(closed, false);
  stops[0]?.();
  await terminal;
  assert.equal(order.filter((step) => step.startsWith('endSession')).length, 2);
});

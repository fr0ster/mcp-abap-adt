/**
 * A closed instance opens and owns no new connection: once its
 * latch is set — its close (`closeInstance`) or the process's shutdown
 * (`latch()`) — the terminal close has swept what it owned, so a running
 * tool's next step that would open a fresh connection is refused
 * (`ClosedInstanceRefusal`, answered as the shutdown refusal) before anything
 * is built or sent: the host's factory is not called, nothing is connected,
 * nothing is owned. A latch that closes while the factory or the connect
 * runs ends that connection (its one logoff) and refuses the same way.
 * Another instance is untouched.
 */

import assert from 'node:assert/strict';
import { after, beforeEach, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import {
  latch,
  resetProcessLatchForTests,
  shutdownRefusal,
} from '../../lib/activeTools';
import {
  ClosedInstanceRefusal,
  failureOf,
  INSTANCE_CLOSED_WORDS,
  isClosedInstanceRefusal,
} from '../../lib/auth/failures';
import { closeInstance } from '../../lib/instanceClose';
import {
  hasCleanupPermit,
  own,
  ownedConnections,
  refuseIfClosed,
  runAsOwner,
  withCleanupPermit,
} from '../../lib/ownedConnections';
import {
  openFreshConnection,
  registerFreshConnectionFactory,
} from '../../lib/packageSessions';
import { assertThrows, rejectionOf } from '../helpers/assertions';

const turns = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

interface Fake {
  connects: number;
  logoffs: number;
  connection: IAbapConnection;
  /** Resolves a held `connect()`. */
  connected: () => void;
}

function fake(holdConnect = false, rejectAfterHold = false): Fake {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const self: Fake = {
    connects: 0,
    logoffs: 0,
    connected: () => release(),
    connection: {} as IAbapConnection,
  };
  self.connection = {
    connect: async () => {
      self.connects += 1;
      if (holdConnect) await held;
      if (rejectAfterHold) throw new Error('connect abandoned');
    },
    disconnect: async () => {
      self.logoffs += 1;
    },
  } as unknown as IAbapConnection;
  return self;
}

function closable() {
  return { letGoOfState: () => {}, close: async () => {} };
}

/** An injected main connection whose host's factory hands out `fresh`. */
function injected(make: () => Promise<IAbapConnection>) {
  const main = {} as IAbapConnection;
  const calls = { count: 0 };
  registerFreshConnectionFactory(main, async () => {
    calls.count += 1;
    return make();
  });
  return { main, calls };
}

beforeEach(() => resetProcessLatchForTests());
after(() => resetProcessLatchForTests());

it('after the instance close: refused before the factory is called, nothing owned; answered as instance_closed', async () => {
  const instance = closable();
  const fresh = fake();
  const { main, calls } = injected(async () => fresh.connection);
  await closeInstance(instance);

  let thrown: unknown;
  await runAsOwner(instance, async () => {
    try {
      await openFreshConnection(main, undefined);
    } catch (error) {
      thrown = error;
    }
  });
  assert.equal(isClosedInstanceRefusal(thrown), true);
  assert.equal(calls.count, 0);
  assert.equal(fresh.connects, 0);
  assert.deepStrictEqual(ownedConnections(instance), []);
  // The server keeps running: its own refusal, not the shutdown's.
  assert.deepStrictEqual(failureOf(thrown), {
    error: 'instance_closed',
    message: INSTANCE_CLOSED_WORDS,
  });
  // Forged: the same name and message are not the refusal.
  assert.equal(
    isClosedInstanceRefusal(Object.assign(new Error(''), { name: 'x' })),
    false,
  );
});

it('after the process latch: refused, outside a call and inside one', async () => {
  const instance = closable();
  const fresh = fake();
  const { main, calls } = injected(async () => fresh.connection);
  latch();
  assertThrows(() => refuseIfClosed(), ClosedInstanceRefusal);
  // A real shutdown keeps the shutdown refusal.
  let thrown: unknown;
  try {
    refuseIfClosed();
  } catch (error) {
    thrown = error;
  }
  assert.deepStrictEqual(failureOf(thrown), shutdownRefusal());
  assert.ok(
    (await rejectionOf(
      runAsOwner(instance, () => openFreshConnection(main, undefined)),
    )) instanceof ClosedInstanceRefusal,
  );
  assert.equal(calls.count, 0);
  assert.deepStrictEqual(ownedConnections(), []);
});

it('the close comes while the factory runs: the handed connection is logged off, never connected, never owned', async () => {
  const instance = closable();
  const fresh = fake();
  let hand: () => void = () => {};
  const handed = new Promise<void>((resolve) => {
    hand = resolve;
  });
  const { main, calls } = injected(async () => {
    await handed;
    return fresh.connection;
  });
  const opening = runAsOwner(instance, () =>
    openFreshConnection(main, undefined),
  );
  const refused = rejectionOf(opening);
  await turns();
  assert.equal(calls.count, 1);
  await closeInstance(instance);
  hand();
  assert.ok((await refused) instanceof ClosedInstanceRefusal);
  assert.equal(fresh.connects, 0);
  assert.equal(fresh.logoffs, 1);
  assert.deepStrictEqual(ownedConnections(instance), []);
});

it('the close comes while the connect runs: swept with the rest, one logoff, the caller refused once it settles', async () => {
  const instance = closable();
  const fresh = fake(true);
  const { main } = injected(async () => fresh.connection);
  const opening = runAsOwner(instance, () =>
    openFreshConnection(main, undefined),
  );
  const refused = rejectionOf(opening);
  await turns();
  assert.equal(fresh.connects, 1);
  assert.deepStrictEqual(ownedConnections(instance), [fresh.connection]);
  await closeInstance(instance);
  assert.equal(fresh.logoffs, 1);
  fresh.connected();
  assert.ok((await refused) instanceof ClosedInstanceRefusal);
  // Joined, never a second `disconnect()`.
  assert.equal(fresh.logoffs, 1);
  assert.deepStrictEqual(ownedConnections(instance), []);
});

it('the close comes while the connect runs and the connect then REJECTS (connection 17 abandons it): the caller gets the refusal, not the connect error; one logoff', async () => {
  const instance = closable();
  const fresh = fake(true, true);
  const { main } = injected(async () => fresh.connection);
  const opening = runAsOwner(instance, () =>
    openFreshConnection(main, undefined),
  );
  const refused = rejectionOf(opening);
  await turns();
  assert.equal(fresh.connects, 1);
  await closeInstance(instance);
  fresh.connected();
  assert.ok((await refused) instanceof ClosedInstanceRefusal);
  assert.equal(fresh.logoffs, 1);
  assert.deepStrictEqual(ownedConnections(instance), []);
});

it('own() of a new connection for a closed instance: ended at once and refused', async () => {
  const instance = closable();
  const late = fake();
  await closeInstance(instance);
  assertThrows(
    () => own(late.connection, { owner: instance, role: 'state' }),
    ClosedInstanceRefusal,
  );
  await turns();
  assert.equal(late.logoffs, 1);
  assert.deepStrictEqual(ownedConnections(instance), []);
});

it('another instance still opens its fresh connection', async () => {
  const closed = closable();
  const open = closable();
  const fresh = fake();
  const { main } = injected(async () => fresh.connection);
  await closeInstance(closed);
  const got = await runAsOwner(open, () =>
    openFreshConnection(main, undefined),
  );
  assert.equal(got, fresh.connection);
  assert.equal(fresh.connects, 1);
  assert.deepStrictEqual(ownedConnections(open), [fresh.connection]);
});

// --- the owner's own cleanup (a script run's debugger) -----------------------

it("a latched owner's cleanup permit admits a fresh connection, owned by that owner, connected and swept by its terminal close", async () => {
  const owner = closable();
  const fresh = fake();
  const { main } = injected(async () => fresh.connection);
  latch(owner);
  const opened = await runAsOwner(owner, () =>
    withCleanupPermit(owner, () => openFreshConnection(main, undefined)),
  );
  assert.equal(opened, fresh.connection);
  assert.equal(fresh.connects, 1);
  assert.equal(fresh.logoffs, 0);
  assert.deepEqual(ownedConnections(owner), [fresh.connection]);
  await closeInstance(owner);
  assert.equal(fresh.logoffs, 1);
});

it('the permit is its own flow only: any other open of the latched owner stays refused, and another owner has none', async () => {
  const owner = closable();
  const other = closable();
  const fresh = fake();
  const { main } = injected(async () => fresh.connection);
  latch(owner);
  latch(other);
  let inside: boolean | undefined;
  let foreign: boolean | undefined;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const cleanup = runAsOwner(owner, () =>
    withCleanupPermit(owner, async () => {
      inside = hasCleanupPermit(owner);
      foreign = hasCleanupPermit(other);
      await held;
    }),
  );
  // Outside the cleanup's flow, while it runs.
  assert.equal(hasCleanupPermit(owner), false);
  const refused = await rejectionOf(
    runAsOwner(owner, () => openFreshConnection(main, undefined)),
  );
  assert.ok(refused instanceof ClosedInstanceRefusal);
  // Another latched owner under this owner's permit: refused too.
  const refusedOther = await rejectionOf(
    runAsOwner(other, () =>
      withCleanupPermit(owner, () => openFreshConnection(main, undefined)),
    ),
  );
  assert.ok(refusedOther instanceof ClosedInstanceRefusal);
  release();
  await cleanup;
  assert.equal(inside, true);
  assert.equal(foreign, false);
  assert.equal(fresh.connects, 0);
});

it("once the process's shutdown began the permit admits nothing: the factory is not called", async () => {
  const owner = closable();
  const fresh = fake();
  const { main } = injected(async () => fresh.connection);
  latch(owner);
  latch();
  const refused = await rejectionOf(
    runAsOwner(owner, () =>
      withCleanupPermit(owner, () => {
        assert.equal(hasCleanupPermit(owner), false);
        assertThrows(() => refuseIfClosed(), ClosedInstanceRefusal);
        return openFreshConnection(main, undefined);
      }),
    ),
  );
  assert.ok(refused instanceof ClosedInstanceRefusal);
  assert.equal(fresh.connects, 0);
  assert.equal(fresh.logoffs, 0);
});

it('a shutdown that begins while a permitted connection connects ends it: the caller gets the refusal', async () => {
  const owner = closable();
  const fresh = fake(true);
  const { main } = injected(async () => fresh.connection);
  latch(owner);
  const opening = rejectionOf(
    runAsOwner(owner, () =>
      withCleanupPermit(owner, () => openFreshConnection(main, undefined)),
    ),
  );
  await turns();
  assert.equal(fresh.connects, 1);
  latch();
  fresh.connected();
  assert.ok((await opening) instanceof ClosedInstanceRefusal);
  assert.equal(fresh.logoffs, 1);
});

it("the permit ends when the cleanup settles: a descendant of its flow resumed later, after the owner's terminal close, opens nothing", async () => {
  const owner = closable();
  const fresh = fake();
  const { main, calls } = injected(async () => fresh.connection);
  latch(owner);
  let release: () => void = () => {};
  const later = new Promise<void>((resolve) => {
    release = resolve;
  });
  let descendant: Promise<unknown> = Promise.resolve();
  await runAsOwner(owner, () =>
    withCleanupPermit(owner, async () => {
      // Started inside the cleanup's flow, not awaited by it.
      descendant = rejectionOf(
        later.then(() => openFreshConnection(main, undefined)),
      );
    }),
  );
  await closeInstance(owner);
  release();
  assert.ok((await descendant) instanceof ClosedInstanceRefusal);
  assert.equal(calls.count, 0);
  assert.equal(fresh.connects, 0);
  assert.deepStrictEqual(ownedConnections(owner), []);
});

it('a permitted connection still connecting when the cleanup settles is ended, and its opener refused', async () => {
  const owner = closable();
  const fresh = fake(true);
  const { main } = injected(async () => fresh.connection);
  latch(owner);
  let opening: Promise<unknown> = Promise.resolve();
  await runAsOwner(owner, () =>
    withCleanupPermit(owner, async () => {
      opening = rejectionOf(openFreshConnection(main, undefined));
      await turns();
    }),
  );
  assert.equal(fresh.connects, 1);
  fresh.connected();
  assert.ok((await opening) instanceof ClosedInstanceRefusal);
  assert.equal(fresh.logoffs, 1);
});

/**
 * A script run's own connections on the exporter paths (spec §6.2, §6.3):
 * the run-scoped source. The first connection keeps 26.2.0's check alone
 * (its SAP user, nothing more compared), a replacement is not checked, a
 * connection that is not a new object is refused and left untouched, a
 * connection that arrives after a stop is closed, and a lock session opened
 * from the run's main connection comes from the run's factory — never from
 * one registered on the starting connection.
 *
 * Runs in the unit suite on a fake runner child (`runHarness.ts`) and fake
 * connections; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { latch } from '../../../lib/activeTools';
import { ClosedInstanceRefusal } from '../../../lib/auth/failures';
import { noopLogger } from '../../../lib/handlerLogger';
import {
  endConnection,
  isOwnedBy,
  own,
  ownedConnections,
  runAsOwner,
} from '../../../lib/ownedConnections';
import {
  connectionForPackageLock,
  freshConnectionAvailable,
  openFreshConnection,
  registerFreshConnectionFactory,
} from '../../../lib/packageSessions';
import { detachedContext } from '../../../lib/scriptRuns/dispatcher';
import { sapUserOf } from '../../../lib/scriptRuns/identity';
import {
  FRESH_CONNECTION_NOT_NEW_WORDS,
  type RunContext,
  SCRIPT_OWNER_MISMATCH_WORDS,
  ScriptStartFailure,
} from '../../../lib/scriptRuns/run';
import {
  type RunConnectionFactory,
  runConnectionSource,
} from '../../../lib/scriptRuns/runConnections';
import {
  deferred,
  type FakeConnection,
  fakeConnection,
  type Stand,
  sapConnection,
  settledWithin,
  stand,
  until,
} from './runHarness';

/** A connection of `user` on another system and client than the stand's. */
function elsewhere(name: string, user: string): FakeConnection {
  const connection = sapConnection(name, user);
  return Object.assign(connection, {
    getBaseUrl: async () => 'https://another-system.example.invalid',
    getConfig: () => ({ url: 'https://another-system', client: '999' }),
  }) as FakeConnection;
}

/**
 * The stand's run, built from a context whose connections come from a
 * run-scoped source over `factory`: the main connection and every
 * replacement attached to it, the owner check SAP's user as 26.2.0 reads it.
 */
function sourced(
  s: Stand,
  from: IAbapConnection,
  factory: RunConnectionFactory,
): {
  context: (run: object, parallelCalls: number) => RunContext;
  userReads: () => number;
} {
  let reads = 0;
  return {
    userReads: () => reads,
    context: (run, parallelCalls) => {
      const source = runConnectionSource(run, from, factory, noopLogger);
      return detachedContext(
        {
          ...s.snapshot,
          openConnection: async () => {
            const main = await source.open();
            source.attach(main);
            return main;
          },
          sapUserOf: async (connection) => {
            reads += 1;
            return sapUserOf(connection);
          },
        },
        run,
        parallelCalls,
      ).context;
    },
  };
}

describe("a run's first connection from the factory", () => {
  it("of another user fails script_owner_mismatch in 26.2.0's words", async (t) => {
    const s = stand();
    // A red case leaves no run behind.
    t.after(() => s.owner.killAll());
    const from = sapConnection('from', 'RUN_USER');
    const other = sapConnection('other', 'SOMEONE_ELSE');
    const run = sourced(s, from, async () => other);
    const started = await settledWithin(
      s.owner.start({
        instance: s.instance,
        runs: s.runs,
        script: 'return 1',
        context: run.context,
      }),
    );
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, { message: SCRIPT_OWNER_MISMATCH_WORDS });
    assert.equal(s.events.includes('fork'), false);
    // The run's own: logged off at its cleanup; `from` is never touched.
    await until(() => other.logoffs === 1);
    assert.equal(from.logoffs, 0);
  });

  it('of the same user on another system and client starts: nothing more is compared', async () => {
    const s = stand();
    const from = sapConnection('from', 'RUN_USER');
    const run = sourced(s, from, async () => elsewhere('main', 'run_user'));
    const answer = s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: run.context,
    });
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.ready();
    const started = await answer;
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    assert.equal(run.userReads(), 1);
  });

  it('a replacement of the main connection is not checked, even of another user', async () => {
    const s = stand();
    const from = sapConnection('from', 'RUN_USER');
    const made: FakeConnection[] = [];
    const run = sourced(s, from, async () => {
      const connection = sapConnection(
        `main${made.length + 1}`,
        made.length === 0 ? 'RUN_USER' : 'SOMEONE_ELSE',
        s.events,
      );
      made.push(connection);
      return connection;
    });
    const answer = s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: run.context,
    });
    await until(() => s.runner.children.length === 1);
    const child = s.runner.children[0];
    assert.ok(child !== undefined);
    child.ready();
    const started = await answer;
    assert.ok('handle' in started && started.state === 'running');
    // SAP ended the main connection's session: the next call replaces it.
    const first = made[0];
    assert.ok(first !== undefined);
    await endConnection(first);
    child.call(1, 'Echo', { text: 'after' });
    await until(() => child.sent.some((m) => m.type === 'answer'));
    assert.ok(s.events.includes('tool Echo after'));
    assert.equal(made.length, 2);
    assert.equal(run.userReads(), 1);
    assert.equal(s.seen[0]?.context.connection, made[1]);
  });
});

describe('a connection that is not a new one', () => {
  it('the starting connection itself: the start fails, the connection untouched', async () => {
    const s = stand();
    const from = sapConnection('from', 'RUN_USER');
    const run = sourced(s, from, async (given) => given);
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: run.context,
    });
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: FRESH_CONNECTION_NOT_NEW_WORDS,
    });
    assert.equal(from.logoffs, 0);
    assert.equal(ownedConnections().includes(from), false);
    assert.equal(s.events.includes('fork'), false);
  });

  it("a connection another run owns: the start fails, that run's connection untouched", async () => {
    const s = stand();
    const from = sapConnection('from', 'RUN_USER');
    const otherRun = { name: 'another run' };
    const pooled = sapConnection('pooled', 'RUN_USER');
    own(pooled, { role: 'fresh', owner: otherRun });
    const run = sourced(s, from, async () => pooled);
    const started = await s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: run.context,
    });
    assert.ok('handle' in started);
    assert.equal(started.state, 'failed');
    assert.deepEqual(started.error, {
      message: FRESH_CONNECTION_NOT_NEW_WORDS,
    });
    assert.equal(pooled.logoffs, 0);
    assert.equal(isOwnedBy(pooled, otherRun), true);
    assert.equal(from.logoffs, 0);
  });
});

describe('the run-scoped source', () => {
  it('one unrecorded object returned to two concurrent opens: the second is refused, the first kept', async () => {
    const run = { name: 'run' };
    const from = fakeConnection('from');
    const shared = fakeConnection('shared');
    const source = runConnectionSource(
      run,
      from,
      async () => shared,
      noopLogger,
    );
    const [first, second] = await settledWithin(
      Promise.allSettled([source.open(), source.open()]),
    );
    try {
      assert.equal(first?.status, 'fulfilled');
      assert.equal(
        first?.status === 'fulfilled' ? first.value : undefined,
        shared,
      );
      assert.equal(second?.status, 'rejected');
      const reason = second?.status === 'rejected' ? second.reason : undefined;
      assert.ok(
        reason instanceof ScriptStartFailure &&
          reason.words === FRESH_CONNECTION_NOT_NEW_WORDS,
      );
      assert.equal(shared.logoffs, 0);
      assert.equal(isOwnedBy(shared, run), true);
    } finally {
      await endConnection(shared);
    }
  });

  it('a connection that arrives after a stop is closed and never connected', async () => {
    const run = { name: 'run' };
    const from = fakeConnection('from');
    const late = fakeConnection('late');
    let connects = 0;
    late.connect = async () => {
      connects += 1;
    };
    const pending = deferred<IAbapConnection>();
    const source = runConnectionSource(
      run,
      from,
      () => pending.promise,
      noopLogger,
    );
    const opened = source.open();
    const refused = assert.rejects(opened, ClosedInstanceRefusal);
    // The stop latches the run first, while the factory is pending.
    latch(run);
    pending.resolve(late);
    await refused;
    await until(() => late.logoffs === 1);
    assert.equal(connects, 0);
    assert.equal(from.logoffs, 0);
  });

  it('a stopped run calls no factory', async () => {
    const run = { name: 'run' };
    latch(run);
    let calls = 0;
    const source = runConnectionSource(
      run,
      fakeConnection('from'),
      async () => {
        calls += 1;
        return fakeConnection('never');
      },
      noopLogger,
    );
    await assert.rejects(source.open(), ClosedInstanceRefusal);
    assert.equal(calls, 0);
  });

  it("a lock session from the run's main connection comes from the run's factory; the starting connection has none", async () => {
    const run = { name: 'run' };
    // Over RFC a package lock takes a session of its own; the run's
    // connections carry the transport of the starting one.
    const from = Object.assign(fakeConnection('from'), {
      getConfig: () => ({ connectionType: 'rfc' }),
    }) as FakeConnection;
    const seen: IAbapConnection[] = [];
    const made: FakeConnection[] = [];
    const source = runConnectionSource(
      run,
      from,
      async (given) => {
        seen.push(given);
        const connection = fakeConnection(`made${made.length + 1}`);
        made.push(connection);
        return connection;
      },
      noopLogger,
    );
    const main = await source.open();
    assert.equal(main, made[0]);
    assert.equal(isOwnedBy(main, run), true);
    source.attach(main);

    const lock = await runAsOwner(run, () =>
      connectionForPackageLock(main, noopLogger),
    );
    assert.equal(lock.connection, made[1]);
    assert.equal(isOwnedBy(made[1] as IAbapConnection, run), true);
    // The factory is handed the starting connection, as an identity reference.
    assert.deepEqual(seen, [from, from]);
    assert.equal(freshConnectionAvailable(from), false);
    await assert.rejects(openFreshConnection(from, noopLogger), {
      serverRefusal: 'fresh_connection_unavailable',
    });
    await lock.drop();

    // Dropped at the run's cleanup: nothing bound, nothing opened.
    source.drop();
    assert.equal(freshConnectionAvailable(main), false);
    await assert.rejects(source.open(), {
      serverRefusal: 'fresh_connection_unavailable',
    });
    assert.equal(made.length, 2);
  });

  it("is bound only to a connection its run owns, never to the starting one or another's", async () => {
    const run = { name: 'run' };
    const from = fakeConnection('from');
    own(from, { role: 'fresh', owner: run });
    const source = runConnectionSource(
      run,
      from,
      async () => fakeConnection('made'),
      noopLogger,
    );
    assert.throws(() => source.attach(from));
    const foreign = fakeConnection('foreign');
    own(foreign, { role: 'fresh', owner: { name: 'another run' } });
    assert.throws(() => source.attach(foreign));
    assert.throws(() => source.attach(fakeConnection('unowned')));
    assert.equal(freshConnectionAvailable(from), false);
    assert.equal(freshConnectionAvailable(foreign), false);
  });

  it('without a factory opens from the starting connection, owned by the run', async () => {
    const run = { name: 'run' };
    const from = fakeConnection('from');
    const sibling = fakeConnection('sibling');
    registerFreshConnectionFactory(from, async () => sibling);
    const source = runConnectionSource(run, from, undefined, noopLogger);
    const opened = await source.open();
    assert.equal(opened, sibling);
    assert.equal(isOwnedBy(sibling, run), true);
  });

  it('a factory that throws: the throw is the answer, nothing owned', async () => {
    const run = { name: 'run' };
    const failure = new Error('no logon');
    const source = runConnectionSource(
      run,
      fakeConnection('from'),
      async () => {
        throw failure;
      },
      noopLogger,
    );
    await assert.rejects(source.open(), (error) => error === failure);
    assert.deepEqual(ownedConnections(run), []);
  });

  it('refuses a connection the run already owns with the not-new words', async () => {
    const run = { name: 'run' };
    const from = fakeConnection('from');
    const once = fakeConnection('once');
    const source = runConnectionSource(run, from, async () => once, noopLogger);
    assert.equal(await source.open(), once);
    await assert.rejects(
      source.open(),
      (error) =>
        error instanceof ScriptStartFailure &&
        error.words === FRESH_CONNECTION_NOT_NEW_WORDS,
    );
    assert.equal(once.logoffs, 0);
  });
});

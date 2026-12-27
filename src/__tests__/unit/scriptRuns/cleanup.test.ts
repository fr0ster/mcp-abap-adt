/**
 * A run's cleanup and its record (spec §5.4, §5.5, §5.6, §9 Lifecycle):
 * the order — the child's exit, the logoffs, the state —; a child whose
 * exit is not confirmed and a logoff that did not complete recorded in
 * `cleanup_failures`, both staying owned and reached at shutdown; a store
 * refusing `finish` (answered from the owner with `store_failure`, then
 * discardable); a refused discard leaving the run readable; the connection
 * latch refusing a connection asked after it; a lock session the script
 * opened logged off at the end; the session-ending close cutting a run
 * (`stopped_by: 'session_closed'`) where it ends the session, and not where
 * the host connects a transport per request.
 *
 * Runs in the unit suite on a fake runner child; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { closeInstance } from '../../../lib/instanceClose';
import {
  endConnection,
  forceClose,
  ownedConnections,
} from '../../../lib/ownedConnections';
import { connectionHoldingPackageLock } from '../../../lib/packageSessions';
import {
  CHILD_NOT_ENDED_WORDS,
  LOCK_NOT_RELEASED_WORDS,
  LOGOFF_NOT_COMPLETED_WORDS,
  STORE_FAILURE_WORDS,
} from '../../../lib/scriptRuns/run';
import {
  installShutdownSequence,
  logOffAtOnce,
} from '../../../lib/shutdownSequence';
import {
  deferred,
  type FakeChild,
  type Stand,
  type StandOptions,
  settledWithin,
  stand,
  turns,
  until,
} from './runHarness';

/** The handle a lock answers on the stands (`LOCK_SUCCESS_XML`). */
const LOCK_HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';

/** An instance as a host builds one. */
class ScriptServer extends BaseMcpServer {}

async function running(
  s: Stand,
  instance?: object,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start({
    ...s.input(),
    ...(instance !== undefined ? { instance } : {}),
  });
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

describe("a run's cleanup", () => {
  it('runs in order: the child confirmed exited, then the logoffs, then the record', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.exit = ((original) =>
      function (this: FakeChild, code, signal) {
        s.events.push('exit');
        original.call(this, code, signal);
      })(child.exit);
    await s.owner.stop(handle, s.runs, 'stop');
    const at = (event: string) => s.events.indexOf(event);
    assert.ok(at('exit') >= 0);
    assert.ok(at('exit') < at('logoff main1'));
    assert.ok(at('logoff main1') < at('finish stopped'));
  });

  it('an unconfirmed exit: cleanup_failures, the child stays owned and is killed at shutdown', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.killable = false;
    await s.owner.stop(handle, s.runs, 'stop');
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.deepEqual(kept?.cleanup_failures, [CHILD_NOT_ENDED_WORDS]);
    // The record was kept; the child was not given up.
    assert.equal(s.owner.liveChildren(), 1);
    // The shutdown kills it again — at its start, and forced.
    const before = child.kills.length;
    await logOffAtOnce(s.owner);
    assert.equal(child.kills.length, before + 1);
    // Its exit, whenever it comes, releases it.
    child.exit(null, 'SIGKILL');
    assert.equal(s.owner.liveChildren(), 0);
  });

  it('an incomplete logoff: cleanup_failures, the connection stays owned and forceClose reaches it', async () => {
    const s = stand({ logoffAnswered: false });
    const { handle } = await running(s);
    await s.owner.stop(handle, s.runs, 'stop');
    const kept = await s.owner.get(handle, s.runs);
    assert.deepEqual(kept?.cleanup_failures, [LOGOFF_NOT_COMPLETED_WORDS]);
    const main = s.opened[0];
    assert.ok(main !== undefined);
    assert.ok(ownedConnections().includes(main));
    await forceClose();
    // Reached, joined: never a second logoff.
    assert.equal(main.logoffs, 1);
    assert.ok(ownedConnections().includes(main));
  });

  it('a connection without flushGoodbye: its completion is not observable — released once its logoff was written, no failure', async () => {
    const s = stand({ noFlush: true });
    const { handle } = await running(s);
    await s.owner.stop(handle, s.runs, 'stop');
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal(kept?.cleanup_failures, undefined);
    const main = s.opened[0];
    assert.ok(main !== undefined);
    assert.equal(main.logoffs, 1);
    assert.equal(ownedConnections().includes(main), false);
  });

  it('a store refusing finish: answered from the owner with store_failure, then discardable', async () => {
    const s = stand();
    s.store.finishAnswer = 'refused';
    const { handle, child } = await running(s);
    child.done({ n: 1 });
    await until(() => s.store.finished.length === 1);
    await turns();
    const answer = await s.owner.get(handle, s.runs);
    assert.equal(answer?.state, 'finished');
    assert.deepEqual(answer?.result, { n: 1 });
    assert.equal(answer?.store_failure, STORE_FAILURE_WORDS);
    // Listed as ended, from the owner.
    const listed = await s.owner.list(s.runs);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.state, 'finished');
    assert.ok(listed[0]?.ended_at !== undefined);
    // No second record anywhere.
    assert.equal(s.store.finished.length, 1);
    // A refused discard of the held record changes nothing.
    s.store.discardAnswer = 'refused';
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      refused: 'script_run_discard_failed',
    });
    assert.equal(
      (await s.owner.get(handle, s.runs))?.store_failure,
      STORE_FAILURE_WORDS,
    );
    s.store.discardAnswer = undefined;
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'discarded',
    });
    assert.equal(await s.owner.get(handle, s.runs), undefined);
  });

  it('the end of its session lets go of a run the store refused to keep: nothing of the session stays in the owner', async () => {
    for (const end of ['instance', 'session'] as const) {
      const s = stand();
      s.store.finishAnswer = 'refused';
      const mine = { name: 'mine' };
      const { child } = await running(s, mine);
      child.done({ n: 1 });
      await until(() => s.store.finished.length === 1);
      await turns();
      assert.equal(s.owner.heldRuns(), 1, `${end}: held with store_failure`);
      const key = s.runs.key;
      assert.ok(key !== undefined);
      await (end === 'instance'
        ? s.owner.cutBy(mine, 'session_closed')
        : s.owner.cutSession(key, 'session_closed'));
      assert.equal(
        s.owner.heldRuns(),
        0,
        `${end}: let go at the session's end`,
      );
    }
  });

  it('a refused discard leaves the run readable, owned and discardable again', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.done(5);
    await until(() => s.store.finished.length === 1);
    s.store.discardAnswer = 'refused';
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      refused: 'script_run_discard_failed',
    });
    assert.equal((await s.owner.get(handle, s.runs))?.result, 5);
    assert.equal((await s.owner.list(s.runs)).length, 1);
    s.store.discardAnswer = undefined;
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'discarded',
    });
  });

  it("another session's handle and an unknown one answer the same: not available", async () => {
    const s = stand();
    const { handle } = await running(s);
    // Another live session of the same SAP user.
    const other = s.otherRuns;
    assert.equal(await s.owner.get(handle, other), undefined);
    assert.deepEqual(await s.owner.list(other), []);
    assert.deepEqual(await s.owner.stop(handle, other, 'stop'), {
      refused: 'script_run_not_available',
    });
    assert.deepEqual(await s.owner.stop('UNKNOWN', s.runs, 'stop'), {
      refused: 'script_run_not_available',
    });
    // Nothing happened to the run.
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'running');
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('the connection latch refuses a connection asked after the stop', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'LateOpen', {});
    await until(() => s.events.includes('tool LateOpen'));
    await s.owner.stop(handle, s.runs, 'stop');
    s.gate.resolve();
    await until(
      () =>
        s.events.includes('late refused') || s.events.includes('late owned'),
    );
    assert.ok(s.events.includes('late refused'));
    // Refused and ended at once: nothing escapes the sweep.
    assert.ok(s.events.includes('logoff late'));
  });

  it('a lock session the script opened is logged off at the end; its lock, held with no release, is recorded not released', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Lock', {});
    await until(() => child.sent.length === 2);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    assert.ok(s.events.includes('logoff lock'));
    assert.ok(s.events.includes('logoff main1'));
    // The tool held its lock without saying how to release it: the cleanup
    // cannot release it, and says so.
    assert.deepEqual((await s.owner.get(handle, s.runs))?.cleanup_failures, [
      LOCK_NOT_RELEASED_WORDS,
    ]);
  });

  it("closeInstance cuts the runs its instance started (stopped_by: 'session_closed'), not another instance's", async () => {
    const s = stand();
    const mine = { name: 'mine' };
    const a = await running(s, mine);
    const b = await running(s);
    await closeInstance({
      letGoOfState: () => undefined,
      close: async () => undefined,
      cutScriptRuns: () => s.owner.cutBy(mine, 'session_closed'),
    });
    const cut = await s.owner.get(a.handle, s.runs);
    assert.equal(cut?.state, 'stopped');
    assert.equal(cut?.stopped_by, 'session_closed');
    assert.equal((await s.owner.get(b.handle, s.runs))?.state, 'running');
    await s.owner.stop(b.handle, s.runs, 'stop');
  });

  it('the shutdown sequence stops every run and kills every child at its start, and again when forced', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.killable = false;
    const processLike = new EventEmitter();
    let exited: number | undefined;
    const start = installShutdownSequence({
      // The orderly sequence waits; only the forced close ends it.
      run: () => new Promise(() => undefined),
      exit: (code) => {
        exited = code;
      },
      stderr: () => undefined,
      processLike,
      scriptRuns: s.owner,
    });
    try {
      void start();
      // In the trigger's tick: the run stopped, its child killed.
      assert.ok(child.kills.length >= 1);
      await until(() => s.store.finished.length === 1);
      const kept = await s.owner.get(handle, s.runs);
      assert.equal(kept?.stopped_by, 'host_shutdown');
      assert.deepEqual(kept?.cleanup_failures, [CHILD_NOT_ENDED_WORDS]);
      const before = child.kills.length;
      // A second signal: the forced close kills it again.
      processLike.emit('SIGTERM');
      await until(() => exited !== undefined);
      assert.equal(child.kills.length, before + 1);
      assert.equal(exited, 1);
    } finally {
      resetProcessLatchForTests();
      child.exit(null, 'SIGKILL');
    }
  });

  for (const [transport, endsSession] of [
    ['a transport whose close ends the session (stdio, an embedder)', true],
    ['a transport per request (Streamable HTTP)', false],
  ] as const) {
    it(`the instance's transport close: ${transport}`, async () => {
      const s = stand();
      const server = new ScriptServer({
        name: 'scripts',
        logger: noopLogger,
        scriptRunOwner: s.owner,
        transportCloseEndsSession: endsSession,
      });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'scripts', version: '1' });
      await Promise.all([
        server.connect(serverSide),
        client.connect(clientSide),
      ]);
      const { handle } = await running(s, server);
      await client.close();
      if (endsSession) {
        await until(() => s.store.finished.length === 1);
        const kept = await s.owner.get(handle, s.runs);
        assert.equal(kept?.state, 'stopped');
        assert.equal(kept?.stopped_by, 'session_closed');
      } else {
        await turns();
        assert.equal((await s.owner.get(handle, s.runs))?.state, 'running');
        await s.owner.stop(handle, s.runs, 'stop');
        await server.close();
      }
    });
  }
});

/**
 * The run's sessions' connections are opened and closed correctly (the owner's
 * hard requirement): every connection a session opens is logged off exactly
 * once on every end of the run; an open that fails leaves nothing; an open
 * that arrives after the run stopped is ended at once, never used; a spent
 * connection is ended and its replacement closed like any other.
 */
describe("a run's sessions' connections", () => {
  /** The answer the run sent for call `id`, once sent. */
  async function answerOf(child: FakeChild, id: number) {
    const sent = () =>
      child.sent.find(
        (message) => message.type === 'answer' && message.id === id,
      );
    await until(() => sent() !== undefined);
    const message = sent();
    assert.ok(message?.type === 'answer' && 'result' in message);
    const result = message.result;
    assert.ok(typeof result === 'object' && result !== null);
    return result as { isError?: boolean; content: { text: string }[] };
  }

  /** Two parallel calls on sessions 0 and 1, answered: two connections open. */
  async function burst(s: Stand, child: FakeChild, first: number) {
    const before = s.seen.length;
    child.call(first, 'Wait', {}, [], 0);
    child.call(first + 1, 'Wait', {}, [], 1);
    await until(() => s.seen.length === before + 2);
    s.gate.resolve();
    await answerOf(child, first);
    await answerOf(child, first + 1);
  }

  /** Every connection opened was logged off, each exactly once. */
  function closedOnce(s: Stand, opened: number) {
    assert.equal(s.opened.length, opened);
    assert.deepEqual(
      s.opened.map((connection) => [connection.name, connection.logoffs]),
      s.opened.map((connection) => [connection.name, 1]),
    );
    for (const connection of s.opened) {
      assert.deepEqual(
        s.events.filter((event) => event === `logoff ${connection.name}`),
        [`logoff ${connection.name}`],
      );
    }
  }

  const keyed = (options: StandOptions = {}) =>
    stand({ parallelCalls: 2, ...options });

  for (const [end, ending] of [
    [
      'a normal finish',
      async (s: Stand, child: FakeChild) => {
        child.done('done');
        await until(() => s.store.finished.length === 1);
      },
    ],
    [
      'a failed script',
      async (s: Stand, child: FakeChild) => {
        child.failed('the script threw');
        await until(() => s.store.finished.length === 1);
      },
    ],
    [
      'a stop',
      async (s: Stand, _child: FakeChild, handle: string) => {
        await s.owner.stop(handle, s.runs, 'stop');
      },
    ],
  ] as const) {
    it(`every session's connection is logged off exactly once: ${end}`, async () => {
      const s = keyed();
      const { handle, child } = await running(s);
      await burst(s, child, 1);
      await ending(s, child, handle);
      closedOnce(s, 2);
    });
  }

  it("every session's connection is logged off exactly once: the session's close", async () => {
    const s = keyed();
    const mine = { name: 'mine' };
    const { child } = await running(s, mine);
    await burst(s, child, 1);
    await closeInstance({
      letGoOfState: () => undefined,
      close: async () => undefined,
      cutScriptRuns: () => s.owner.cutBy(mine, 'session_closed'),
    });
    await until(() => s.store.finished.length === 1);
    closedOnce(s, 2);
  });

  it("every session's connection is logged off exactly once: the host's shutdown", async () => {
    const s = keyed();
    const { child } = await running(s);
    await burst(s, child, 1);
    const start = installShutdownSequence({
      run: () => new Promise(() => undefined),
      exit: () => undefined,
      stderr: () => undefined,
      processLike: new EventEmitter(),
      scriptRuns: s.owner,
    });
    try {
      void start();
      await until(() => s.store.finished.length === 1);
      closedOnce(s, 2);
    } finally {
      resetProcessLatchForTests();
    }
  });

  it('every connection is logged off exactly once: a startup failure', async () => {
    const s = keyed({ runUser: 'ANOTHER_USER' });
    const answer = await s.owner.start(s.input());
    await until(() => s.store.finished.length === 1);
    assert.ok('state' in answer);
    closedOnce(s, 1);
  });

  it('an open that fails leaves nothing: the call answers the failure, its session opens again on its next call', async () => {
    const s = keyed({ openFails: [2] });
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {});
    await until(() => s.seen.length === 1);
    child.call(2, 'Echo', { text: 'second' }, [], 1);
    const failed = await answerOf(child, 2);
    assert.equal(failed.isError, true);
    assert.ok(failed.content[0]?.text.includes('the source refused'));
    assert.equal(s.opened.length, 1);
    // The session's next call opens again: the failed open left nothing.
    child.call(3, 'Echo', { text: 'third' }, [], 1);
    const third = await answerOf(child, 3);
    assert.notEqual(third.isError, true);
    assert.equal(s.opened.length, 2);
    s.gate.resolve();
    await answerOf(child, 1);
    await s.owner.stop(handle, s.runs, 'stop');
    closedOnce(s, 2);
  });

  it('an open still pending when the run stops: its connection is ended on arrival and never used', async () => {
    const held = deferred();
    const s = keyed({ openHeld: { at: 2, gate: held.promise } });
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {});
    await until(() => s.seen.length === 1);
    child.call(2, 'Echo', { text: 'late' }, [], 1);
    await until(
      () => s.events.filter((event) => event === 'connection').length === 2,
    );
    // The run stops and its cleanup ends before the open arrives.
    await s.owner.stop(handle, s.runs, 'stop');
    await until(() => s.store.finished.length === 1);
    held.resolve();
    s.gate.resolve();
    await until(() => s.events.includes('logoff main2'));
    await turns();
    // Ended at once, never handed to a call.
    assert.deepEqual(
      s.events.filter((event) => event === 'logoff main2'),
      ['logoff main2'],
    );
    assert.equal(s.seen.length, 1);
    assert.ok(!s.events.includes('tool Echo late'));
    // Refused by the run's latch: never the session's, so only the main one counts.
    closedOnce(s, 1);
  });

  it('a spent connection is ended and replaced; the replacement is closed like any other', async () => {
    const s = keyed();
    const { handle, child } = await running(s);
    await burst(s, child, 1);
    const [first] = s.opened;
    assert.ok(first !== undefined);
    // SAP ends session 0's connection's session.
    await endConnection(first);
    // Session 0's next call replaces it on its key.
    child.call(3, 'Echo', { text: 'after' });
    await answerOf(child, 3);
    assert.equal(s.opened.length, 3);
    assert.equal(s.seen[2]?.context.connection, s.opened[2]);
    await s.owner.stop(handle, s.runs, 'stop');
    closedOnce(s, 3);
  });

  it('a session SAP ended (isConnected false) is logged off by the run itself, exactly once, and replaced', async () => {
    const s = keyed();
    const { handle, child } = await running(s);
    await burst(s, child, 1);
    const [first] = s.opened;
    assert.ok(first !== undefined);
    // SAP ended the session; nothing on the server ended the connection.
    first.isConnected = () => false;
    child.call(3, 'Echo', { text: 'after' });
    await answerOf(child, 3);
    assert.equal(s.seen[2]?.context.connection, s.opened[2]);
    await until(() => first.logoffs === 1);
    await s.owner.stop(handle, s.runs, 'stop');
    closedOnce(s, 3);
  });
});

/**
 * A script may leave an object inactive, never locked (the owner's rule):
 * the run's cleanup releases every lock the script left held, with the
 * UNLOCK of the tool that took it, in that lock's own session, and
 * only then logs that session off.
 */
describe("a run's cleanup releases the locks a script left", () => {
  const lock = { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_A' };

  async function answerOf(child: FakeChild, id: number) {
    const sent = () =>
      child.sent.find(
        (message) => message.type === 'answer' && message.id === id,
      );
    await until(() => sent() !== undefined);
    const message = sent();
    assert.ok(message?.type === 'answer' && 'result' in message);
    const result = message.result;
    assert.ok(typeof result === 'object' && result !== null);
    return result as { isError?: boolean; content: { text: string }[] };
  }

  /** A stand of bound 2 serving compact's lock tools, recording each UNLOCK by connection. */
  function lockStand(
    failUnlock: (count: number) => boolean = () => false,
    holdLocks = 1,
  ) {
    let unlocks = 0;
    let locks = 0;
    const allLocked = deferred();
    const s = stand({
      parallelCalls: 2,
      entries: compactModifyEntries(),
      beforeRequest: async (connection, url) => {
        if (url.includes('_action=LOCK')) {
          locks += 1;
          if (locks === holdLocks) allLocked.resolve();
          await allLocked.promise;
        }
        if (url.includes('_action=UNLOCK')) {
          unlocks += 1;
          s.events.push(`unlock ${connection.name}`);
          if (failUnlock(unlocks)) throw new Error('SAP refused the unlock');
        }
        if (url.includes('activation')) s.events.push('activation');
      },
    });
    return s;
  }

  /** Every connection opened was logged off exactly once. */
  function closedOnce(s: Stand) {
    for (const connection of s.opened) {
      assert.equal(connection.logoffs, 1, connection.name);
    }
  }

  async function lockedBesideAnother(s: Stand) {
    const { handle, child } = await running(s);
    // Two parallel calls on sessions 0 and 1, then a lock on session 1.
    child.call(1, 'Wait', {}, [], 0);
    child.call(2, 'Wait', {}, [], 1);
    await until(() => s.seen.length === 2);
    s.gate.resolve();
    await answerOf(child, 1);
    await answerOf(child, 2);
    child.call(3, 'HandlerWrite', lock, [], 1);
    const locked = await answerOf(child, 3);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    const locker = s.opened.find((c) =>
      c.requests.some((r) => r.url.includes('_action=LOCK')),
    );
    assert.ok(locker !== undefined);
    assert.equal(s.opened.length, 2);
    return { handle, child, locker };
  }

  for (const [end, ending] of [
    [
      'a normal end',
      async (s: Stand, child: FakeChild) => {
        child.done('done');
        await until(() => s.store.finished.length === 1);
      },
    ],
    [
      'a stop',
      async (s: Stand, _child: FakeChild, handle: string) => {
        await s.owner.stop(handle, s.runs, 'stop');
      },
    ],
  ] as const) {
    it(`${end}: the lock is released on its own connection before that connection's logoff; nothing is activated`, async () => {
      const s = lockStand();
      const { handle, child, locker } = await lockedBesideAnother(s);
      await ending(s, child, handle);
      const unlock = s.events.indexOf(`unlock ${locker.name}`);
      assert.ok(unlock >= 0, 'the unlock was sent');
      assert.ok(unlock < s.events.indexOf(`logoff ${locker.name}`));
      assert.deepEqual(
        s.events.filter((event) => event.startsWith('unlock ')),
        [`unlock ${locker.name}`],
      );
      assert.ok(!s.events.includes('activation'));
      assert.equal(
        (await s.owner.get(handle, s.runs))?.cleanup_failures,
        undefined,
      );
      closedOnce(s);
    });
  }

  it('a release that fails is recorded in its fixed words; every lock is still tried and every connection logged off', async () => {
    // Two locks, one on each session; the first UNLOCK fails.
    const s = lockStand((count) => count === 1, 2);
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', lock, [], 0);
    child.call(
      2,
      'HandlerWrite',
      { ...lock, action: 'lock', object_name: 'ZCL_B' },
      [],
      1,
    );
    await answerOf(child, 1);
    await answerOf(child, 2);
    assert.equal(s.opened.length, 2);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    assert.equal(
      s.events.filter((event) => event.startsWith('unlock ')).length,
      2,
    );
    assert.deepEqual((await s.owner.get(handle, s.runs))?.cleanup_failures, [
      LOCK_NOT_RELEASED_WORDS,
    ]);
    closedOnce(s);
  });

  it('a lock the script unlocked itself is not released again', async () => {
    const s = lockStand();
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', lock);
    const locked = await answerOf(child, 1);
    const lockHandle = JSON.parse(locked.content[0]?.text ?? '').lock_handle;
    child.call(2, 'HandlerWrite', {
      ...lock,
      action: 'unlock',
      lock_handle: lockHandle,
    });
    const unlocked = await answerOf(child, 2);
    assert.notEqual(unlocked.isError, true, unlocked.content[0]?.text);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    assert.equal(
      s.events.filter((event) => event.startsWith('unlock ')).length,
      1,
    );
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
    closedOnce(s);
  });
});

describe("a run's cleanup and the locks it cannot or must release elsewhere", () => {
  async function answerOf(child: FakeChild, id: number) {
    const sent = () =>
      child.sent.find(
        (message) => message.type === 'answer' && message.id === id,
      );
    await until(() => sent() !== undefined);
    const message = sent();
    assert.ok(message?.type === 'answer' && 'result' in message);
    const result = message.result;
    assert.ok(typeof result === 'object' && result !== null);
    return result as { isError?: boolean; content: { text: string }[] };
  }

  /** A stand recording each UNLOCK by the connection it went on. */
  function recordingStand(rfc: boolean) {
    const s = stand({
      parallelCalls: 2,
      entries: compactModifyEntries(),
      rfc,
      beforeRequest: async (connection, url) => {
        if (url.includes('_action=UNLOCK')) {
          s.events.push(`unlock ${connection.name}`);
        }
      },
    });
    return s;
  }

  it("the host's shutdown: no UNLOCK is sent, and the lock left is recorded in its fixed words", async () => {
    const s = recordingStand(false);
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    const locked = await answerOf(child, 1);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    const start = installShutdownSequence({
      run: () => new Promise(() => undefined),
      exit: () => undefined,
      stderr: () => undefined,
      processLike: new EventEmitter(),
      scriptRuns: s.owner,
    });
    try {
      void start();
      await until(() => s.store.finished.length === 1);
      assert.deepEqual(
        s.events.filter((event) => event.startsWith('unlock ')),
        [],
      );
      const kept = await s.owner.get(handle, s.runs);
      assert.equal(kept?.stopped_by, 'host_shutdown');
      assert.ok(kept?.cleanup_failures?.includes(LOCK_NOT_RELEASED_WORDS));
      for (const connection of s.opened) {
        assert.equal(connection.logoffs, 1, connection.name);
      }
    } finally {
      resetProcessLatchForTests();
    }
  });

  it('a stop while an RFC package lock is being taken: the lock granted is held, released in its own session, and its record is not left behind', async () => {
    const lockSent = deferred();
    let locking = false;
    const s = stand({
      parallelCalls: 2,
      entries: compactModifyEntries(),
      rfc: true,
      beforeRequest: async (connection, url) => {
        if (url.includes('_action=LOCK')) {
          locking = true;
          await lockSent.promise;
        }
        if (url.includes('_action=UNLOCK')) {
          s.events.push(`unlock ${connection.name}`);
        }
      },
    });
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'ZPKG',
    });
    await until(() => locking);
    const stopping = s.owner.stop(handle, s.runs, 'stop');
    // SAP grants the lock after the stop latched the run.
    lockSent.resolve();
    await settledWithin(stopping);
    const unlock = s.events.indexOf('unlock long');
    assert.ok(unlock >= 0, s.events.join(', '));
    assert.ok(unlock < s.events.indexOf('logoff long'));
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
    // The handle's session record went with the session.
    const probe = { name: 'probe' } as never;
    assert.equal(connectionHoldingPackageLock(probe, LOCK_HANDLE), probe);
  });

  it("a package lock (its own session over RFC), its session's connection replaced: released in the lock's session before that session's logoff", async () => {
    const s = recordingStand(true);
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'ZPKG',
    });
    const locked = await answerOf(child, 1);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    // The package lock lives in a session of its own.
    assert.ok(s.events.includes('connection'));
    const [main] = s.opened;
    assert.ok(main !== undefined);
    // SAP ends session 0's connection's session: replaced on its next call
    // (a read); the package lock's own session is not that one, so the lock
    // stays.
    main.isConnected = () => false;
    child.call(2, 'Echo', { text: 'after' });
    await answerOf(child, 2);
    assert.equal(s.opened.length, 2);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    const unlock = s.events.indexOf('unlock long');
    assert.ok(unlock >= 0, s.events.join(', '));
    assert.ok(unlock < s.events.indexOf('logoff long'));
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
  });
});

describe("a run's cleanup ends each session on its own", () => {
  async function answerOf(child: FakeChild, id: number) {
    const sent = () =>
      child.sent.find(
        (message) => message.type === 'answer' && message.id === id,
      );
    await until(() => sent() !== undefined);
    const message = sent();
    assert.ok(message?.type === 'answer' && 'result' in message);
    const result = message.result;
    assert.ok(typeof result === 'object' && result !== null);
    return result as { isError?: boolean; content: { text: string }[] };
  }

  /**
   * A run of bound 2 serving compact's lock tools: session 0 holds a lock
   * and has a call in flight that ignores the stop (held at SAP); with
   * `busySecond`, session 1 holds no lock and has such a call too.
   */
  async function lockedAndBusy(busySecond: boolean) {
    const s = stand({
      parallelCalls: 2,
      entries: compactModifyEntries(),
      beforeRequest: async (connection, url) => {
        if (url.includes('_action=UNLOCK')) {
          s.events.push(`unlock ${connection.name}`);
        }
      },
    });
    const { handle, child } = await running(s);
    child.call(1, 'HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    const locked = await answerOf(child, 1);
    assert.notEqual(locked.isError, true, locked.content[0]?.text);
    child.call(2, 'Wait', {}, [], 0);
    if (busySecond) child.call(3, 'Wait', {}, [], 1);
    const waits = busySecond ? 2 : 1;
    await until(
      () => s.events.filter((event) => event === 'tool Wait').length === waits,
    );
    const [first, second] = s.opened;
    assert.ok(first !== undefined);
    assert.equal(s.opened.length, busySecond ? 2 : 1);
    return { s, handle, first, second };
  }

  it("a stop: the unlocked session is logged off at once, before the locked session's call settles", async () => {
    const { s, handle, first, second } = await lockedAndBusy(true);
    assert.ok(second !== undefined);
    const stopping = s.owner.stop(handle, s.runs, 'stop');
    try {
      await until(() => s.events.includes(`logoff ${second.name}`));
      assert.ok(!s.events.includes('tool Wait answered'));
      assert.ok(!s.events.includes(`logoff ${first.name}`));
      assert.ok(!s.events.includes(`unlock ${first.name}`));
    } finally {
      s.gate.resolve();
    }
    await settledWithin(stopping);
    const unlock = s.events.indexOf(`unlock ${first.name}`);
    assert.ok(unlock > s.events.indexOf('tool Wait answered'));
    assert.ok(unlock < s.events.indexOf(`logoff ${first.name}`));
    assert.equal(
      (await s.owner.get(handle, s.runs))?.cleanup_failures,
      undefined,
    );
    for (const connection of s.opened) {
      assert.equal(connection.logoffs, 1, connection.name);
    }
  });

  it("the host's owner.killAll() cuts a cleanup waiting on a locked session: no UNLOCK, the logoff goes out, the stop's record kept", async () => {
    const { s, handle, first } = await lockedAndBusy(false);
    const stopping = s.owner.stop(handle, s.runs, 'stop');
    try {
      // The cleanup waits for the locked session's call.
      await turns();
      assert.ok(!s.events.includes(`logoff ${first.name}`));
      s.owner.killAll();
      await until(() => s.events.includes(`logoff ${first.name}`));
      await settledWithin(stopping);
      assert.deepEqual(
        s.events.filter((event) => event.startsWith('unlock ')),
        [],
      );
    } finally {
      s.gate.resolve();
    }
    // The call answering later sends no UNLOCK either.
    await until(() => s.events.includes('tool Wait answered'));
    await turns();
    assert.deepEqual(
      s.events.filter((event) => event.startsWith('unlock ')),
      [],
    );
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal(kept?.stopped_by, 'stop');
    assert.deepEqual(kept?.cleanup_failures, [LOCK_NOT_RELEASED_WORDS]);
    assert.equal(first.logoffs, 1);
  });
});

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
import { describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { closeInstance } from '../../../lib/instanceClose';
import {
  forceClose,
  logoffsAnswered,
  ownedConnections,
} from '../../../lib/ownedConnections';
import {
  CHILD_NOT_ENDED_WORDS,
  LOGOFF_NOT_COMPLETED_WORDS,
  STORE_FAILURE_WORDS,
} from '../../../lib/scriptRuns/run';
import {
  installShutdownSequence,
  logOffAtOnce,
} from '../../../lib/shutdownSequence';
import {
  type FakeChild,
  OWNER,
  type Stand,
  stand,
  turns,
  until,
} from './runHarness';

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
    await s.owner.stop(handle, OWNER, 'stop');
    const at = (event: string) => s.events.indexOf(event);
    assert.ok(at('exit') >= 0);
    assert.ok(at('exit') < at('logoff main1'));
    assert.ok(at('logoff main1') < at('finish stopped'));
  });

  it('an unconfirmed exit: cleanup_failures, the child stays owned and is killed at shutdown', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.killable = false;
    await s.owner.stop(handle, OWNER, 'stop');
    const kept = await s.owner.get(handle, OWNER);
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
    await s.owner.stop(handle, OWNER, 'stop');
    const kept = await s.owner.get(handle, OWNER);
    assert.deepEqual(kept?.cleanup_failures, [LOGOFF_NOT_COMPLETED_WORDS]);
    const main = s.opened[0];
    assert.ok(main !== undefined);
    assert.ok(ownedConnections().includes(main));
    await forceClose();
    // Reached, joined: never a second logoff.
    assert.equal(main.logoffs, 1);
    assert.ok(ownedConnections().includes(main));
  });

  it('a logoff that failed (not written): cleanup_failures, the connection stays owned and forceClose at shutdown tries it again', async () => {
    const s = stand({ logoffFailures: 1 });
    const { handle } = await running(s);
    const stderr = mock.method(process.stderr, 'write', () => true);
    try {
      await s.owner.stop(handle, OWNER, 'stop');
    } finally {
      stderr.mock.restore();
    }
    const kept = await s.owner.get(handle, OWNER);
    assert.deepEqual(kept?.cleanup_failures, [LOGOFF_NOT_COMPLETED_WORDS]);
    const main = s.opened[0];
    assert.ok(main !== undefined);
    assert.equal(main.logoffs, 1);
    assert.ok(ownedConnections().includes(main));
    await forceClose();
    // Tried again, and written this time.
    assert.equal(main.logoffs, 2);
    assert.ok(s.events.includes('logoff main1'));
    await logoffsAnswered();
    assert.equal(ownedConnections().includes(main), false);
  });

  it('a connection without flushGoodbye: its completion is not observable — released once its logoff was written, no failure', async () => {
    const s = stand({ noFlush: true });
    const { handle } = await running(s);
    await s.owner.stop(handle, OWNER, 'stop');
    const kept = await s.owner.get(handle, OWNER);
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
    const answer = await s.owner.get(handle, OWNER);
    assert.equal(answer?.state, 'finished');
    assert.deepEqual(answer?.result, { n: 1 });
    assert.equal(answer?.store_failure, STORE_FAILURE_WORDS);
    // Listed as ended, from the owner.
    const listed = await s.owner.list(OWNER);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.state, 'finished');
    assert.ok(listed[0]?.ended_at !== undefined);
    // No second record anywhere.
    assert.equal(s.store.finished.length, 1);
    // A refused discard of the held record changes nothing.
    s.store.discardAnswer = 'refused';
    assert.deepEqual(await s.owner.stop(handle, OWNER, 'stop'), {
      refused: 'script_run_discard_failed',
    });
    assert.equal(
      (await s.owner.get(handle, OWNER))?.store_failure,
      STORE_FAILURE_WORDS,
    );
    s.store.discardAnswer = undefined;
    assert.deepEqual(await s.owner.stop(handle, OWNER, 'stop'), {
      handle,
      state: 'discarded',
    });
    assert.equal(await s.owner.get(handle, OWNER), undefined);
  });

  it('a refused discard leaves the run readable, owned and discardable again', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.done(5);
    await until(() => s.store.finished.length === 1);
    s.store.discardAnswer = 'refused';
    assert.deepEqual(await s.owner.stop(handle, OWNER, 'stop'), {
      refused: 'script_run_discard_failed',
    });
    assert.equal((await s.owner.get(handle, OWNER))?.result, 5);
    assert.equal((await s.owner.list(OWNER)).length, 1);
    s.store.discardAnswer = undefined;
    assert.deepEqual(await s.owner.stop(handle, OWNER, 'stop'), {
      handle,
      state: 'discarded',
    });
  });

  it("another caller's handle and an unknown one answer the same: not available", async () => {
    const s = stand();
    const { handle } = await running(s);
    const other = { ...OWNER, user: 'SOMEONE_ELSE' };
    assert.equal(await s.owner.get(handle, other), undefined);
    assert.deepEqual(await s.owner.list(other), []);
    assert.deepEqual(await s.owner.stop(handle, other, 'stop'), {
      refused: 'script_run_not_available',
    });
    assert.deepEqual(await s.owner.stop('UNKNOWN', OWNER, 'stop'), {
      refused: 'script_run_not_available',
    });
    // Nothing happened to the run.
    assert.equal((await s.owner.get(handle, OWNER))?.state, 'running');
    await s.owner.stop(handle, OWNER, 'stop');
  });

  it('the connection latch refuses a connection asked after the stop', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'LateOpen', {});
    await until(() => s.events.includes('tool LateOpen'));
    await s.owner.stop(handle, OWNER, 'stop');
    s.gate.resolve();
    await until(
      () =>
        s.events.includes('late refused') || s.events.includes('late owned'),
    );
    assert.ok(s.events.includes('late refused'));
    // Refused and ended at once: nothing escapes the sweep.
    assert.ok(s.events.includes('logoff late'));
  });

  it('a lock session the script opened is logged off at the end', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Lock', {});
    await until(() => child.sent.length === 2);
    child.done('done');
    await until(() => s.store.finished.length === 1);
    assert.ok(s.events.includes('logoff lock'));
    assert.ok(s.events.includes('logoff main1'));
    assert.equal(
      (await s.owner.get(handle, OWNER))?.cleanup_failures,
      undefined,
    );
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
    const cut = await s.owner.get(a.handle, OWNER);
    assert.equal(cut?.state, 'stopped');
    assert.equal(cut?.stopped_by, 'session_closed');
    assert.equal((await s.owner.get(b.handle, OWNER))?.state, 'running');
    await s.owner.stop(b.handle, OWNER, 'stop');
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
      const kept = await s.owner.get(handle, OWNER);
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
    [
      'a transport whose close ends the session (stdio, SSE, an embedder)',
      true,
    ],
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
        const kept = await s.owner.get(handle, OWNER);
        assert.equal(kept?.state, 'stopped');
        assert.equal(kept?.stopped_by, 'session_closed');
      } else {
        await turns();
        assert.equal((await s.owner.get(handle, OWNER))?.state, 'running');
        await s.owner.stop(handle, OWNER, 'stop');
        await server.close();
      }
    });
  }
});

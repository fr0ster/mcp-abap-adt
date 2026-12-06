/**
 * One state machine per run (spec §5.4, §7, §9 Lifecycle): a stop wins in
 * `running` and `finishing` (a result already reported kept beside
 * `stopped`), a stop racing the script's completion, a second stop joining
 * the first, a crash, a malformed message, the in-flight call completing
 * before cleanup on a normal end and a later call never started — and a
 * computing script stopped for real (`stop a computing script`, a real
 * fork of the runner under its permission flags).
 *
 * Runs in the unit suite; the real fork is the runner of this repository's
 * test build, started by the launch the host uses.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScriptRunner } from '../../../lib/scriptRuns/run';
import {
  childEndedWords,
  MALFORMED_CHILD_MESSAGE_WORDS,
} from '../../../lib/scriptRuns/run';
import {
  type FakeChild,
  realRunner,
  type Stand,
  stand,
  until,
} from './runHarness';

/** A run started and committed on `s`: its handle and its child. */
async function running(
  s: Stand,
  script = 'return 1',
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start(s.input(script));
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

describe('a script run ends', () => {
  it('stop a computing script', async () => {
    const pids: number[] = [];
    const real = realRunner();
    const runner: ScriptRunner = {
      launch: () => {
        const child = real.launch();
        if (child.pid !== undefined) pids.push(child.pid);
        return child;
      },
      readMessage: real.readMessage,
    };
    const s = stand({ runner });
    // A script that never awaits: it computes before its first call.
    const started = await s.owner.start(s.input('while (true) {}'));
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    const stopped = await s.owner.stop(started.handle, s.runs, 'stop');
    assert.deepEqual(stopped, { handle: started.handle, state: 'stopped' });
    // Its exit was seen: the owner owns no child.
    assert.equal(s.owner.liveChildren(), 0);
    const pid = pids[0];
    assert.ok(pid !== undefined);
    assert.throws(
      () => process.kill(pid, 0),
      (error: NodeJS.ErrnoException) => error.code === 'ESRCH',
    );
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal(kept?.stopped_by, 'stop');
  });

  it('a stop in running kills the child and records stopped', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'stopped',
    });
    assert.deepEqual(child.kills, ['SIGKILL']);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal('result' in (kept ?? {}), false);
  });

  it('a stop where a second kill answers false before the exit (Windows) waits for the exit, no cleanup failure', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.windowsKill = true;
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'stopped',
    });
    // One kill taken; the cleanup awaited the exit instead of killing again.
    assert.deepEqual(child.kills, ['SIGKILL']);
    assert.equal(s.owner.liveChildren(), 0);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal('cleanup_failures' in (kept ?? {}), false);
  });

  it('a stop in running with a call in flight aborts it and does not wait for it', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {});
    await until(() => s.events.includes('tool Wait'));
    const signal = s.seen[0]?.signal;
    assert.ok(signal !== undefined);
    assert.equal(signal.aborted, false);
    const stopped = await s.owner.stop(handle, s.runs, 'stop');
    assert.deepEqual(stopped, { handle, state: 'stopped' });
    // Its signal aborted: cut where the admission function can cut it.
    assert.equal(signal.aborted, true);
    // The handler is still held: the record did not wait for it.
    assert.equal(s.events.includes('tool Wait answered'), false);
    s.gate.resolve();
    await until(() => s.events.includes('tool Wait answered'));
    // Its late answer is not sent.
    assert.equal(
      child.sent.some((message) => message.type === 'answer'),
      false,
    );
  });

  it('a stop in finishing with a call in flight keeps the result beside stopped', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    // An unawaited call, then the script returns.
    child.call(1, 'Wait', {});
    await until(() => s.events.includes('tool Wait'));
    child.done({ answer: 42 }, ['last line']);
    await until(() => child.exitCode !== null);
    // Finishing: the in-flight call holds the cleanup.
    assert.equal(s.store.finished.length, 0);
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'stopped',
    });
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.deepEqual(kept?.result, { answer: 42 });
    assert.deepEqual(kept?.log, ['last line']);
    s.gate.resolve();
  });

  it('the in-flight call completes before cleanup on a normal end; a later call is not started', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {});
    await until(() => s.events.includes('tool Wait'));
    child.done('result');
    // A call after the end: dropped unanswered, never started.
    child.call(2, 'Echo', { text: 'late' });
    await until(() => child.exitCode !== null);
    assert.equal(s.store.finished.length, 0);
    s.gate.resolve();
    await until(() => s.store.finished.length === 1);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'finished');
    assert.equal(kept?.result, 'result');
    assert.equal(kept?.calls, 1);
    assert.equal(s.events.includes('tool Echo late'), false);
    assert.ok(
      s.events.indexOf('tool Wait answered') <
        s.events.indexOf('finish finished'),
    );
  });

  it('a stop racing completion: the end that came first decides', async () => {
    // The script's end first: the stop joins and answers its state.
    const first = stand();
    const a = await running(first);
    a.child.done(7);
    const joined = await first.owner.stop(a.handle, first.runs, 'stop');
    assert.deepEqual(joined, { handle: a.handle, state: 'finished' });
    assert.equal((await first.owner.get(a.handle, first.runs))?.result, 7);
    // The stop first: the end that follows changes nothing.
    const second = stand();
    const b = await running(second);
    const stopping = second.owner.stop(b.handle, second.runs, 'stop');
    b.child.say({ type: 'done', result: 7, log: [] });
    assert.deepEqual(await stopping, { handle: b.handle, state: 'stopped' });
    const kept = await second.owner.get(b.handle, second.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal('result' in (kept ?? {}), false);
  });

  it('a second stop joins the first: one record, the first stop decides stopped_by', async () => {
    const s = stand();
    const { handle } = await running(s);
    const one = s.owner.stop(handle, s.runs, 'stop');
    const two = s.owner.cutBy(s.instance, 'session_closed');
    const three = s.owner.stop(handle, s.runs, 'stop');
    assert.deepEqual(await one, { handle, state: 'stopped' });
    await two;
    assert.deepEqual(await three, { handle, state: 'stopped' });
    assert.equal(s.store.finished.length, 1);
    assert.equal((await s.owner.get(handle, s.runs))?.stopped_by, 'stop');
  });

  it('a crash of the child ends the run failed, naming its exit', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.exit(null, 'SIGSEGV');
    await until(() => s.store.finished.length === 1);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'failed');
    assert.deepEqual(kept?.error, {
      message: childEndedWords(null, 'SIGSEGV'),
    });
  });

  it('a malformed message ends the run failed in fixed words', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.say({ type: 'call', id: 1, name: 'Echo' });
    await until(() => s.store.finished.length === 1);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'failed');
    assert.deepEqual(kept?.error, { message: MALFORMED_CHILD_MESSAGE_WORDS });
    assert.deepEqual(child.kills, ['SIGKILL']);
  });

  it('a second call while one is in flight is malformed: one call in flight per run', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {});
    await until(() => s.events.includes('tool Wait'));
    child.call(2, 'Echo', { text: 'two' });
    await until(() => s.store.finished.length === 1);
    assert.deepEqual((await s.owner.get(handle, s.runs))?.error, {
      message: MALFORMED_CHILD_MESSAGE_WORDS,
    });
    assert.equal(s.events.includes('tool Echo two'), false);
    s.gate.resolve();
  });

  it("a call's answer goes back to the child, its log lines with it", async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Echo', { text: 'hello' }, ['before the call']);
    await until(() => child.sent.length === 2);
    assert.deepEqual(child.sent[1], {
      type: 'answer',
      id: 1,
      result: {
        content: [{ type: 'text', text: 'hello' }],
      },
    });
    const answer = await s.owner.get(handle, s.runs);
    assert.equal(answer?.state, 'running');
    assert.equal(answer?.calls, 1);
    assert.deepEqual(answer?.log, ['before the call']);
    child.done();
    await until(() => s.store.finished.length === 1);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'finished');
    assert.equal('result' in (kept ?? {}), false);
  });
});

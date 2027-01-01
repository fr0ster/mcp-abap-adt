/**
 * One state machine per run (spec §5.4, §7, §9 Lifecycle): a stop wins in
 * `running` and `finishing` (a result already reported kept beside
 * `stopped`), a stop racing the script's completion, a second stop joining
 * the first, a crash, a malformed message, the in-flight call completing
 * before cleanup on a normal end and a later call never started.
 *
 * Runs in the unit suite on a fake runner. A computing script stopped for
 * real (`stop a computing script`, a real fork of the runner) is the
 * platform part: `unit/platform/scriptRuns/stateMachine.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CallAnswer } from '../../../embeddable/admission/admitAndExecute';
import {
  capabilitiesJson,
  UNKNOWN_CAPABILITIES,
} from '../../../lib/capabilities/capabilityMap';
import { withAnswerData } from '../../../lib/scriptRuns/answerData';
import {
  childEndedWords,
  MALFORMED_CHILD_MESSAGE_WORDS,
} from '../../../lib/scriptRuns/run';
import {
  deferred,
  type FakeChild,
  fakeConnection,
  type Stand,
  stand,
  turns,
  until,
} from './runHarness';

/** What a start tells `mcp.capabilities()` where no discovery was adopted. */
const NO_CAPABILITIES = capabilitiesJson(UNKNOWN_CAPABILITIES);

/** A call as the run's context received it: its signal, its answer held by the case. */
interface HeldCall {
  readonly name: string;
  readonly signal: AbortSignal;
  readonly session: number;
  readonly answer: ReturnType<typeof deferred<CallAnswer>>;
}

const textAnswer = (text: string): CallAnswer => ({
  content: [{ type: 'text', text }],
});

/**
 * A run started and committed on `s` through the start's context form: its
 * `dispatch` records the signal the run hands each call and holds the
 * call's answer until the case resolves it, one gate per call.
 */
async function contextRun(
  s: Stand,
): Promise<{ handle: string; child: FakeChild; calls: HeldCall[] }> {
  const calls: HeldCall[] = [];
  const before = s.runner.children.length;
  const answer = s.owner.start({
    instance: s.instance,
    runs: s.runs,
    script: 'return 1',
    context: () => ({
      connect: async () => fakeConnection('main', s.events),
      sameUser: async () => true,
      dispatch: (name, _args, signal, session) => {
        const held: HeldCall = {
          name,
          signal,
          session,
          answer: deferred<CallAnswer>(),
        };
        calls.push(held);
        return held.answer.promise;
      },
      endSessions: async () => true,
      heldLocks: () => ({ held: [], inFlight: 0 }),
      dispose: async () => undefined,
    }),
  });
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child, calls };
}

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

  it("a call's session reaches the dispatch as the runner named it", async () => {
    const s = stand();
    const { child, calls } = await contextRun(s);
    child.call(1, 'One', {}, [], 0);
    child.call(2, 'Two', {}, [], 3);
    await until(() => calls.length === 2);
    assert.deepEqual(
      calls.map((call) => [call.name, call.session]),
      [
        ['One', 0],
        ['Two', 3],
      ],
    );
  });

  it('two calls in flight: both dispatched before either answers; answers settled in reverse order each reach their own id', async () => {
    const s = stand();
    const { handle, child, calls } = await contextRun(s);
    child.call(1, 'One', {});
    child.call(2, 'Two', {});
    await until(() => calls.length === 2);
    // Neither answered yet: only `start` went to the child.
    assert.deepEqual(
      child.sent.map((message) => message.type),
      ['start'],
    );
    calls[1]?.answer.resolve(textAnswer('second'));
    await until(() => child.sent.length === 2);
    calls[0]?.answer.resolve(textAnswer('first'));
    await until(() => child.sent.length === 3);
    assert.deepEqual(child.sent.slice(1), [
      { type: 'answer', id: 2, result: withAnswerData(textAnswer('second')) },
      { type: 'answer', id: 1, result: withAnswerData(textAnswer('first')) },
    ]);
    assert.equal((await s.owner.get(handle, s.runs))?.calls, 2);
    child.done();
    await until(() => s.store.finished.length === 1);
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'finished');
  });

  it('a call past the bound is malformed: the run fails, the call never runs', async () => {
    const s = stand({ parallelCalls: 2 });
    const { handle, child } = await running(s);
    child.call(1, 'Wait', {}, [], 0);
    child.call(2, 'Wait', {}, [], 1);
    await until(
      () => s.events.filter((event) => event === 'tool Wait').length === 2,
    );
    child.call(3, 'Echo', { text: 'three' });
    await until(() => s.store.finished.length === 1);
    assert.deepEqual((await s.owner.get(handle, s.runs))?.error, {
      message: MALFORMED_CHILD_MESSAGE_WORDS,
    });
    assert.equal(s.events.includes('tool Echo three'), false);
    s.gate.resolve();
  });

  it('a call whose id is out of order is malformed, with calls in flight or none', async () => {
    const skipped = stand();
    const a = await running(skipped);
    a.child.call(2, 'Echo', { text: 'two' });
    await until(() => skipped.store.finished.length === 1);
    assert.deepEqual((await skipped.owner.get(a.handle, skipped.runs))?.error, {
      message: MALFORMED_CHILD_MESSAGE_WORDS,
    });
    assert.equal(skipped.events.includes('tool Echo two'), false);

    const repeated = stand();
    const b = await running(repeated);
    b.child.call(1, 'Wait', {});
    await until(() => repeated.events.includes('tool Wait'));
    b.child.call(1, 'Echo', { text: 'again' });
    await until(() => repeated.store.finished.length === 1);
    assert.deepEqual(
      (await repeated.owner.get(b.handle, repeated.runs))?.error,
      { message: MALFORMED_CHILD_MESSAGE_WORDS },
    );
    assert.equal(repeated.events.includes('tool Echo again'), false);
    repeated.gate.resolve();
  });

  it('done while calls are in flight waits for every one of them', async () => {
    const s = stand();
    const { handle, child, calls } = await contextRun(s);
    child.call(1, 'One', {});
    child.call(2, 'Two', {});
    await until(() => calls.length === 2);
    child.done('result');
    await until(() => child.exitCode !== null);
    // The first call settles: the second still holds the run.
    calls[0]?.answer.resolve(textAnswer('first'));
    await turns(50);
    assert.equal(s.store.finished.length, 0);
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'running');
    calls[1]?.answer.resolve(textAnswer('second'));
    await until(() => s.store.finished.length === 1);
    const kept = await s.owner.get(handle, s.runs);
    assert.equal(kept?.state, 'finished');
    assert.equal(kept?.result, 'result');
    assert.equal(kept?.calls, 2);
  });

  it('a stop aborts every call in flight, and none of their late answers reaches the child', async () => {
    const s = stand();
    const { handle, child, calls } = await contextRun(s);
    child.call(1, 'One', {});
    child.call(2, 'Two', {});
    child.call(3, 'Three', {});
    await until(() => calls.length === 3);
    for (const call of calls) assert.equal(call.signal.aborted, false);
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'stopped',
    });
    // The dispatch's own signal: aborted by the stop itself.
    for (const call of calls) assert.equal(call.signal.aborted, true);
    for (const call of calls) call.answer.resolve(textAnswer('late'));
    await turns(50);
    assert.deepEqual(
      child.sent.map((message) => message.type),
      ['start'],
    );
    assert.equal((await s.owner.get(handle, s.runs))?.calls, 3);
  });

  it('a run that fails aborts every call in flight, as a stop does', async () => {
    const s = stand();
    const { handle, child, calls } = await contextRun(s);
    child.call(1, 'One', {});
    child.call(2, 'Two', {});
    await until(() => calls.length === 2);
    for (const call of calls) assert.equal(call.signal.aborted, false);
    child.say({ type: 'call', id: 3, name: 'Echo' });
    await until(() => s.store.finished.length === 1);
    assert.deepEqual((await s.owner.get(handle, s.runs))?.error, {
      message: MALFORMED_CHILD_MESSAGE_WORDS,
    });
    for (const call of calls) assert.equal(call.signal.aborted, true);
    for (const call of calls) call.answer.resolve(textAnswer('late'));
    await turns(50);
    assert.deepEqual(
      child.sent.map((message) => message.type),
      ['start'],
    );
  });

  it('the start carries the bound: 16 by default, the owner’s when given', async () => {
    const plain = stand();
    const a = await running(plain);
    assert.deepEqual(a.child.sent[0], {
      type: 'start',
      script: 'return 1',
      parallelCalls: 16,
      rfc: { connected: false, modules: [] },
      temporaryObjects: {
        allowed: false,
        package: '',
        prefix: '',
        refused: 'no-permission',
      },
      writes: false,
      capabilities: NO_CAPABILITIES,
    });
    const bounded = stand({ parallelCalls: 3 });
    const b = await running(bounded);
    assert.deepEqual(b.child.sent[0], {
      type: 'start',
      script: 'return 1',
      parallelCalls: 3,
      rfc: { connected: false, modules: [] },
      temporaryObjects: {
        allowed: false,
        package: '',
        prefix: '',
        refused: 'no-permission',
      },
      writes: false,
      capabilities: NO_CAPABILITIES,
    });
  });

  it('the start says why no temporary class is allowed: ABAP Cloud where the context states it, else no permission', async () => {
    for (const [systemType, refused] of [
      ['cloud', 'abap-cloud'],
      ['onprem', 'no-permission'],
      [undefined, 'no-permission'],
    ] as const) {
      const s = stand();
      const before = s.runner.children.length;
      const answer = s.owner.start({
        instance: s.instance,
        runs: s.runs,
        script: 'return 1',
        context: () => ({
          connect: async () => fakeConnection('main', s.events),
          sameUser: async () => true,
          dispatch: async () => {
            throw new Error('no call is made');
          },
          endSessions: async () => true,
          heldLocks: () => ({ held: [], inFlight: 0 }),
          dispose: async () => undefined,
          systemType,
        }),
      });
      await until(() => s.runner.children.length > before);
      const child = s.runner.children[before];
      assert.ok(child !== undefined);
      child.ready();
      await answer;
      const sent = child.sent[0];
      assert.ok(sent !== undefined && sent.type === 'start');
      assert.deepEqual(
        sent.temporaryObjects,
        { allowed: false, package: '', prefix: '', refused },
        String(systemType),
      );
    }
  });

  it("a call's answer goes back to the child, its log lines with it", async () => {
    const s = stand();
    const { handle, child } = await running(s);
    child.call(1, 'Echo', { text: 'hello' }, ['before the call']);
    await until(() => child.sent.length === 2);
    assert.deepEqual(child.sent[1], {
      type: 'answer',
      id: 1,
      result: withAnswerData({
        content: [{ type: 'text', text: 'hello' }],
      }),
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

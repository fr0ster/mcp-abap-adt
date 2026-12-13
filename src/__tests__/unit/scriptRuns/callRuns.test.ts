/**
 * The runs of one call (RunScripts' foundation): a run started through
 * `callScriptRuns(session)` takes no place of the session's limit and leaves
 * nothing in the host's store; the owner's `list`, `get` and `stop` show and
 * touch none of it while it is held; the session's end (`cutSession`,
 * `cutBy`) and the host's shutdown (`killAll`) stop it and its call scope —
 * a scope opened before any run is held included —; a run held under a
 * stopped scope is stopped at its hold, before its program is sent; after
 * the shutdown no call opens. The owner's `scriptRunsParallel` bound:
 * default 16, a whole number of at least 1.
 *
 * Runs in the unit suite on the run harness's recording store and fake
 * children; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { latch, resetProcessLatchForTests } from '../../../lib/activeTools';
import { callScriptRuns } from '../../../lib/scriptRuns/callRuns';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { parallelCallsRefusal } from '../../../lib/scriptRuns/parallelCalls';
import { ScriptRun } from '../../../lib/scriptRuns/run';
import type {
  ScriptRunStartInput,
  StartAnswer,
} from '../../../lib/scriptRuns/start';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  type Stand,
  stand,
  until,
} from './runHarness';

/** A stand whose host store refuses every reservation (limit 0). */
function fullStand(): Stand {
  const s = stand();
  s.store.reserve = async () => {
    s.events.push('reserve');
    return { refused: 'limit' as const, limit: 0 };
  };
  return s;
}

/** The store's own operations among the stand's events. */
function storeEvents(s: Stand): string[] {
  return s.events.filter(
    (event) =>
      event === 'reserve' ||
      event === 'begin' ||
      event.startsWith('finish') ||
      event === 'discard',
  );
}

/** A call-local run started and running: its answer and its child. */
async function runningCallLocal(
  s: Stand,
  scope?: Parameters<ScriptRunOwner['start']>[0]['scope'],
): Promise<{ started: StartAnswer; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start({
    ...s.input(),
    runs: callScriptRuns(s.runs),
    callLocal: true,
    ...(scope !== undefined ? { scope } : {}),
  });
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { started, child };
}

function opened(s: Stand) {
  const scope = s.owner.openCall(s.key, s.instance);
  assert.ok(!('refused' in scope));
  return scope;
}

describe('the runs of one call', () => {
  it('run to their end while the host store refuses every reservation, and the store sees nothing', async () => {
    const s = fullStand();
    // The session's own start is refused: the store is full.
    const refused = await s.owner.start(s.input());
    assert.deepEqual(refused, { refused: 'script_run_limit', limit: 0 });
    s.events.length = 0;

    const { started, child } = await runningCallLocal(s);
    child.done(7);
    const ended = await started.ended();
    assert.equal(ended.state, 'finished');
    assert.equal(ended.result, 7);
    assert.deepEqual(storeEvents(s), []);
    assert.equal(s.owner.heldRuns(), 0);
  });

  it('are invisible to the owner’s list, get and stop while held', async () => {
    const s = stand();
    const { started, child } = await runningCallLocal(s);
    assert.equal(s.owner.heldRuns(), 1);
    assert.deepEqual(await s.owner.list(s.runs), []);
    assert.equal(await s.owner.get(started.handle, s.runs), undefined);
    assert.deepEqual(await s.owner.stop(started.handle, s.runs, 'stop'), {
      refused: 'script_run_not_available',
    });
    // Untouched: still running, its child not killed.
    assert.deepEqual(child.kills, []);
    child.done(1);
    assert.equal((await started.ended()).state, 'finished');
  });

  it('cutSession(key) stops the run and its call scope', async () => {
    const s = stand();
    const scope = opened(s);
    const { started } = await runningCallLocal(s, scope);
    await s.owner.cutSession(s.key, 'session_closed');
    const ended = await started.ended();
    assert.equal(ended.state, 'stopped');
    assert.equal(ended.stopped_by, 'session_closed');
    assert.equal(scope.stopped, true);
  });

  it('cutBy(instance) stops the run and its call scope', async () => {
    const s = stand();
    const scope = opened(s);
    const { started } = await runningCallLocal(s, scope);
    await s.owner.cutBy(s.instance, 'session_closed');
    const ended = await started.ended();
    assert.equal(ended.stopped_by, 'session_closed');
    assert.equal(scope.stopped, true);
  });

  it('killAll() stops the run and its call scope, and no call opens after it', async () => {
    const s = stand();
    const scope = opened(s);
    const { started } = await runningCallLocal(s, scope);
    s.owner.killAll();
    const ended = await started.ended();
    assert.equal(ended.stopped_by, 'host_shutdown');
    assert.equal(scope.stopped, true);
    assert.deepEqual(s.owner.openCall(s.key, s.instance), {
      refused: 'shutdown',
    });
  });

  it('a scope is stopped by its session’s end before any run is held', async () => {
    const s = stand();
    const byKey = opened(s);
    const byInstance = opened(s);
    const other = s.owner.openCall(s.otherKey, {});
    assert.ok(!('refused' in other));
    const seen: string[] = [];
    byKey.onStop((by) => seen.push(by));
    await s.owner.cutSession(s.key, 'session_closed');
    assert.equal(byKey.stopped, true);
    assert.equal(byInstance.stopped, true);
    assert.deepEqual(seen, ['session_closed']);
    // Another session's call goes on.
    assert.equal(other.stopped, false);
    const fresh = opened(s);
    await s.owner.cutBy(s.instance, 'session_closed');
    assert.equal(fresh.stopped, true);
    assert.equal(other.stopped, false);
  });

  it('a run held under a stopped scope is stopped at its hold, before its program is sent', async () => {
    const s = stand();
    const scope = opened(s);
    scope.stop();
    const answer = await s.owner.start({
      ...s.input(),
      runs: callScriptRuns(s.runs),
      callLocal: true,
      scope,
    });
    assert.ok('handle' in answer);
    assert.equal(answer.state, 'stopped');
    assert.equal((await answer.ended()).stopped_by, 'stop');
    assert.equal(s.runner.children.length, 0);
    assert.equal(s.events.includes('connection'), false);
  });

  it('a listener registered on a stopped scope runs at once, its throw contained', () => {
    const s = stand();
    const scope = opened(s);
    scope.stop('session_closed');
    const seen: string[] = [];
    assert.doesNotThrow(() =>
      scope.onStop((by) => {
        seen.push(by);
        throw new Error('the registrant’s own fault');
      }),
    );
    assert.deepEqual(seen, ['session_closed']);
  });

  it('no call opens once the shutdown latch is set', () => {
    const s = stand();
    latch();
    try {
      assert.deepEqual(s.owner.openCall(s.key, s.instance), {
        refused: 'shutdown',
      });
    } finally {
      resetProcessLatchForTests();
    }
  });

  it('a throwing scope listener neither skips the child kills nor the other listeners', async () => {
    const s = stand();
    const scope = opened(s);
    const seen: string[] = [];
    scope.onStop(() => {
      throw new Error('a listener fault');
    });
    scope.onStop((by) => seen.push(by));
    const { started, child } = await runningCallLocal(s, scope);
    // The run's own kill does not take: the owner's kill loop must reach it.
    child.killable = false;
    assert.doesNotThrow(() => s.owner.killAll());
    assert.deepEqual(child.kills, ['SIGKILL', 'SIGKILL']);
    assert.deepEqual(seen, ['host_shutdown']);
    assert.equal(scope.stopped, true);
    child.exit(null, 'SIGKILL');
    assert.equal((await started.ended()).stopped_by, 'host_shutdown');
  });

  it('a scope is the compiler’s only on a call’s run', () => {
    const s = stand();
    const scope = opened(s);
    const call: ScriptRunStartInput = {
      ...s.input(),
      callLocal: true,
      scope,
    };
    assert.equal(call.scope, scope);
    // @ts-expect-error a session's run takes no call scope
    const session: ScriptRunStartInput = { ...s.input(), scope };
    assert.equal(session.scope, scope);
  });

  it('a listener taken off before the stop is not run', () => {
    const s = stand();
    const scope = opened(s);
    const seen: string[] = [];
    const off = scope.onStop((by) => seen.push(`off ${by}`));
    scope.onStop((by) => seen.push(`kept ${by}`));
    off();
    // A second take-off changes nothing.
    off();
    scope.stop('session_closed');
    assert.deepEqual(seen, ['kept session_closed']);
  });

  it('a listener taken off by an earlier one during the stop is not run', () => {
    const s = stand();
    const scope = opened(s);
    const seen: string[] = [];
    let offLater: () => void = () => {};
    scope.onStop(() => {
      seen.push('first');
      offLater();
    });
    offLater = scope.onStop(() => seen.push('later'));
    scope.stop();
    assert.deepEqual(seen, ['first']);
  });

  it('a run that ended leaves the scope: its stop visits only the runs still held', async (t) => {
    const s = stand();
    const scope = opened(s);
    const first = await runningCallLocal(s, scope);
    const second = await runningCallLocal(s, scope);
    first.child.done(1);
    await first.started.ended();
    assert.equal(s.owner.heldRuns(), 1);
    const stops = mock.method(ScriptRun.prototype, 'stop');
    t.after(() => stops.mock.restore());
    scope.stop();
    const visited = stops.mock.calls.map(
      (call) => (call.this as ScriptRun).handle,
    );
    assert.deepEqual(visited, [second.started.handle]);
    assert.equal((await second.started.ended()).stopped_by, 'stop');
  });

  it('a close listener runs once at the close, in order, a throw telling the others all the same', () => {
    const s = stand();
    const scope = opened(s);
    const seen: string[] = [];
    scope.onClose(() => seen.push('first'));
    scope.onClose(() => {
      throw new Error('a listener fault');
    });
    scope.onClose(() => seen.push('last'));
    // Its stop is not its close: the call still runs to its end.
    scope.stop();
    assert.deepEqual(seen, []);
    scope.close();
    scope.close();
    assert.deepEqual(seen, ['first', 'last']);
  });

  it('a close listener registered on a closed scope runs at once, its throw contained', () => {
    const s = stand();
    const scope = opened(s);
    scope.close();
    const seen: string[] = [];
    scope.onClose(() => seen.push('late'));
    scope.onClose(() => {
      throw new Error('a listener fault');
    });
    assert.deepEqual(seen, ['late']);
  });

  it('a scope’s stop (the request’s abort) stops its running runs', async () => {
    const s = stand();
    const scope = opened(s);
    const { started } = await runningCallLocal(s, scope);
    scope.stop();
    const ended = await started.ended();
    assert.equal(ended.stopped_by, 'stop');
  });
});

describe("the owner's scriptRunsParallel", () => {
  const owner = (scriptRunsParallel?: number) =>
    new ScriptRunOwner({
      store: new RecordingStore([]),
      runner: fakeRunner([]),
      ...(scriptRunsParallel !== undefined ? { scriptRunsParallel } : {}),
    });

  it('defaults to 16 and keeps a given whole number', () => {
    assert.equal(owner().scriptRunsParallel, 16);
    assert.equal(owner(3).scriptRunsParallel, 3);
  });

  for (const value of [0, 1.5, -1]) {
    it(`refuses ${value}, naming scriptRunsParallel`, () => {
      assert.throws(() => owner(value), {
        name: 'RangeError',
        message: parallelCallsRefusal('scriptRunsParallel'),
      });
    });
  }
});

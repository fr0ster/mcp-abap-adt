/**
 * What a script run's debug session keeps that the model's does not
 * (`DebugSessionOptions.runOwned`), and what a refused one-request listen
 * owes: the two rules the run's cleanup rests on.
 *
 * - After a compact `end` the session holds nothing and a fresh one opens;
 *   a run's session remembers the identity the end left on the system, and
 *   its next cleanup stops that identity's listener — which deletes the
 *   breakpoints. The model's session forgets them, as before.
 * - A one-request listen SAP refuses started no listener of ours: it owes
 *   no stopListener, which would end the holder's listener and delete its
 *   breakpoints. What an arming before it owes stays owed.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DebugCleanupError,
  DebugSession,
} from '../../../lib/debugger/DebugSession';
import { describeFailures } from '../../../lib/debugger/failures';
import { assertRejects } from '../../helpers/assertions';
import { refusedResponse } from '../../helpers/fakeClient';
import {
  CONFLICT_409,
  fakeWorld,
  IDS,
  LISTEN_NOTHING,
  NOT_AUTHORIZED,
} from './fakes';

const BP = [{ kind: 'statement' as const, statement: 'WRITE' }];
const count = (calls: readonly string[], call: string) =>
  calls.filter((entry) => entry === call).length;
type World = ReturnType<typeof fakeWorld>;
const deletes = (world: World) =>
  world.calls.filter((call) => call.startsWith('deleteBreakpoint'));
/** Turns of the event loop until `done()` holds (no clock); fails after many. */
async function turns(done: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !done(); i += 1)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(done(), 'the condition never held');
}

function session(runOwned: boolean) {
  const world = fakeWorld();
  const abap = new DebugSession<string>(world.ports, IDS, {
    ...(runOwned ? { runOwned: true } : {}),
  }).bind('origin');
  return { world, abap };
}

/** A one-request listen SAP accepted and answered empty: a listener of ours stands. */
async function listened(world: World, abap: DebugSession<string>) {
  const at = world.polls.length;
  const listening = abap.listenOnce({}, 1, 'refuse');
  await turns(() => world.polls.length > at);
  world.polls[at]?.resolve(LISTEN_NOTHING());
  await listening;
}

describe("a run's debug session after a compact end", () => {
  it('holds nothing and opens afresh; the listener went with the end, so the next stop stops none and deletes the breakpoints by id', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await listened(world, abap);
    await abap.endOnce();
    assert.equal(abap.holdsState(), false);
    assert.equal(abap.currentIdentity(), undefined);
    // A fresh session: an identity fixed again, nothing owed by it.
    await abap.checkListenerOnce({});
    assert.equal(abap.holdsState(), true);
    assert.deepEqual(await abap.stop(), []);
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
    assert.equal(abap.holdsState(), false);
    assert.equal(world.closed.length, world.opened.length);
    // Done once.
    await abap.stop();
    assert.equal(deletes(world).length, 1);
  });

  it('a live run session whose listen SAP accepted holds the listener: its stop stops it', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await listened(world, abap);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
    assert.deepEqual(deletes(world), []);
  });

  it('breakpoints alone, never a listen: the next stop deletes them by id and stops no listener', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    assert.equal(abap.holdsState(), false);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
    await abap.stop();
    assert.equal(deletes(world).length, 1);
  });

  it('a live run session with breakpoints and no listen: its stop deletes them by id; the model still stops the listener', async () => {
    const run = session(true);
    await run.abap.setBreakpointsOnce({}, BP);
    await run.abap.stop();
    assert.equal(count(run.world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(run.world), ['deleteBreakpoint:ID1']);
    assert.equal(run.abap.holdsState(), false);
    const model = session(false);
    await model.abap.setBreakpointsOnce({}, BP);
    await model.abap.stop();
    assert.equal(count(model.world.calls, 'stopListener'), 1);
    assert.deepEqual(deletes(model.world), []);
  });

  it("the model's session forgets what an end left: no stop is sent for it", async () => {
    const { world, abap } = session(false);
    await abap.setBreakpointsOnce({}, BP);
    await listened(world, abap);
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(world), []);
  });

  it('an end that left nothing on the system is not remembered', async () => {
    const { world, abap } = session(true);
    await abap.checkListenerOnce({});
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    // Stopped by the script itself before the end: nothing left either.
    await abap.setBreakpointsOnce({}, BP);
    await listened(world, abap);
    await abap.stopListenerOnce({});
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
    assert.deepEqual(deletes(world), []);
  });

  it('the same identity armed again after the end replaced the set: the rows the end left are not deleted again', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.setBreakpointsOnce({}, BP);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
  });

  it('a breakpoint the script deleted itself after the end is not deleted again', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.deleteBreakpointOnce({}, 'ID1');
    await abap.endOnce();
    await abap.stop();
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
  });

  it('a delete by id that fails is kept for the next stop', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    world.override.deleteBreakpoint = async () => refusedResponse('locked');
    await assertRejects(abap.stop(), DebugCleanupError);
    delete world.override.deleteBreakpoint;
    await abap.stop();
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
    assert.equal(abap.holdsState(), false);
  });
});

describe('a one-request listen SAP refuses', () => {
  for (const runOwned of [false, true]) {
    it(`owes no stopListener (${runOwned ? "a run's session" : "the model's session"}): the holder's listener and breakpoints are left alone`, async () => {
      const { world, abap } = session(runOwned);
      world.override.listen = async () => CONFLICT_409();
      await assertRejects(
        abap.listenOnce({}, 5, 'refuse'),
        /another debugger holds this debugging/,
      );
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 0);
      assert.equal(
        world.calls.some((call) => call.startsWith('deleteBreakpoint')),
        false,
      );
      assert.equal(world.closed.length, world.opened.length);
      assert.equal(abap.holdsState(), false);
    });

    it(`keeps the cleanup an arming before it owes (${runOwned ? "a run's session" : "the model's session"})`, async () => {
      const { world, abap } = session(runOwned);
      await abap.setBreakpointsOnce({}, BP);
      world.override.listen = async () => CONFLICT_409();
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
      await abap.stop();
      // The model's stop is the listener's; a run's deletes what it armed.
      assert.equal(count(world.calls, 'stopListener'), runOwned ? 0 : 1);
      assert.deepEqual(
        deletes(world),
        runOwned ? ['deleteBreakpoint:ID1'] : [],
      );
    });

    it(`two listens at once, the first refused and the second accepted: the stop is owed (${runOwned ? "a run's session" : "the model's session"})`, async () => {
      const { world, abap } = session(runOwned);
      const answers: Array<(answer: unknown) => void> = [];
      world.override.listen = () =>
        new Promise((resolve) => {
          answers.push(resolve);
        });
      const first = assertRejects(abap.listenOnce({}, 60, 'refuse'), Error);
      await turns(() => answers.length === 1);
      const second = abap.listenOnce({}, 60, 'refuse');
      await turns(() => answers.length === 2);
      // Whichever answers last: the refusal of one clears nothing of the other.
      answers[1]?.(LISTEN_NOTHING());
      await second;
      answers[0]?.(CONFLICT_409());
      await first;
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 1);
    });
  }

  it("the model's stop while its listen is unanswered sends the stopListener at once, as before", async () => {
    const { world, abap } = session(false);
    world.override.listen = () => new Promise(() => {});
    void abap.listenOnce({}, 60, 'refuse').catch(() => undefined);
    for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
    void abap.stop().catch(() => undefined);
    for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
    assert.equal(count(world.calls, 'stopListener'), 1);
  });

  it('refused for the user: no stopListener either', async () => {
    const { world, abap } = session(true);
    world.override.listen = async () => NOT_AUTHORIZED();
    await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
  });

  it("an arming sent while a run's listen is open stays owed when the listen is refused: deleted by id", async () => {
    const { world, abap } = session(true);
    let refuse: () => void = () => {};
    world.override.listen = () =>
      new Promise((resolve) => {
        refuse = () => resolve(CONFLICT_409());
      });
    const listening = abap.listenOnce({}, 5, 'refuse');
    const refused = assertRejects(listening, Error);
    await abap.setBreakpointsOnce({}, BP);
    refuse();
    await refused;
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
  });

  it("a listen that failed otherwise leaves the system unknown: the model's stop still sends the stopListener, a run's — which never saw SAP accept a listen — does not", async () => {
    const model = session(false);
    model.world.override.listen = async () => refusedResponse('500 short dump');
    await assertRejects(model.abap.listenOnce({}, 5, 'refuse'), Error);
    await model.abap.stop();
    assert.equal(count(model.world.calls, 'stopListener'), 1);
    const run = session(true);
    run.world.override.listen = async () => refusedResponse('500 short dump');
    await assertRejects(run.abap.listenOnce({}, 5, 'refuse'), Error);
    await run.abap.stop();
    assert.equal(count(run.world.calls, 'stopListener'), 0);
  });

  it('a listen that threw before SAP answered sets nothing for a run', async () => {
    const { world, abap } = session(true);
    world.override.listen = async () => {
      throw new Error('never sent');
    };
    await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
  });

  it("a run's stop while the listen is unanswered waits for its answer, and a 409 owes nothing", async () => {
    const { world, abap } = session(true);
    let refuse: () => void = () => {};
    world.override.listen = () =>
      new Promise((resolve) => {
        refuse = () => resolve(CONFLICT_409());
      });
    const refused = assertRejects(abap.listenOnce({}, 60, 'refuse'), Error);
    for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
    const stopping = abap.stop();
    for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
    assert.equal(count(world.calls, 'stopListener'), 0);
    refuse();
    await refused;
    await stopping;
    assert.equal(count(world.calls, 'stopListener'), 0);
    assert.equal(world.closed.length, world.opened.length);
  });
});

describe("what a run's script already stopped", () => {
  it('a stopListener of its own after an end leaves nothing owed for that identity', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.stopListenerOnce({});
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
  });
});

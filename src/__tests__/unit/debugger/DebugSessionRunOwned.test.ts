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
import { CONFLICT_409, fakeWorld, IDS, NOT_AUTHORIZED } from './fakes';

const BP = [{ kind: 'statement' as const, statement: 'WRITE' }];
const count = (calls: readonly string[], call: string) =>
  calls.filter((entry) => entry === call).length;

function session(runOwned: boolean) {
  const world = fakeWorld();
  const abap = new DebugSession<string>(world.ports, IDS, {
    ...(runOwned ? { runOwned: true } : {}),
  }).bind('origin');
  return { world, abap };
}

describe("a run's debug session after a compact end", () => {
  it('holds nothing, opens afresh, and its next stop stops the listener of the identity the end left', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    assert.equal(abap.holdsState(), false);
    assert.equal(abap.currentIdentity(), undefined);
    assert.equal(count(world.calls, 'stopListener'), 0);
    // A fresh session: an identity fixed again, nothing owed by it.
    await abap.checkListenerOnce({});
    assert.equal(abap.holdsState(), true);
    assert.deepEqual(await abap.stop(), []);
    assert.equal(count(world.calls, 'stopListener'), 1);
    assert.equal(abap.holdsState(), false);
    assert.equal(world.closed.length, world.opened.length);
    // Done once: a later stop has nothing to stop.
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
  });

  it("the model's session forgets what an end left: no stop is sent for it", async () => {
    const { world, abap } = session(false);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
  });

  it('an end that left nothing on the system is not remembered', async () => {
    const { world, abap } = session(true);
    await abap.checkListenerOnce({});
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 0);
    // Stopped by the script itself before the end: nothing left either.
    await abap.setBreakpointsOnce({}, BP);
    await abap.stopListenerOnce({});
    await abap.endOnce();
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
  });

  it('the same identity armed again after the end: one stop covers both', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.setBreakpointsOnce({}, BP);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
  });

  it("SAP's final refusal of that stop is a note naming the breakpoints that stay, never a failure", async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    world.override.stopListener = async () => NOT_AUTHORIZED();
    const notes = await abap.stop();
    assert.equal(notes.length, 1);
    assert.ok(
      describeFailures(notes).includes(
        'the breakpoints placed stay on the system: ID1 (statement WRITE)',
      ),
    );
    assert.equal(abap.holdsState(), false);
    // Final: not asked again.
    world.override.stopListener = async () => {
      throw new Error('asked again');
    };
    assert.deepEqual(await abap.stop(), []);
  });

  it('any other failure of that stop is kept for the next stop', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    world.override.stopListener = async () => refusedResponse('listener busy');
    await assertRejects(abap.stop(), DebugCleanupError);
    assert.equal(abap.holdsState(), true);
    delete world.override.stopListener;
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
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

  it('an arming sent while the listen is open is owed whatever the listen answers', async () => {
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
    assert.equal(count(world.calls, 'stopListener'), 1);
  });

  it('a listen that failed otherwise leaves the system unknown: the stopListener stays owed', async () => {
    const { world, abap } = session(true);
    world.override.listen = async () => refusedResponse('500 short dump');
    await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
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

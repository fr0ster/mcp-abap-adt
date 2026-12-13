/**
 * A script run's debug session (`DebugSessionOptions.runOwned`): its stop is
 * the model's stop — the same requests for the same state —, and what it
 * does beyond, because no call follows a run's end.
 *
 * - The same state, the same requests: the stopListener (the SAP user's,
 *   whoever listens), the deletes by id only when it fails, the releases.
 * - After a compact `end` the session holds nothing and a fresh one opens;
 *   a run's session remembers the identity the end left on the system, and
 *   its next cleanup stops that identity's listener — which deletes the
 *   breakpoints. The model's session forgets them, as before.
 * - A debuggee a one-request listen caught and no call attached is attached
 *   and released by a run's cleanup.
 * - On every session: a one-request listen SAP refuses started no listener
 *   of ours and owes no stopListener; what an arming owes stays owed.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DebugCleanupError,
  DebugSession,
} from '../../../lib/debugger/DebugSession';
import { describeFailures } from '../../../lib/debugger/failures';
import { assertRejects } from '../../helpers/assertions';
import { okResponse, refusedResponse } from '../../helpers/fakeClient';
import {
  CONFLICT_409,
  fakeWorld,
  IDS,
  LISTEN_CATCH,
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

/** `work` settled within a bounded number of turns: a wait for what never comes fails the case. */
async function within<T>(work: Promise<T>): Promise<T> {
  let settled = false;
  const done = () => {
    settled = true;
  };
  work.then(done, done);
  await turns(() => settled);
  return work;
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

/** A one-request listen SAP answered with a catch; the debuggee it caught. */
async function caught(world: World, abap: DebugSession<string>) {
  const at = world.polls.length;
  const listening = abap.listenOnce({}, 1, 'refuse');
  await turns(() => world.polls.length > at);
  world.polls[at]?.resolve(LISTEN_CATCH());
  const { value } = await listening;
  assert.ok('debuggeeId' in value);
  return value;
}

/** A member of the fake debugger replaced, its call still recorded. */
function answering(world: World, call: string, answer: () => unknown) {
  world.override[call] = async () => {
    world.calls.push(call);
    return answer();
  };
}

describe("a run's stop sends what the model's stop sends for the same state", () => {
  /** Each state, reached the same way on both sessions. */
  const STATES: Record<
    string,
    (world: World, abap: DebugSession<string>) => Promise<void>
  > = {
    'an identity alone, nothing changed': async (_world, abap) => {
      await abap.checkListenerOnce({});
    },
    'breakpoints armed, nothing listened': async (_world, abap) => {
      await abap.setBreakpointsOnce({}, BP);
    },
    'a listen SAP accepted, nothing armed': async (world, abap) => {
      await listened(world, abap);
    },
    'breakpoints armed and a listen SAP accepted': async (world, abap) => {
      await abap.setBreakpointsOnce({}, BP);
      await listened(world, abap);
    },
    'a listen SAP has not answered yet': async (world, abap) => {
      void abap.listenOnce({}, 60, 'refuse');
      await turns(() => world.polls.length === 1);
    },
    'a listen SAP refused, nothing armed': async (world, abap) => {
      answering(world, 'listen', CONFLICT_409);
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    },
    'a listen SAP refused after an arming': async (world, abap) => {
      await abap.setBreakpointsOnce({}, BP);
      answering(world, 'listen', CONFLICT_409);
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    },
    'a listen that failed otherwise': async (world, abap) => {
      answering(world, 'listen', () => refusedResponse('500 short dump'));
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
    },
    'a debuggee caught and attached': async (world, abap) => {
      await abap.setBreakpointsOnce({}, BP);
      const debuggee = await caught(world, abap);
      await abap.attachOnce({}, debuggee.debuggeeId);
    },
    'the stopListener fails: the breakpoints are deleted by id': async (
      world,
      abap,
    ) => {
      await abap.setBreakpointsOnce({}, BP);
      answering(world, 'stopListener', () => refusedResponse('listener busy'));
    },
    'the stopListener is refused for the user: the breakpoints stay': async (
      world,
      abap,
    ) => {
      await abap.setBreakpointsOnce({}, BP);
      answering(world, 'stopListener', NOT_AUTHORIZED);
    },
    "the script's own stopListener came first": async (world, abap) => {
      await abap.setBreakpointsOnce({}, BP);
      await listened(world, abap);
      await abap.stopListenerOnce({});
    },
  };

  /** The state reached, then the stop: what it sent, answered and left open. */
  async function stopped(runOwned: boolean, state: string) {
    const { world, abap } = session(runOwned);
    await STATES[state]?.(world, abap);
    const at = world.calls.length;
    let outcome: { notes: string } | { failed: string } | undefined;
    void abap.stop().then(
      (notes) => {
        outcome = { notes: describeFailures(notes) };
      },
      (error: unknown) => {
        assert.ok(error instanceof DebugCleanupError);
        outcome = { failed: describeFailures(error.failures) };
      },
    );
    // Within a bounded number of turns: a stop that waits for something
    // that never comes fails the case instead of holding it open.
    await turns(() => outcome !== undefined);
    return {
      sent: world.calls.slice(at),
      outcome,
      open: world.opened.length - world.closed.length,
      holdsState: abap.holdsState(),
    };
  }

  for (const state of Object.keys(STATES)) {
    it(state, async () => {
      const model = await stopped(false, state);
      const run = await stopped(true, state);
      assert.deepEqual(run, model);
    });
  }

  it('the states differ in what the stop sends: the comparison is of requests, not of silence', async () => {
    assert.deepEqual(
      (await stopped(true, 'breakpoints armed, nothing listened')).sent,
      ['stopListener'],
    );
    assert.deepEqual(
      (await stopped(true, 'a listen SAP has not answered yet')).sent,
      ['stopListener'],
    );
    assert.deepEqual(
      (await stopped(true, 'a listen SAP refused, nothing armed')).sent,
      [],
    );
    assert.deepEqual(
      (
        await stopped(
          true,
          'the stopListener fails: the breakpoints are deleted by id',
        )
      ).sent,
      ['stopListener', 'deleteBreakpoint:ID1'],
    );
  });
});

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
    assert.deepEqual(deletes(world), []);
    assert.equal(abap.holdsState(), false);
    assert.equal(world.closed.length, world.opened.length);
    // Done once: a later stop has nothing to stop.
    await abap.stop();
    assert.equal(count(world.calls, 'stopListener'), 1);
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
    assert.deepEqual(deletes(world), []);
  });

  it("a stopListener of the script's own after an end leaves nothing owed for that identity", async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    await abap.stopListenerOnce({});
    await abap.endOnce();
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

  it("a failure of that stop that is not final: the breakpoints the end left are deleted by id, as the model's stop does for a live state", async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    answering(world, 'stopListener', () => refusedResponse('listener busy'));
    await assertRejects(abap.stop(), DebugCleanupError);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
    // Deleted once; the listener's stop is still owed.
    delete world.override.stopListener;
    await abap.stop();
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
    assert.equal(count(world.calls, 'stopListener'), 2);
    assert.equal(abap.holdsState(), false);
  });

  it('that stop failed and a delete by id too: a debuggee caught is kept held, not released onto a breakpoint that may stay', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await caught(world, abap);
    await abap.endOnce();
    answering(world, 'stopListener', () => refusedResponse('listener busy'));
    world.override.deleteBreakpoint = async () => refusedResponse('locked');
    await assertRejects(abap.stop(), DebugCleanupError);
    assert.equal(
      world.calls.some((call) => call.startsWith('attach:')),
      false,
      world.calls.join(', '),
    );
    delete world.override.stopListener;
    delete world.override.deleteBreakpoint;
    await abap.stop();
    assert.equal(
      world.calls.filter((call) => call.startsWith('attach:')).length,
      1,
    );
  });

  it('a second end of a session that only listened keeps the breakpoints the first end left: they are still deleted by id when that stop fails', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await abap.endOnce();
    // The same identity again, the breakpoint set untouched.
    await listened(world, abap);
    await abap.endOnce();
    answering(world, 'stopListener', () => refusedResponse('listener busy'));
    await assertRejects(abap.stop(), DebugCleanupError);
    assert.deepEqual(deletes(world), ['deleteBreakpoint:ID1']);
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

describe('a debuggee a one-request listen caught and no call attached', () => {
  const attaches = (world: World) =>
    world.calls.filter((call) => call.startsWith('attach:'));
  const releases = (world: World) =>
    world.calls.filter((call) => call.startsWith('step:stepContinue'));

  it("a run's stop attaches and releases it, after the listener's stop", async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await caught(world, abap);
    await abap.stop();
    const stopAt = world.calls.indexOf('stopListener');
    const attachAt = world.calls.findIndex((c) => c.startsWith('attach:'));
    const releaseAt = world.calls.findIndex((c) =>
      c.startsWith('step:stepContinue'),
    );
    assert.ok(stopAt >= 0, world.calls.join(', '));
    assert.ok(attachAt > stopAt, world.calls.join(', '));
    assert.ok(releaseAt > attachAt, world.calls.join(', '));
    assert.equal(world.closed.length, world.opened.length);
    // Once.
    await abap.stop();
    assert.equal(attaches(world).length, 1);
  });

  it("the model's stop leaves it: its next call attaches it, or SAP lets it go", async () => {
    const { world, abap } = session(false);
    await abap.setBreakpointsOnce({}, BP);
    await caught(world, abap);
    await abap.stop();
    assert.deepEqual(attaches(world), []);
  });

  it('the one the stop itself woke the open listen with is released too', async () => {
    const { world, abap } = session(true);
    answering(world, 'stopListener', () => {
      // As the system may: the stop's wake answers the open listen a catch.
      for (const poll of world.polls) poll.resolve(LISTEN_CATCH());
      return okResponse(undefined);
    });
    void abap.listenOnce({}, 60, 'refuse');
    await turns(() => world.polls.length === 1);
    await within(abap.stop());
    assert.equal(attaches(world).length, 1);
    assert.equal(releases(world).length, 1);
    assert.equal(world.closed.length, world.opened.length);
  });

  it('an earlier of two listens open at once answers its catch after the stop was sent: the stop waits for it and releases it', async () => {
    const { world, abap } = session(true);
    const answers: Array<(answer: unknown) => void> = [];
    world.override.listen = () =>
      new Promise((resolve) => {
        answers.push(resolve);
      });
    void abap.listenOnce({}, 60, 'refuse').catch(() => undefined);
    await turns(() => answers.length === 1);
    void abap.listenOnce({}, 60, 'refuse').catch(() => undefined);
    await turns(() => answers.length === 2);
    const stopping = abap.stop();
    // Sent at once, as the model's stop: no listen is waited for first.
    await turns(() => count(world.calls, 'stopListener') === 1);
    answers[1]?.(LISTEN_NOTHING());
    for (let i = 0; i < 40; i += 1)
      await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(world.closed.length, 0, 'ended before every listen answered');
    answers[0]?.(LISTEN_CATCH());
    await within(stopping);
    assert.equal(attaches(world).length, 1);
    assert.equal(releases(world).length, 1);
    assert.equal(world.closed.length, world.opened.length);
  });

  it('one a call attached is not attached again', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    const debuggee = await caught(world, abap);
    await abap.attachOnce({}, debuggee.debuggeeId);
    await abap.stop();
    assert.equal(attaches(world).length, 1);
  });

  it('it outlives a compact end: released under the identity it was caught under', async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await caught(world, abap);
    await abap.endOnce();
    await abap.stop();
    assert.equal(attaches(world).length, 1);
    assert.equal(releases(world).length, 1);
    // The listener of the ended identity is stopped first.
    assert.ok(
      world.calls.indexOf('stopListener') <
        world.calls.findIndex((c) => c.startsWith('attach:')),
      world.calls.join(', '),
    );
    assert.equal(world.closed.length, world.opened.length);
  });

  it("an attach SAP refuses is the cleanup's failure, as SAP says it", async () => {
    const { world, abap } = session(true);
    await abap.setBreakpointsOnce({}, BP);
    await caught(world, abap);
    world.attachAnswers.push(async () => NOT_AUTHORIZED());
    const failed = await abap.stop().then(
      () => undefined,
      (error: unknown) => error,
    );
    assert.ok(failed instanceof DebugCleanupError);
    assert.ok(
      describeFailures(failed.failures).includes('attach a debuggee caught'),
      describeFailures(failed.failures),
    );
  });
});

describe('a one-request listen SAP refuses', () => {
  for (const runOwned of [false, true]) {
    const whose = runOwned ? "a run's session" : "the model's session";

    it(`owes no stopListener (${whose}): the holder's listener and breakpoints are left alone`, async () => {
      const { world, abap } = session(runOwned);
      world.override.listen = async () => CONFLICT_409();
      await assertRejects(
        abap.listenOnce({}, 5, 'refuse'),
        /another debugger holds this debugging/,
      );
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 0);
      assert.deepEqual(deletes(world), []);
      assert.equal(world.closed.length, world.opened.length);
      assert.equal(abap.holdsState(), false);
    });

    it(`refused for the user: no stopListener either (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      world.override.listen = async () => NOT_AUTHORIZED();
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 0);
    });

    it(`keeps the cleanup an arming before it owes (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      await abap.setBreakpointsOnce({}, BP);
      world.override.listen = async () => CONFLICT_409();
      await assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 1);
      assert.deepEqual(deletes(world), []);
    });

    it(`an arming sent while the listen is open is owed whatever the listen answers (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      let refuse: () => void = () => {};
      world.override.listen = () =>
        new Promise((resolve) => {
          refuse = () => resolve(CONFLICT_409());
        });
      const refused = assertRejects(abap.listenOnce({}, 5, 'refuse'), Error);
      await abap.setBreakpointsOnce({}, BP);
      refuse();
      await refused;
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 1);
    });

    for (const order of ['refusal first', 'refusal last'] as const) {
      it(`two listens at once, one refused and one accepted, the ${order}: the stop is owed (${whose})`, async () => {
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
        if (order === 'refusal first') {
          answers[0]?.(CONFLICT_409());
          await first;
          answers[1]?.(LISTEN_NOTHING());
          await second;
        } else {
          answers[1]?.(LISTEN_NOTHING());
          await second;
          answers[0]?.(CONFLICT_409());
          await first;
        }
        await abap.stop();
        assert.equal(count(world.calls, 'stopListener'), 1);
      });
    }

    it(`two listens at once, both refused: no stopListener (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      const answers: Array<(answer: unknown) => void> = [];
      world.override.listen = () =>
        new Promise((resolve) => {
          answers.push(resolve);
        });
      const first = assertRejects(abap.listenOnce({}, 60, 'refuse'), Error);
      await turns(() => answers.length === 1);
      const second = assertRejects(abap.listenOnce({}, 60, 'refuse'), Error);
      await turns(() => answers.length === 2);
      answers[0]?.(CONFLICT_409());
      answers[1]?.(CONFLICT_409());
      await first;
      await second;
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 0);
    });

    it(`a listen that failed otherwise, or threw, leaves the system unknown: the stopListener stays owed (${whose})`, async () => {
      const failed = session(runOwned);
      failed.world.override.listen = async () =>
        refusedResponse('500 short dump');
      await assertRejects(failed.abap.listenOnce({}, 5, 'refuse'), Error);
      await failed.abap.stop();
      assert.equal(count(failed.world.calls, 'stopListener'), 1);
      const threw = session(runOwned);
      threw.world.override.listen = () => {
        throw new Error('the connection broke');
      };
      await assertRejects(threw.abap.listenOnce({}, 5, 'refuse'), Error);
      await threw.abap.stop();
      assert.equal(count(threw.world.calls, 'stopListener'), 1);
    });

    it(`a stop while the listen is unanswered sends the stopListener at once — the stop is what ends the listen; a refusal that comes after it changes nothing (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      let refuse: () => void = () => {};
      world.override.listen = () =>
        new Promise((resolve) => {
          refuse = () => resolve(CONFLICT_409());
        });
      const refused = assertRejects(abap.listenOnce({}, 60, 'refuse'), Error);
      await turns(() => world.opened.length === 1);
      const stopping = abap.stop();
      await turns(() => count(world.calls, 'stopListener') === 1);
      refuse();
      await refused;
      await stopping;
      assert.equal(count(world.calls, 'stopListener'), 1);
      assert.equal(world.closed.length, world.opened.length);
      assert.equal(abap.holdsState(), false);
    });

    it(`a listen's empty answer that comes after the session's own stopListener owes no second stop (${whose})`, async () => {
      const { world, abap } = session(runOwned);
      const listening = abap.listenOnce({}, 60, 'refuse');
      await turns(() => world.polls.length === 1);
      // The fake's stop answers the open listen, empty, as the system does.
      await abap.stopListenerOnce({});
      await listening;
      await abap.stop();
      assert.equal(count(world.calls, 'stopListener'), 1);
    });
  }
});

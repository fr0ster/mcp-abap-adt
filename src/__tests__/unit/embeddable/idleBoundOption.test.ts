/**
 * `TestMcpServer` takes `stateIdleMinutes: NO_IDLE_BOUND` (#453): the
 * value reaches the instance's state as given, no idle timer is ever armed,
 * and held state survives a day without a tool call. A number keeps today's
 * bound: held state lasts until it and ends at it; without the option the
 * bound is 30 minutes, as before. `NO_IDLE_BOUND` is reached from the
 * embeddable entry.
 *
 * Runs in `npm test`; no system: a recording connection, fake timers.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { NO_IDLE_BOUND, type StateIdleBound } from '../../../embeddable';
import { noopLogger } from '../../../lib/handlerLogger';
import type { StatePart } from '../../../lib/state/InstanceState';
import {
  getTimerCount,
  reset,
  useFakeTimers,
  useRealTimers,
} from '../../helpers/fakeTime';
import { recordingConnection } from '../../helpers/recordingConnection';
import { stateSystemKind } from '../../helpers/systemKind';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const MINUTE = 60_000;
const FAKE_APIS = {
  apis: ['setTimeout', 'setInterval', 'setImmediate', 'Date'],
} as const;

beforeEach(() => {
  stateSystemKind();
  useFakeTimers(FAKE_APIS);
});
afterEach(() => {
  reset();
  useFakeTimers(FAKE_APIS);
  useRealTimers();
});

/** A part that holds state until it is disposed. */
const heldPart = () => {
  let held = false;
  let tell: () => void = () => {};
  const dispose = mock.fn(async () => {
    held = false;
    tell();
  });
  const part: StatePart = {
    holdsState: () => held,
    pending: () => false,
    failures: () => [],
    dispose,
    observe: (f) => {
      tell = f;
    },
  };
  return {
    part,
    dispose,
    hold: () => {
      held = true;
      tell();
    },
  };
};

const serverWith = (stateIdleMinutes: StateIdleBound | undefined) =>
  new TestMcpServer({
    connection: recordingConnection(),
    systemType: 'onprem',
    logger: noopLogger,
    stateIdleMinutes,
  });

/** Lets an expiry's asynchronous disposal run to its end. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('stateIdleMinutes on TestMcpServer', () => {
  it('NO_IDLE_BOUND: no timer is armed; held state survives a day without a call', async () => {
    const server = serverWith(NO_IDLE_BOUND);
    assert.equal(server.state.idleMinutes, NO_IDLE_BOUND);
    const held = heldPart();
    server.state.attach(held.part);
    server.state.callStarted();
    held.hold();
    server.state.callEnded();
    assert.equal(getTimerCount(), 0);
    mock.timers.tick(24 * 60 * MINUTE);
    await flush();
    assert.equal(held.dispose.mock.callCount(), 0);
    assert.equal(server.holdsState(), true);
  });

  for (const [given, minutes] of [
    [45, 45],
    [undefined, 30],
  ] as const) {
    it(`${given ?? 'not given'}: held state lasts ${minutes} minutes and ends at them`, async () => {
      const server = serverWith(given);
      assert.equal(server.state.idleMinutes, minutes);
      const held = heldPart();
      server.state.attach(held.part);
      server.state.callStarted();
      held.hold();
      server.state.callEnded();
      assert.equal(getTimerCount(), 1);
      mock.timers.tick(minutes * MINUTE - 1);
      await flush();
      assert.equal(held.dispose.mock.callCount(), 0);
      assert.equal(server.holdsState(), true);
      mock.timers.tick(1);
      await flush();
      assert.equal(held.dispose.mock.callCount(), 1);
      assert.equal(server.holdsState(), false);
    });
  }
});

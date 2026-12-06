/**
 * An SSE stream is networked stdio: when it closes, its long session ends
 * (spec §1.1, §2.4) — the background runs it started are cut as stdio's are
 * at its client's close: each run's own connection gets its logoff at once,
 * in the same tick as the instance's other logoffs, under the run's request
 * SAP still holds. Its key is retired first, so the cut run's own end keeps
 * nothing (its `finish` is refused) and the session's end drops its record:
 * nothing of the session survives. A run another stream started is
 * untouched: its session is not logged off, it is still running, and it
 * ends with SAP's answer as ever.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, it, mock } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import {
  isLogoff,
  type StandInRequest,
} from '../../../../src/__tests__/helpers/adtStandIn';
import { BackgroundRunHandlersGroup } from '../../../../src/lib/handlers/groups/BackgroundRunHandlersGroup';
import { RuntimeRunHandlersGroup } from '../../../../src/lib/handlers/groups/RuntimeRunHandlersGroup';
import { SystemHandlersGroup } from '../../../../src/lib/handlers/groups/SystemHandlersGroup';
import type { HandlerContext } from '../../../../src/lib/handlers/interfaces';
import { type SseStand, sseStand, until } from './shutdown/harness';

const placeholder = {
  connection: undefined as never,
  logger: undefined,
} as HandlerContext;

const runOf =
  (name: string) =>
  (r: StandInRequest): boolean =>
    r.method === 'POST' &&
    r.url.includes('/oo/classrun/') &&
    r.url.toUpperCase().includes(name);

let s: SseStand;
let strategy: InMemoryBackgroundRuns;

beforeEach(async () => {
  mock.method(console, 'error', () => {});
  strategy = new InMemoryBackgroundRuns();
  keys.clear();
  const start = strategy.start.bind(strategy);
  strategy.start = (key, run) => {
    const started = start(key, run);
    if ('handle' in started) keys.set(started.handle, key);
    return started;
  };
  s = await sseStand({
    server: { backgroundRuns: strategy },
    groups: [
      new SystemHandlersGroup(placeholder),
      new RuntimeRunHandlersGroup(placeholder),
      new BackgroundRunHandlersGroup(placeholder),
    ],
  });
});

afterEach(async () => {
  await s.close();
  mock.restoreAll();
});

const sessionOf = (match: (r: StandInRequest) => boolean) =>
  s.standIn.requests.find(match)?.session ?? '';
/** The session key each run was started under, by handle (the store's `start`). */
const keys = new Map<string, SessionKey>();
/** Run `handle` as the store holds it under its session's key. */
const stored = (handle: string) => {
  const key = keys.get(handle);
  assert.ok(key !== undefined);
  return strategy.get(key, handle);
};
/** Waits until `check` holds. */
async function eventually(check: () => boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!check()) {
    if (Date.now() > end) throw new Error('the condition never held');
    await new Promise((r) => setTimeout(r, 2));
  }
}

const loggedOff = (session: string) =>
  s.standIn.requests.some((r) => isLogoff(r.url) && r.session === session);

it('the stream closes: the run it started is logged off at once and nothing of its session stays in the store; another stream’s run keeps running', async () => {
  // The runs' caller is the user the system names.
  s.standIn.systemInformation('SHUTDOWN_USER');
  const closing = await s.open();
  const other = await s.open();
  const holdA = s.standIn.hold(runOf('ZCL_RUN_A'));
  const holdB = s.standIn.hold(runOf('ZCL_RUN_B'));
  await closing.call(
    'RuntimeRunClass',
    { class_name: 'ZCL_RUN_A', background: true },
    1,
  );
  await other.call(
    'RuntimeRunClass',
    { class_name: 'ZCL_RUN_B', background: true },
    1,
  );
  const handleA = JSON.parse((await closing.answer(1)).text).run_handle;
  const handleB = JSON.parse((await other.answer(1)).text).run_handle;
  await Promise.all([holdA.arrived, holdB.arrived]);
  const runA = sessionOf(runOf('ZCL_RUN_A'));
  const runB = sessionOf(runOf('ZCL_RUN_B'));
  closing.close();
  // Logged off at once, under the run's request SAP still holds.
  await until(() => loggedOff(runA));
  assert.equal(loggedOff(runB), false);
  assert.equal(stored(handleB)?.state, 'running');

  // The cut run's own end keeps nothing; the session's end dropped it.
  holdA.release();
  await eventually(() => stored(handleA) === undefined);
  assert.notEqual(keys.get(handleA), keys.get(handleB));

  // The other stream's run: still running, its session not logged off.
  assert.equal(loggedOff(runB), false);
  assert.equal(stored(handleB)?.state, 'running');
  holdB.release();
  await eventually(() => stored(handleB)?.state === 'finished');
});

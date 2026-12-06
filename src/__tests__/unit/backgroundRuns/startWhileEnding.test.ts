/**
 * A background run whose start is in flight when its session ends (spec
 * §2.4): the session's runs were cut before this one existed, so once the
 * store's start completes nothing runs — the run tool is never called, its
 * own connection is logged off, and the start is refused state_unavailable;
 * the session's end drops the record the start made.
 *
 * Runs in the unit suite: `startBackgroundRun` on recording connections and
 * the in-memory store behind a gate.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import type { BackgroundRunStart } from '../../../lib/backgroundRuns/contract';
import { startBackgroundRun } from '../../../lib/backgroundRuns/run';
import { sessionBackgroundRuns } from '../../../lib/backgroundRuns/sessionRuns';
import { noopLogger } from '../../../lib/handlerLogger';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  deferred,
  type FakeConnection,
  sapConnection,
  until,
} from '../scriptRuns/runHarness';

describe('a background start in flight when its session ends', () => {
  it('runs nothing: the run tool is never called, its connection is logged off, the start is refused state_unavailable, the record dropped', async () => {
    const store = new InMemoryBackgroundRuns();
    const keys = new LiveSessionKeys({ stores: [store] });
    const key = keys.begin();
    const gate = deferred();
    let starting = false;
    const start = store.start.bind(store);
    // An asynchronous store: its start settles when the case lets it.
    store.start = ((own: SessionKey, run: BackgroundRunStart) => {
      starting = true;
      return gate.promise.then(() => start(own, run));
    }) as never;
    const events: string[] = [];
    const from = sapConnection('from', 'RUN_USER', events);
    let fresh: FakeConnection | undefined;
    registerFreshConnectionFactory(from, async () => {
      fresh = sapConnection('fresh', 'RUN_USER', events);
      return fresh;
    });
    let ran = false;
    const answer = startBackgroundRun({
      strategy: sessionBackgroundRuns({ store, keys, key }),
      tool: 'RuntimeRunClass',
      kind: 'code',
      object: 'ZCL_RUN',
      instance: {},
      connection: from,
      logger: noopLogger,
      run: async () => {
        ran = true;
        return { content: [] };
      },
    });
    const refused = assert.rejects(
      answer,
      (thrown) =>
        thrown instanceof ServerRefusal &&
        thrown.serverRefusal === 'state_unavailable',
    );
    await until(() => starting);
    const retired = keys.retire(key);
    assert.ok(retired !== undefined);
    const ended = retired.end(async () => {});
    gate.resolve();
    await refused;
    await ended;
    assert.equal(ran, false);
    assert.ok(fresh !== undefined);
    assert.equal(fresh.logoffs, 1);
    assert.deepEqual(store.list(key), []);
  });
});

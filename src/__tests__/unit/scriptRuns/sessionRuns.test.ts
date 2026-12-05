/**
 * Script runs belong to the long session that started them (spec §2.2,
 * §2.3, §2.4, §5, §11 "Runs" and "In-flight"): the store is reached only
 * bound to a session key through the live-key port; the limit counts the
 * runs of one session that are executing, in each store separately; a run's
 * own record goes under the key captured at its start and is refused once
 * the session ended; ending a session stops its executing runs, waits for
 * the store operations in flight, then drops every record of the key —
 * nothing of the key survives, in the store or in the owner.
 *
 * Runs in the unit suite: the run harness's recording store and fake
 * children; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { ServerRefusal } from '../../../lib/auth/serverRefusal';
import type { BackgroundRunStart } from '../../../lib/backgroundRuns/contract';
import { sessionBackgroundRuns } from '../../../lib/backgroundRuns/sessionRuns';
import type { ScriptRunAnswer } from '../../../lib/scriptRuns/contract';
import { sessionScriptRuns } from '../../../lib/scriptRuns/sessionRuns';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  deferred,
  type FakeChild,
  type Stand,
  stand,
  until,
} from './runHarness';

const sessionEnded = (thrown: unknown) =>
  thrown instanceof ServerRefusal &&
  thrown.serverRefusal === 'state_unavailable';

/** Starts a run of the stand's session, its child ready. */
async function running(
  s: Stand,
): Promise<{ handle: string; child: FakeChild }> {
  const before = s.runner.children.length;
  const answer = s.owner.start(s.input());
  await until(() => s.runner.children.length > before);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  const started = await answer;
  assert.ok('handle' in started && started.state === 'running');
  return { handle: started.handle, child };
}

/** Ends the stand's session as the server does: retire, stop its runs, then the stores. */
function endSession(s: Stand): Promise<void> {
  const retired = s.keys.retire(s.key);
  assert.ok(retired !== undefined);
  return retired.end(() => s.owner.cutSession(s.key, 'session_closed'));
}

describe('the limit: runs executing in one session, per store', () => {
  it('16 executing refuse a 17th, nothing reserved; a run that ends frees one place', async () => {
    const s = stand();
    const handles: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      const reserved = await s.runs.reserve('t0');
      assert.ok('handle' in reserved);
      handles.push(reserved.handle);
    }
    const refused = await s.owner.start(s.input());
    assert.deepEqual(refused, { refused: 'script_run_limit', limit: 16 });
    assert.equal(s.runner.children.length, 0);
    await s.runs.finish(handles[0] ?? '', {
      state: 'stopped',
      started_at: 't0',
      calls: 0,
      log: [],
    });
    const { handle } = await running(s);
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'running');
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('16 kept answers do not block a start', async () => {
    const s = stand();
    for (let i = 0; i < 16; i += 1) {
      const { handle, child } = await running(s);
      child.done(i);
      await until(() => s.store.finished.length === i + 1);
      assert.equal((await s.owner.get(handle, s.runs))?.state, 'finished');
    }
    const { handle } = await running(s);
    assert.equal((await s.owner.list(s.runs)).length, 17);
    await s.owner.stop(handle, s.runs, 'stop');
  });

  it('two sessions of one SAP user count and see independently', async () => {
    const s = stand();
    for (let i = 0; i < 16; i += 1) await s.runs.reserve('t0');
    assert.deepEqual(await s.runs.reserve('t0'), {
      refused: 'limit',
      limit: 16,
    });
    const reserved = await s.otherRuns.reserve('t0');
    assert.ok('handle' in reserved);
    assert.equal((await s.owner.list(s.otherRuns)).length, 1);
    assert.equal((await s.owner.list(s.runs)).length, 16);
    assert.equal(await s.owner.get(reserved.handle, s.runs), undefined);
  });

  it('the two stores count independently: 16 executing script runs leave a background start free', async () => {
    const s = stand();
    for (let i = 0; i < 16; i += 1) await s.runs.reserve('t0');
    const background = sessionBackgroundRuns({
      store: new InMemoryBackgroundRuns(),
      keys: s.keys,
      key: s.key,
    });
    for (let i = 0; i < 16; i += 1) {
      assert.ok(
        'handle' in
          (await background.start({ tool: 'T', object: '', started_at: 't0' })),
      );
    }
    assert.deepEqual(
      await background.start({ tool: 'T', object: '', started_at: 't0' }),
      { refused: 'limit', limit: 16 },
    );
    assert.deepEqual(await s.runs.reserve('t0'), {
      refused: 'limit',
      limit: 16,
    });
  });
});

describe('a run is its session’s, through the live-key port', () => {
  it('no store operation under a key that is not live: refused state_unavailable, the store never asked', async () => {
    const s = stand();
    s.keys.retire(s.key);
    s.store.reserve = async () => {
      throw new Error('the store must not be asked');
    };
    await assert.rejects(s.owner.start(s.input()), sessionEnded);
    await assert.rejects(s.runs.list(), sessionEnded);
    await assert.rejects(s.runs.get('T-any'), sessionEnded);
    await assert.rejects(s.owner.list(s.runs), sessionEnded);
    assert.equal(s.events.includes('reserve'), false);
  });

  it('outside a long session nothing is asked of the store: no run is seen, a start is refused long_session_required', async () => {
    const s = stand();
    const outside = sessionScriptRuns({
      store: s.store,
      keys: s.keys,
      key: undefined,
    });
    const { handle } = await running(s);
    assert.deepEqual(await outside.list(), []);
    assert.equal(await outside.get(handle), undefined);
    assert.equal(await outside.discard(handle), 'not-available');
    assert.equal(await s.owner.get(handle, outside), undefined);
    await assert.rejects(
      outside.reserve('t0'),
      (thrown) =>
        thrown instanceof ServerRefusal &&
        thrown.serverRefusal === 'long_session_required',
    );
    await s.owner.stop(handle, s.runs, 'stop');
  });
});

describe('the session ends while its runs are in flight: nothing of the key survives', () => {
  it('an executing run is stopped session_closed; its record, refused after the retirement, is kept nowhere', async () => {
    const s = stand();
    const { handle, child } = await running(s);
    await endSession(s);
    assert.ok(child.kills.includes('SIGKILL'));
    assert.equal(s.owner.liveChildren(), 0);
    assert.equal(s.owner.heldRuns(), 0);
    // Its terminal record came after the retirement: never reached the store.
    assert.deepEqual(s.store.finished, []);
    assert.deepEqual(s.store.inner.list(s.key), []);
    assert.ok(s.events.includes('end session'));
    await assert.rejects(s.owner.get(handle, s.runs), sessionEnded);
  });

  it('while a run starts (its reservation in flight): the reservation completes, the run never starts, its record is dropped', async () => {
    const s = stand();
    const gate = deferred();
    s.store.reserveGate = gate.promise;
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('reserve'));
    const ended = endSession(s);
    gate.resolve();
    await ended;
    // The start answers without forking: bounded, never awaited open-ended.
    let started: Awaited<typeof answer> | undefined;
    void answer.then((value) => {
      started = value;
    });
    await until(() => started !== undefined);
    assert.ok(started !== undefined && 'handle' in started);
    assert.equal(started.state, 'stopped');
    // Nothing opened, no child forked.
    assert.equal(s.events.includes('connection'), false);
    assert.equal(s.runner.children.length, 0);
    assert.equal(s.owner.heldRuns(), 0);
    assert.deepEqual(s.store.inner.list(s.key), []);
    // The store's end came after the reservation in flight.
    assert.ok(s.events.indexOf('end session') > s.events.indexOf('reserve'));
  });

  it('while a run publishes its answer (its finish in flight): the finish completes, then the end drops it', async () => {
    const s = stand();
    const { child } = await running(s);
    const gate = deferred();
    const finish = s.store.finish.bind(s.store);
    let publishing = false;
    // An asynchronous store: its finish settles when the case lets it.
    s.store.finish = ((
      key: SessionKey,
      handle: string,
      answer: ScriptRunAnswer,
    ) => {
      publishing = true;
      return gate.promise.then(() => finish(key, handle, answer));
    }) as never;
    child.done(7);
    await until(() => publishing);
    const ended = endSession(s);
    let done = false;
    void ended.then(() => {
      done = true;
    });
    for (let turn = 0; turn < 50; turn += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(done, false, 'the end waits for the finish in flight');
    assert.equal(s.events.includes('end session'), false);
    gate.resolve();
    await ended;
    assert.ok(
      s.events.indexOf('finish finished') < s.events.indexOf('end session'),
    );
    assert.equal(s.owner.heldRuns(), 0);
    assert.deepEqual(s.store.inner.list(s.key), []);
  });
});

describe('the background-run store through the port', () => {
  it('the session ends while a run starts (its start in flight): the start completes, the end drops it; a finish after is refused', async () => {
    const store = new InMemoryBackgroundRuns();
    const keys = new LiveSessionKeys({ stores: [store] });
    const key = keys.begin();
    const gate = deferred();
    const start = store.start.bind(store);
    // An asynchronous store: its start settles when the case lets it.
    store.start = ((own: SessionKey, run: BackgroundRunStart) =>
      gate.promise.then(() => start(own, run))) as never;
    const runs = sessionBackgroundRuns({ store, keys, key });
    const starting = runs.start({ tool: 'T', object: '', started_at: 't0' });
    const retired = keys.retire(key);
    assert.ok(retired !== undefined);
    let ended = false;
    const ending = retired
      .end(async () => {})
      .then(() => {
        ended = true;
      });
    for (let turn = 0; turn < 20; turn += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(ended, false, 'the end waits for the start in flight');
    gate.resolve();
    const started = await starting;
    assert.ok('handle' in started);
    await ending;
    assert.deepEqual(store.list(key), []);
    await assert.rejects(
      runs.finish(started.handle, { content: [] }, 't1'),
      sessionEnded,
    );
    await assert.rejects(runs.list(), sessionEnded);
    assert.deepEqual(store.list(key), []);
  });
});

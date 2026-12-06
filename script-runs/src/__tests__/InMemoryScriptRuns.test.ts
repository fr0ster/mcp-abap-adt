/**
 * The in-memory script-run store's own rules (spec §2.2, §5): 128-bit
 * handles after the prefix; each run is its session's (an opaque key);
 * 16 executing runs per session — counted from the reservation until the
 * terminal record, kept answers counting nothing —; an atomic reservation;
 * discard in any state; one terminal record; `endSession` drops the key's
 * records and nothing else.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScriptRunAnswer } from '@mcp-abap-adt/lib/embeddable';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import { InMemoryScriptRuns, SCRIPT_RUNS_PER_SESSION } from '../index';

const one = 'a'.repeat(32) as SessionKey;
const two = 'b'.repeat(32) as SessionKey;

function handleOf(
  reserved: Awaited<ReturnType<InMemoryScriptRuns['reserve']>>,
) {
  if (!('handle' in reserved)) throw new Error('refused');
  return reserved.handle;
}

const ended = (state: 'finished' | 'failed' | 'stopped'): ScriptRunAnswer => ({
  state,
  started_at: 't0',
  ended_at: 't1',
  calls: 2,
  log: ['a'],
});

describe('the in-memory script-run store', () => {
  it('reserves a 32-hex handle after the prefix; a run starts as starting', async () => {
    const store = new InMemoryScriptRuns({ prefix: 'r1.' });
    const handle = handleOf(await store.reserve(one, 't0'));
    assert.ok(handle.startsWith('r1.'));
    const bits = handle.slice('r1.'.length);
    assert.equal(bits.length, 32);
    assert.equal(bits, bits.toLowerCase());
    assert.equal(Buffer.from(bits, 'hex').toString('hex'), bits);
    assert.deepStrictEqual(await store.get(one, handle), {
      state: 'starting',
      started_at: 't0',
      calls: 0,
      log: [],
    });
    assert.equal(SCRIPT_RUNS_PER_SESSION, 16);
  });

  it('16 executing runs (reserved or running) refuse a 17th; another session counts on its own', async () => {
    const store = new InMemoryScriptRuns();
    const handles: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      handles.push(handleOf(await store.reserve(one, 't0')));
    }
    await store.begin(one, handles[1] ?? '');
    assert.deepStrictEqual(await store.reserve(one, 't0'), {
      refused: 'limit',
      limit: 16,
    });
    // Two sessions count independently.
    assert.ok('handle' in (await store.reserve(two, 't0')));
  });

  it('a run that ends frees one place; its kept answer counts nothing', async () => {
    const store = new InMemoryScriptRuns();
    const handles: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      handles.push(handleOf(await store.reserve(one, 't0')));
    }
    assert.equal(
      await store.finish(one, handles[2] ?? '', ended('stopped')),
      'kept',
    );
    const freed = handleOf(await store.reserve(one, 't0'));
    assert.deepStrictEqual(await store.reserve(one, 't0'), {
      refused: 'limit',
      limit: 16,
    });
    // The kept answer is still there: kept, not counted.
    assert.equal((await store.get(one, handles[2] ?? ''))?.state, 'stopped');
    assert.ok(freed.length > 0);
  });

  it('16 kept answers do not block a reservation', async () => {
    const store = new InMemoryScriptRuns();
    for (let i = 0; i < 16; i += 1) {
      const h = handleOf(await store.reserve(one, 't0'));
      await store.finish(one, h, ended('finished'));
    }
    for (let i = 0; i < 16; i += 1) {
      handleOf(await store.reserve(one, 't1'));
    }
    assert.equal((await store.list(one)).length, 32);
  });

  it('concurrent reserve at the limit: two reserves in one tick, one place left, exactly one handle', async () => {
    const store = new InMemoryScriptRuns();
    for (let i = 0; i < 15; i += 1) handleOf(await store.reserve(one, 't0'));
    const both = await Promise.all([
      store.reserve(one, 't1'),
      store.reserve(one, 't1'),
    ]);
    assert.equal(both.filter((r) => 'handle' in r).length, 1);
    assert.deepStrictEqual(
      both.filter((r) => 'refused' in r),
      [{ refused: 'limit', limit: 16 }],
    );
  });

  it("another session's handle reads as unknown everywhere", async () => {
    const store = new InMemoryScriptRuns();
    const handle = handleOf(await store.reserve(one, 't0'));
    assert.equal(await store.get(two, handle), undefined);
    assert.deepStrictEqual(await store.list(two), []);
    assert.equal(await store.discard(two, handle), 'not-available');
    assert.equal(await store.finish(two, handle, ended('failed')), 'refused');
    await store.begin(two, handle);
    assert.equal((await store.get(one, handle))?.state, 'starting');
    assert.equal(await store.get(one, 'nope'), undefined);
    assert.equal(await store.discard(one, 'nope'), 'not-available');
    assert.equal((await store.list(one)).length, 1);
  });

  it('lists per session, in reservation order, with states and no output', async () => {
    const store = new InMemoryScriptRuns();
    const a = handleOf(await store.reserve(one, 't0'));
    const b = handleOf(await store.reserve(one, 't1'));
    await store.begin(one, b);
    await store.finish(one, a, ended('failed'));
    handleOf(await store.reserve(two, 't2'));
    assert.deepStrictEqual(await store.list(one), [
      { handle: a, state: 'failed', started_at: 't0', ended_at: 't1' },
      { handle: b, state: 'running', started_at: 't1' },
    ]);
  });

  it('begin makes starting running; it does not revive an ended run or touch an unknown handle', async () => {
    const store = new InMemoryScriptRuns();
    const h = handleOf(await store.reserve(one, 't0'));
    await store.begin(one, h);
    assert.equal((await store.get(one, h))?.state, 'running');
    await store.finish(one, h, ended('stopped'));
    await store.begin(one, h);
    assert.equal((await store.get(one, h))?.state, 'stopped');
    await store.begin(one, 'unknown');
  });

  it('finish records a reserved and a running run once; it is kept until discarded', async () => {
    const store = new InMemoryScriptRuns();
    const reserved = handleOf(await store.reserve(one, 't0'));
    const running = handleOf(await store.reserve(one, 't0'));
    await store.begin(one, running);
    assert.equal(await store.finish(one, reserved, ended('failed')), 'kept');
    assert.equal(await store.finish(one, running, ended('finished')), 'kept');
    assert.equal(await store.finish(one, running, ended('failed')), 'refused');
    assert.equal(
      await store.finish(one, 'unknown', ended('failed')),
      'refused',
    );
    assert.deepStrictEqual(await store.get(one, running), ended('finished'));
    assert.equal((await store.get(one, reserved))?.state, 'failed');
    assert.equal(await store.discard(one, running), 'discarded');
    assert.equal(await store.get(one, running), undefined);
    assert.equal(await store.discard(one, running), 'not-available');
  });

  it('discard accepts a run in any state', async () => {
    const store = new InMemoryScriptRuns();
    const starting = handleOf(await store.reserve(one, 't0'));
    const running = handleOf(await store.reserve(one, 't0'));
    await store.begin(one, running);
    assert.equal(await store.discard(one, starting), 'discarded');
    assert.equal(await store.discard(one, running), 'discarded');
    assert.deepStrictEqual(await store.list(one), []);
  });

  it('a finish after a discard is refused', async () => {
    const store = new InMemoryScriptRuns();
    const h = handleOf(await store.reserve(one, 't0'));
    await store.discard(one, h);
    assert.equal(await store.finish(one, h, ended('finished')), 'refused');
  });

  it("endSession drops every record of the key, executing and kept, and leaves another session's", async () => {
    const store = new InMemoryScriptRuns();
    const kept = handleOf(await store.reserve(one, 't0'));
    await store.finish(one, kept, ended('finished'));
    handleOf(await store.reserve(one, 't0'));
    const theirs = handleOf(await store.reserve(two, 't0'));
    await store.endSession(one);
    assert.deepStrictEqual(await store.list(one), []);
    assert.equal(await store.get(one, kept), undefined);
    assert.deepStrictEqual(
      (await store.list(two)).map((run) => run.handle),
      [theirs],
    );
  });
});

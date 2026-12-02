/**
 * The in-memory script-run store's own rules: 128-bit handles after the
 * prefix, 16 per owner counting reserved, running and kept, an atomic
 * reservation, ownership on every read, discard in any state, one terminal
 * record.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScriptRunAnswer } from '@mcp-abap-adt/lib/embeddable';
import { InMemoryScriptRuns, SCRIPT_RUNS_PER_OWNER } from '../index';

const alice = { system: 'http://sys', client: '100', user: 'ALICE' };
const bob = { system: 'http://sys', client: '100', user: 'BOB' };
const otherClient = { system: 'http://sys', client: '200', user: 'ALICE' };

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
    const handle = handleOf(await store.reserve(alice, 't0'));
    assert.ok(handle.startsWith('r1.'));
    const bits = handle.slice('r1.'.length);
    assert.equal(bits.length, 32);
    assert.equal(bits, bits.toLowerCase());
    assert.equal(Buffer.from(bits, 'hex').toString('hex'), bits);
    assert.deepStrictEqual(await store.get(handle, alice), {
      state: 'starting',
      started_at: 't0',
      calls: 0,
      log: [],
    });
    assert.equal(SCRIPT_RUNS_PER_OWNER, 16);
  });

  it('refuses the 17th reservation of an owner, counting reserved, running and kept', async () => {
    const store = new InMemoryScriptRuns();
    const handles: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      handles.push(handleOf(await store.reserve(alice, 't0')));
    }
    await store.begin(handles[1] ?? '');
    await store.finish(handles[2] ?? '', ended('finished'));
    assert.deepStrictEqual(await store.reserve(alice, 't0'), {
      refused: 'limit',
      limit: 16,
    });
    // another owner is not counted
    assert.ok('handle' in (await store.reserve(bob, 't0')));
    assert.equal(await store.discard(handles[0] ?? '', alice), 'discarded');
    assert.ok('handle' in (await store.reserve(alice, 't0')));
  });

  it('concurrent reserve at the limit: two reserves in one tick, one place left, exactly one handle', async () => {
    const store = new InMemoryScriptRuns();
    for (let i = 0; i < 15; i += 1) {
      const h = handleOf(await store.reserve(alice, 't0'));
      await store.finish(h, ended('finished'));
    }
    const both = await Promise.all([
      store.reserve(alice, 't1'),
      store.reserve(alice, 't1'),
    ]);
    assert.equal(both.filter((r) => 'handle' in r).length, 1);
    assert.deepStrictEqual(
      both.filter((r) => 'refused' in r),
      [{ refused: 'limit', limit: 16 }],
    );
  });

  it("another owner's handle reads as unknown everywhere", async () => {
    const store = new InMemoryScriptRuns();
    const handle = handleOf(await store.reserve(alice, 't0'));
    for (const someone of [bob, otherClient]) {
      assert.equal(await store.get(handle, someone), undefined);
      assert.deepStrictEqual(await store.list(someone), []);
      assert.equal(await store.discard(handle, someone), 'not-available');
    }
    assert.equal(await store.get('nope', alice), undefined);
    assert.equal(await store.discard('nope', alice), 'not-available');
    assert.equal((await store.list(alice)).length, 1);
  });

  it('lists per owner, in reservation order, with states and no output', async () => {
    const store = new InMemoryScriptRuns();
    const a = handleOf(await store.reserve(alice, 't0'));
    const b = handleOf(await store.reserve(alice, 't1'));
    await store.begin(b);
    await store.finish(a, ended('failed'));
    handleOf(await store.reserve(bob, 't2'));
    assert.deepStrictEqual(await store.list(alice), [
      { handle: a, state: 'failed', started_at: 't0', ended_at: 't1' },
      { handle: b, state: 'running', started_at: 't1' },
    ]);
  });

  it('begin makes starting running; it does not revive an ended run or touch an unknown handle', async () => {
    const store = new InMemoryScriptRuns();
    const h = handleOf(await store.reserve(alice, 't0'));
    await store.begin(h);
    assert.equal((await store.get(h, alice))?.state, 'running');
    await store.finish(h, ended('stopped'));
    await store.begin(h);
    assert.equal((await store.get(h, alice))?.state, 'stopped');
    await store.begin('unknown');
  });

  it('finish records a reserved and a running run once; it is kept until discarded', async () => {
    const store = new InMemoryScriptRuns();
    const reserved = handleOf(await store.reserve(alice, 't0'));
    const running = handleOf(await store.reserve(alice, 't0'));
    await store.begin(running);
    assert.equal(await store.finish(reserved, ended('failed')), 'kept');
    assert.equal(await store.finish(running, ended('finished')), 'kept');
    assert.equal(await store.finish(running, ended('failed')), 'refused');
    assert.equal(await store.finish('unknown', ended('failed')), 'refused');
    assert.deepStrictEqual(await store.get(running, alice), ended('finished'));
    assert.equal((await store.get(reserved, alice))?.state, 'failed');
    assert.equal(await store.discard(running, alice), 'discarded');
    assert.equal(await store.get(running, alice), undefined);
    assert.equal(await store.discard(running, alice), 'not-available');
  });

  it('discard accepts a run in any state', async () => {
    const store = new InMemoryScriptRuns();
    const starting = handleOf(await store.reserve(alice, 't0'));
    const running = handleOf(await store.reserve(alice, 't0'));
    await store.begin(running);
    assert.equal(await store.discard(starting, alice), 'discarded');
    assert.equal(await store.discard(running, alice), 'discarded');
    assert.deepStrictEqual(await store.list(alice), []);
  });

  it('a finish after a discard is refused', async () => {
    const store = new InMemoryScriptRuns();
    const h = handleOf(await store.reserve(alice, 't0'));
    await store.discard(h, alice);
    assert.equal(await store.finish(h, ended('finished')), 'refused');
  });
});

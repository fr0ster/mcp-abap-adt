/**
 * The in-memory store's own rules (spec §2.2, §5): each run is its
 * session's (an opaque key); a finished run keeps its answer until
 * discarded, a running one is not discarded; 16 running runs per session —
 * from start until finish, kept answers counting nothing —; handles of 128
 * random bits after the host's prefix; `endSession` drops the key's records
 * and nothing else.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import { assertMatchObject } from '../../../src/__tests__/helpers/assertions';
import { BACKGROUND_RUNS_PER_SESSION, InMemoryBackgroundRuns } from '../index';

describe('the in-memory store', () => {
  const one = 'a'.repeat(32) as SessionKey;
  const two = 'b'.repeat(32) as SessionKey;
  const run = { tool: 'RuntimeRunClass', object: 'X', started_at: 't0' };
  const answer = { content: [{ type: 'text' as const, text: 'out' }] };

  const started = (store: InMemoryBackgroundRuns, key: SessionKey) => {
    const result = store.start(key, run);
    if (!('handle' in result)) throw new Error('refused');
    return result.handle;
  };

  it("keeps each run for its session only: another session's handle reads as unknown", () => {
    const store = new InMemoryBackgroundRuns();
    const handle = started(store, one);
    assert.equal(store.get(two, handle), undefined);
    assert.deepStrictEqual(store.list(two), []);
    assert.equal(store.discard(two, handle), 'not-available');
    store.finish(two, handle, answer, 't1');
    assertMatchObject(store.get(one, handle), { state: 'running' });
  });

  it('a finished run keeps its answer until discarded; a running one is not discarded', () => {
    const store = new InMemoryBackgroundRuns();
    const handle = started(store, one);
    assert.equal(store.discard(one, handle), 'running');
    store.finish(one, handle, answer, 't1');
    assert.deepStrictEqual(store.get(one, handle), {
      ...run,
      run_handle: handle,
      state: 'finished',
      finished_at: 't1',
      answer,
    });
    assert.equal(store.discard(one, handle), 'discarded');
    assert.equal(store.get(one, handle), undefined);
  });

  it(`${BACKGROUND_RUNS_PER_SESSION} running refuse the next; a finished run frees a place; another session counts on its own`, () => {
    const store = new InMemoryBackgroundRuns();
    const handles: string[] = [];
    for (let i = 0; i < BACKGROUND_RUNS_PER_SESSION; i += 1) {
      handles.push(started(store, one));
    }
    assert.deepStrictEqual(store.start(one, run), {
      refused: 'limit',
      limit: BACKGROUND_RUNS_PER_SESSION,
    });
    assert.equal('handle' in store.start(two, run), true);
    store.finish(one, handles[0] ?? '', answer, 't1');
    // The finished one is kept and counts nothing: one place.
    assert.equal('handle' in store.start(one, run), true);
    assert.equal('refused' in store.start(one, run), true);
  });

  it('16 kept answers do not block a start', () => {
    const store = new InMemoryBackgroundRuns();
    for (let i = 0; i < BACKGROUND_RUNS_PER_SESSION; i += 1) {
      store.finish(one, started(store, one), answer, 't1');
    }
    for (let i = 0; i < BACKGROUND_RUNS_PER_SESSION; i += 1)
      started(store, one);
    assert.equal(store.list(one).length, 2 * BACKGROUND_RUNS_PER_SESSION);
  });

  it('handles are 128 random bits after the prefix', () => {
    const store = new InMemoryBackgroundRuns({ prefix: 'i7-' });
    const a = started(store, one);
    const b = started(store, one);
    assert.match(a, /^i7-[0-9a-f]{32}$/);
    assert.notEqual(a, b);
  });

  it('a kept answer carrying cancelled: true is read and listed as cancelled, and is discarded like a finished one', () => {
    const store = new InMemoryBackgroundRuns();
    const read = { tool: 'GetSqlQuery', object: '', started_at: 't0' };
    const result = store.start(one, read);
    if (!('handle' in result)) throw new Error('refused');
    const handle = result.handle;
    const cancelled = {
      cancelled: true as const,
      content: [{ type: 'text' as const, text: 'cancelled' }],
    };
    store.finish(one, handle, cancelled, 't1');
    // A late answer changes nothing: the first kept answer stays.
    store.finish(one, handle, answer, 't2');
    assert.deepStrictEqual(store.get(one, handle), {
      ...read,
      run_handle: handle,
      state: 'cancelled',
      finished_at: 't1',
      answer: cancelled,
    });
    assert.deepStrictEqual(store.list(one), [
      { ...read, run_handle: handle, state: 'cancelled', finished_at: 't1' },
    ]);
    assert.equal(store.discard(one, handle), 'discarded');
    assert.equal(store.get(one, handle), undefined);
  });

  it("endSession drops every record of the key, running and kept, and leaves another session's", async () => {
    const store = new InMemoryBackgroundRuns();
    const kept = started(store, one);
    store.finish(one, kept, answer, 't1');
    started(store, one);
    const theirs = started(store, two);
    await store.endSession(one);
    assert.deepStrictEqual(store.list(one), []);
    assert.equal(store.get(one, kept), undefined);
    assert.deepStrictEqual(
      store.list(two).map((listed) => listed.run_handle),
      [theirs],
    );
  });
});

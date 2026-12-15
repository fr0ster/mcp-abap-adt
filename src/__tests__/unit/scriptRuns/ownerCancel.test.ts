/**
 * `ScriptRunOwner.cancel` (a task's `tasks/cancel`, MCP Tasks spec §3): a
 * stop that never discards — a running run is stopped as `StopScript`
 * stops it (`stopped_by` `stop`, its sub-runs too, its cleanup run), an
 * ended run is left as it is, an unknown handle and another session's
 * answer the same.
 *
 * Runs in the unit suite on a fake runner (`runHarness.ts`); nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compactScriptRunEntries } from '../../../lib/compact/scriptRuns/group';
import { scriptRunEntries } from '../../../lib/handlers/groups/ScriptRunHandlersGroup';
import {
  deferred,
  type FakeChild,
  type Stand,
  stand,
  until,
} from './runHarness';

/** A stand whose snapshot serves the script-run tools: a run starts sub-runs. */
function nesting(): Stand {
  return stand({
    entries: [...scriptRunEntries('all'), ...compactScriptRunEntries('all')],
  });
}

/** The child at `index`, readied, its program sent. */
async function running(s: Stand, index: number): Promise<FakeChild> {
  await until(() => s.runner.children.length > index);
  const child = s.runner.children[index];
  assert.ok(child !== undefined);
  child.ready();
  await until(() => child.sent.some((message) => message.type === 'start'));
  return child;
}

/** A run of `s` started and committed: its handle, its child and its end. */
async function started(s: Stand) {
  const at = s.runner.children.length;
  const pending = s.owner.start(s.input());
  const child = await running(s, at);
  const answer = await pending;
  assert.ok('handle' in answer && answer.state === 'running');
  return { handle: answer.handle, child, ended: answer.ended };
}

describe('ScriptRunOwner.cancel', () => {
  it("cancel of a running run stops it with stopped_by 'stop' and answers 'stopped'", async () => {
    const s = nesting();
    const { handle, child, ended } = await started(s);
    // A sub-run of its own, running.
    child.call(1, 'RunScript', { script: 'sub' });
    const sub = await running(s, 1);
    assert.equal(await s.owner.cancel(handle, s.runs), 'stopped');
    assert.deepEqual(child.kills, ['SIGKILL']);
    assert.deepEqual(sub.kills, ['SIGKILL']);
    const answer = await ended();
    assert.equal(answer.state, 'stopped');
    assert.equal(answer.stopped_by, 'stop');
    // Its cleanup ran: the run's connection, and its sub-run's, logged off.
    assert.ok(s.events.includes('logoff main1'), s.events.join(', '));
    assert.ok(s.events.includes('logoff main2'), s.events.join(', '));
    assert.equal(s.events.includes('discard'), false);
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'stopped');
  });

  it("cancel of an ended run answers 'ended' and the store still holds it", async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done(42);
    await ended();
    await until(() => s.store.finished.length === 1);
    const before = await s.store.get(s.key, handle);
    assert.equal(before?.state, 'finished');
    assert.equal(await s.owner.cancel(handle, s.runs), 'ended');
    assert.deepEqual(await s.store.get(s.key, handle), before);
    assert.equal(s.events.includes('discard'), false);
  });

  it("cancel of an unknown handle and of another session's run answer 'not-available'", async () => {
    const s = stand();
    const { handle, child } = await started(s);
    assert.equal(await s.owner.cancel('T-unknown', s.runs), 'not-available');
    assert.equal(await s.owner.cancel(handle, s.otherRuns), 'not-available');
    // Neither touched the run.
    assert.deepEqual(child.kills, []);
    child.done(1);
    await until(() => s.store.finished.length === 1);
    assert.equal(await s.owner.cancel(handle, s.otherRuns), 'not-available');
    assert.equal((await s.owner.get(handle, s.runs))?.state, 'finished');
  });

  it('cancel of a reserved, not yet held run stops it as it is held', async () => {
    const s = stand();
    const handover = deferred();
    s.store.handoverGates.push(handover.promise);
    const answer = s.owner.start(s.input());
    await until(() => s.events.includes('reserved'));
    // The store shows the run; its start does not hold it yet.
    const handle = (await s.store.list(s.key))[0]?.handle ?? '';
    assert.notEqual(handle, '');
    const cancelled = s.owner.cancel(handle, s.runs);
    handover.resolve();
    assert.equal(await cancelled, 'stopped');
    const start = await answer;
    assert.ok('handle' in start && start.state === 'stopped');
    // Stopped as a live run: nothing opened, nothing discarded.
    assert.equal((await s.owner.get(handle, s.runs))?.stopped_by, 'stop');
    assert.equal(s.events.includes('connection'), false);
    assert.equal(s.events.includes('discard'), false);
  });
});

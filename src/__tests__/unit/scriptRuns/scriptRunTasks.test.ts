/**
 * A script run as an MCP task (MCP Tasks spec §3, §7.7): the status of each
 * run state, the view `tasks/get` answers — its `result` the waiting call's
 * answer, rendered as the host delivers it —, and `tasks/cancel` over the
 * owner's cancel. An unknown handle and another session's are not
 * available alike.
 *
 * Runs in the unit suite on a fake runner (`runHarness.ts`); nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  runAnswer,
  type ScriptRunToolAnswer,
} from '../../../lib/scriptRuns/answers';
import type { ScriptRunState } from '../../../lib/scriptRuns/contract';
import { ANSWER_NOT_PLACED_WORDS } from '../../../lib/scriptRuns/run';
import type { SessionScriptRuns } from '../../../lib/scriptRuns/sessionRuns';
import {
  DISCARDED_TASK_WORDS,
  scriptRunTasks,
  taskStatusOf,
} from '../../../lib/scriptRuns/tasks';
import {
  type FakeChild,
  memoryResources,
  type Stand,
  settledWithin,
  stand,
  turns,
  until,
} from './runHarness';

/** What the host's rendering makes of an answer: marked, so a case sees it was used. */
const render = (answer: ScriptRunToolAnswer): CallToolResult => ({
  ...answer,
  structuredContent: { rendered: true },
});

function tasksOf(s: Stand, runs: SessionScriptRuns = s.runs) {
  return scriptRunTasks({ owner: s.owner, runs, render });
}

/** A run of `s` started and committed: its handle, its child and its end. */
async function started(s: Stand) {
  const at = s.runner.children.length;
  const pending = s.owner.start(s.input());
  await until(() => s.runner.children.length > at);
  const child: FakeChild | undefined = s.runner.children[at];
  assert.ok(child !== undefined);
  child.ready();
  const answer = await pending;
  assert.ok('handle' in answer && answer.state === 'running');
  return { handle: answer.handle, child, ended: answer.ended };
}

describe('taskStatusOf', () => {
  const rows: ReadonlyArray<readonly [ScriptRunState, string]> = [
    ['starting', 'working'],
    ['running', 'working'],
    ['finished', 'completed'],
    ['failed', 'completed'],
    ['stopped', 'cancelled'],
  ];
  for (const [state, status] of rows) {
    it(`${state} → ${status}`, () => {
      assert.equal(taskStatusOf(state), status);
    });
  }
});

describe('scriptRunTasks.get', () => {
  it('a finished run: completed, its result the waiting call’s answer, rendered', async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done({ answer: 42 }, ['line']);
    const answer = await ended();
    await until(() => s.store.finished.length === 1);
    assert.ok(answer.ended_at !== undefined);
    assert.deepEqual(await tasksOf(s).get(handle), {
      status: 'completed',
      createdAt: answer.started_at,
      lastUpdatedAt: answer.ended_at,
      result: render(runAnswer(handle, answer)),
    });
  });

  it('a large answer read twice: the same placed document, written once', async () => {
    const resources = memoryResources();
    const s = stand({ answerMaxKb: 1, resources });
    const { handle, child, ended } = await started(s);
    const data = Array.from({ length: 300 }, (_, index) => ({ index }));
    child.done({ summary: { rows: 300 }, data });
    const answer = await ended();
    await until(() => s.store.finished.length === 1);
    const placed = {
      summary: { rows: 300 },
      data_stored: {
        resources: [
          {
            uri: 'transfer://answer/1',
            holds: 'script / data, items 1 to 300 of 300',
          },
        ],
        bytes: Buffer.byteLength(JSON.stringify(data), 'utf8'),
      },
    };
    assert.deepEqual(answer.result, placed);
    const tasks = tasksOf(s);
    const first = await tasks.get(handle);
    const second = await tasks.get(handle);
    assert.deepEqual(first?.result, render(runAnswer(handle, answer)));
    assert.deepEqual(second?.result, first?.result);
    // GetScriptRun reads the same record.
    assert.deepEqual((await s.runs.get(handle))?.result, placed);
    assert.equal(resources.written.length, 1);
    assert.deepEqual(JSON.parse(resources.written[0]?.text ?? 'null'), data);
  });

  it('a placement that throws still ends the run: the answer whole, with the fixed warning', async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', record);
    try {
      const s = stand({ answerMaxKb: 1 });
      const snapshot = {
        ...s.snapshot,
        resources: (): never => {
          throw new Error('the port could not be built');
        },
      };
      const pending = s.owner.start({ ...s.input(), snapshot });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      const answer = await pending;
      assert.ok('handle' in answer && answer.state === 'running');
      const data = Array.from({ length: 300 }, (_, index) => ({ index }));
      child.done({ summary: { rows: 300 }, data });
      const ended = await settledWithin(answer.ended());
      assert.equal(ended.state, 'finished');
      assert.deepEqual(ended.result, { summary: { rows: 300 }, data });
      assert.equal(ended.warning, ANSWER_NOT_PLACED_WORDS);
      await until(() => s.store.finished.length === 1);
      await turns();
      assert.deepEqual(unhandled, []);
    } finally {
      process.off('unhandledRejection', record);
    }
  });

  it('a failed script: completed, with its run document', async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.failed('boom');
    const answer = await ended();
    await until(() => s.store.finished.length === 1);
    const view = await tasksOf(s).get(handle);
    assert.equal(view?.status, 'completed');
    assert.deepEqual(view?.result, render(runAnswer(handle, answer)));
    const text = view?.result?.content[0];
    assert.ok(text !== undefined && text.type === 'text');
    const document: unknown = JSON.parse(text.text);
    assert.ok(typeof document === 'object' && document !== null);
    assert.equal(Reflect.get(document, 'state'), 'failed');
    assert.equal(Reflect.get(document, 'handle'), handle);
  });

  it('a running run: working, lastUpdatedAt its createdAt, no result', async () => {
    const s = stand();
    const { handle, child } = await started(s);
    const view = await tasksOf(s).get(handle);
    assert.ok(view !== undefined);
    assert.equal(view.status, 'working');
    assert.equal(view.lastUpdatedAt, view.createdAt);
    assert.equal('result' in view, false);
    child.done(1);
    await until(() => s.store.finished.length === 1);
  });

  it('a stopped run: cancelled, no result', async () => {
    const s = stand();
    const { handle, ended } = await started(s);
    await s.owner.stop(handle, s.runs, 'stop');
    const answer = await ended();
    const view = await tasksOf(s).get(handle);
    assert.ok(view !== undefined);
    assert.equal(view.status, 'cancelled');
    assert.equal(view.lastUpdatedAt, answer.ended_at);
    assert.equal('result' in view, false);
  });

  it('an unknown handle and another session’s run: undefined', async () => {
    const s = stand();
    const { handle, child } = await started(s);
    assert.equal(await tasksOf(s).get('T-unknown'), undefined);
    assert.equal(await tasksOf(s, s.otherRuns).get(handle), undefined);
    child.done(1);
    await until(() => s.store.finished.length === 1);
    assert.equal(await tasksOf(s, s.otherRuns).get(handle), undefined);
  });

  it('a run of a session that ended: undefined, as an unknown one (get and cancel)', async () => {
    const s = stand();
    const { handle, child } = await started(s);
    child.done(1);
    await until(() => s.store.finished.length === 1);
    s.keys.retire(s.key);
    assert.equal(await tasksOf(s).get(handle), undefined);
    assert.equal(await tasksOf(s).cancel(handle), undefined);
  });
});

describe('a run StopScript discarded (owner, 2026-12-16)', () => {
  it('its task: cancelled, the discard named, its times kept, no result; cancel unchanged', async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done(1);
    const answer = await ended();
    await until(() => s.owner.heldRuns() === 0);
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'discarded',
    });
    assert.equal(await s.owner.get(handle, s.runs), undefined);
    assert.deepEqual(await tasksOf(s).get(handle), {
      status: 'cancelled',
      createdAt: answer.started_at,
      lastUpdatedAt: answer.ended_at,
      statusMessage: DISCARDED_TASK_WORDS,
    });
    assert.equal(await tasksOf(s).cancel(handle), 'unchanged');
  });

  it('a held run whose record the store refused, discarded: its trace too', async () => {
    const s = stand();
    s.store.finishAnswer = 'refused';
    const { handle, child } = await started(s);
    child.done(1);
    await until(() => s.store.finished.length === 1);
    // Held with store_failure once its record was asked.
    for (let turn = 0; turn < 2000; turn += 1) {
      if ((await s.owner.get(handle, s.runs))?.store_failure !== undefined)
        break;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(s.owner.heldRuns(), 1);
    assert.deepEqual(await s.owner.stop(handle, s.runs, 'stop'), {
      handle,
      state: 'discarded',
    });
    assert.equal((await tasksOf(s).get(handle))?.status, 'cancelled');
  });

  it("another session's caller and an unknown handle: undefined alike", async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done(1);
    await ended();
    await until(() => s.owner.heldRuns() === 0);
    await s.owner.stop(handle, s.runs, 'stop');
    assert.equal(await tasksOf(s, s.otherRuns).get(handle), undefined);
    assert.equal(await tasksOf(s, s.otherRuns).cancel(handle), undefined);
    assert.equal(s.owner.discardedTask(handle, s.otherRuns), undefined);
    assert.equal(await tasksOf(s).get('T-unknown'), undefined);
  });

  it('its session ended: undefined, as an unknown one', async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done(1);
    await ended();
    await until(() => s.owner.heldRuns() === 0);
    await s.owner.stop(handle, s.runs, 'stop');
    s.keys.retire(s.key);
    assert.equal(await tasksOf(s).get(handle), undefined);
    assert.equal(s.owner.discardedTask(handle, s.runs), undefined);
  });
});

describe('scriptRunTasks.cancel', () => {
  it("a running run: 'cancelled', and the run stopped", async () => {
    const s = stand();
    const { handle, ended } = await started(s);
    assert.equal(await tasksOf(s).cancel(handle), 'cancelled');
    assert.equal((await ended()).stopped_by, 'stop');
  });

  it("an ended run: 'unchanged'", async () => {
    const s = stand();
    const { handle, child, ended } = await started(s);
    child.done(1);
    await ended();
    await until(() => s.store.finished.length === 1);
    assert.equal(await tasksOf(s).cancel(handle), 'unchanged');
    assert.equal((await tasksOf(s).get(handle))?.status, 'completed');
  });

  it('an unknown handle and another session’s run: undefined', async () => {
    const s = stand();
    const { handle, child } = await started(s);
    assert.equal(await tasksOf(s).cancel('T-unknown'), undefined);
    assert.equal(await tasksOf(s, s.otherRuns).cancel(handle), undefined);
    assert.deepEqual(child.kills, []);
    child.done(1);
    await until(() => s.store.finished.length === 1);
  });
});

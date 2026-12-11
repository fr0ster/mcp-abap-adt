/**
 * A runner fault's cause on the server (#478): the run's error keeps the
 * runner's fixed words, and the cause the runner sent beside them
 * (`failed { fault }`) goes to the run context's logger, `warn`, in one line
 * — never to the answer. No logger, nothing logged; no fault, no line.
 *
 * Runs in the unit suite on a fake runner child (`runHarness.ts`); nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Logger } from '@mcp-abap-adt/logger';
import {
  QUICKJS_ABORTED,
  QUICKJS_NOT_STARTED,
} from '../../../../script-runs/src/runner/wire';
import { noopLogger } from '../../../lib/handlerLogger';
import { detachedContext } from '../../../lib/scriptRuns/dispatcher';
import {
  type RunContext,
  SCRIPT_RUNNER_UNAVAILABLE_WORDS,
} from '../../../lib/scriptRuns/run';
import type { ScriptRunStartInput } from '../../../lib/scriptRuns/start';
import { type Stand, stand, until } from './runHarness';

/** A logger recording its `warn` lines. */
function recordingLogger(lines: string[]): Logger {
  return { ...noopLogger, warn: (message: string) => lines.push(message) };
}

/** Starts a run of `input` on `s`, its child ready; the child. */
async function running(s: Stand, input: ScriptRunStartInput) {
  const answer = s.owner.start(input);
  await until(() => s.runner.children.length === 1);
  const child = s.runner.children[0];
  assert.ok(child !== undefined);
  child.ready();
  await answer;
  return child;
}

/** The runner's end on a QuickJS abort, as its main thread sends it. */
const ABORTED = {
  type: 'failed',
  error: { message: QUICKJS_ABORTED },
  log: ['a line'],
  fault: { cause: 'quickjs-abort' },
};

describe("a runner fault's cause", () => {
  it('is logged once, warn, beside the fixed words the run keeps', async () => {
    const s = stand();
    const lines: string[] = [];
    const child = await running(s, {
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      snapshot: { ...s.snapshot, logger: recordingLogger(lines) },
    });
    child.say(ABORTED);
    child.exit(1);
    await until(() => s.events.includes('finish failed'));
    assert.deepEqual(lines, [
      '[ScriptRun] the script runner failed outside the script: cause=quickjs-abort',
    ]);
    const [answer] = s.store.finished;
    assert.deepEqual(answer?.error, { message: QUICKJS_ABORTED });
    assert.deepEqual(answer?.log, ['a line']);
    assert.equal(JSON.stringify(answer).includes('quickjs-abort'), false);
  });

  it('names the exit code and the class where the runner sent them', async () => {
    const s = stand();
    const lines: string[] = [];
    const child = await running(s, {
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      snapshot: { ...s.snapshot, logger: recordingLogger(lines) },
    });
    child.say({
      ...ABORTED,
      fault: { cause: 'worker-exit', exit_code: 3, error_class: 'Error' },
    });
    child.exit(1);
    await until(() => s.events.includes('finish failed'));
    assert.deepEqual(lines, [
      '[ScriptRun] the script runner failed outside the script: cause=worker-exit exit_code=3 error_class="Error"',
    ]);
  });

  it('a failed end without a fault logs nothing', async () => {
    const s = stand();
    const lines: string[] = [];
    const child = await running(s, {
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      snapshot: { ...s.snapshot, logger: recordingLogger(lines) },
    });
    child.failed('boom');
    await until(() => s.events.includes('finish failed'));
    assert.deepEqual(lines, []);
  });

  it('a run context without a logger logs nothing', async () => {
    const s = stand();
    const lines: string[] = [];
    const snapshot = { ...s.snapshot, logger: recordingLogger(lines) };
    const child = await running(s, {
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      context: (run): RunContext => ({
        ...detachedContext(snapshot, run, 1).context,
        logger: undefined,
      }),
    });
    child.say(ABORTED);
    child.exit(1);
    await until(() => s.events.includes('finish failed'));
    assert.deepEqual(lines, []);
    assert.deepEqual(s.store.finished[0]?.error, { message: QUICKJS_ABORTED });
  });

  it('a runner that fails before ready names its cause; the start fails in its own words', async () => {
    const s = stand();
    const lines: string[] = [];
    const answer = s.owner.start({
      instance: s.instance,
      runs: s.runs,
      script: 'return 1',
      snapshot: { ...s.snapshot, logger: recordingLogger(lines) },
    });
    await until(() => s.runner.children.length === 1);
    s.runner.children[0]?.say({
      type: 'failed',
      error: { message: QUICKJS_NOT_STARTED },
      log: [],
      fault: { cause: 'worker-error', error_class: 'Error' },
    });
    s.runner.children[0]?.exit(1);
    const started = await answer;
    assert.ok('handle' in started);
    assert.deepEqual(started.error, {
      message: SCRIPT_RUNNER_UNAVAILABLE_WORDS,
    });
    assert.deepEqual(lines, [
      '[ScriptRun] the script runner failed outside the script: cause=worker-error error_class="Error"',
    ]);
  });
});

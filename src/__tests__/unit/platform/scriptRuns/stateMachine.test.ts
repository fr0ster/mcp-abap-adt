/**
 * The platform part of a run's state machine (the rest:
 * `unit/scriptRuns/stateMachine.test.ts`): a computing script stopped for
 * real — a real fork of the runner under its permission flags, the runner
 * of this repository's test build, started by the launch the host uses —
 * and its process gone afterwards.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScriptRunner } from '../../../../lib/scriptRuns/run';
import { realRunner, stand } from '../../scriptRuns/runHarness';

describe('a script run ends', () => {
  it('stop a computing script', async () => {
    const pids: number[] = [];
    const real = realRunner();
    const runner: ScriptRunner = {
      launch: () => {
        const child = real.launch();
        if (child.pid !== undefined) pids.push(child.pid);
        return child;
      },
      readMessage: real.readMessage,
    };
    const s = stand({ runner });
    // A script that never awaits: it computes before its first call.
    const started = await s.owner.start(s.input('while (true) {}'));
    assert.ok('handle' in started);
    assert.equal(started.state, 'running');
    const stopped = await s.owner.stop(started.handle, s.runs, 'stop');
    assert.deepEqual(stopped, { handle: started.handle, state: 'stopped' });
    // Its exit was seen: the owner owns no child.
    assert.equal(s.owner.liveChildren(), 0);
    const pid = pids[0];
    assert.ok(pid !== undefined);
    assert.throws(
      () => process.kill(pid, 0),
      (error: NodeJS.ErrnoException) => error.code === 'ESRCH',
    );
    const kept = await s.owner.get(started.handle, s.runs);
    assert.equal(kept?.state, 'stopped');
    assert.equal(kept?.stopped_by, 'stop');
  });
});

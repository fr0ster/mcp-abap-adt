/**
 * What a host takes from this package to serve script runs: one owner of
 * the process's runs, built from the in-memory store and the runner — the
 * launch configuration resolved once, when the owner is made — or none
 * where the running Node cannot launch the runner (spec §3.1: the hosts
 * then register no script tools).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ScriptRunOwner } from '@mcp-abap-adt/lib/embeddable';
import type { SessionKey } from '@mcp-abap-adt/lib/state';
import * as scriptRuns from '../../index';

const KEY = 'a'.repeat(32) as SessionKey;

/** Runs `body` as on a Node without `--permission`. */
function withoutPermission<T>(body: () => T): T {
  const flags = process.allowedNodeEnvironmentFlags;
  Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
    value: new Set([...flags].filter((f) => f !== '--permission')),
    configurable: true,
  });
  try {
    return body();
  } finally {
    Object.defineProperty(process, 'allowedNodeEnvironmentFlags', {
      value: flags,
      configurable: true,
    });
  }
}

describe('scriptRunOwner', () => {
  it('is an owner over the in-memory store, the handles under the given prefix', async () => {
    const owner = scriptRuns.scriptRunOwner({ prefix: 'node-a.' });
    assert.ok(owner instanceof ScriptRunOwner);
    // The store behind it keeps runs per session; an empty one lists none.
    assert.deepEqual(await owner.store.list(KEY), []);
    assert.equal(owner.liveChildren(), 0);
  });

  it('is none where the running Node has no --permission', () => {
    assert.equal(
      withoutPermission(() => scriptRuns.scriptRunOwner()),
      undefined,
    );
  });
});

describe('scriptRunner', () => {
  it('launches the runner with the configuration given and reads its messages strictly', async () => {
    const runner = scriptRuns.scriptRunner(scriptRuns.launchConfiguration());
    assert.deepEqual(runner.readMessage({ type: 'ready' }), { type: 'ready' });
    assert.equal(runner.readMessage({ type: 'ready', extra: 1 }), undefined);
    const child = runner.launch();
    const first = await new Promise<unknown>((resolve) =>
      child.on('message', resolve),
    );
    assert.deepEqual(runner.readMessage(first), { type: 'ready' });
    const exited = new Promise((resolve) => child.on('exit', resolve));
    child.kill('SIGKILL');
    await exited;
  });

  it('readChildMessage is the reader the runner speaks', () => {
    assert.equal(typeof scriptRuns.readChildMessage, 'function');
    assert.equal(scriptRuns.readChildMessage('not a message'), undefined);
  });
});

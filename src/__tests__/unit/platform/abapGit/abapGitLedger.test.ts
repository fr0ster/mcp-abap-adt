/**
 * The platform part of the abapGit live suite's helpers (the rest:
 * `unit/abapGit/abapGitLedger.test.ts`): the runner's stop request read from
 * a real file on real time, a child node that opens the poll and exits by
 * itself, and the run lock, which appears by a hard link of a fully written
 * file.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { stopSignalOf } from '../../../helpers/stopSignal';
import {
  acquireRunLock,
  RunLockHeld,
  readRunLock,
  releasingRunLock,
} from '../../../integration/helpers/abapGitLedger';

describe("the runner's stop request", () => {
  it('aborts the wait signal when the stop file appears, and at once when it is there', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'abapgit-stop-'));
    try {
      const stopFile = join(dir, 'stop');
      const stop = stopSignalOf(stopFile);
      assert.equal(stop.signal.aborted, false);
      // Bounded by the case itself: a missed stop file fails it, never hangs the run.
      const bound = new AbortController();
      const aborted = once(stop.signal, 'abort').then(() => 'aborted');
      writeFileSync(stopFile, 'interrupted');
      const first = await Promise.race([
        aborted,
        delay(10_000, 'missed', { signal: bound.signal }).catch(() => 'missed'),
      ]);
      bound.abort();
      assert.equal(first, 'aborted', 'the stop file was missed');
      stop.close();
      assert.equal(stopSignalOf(stopFile).signal.aborted, true);
      assert.equal(stopSignalOf(undefined).signal.aborted, false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the runner's stop request: an open poll", () => {
  it('an open watch keeps no process alive: a node that opens one and returns exits by itself', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'abapgit-stop-'));
    try {
      const helper = require.resolve('../../../helpers/stopSignal');
      const script = `const { stopSignalOf } = require(${JSON.stringify(helper)}); stopSignalOf(${JSON.stringify(join(dir, 'stop'))}); process.stdout.write('opened');`;
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ['-e', script],
        { timeout: 15_000 },
      );
      assert.equal(stdout, 'opened');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the run lock', () => {
  let dir: string;
  let file: string;
  const content = { pid: 4242, startedAt: '2026-11-22T10:00:00.000Z' };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'abapgit-lock-'));
    file = join(dir, 'abapgit-live.lock');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('the lock holds its whole content as soon as the file exists, and no temporary file is left', () => {
    const release = acquireRunLock(file, content);
    // The file appears by a hard link of a fully written file: there is no
    // moment it exists empty or half written.
    assert.deepEqual(readRunLock(file), content);
    assert.deepEqual(readdirSync(dir), ['abapgit-live.lock']);
    release();
    assert.equal(existsSync(file), false);
  });

  it('an existing lock refuses, alive or not, naming its file, pid and start; it stays as it was', () => {
    const release = acquireRunLock(file, content);
    let refusal: unknown;
    try {
      acquireRunLock(file, { pid: 5151, startedAt: 'later' });
    } catch (error) {
      refusal = error;
    }
    assert.ok(refusal instanceof RunLockHeld);
    assert.ok(refusal instanceof Error);
    const message = refusal.message;
    assert.ok(message.includes(file));
    assert.ok(message.includes('pid 4242'));
    assert.ok(message.includes('started 2026-11-22T10:00:00.000Z'));
    assert.ok(message.includes('remove'));
    assert.deepEqual(readRunLock(file), content);
    assert.deepEqual(readdirSync(dir), ['abapgit-live.lock']);
    release();
    // A lock no live process holds refuses all the same: no takeover.
    writeFileSync(file, JSON.stringify({ pid: 999999999, startedAt: 'x' }));
    assert.throws(() => acquireRunLock(file, content), RunLockHeld);
  });

  it('the release runs when the teardown throws, and the teardown error is kept', async () => {
    const release = acquireRunLock(file, content);
    await assert.rejects(
      releasingRunLock(release, async () => {
        JSON.parse('not a ledger');
      }),
      SyntaxError,
    );
    assert.equal(existsSync(file), false);
  });
});

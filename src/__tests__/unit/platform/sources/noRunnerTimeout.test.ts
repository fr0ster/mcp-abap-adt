/**
 * The platform part of the no-timeout scan (D27; spec §2 "No runner
 * timeout"; the npm scripts and the fixtures: `unit/sources/
 * noRunnerTimeout.test.ts`): no test file the runner selects passes
 * `{ timeout }` to a test, a suite or a hook. The test files are every one
 * the runner selects (`tools/run-tests.mjs --list --root <repository>`, a
 * child process, and the runs of their own, `tools/separate-runs.json`),
 * this one among them, read with the TypeScript type checker over a program
 * of those files (`helpers/runnerTimeoutScan.ts`).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { runTool } from '../../runner/toolRuns';
import {
  manifests,
  REPO,
  readJson,
  rel,
  scanProgram,
  sourceFindings,
} from '../../sources/helpers/runnerTimeoutScan';

const THIS_FILE = 'src/__tests__/unit/platform/sources/noRunnerTimeout.test.ts';

/**
 * Every test file the runner selects, as source paths: the repository as one
 * root (the live suites included) and the runs of their own; data from
 * outside the type system.
 */
function listedFiles(): string[] {
  const run = runTool('run-tests.mjs', ['--list', '--root', REPO]);
  if (run.status !== 0) {
    throw new Error(`run-tests.mjs --list exited ${run.status}: ${run.stderr}`);
  }
  const runs = readJson(path.join(REPO, 'tools', 'separate-runs.json'));
  if (typeof runs !== 'object' || runs === null) {
    throw new Error('tools/separate-runs.json: not an object');
  }
  const separate = Object.values(runs).flat();
  if (!separate.every((item): item is string => typeof item === 'string')) {
    throw new Error('tools/separate-runs.json: not lists of strings');
  }
  return [...run.stdout.split('\n').filter((line) => line !== ''), ...separate];
}

// ---------------------------------------------------------------- the tests

describe('the repository', () => {
  const listed = listedFiles();
  const manifestFiles = manifests();

  it('scans every selected test file, this one among them, and every package manifest', () => {
    assert.ok(listed.includes(THIS_FILE));
    for (const source of listed) {
      assert.ok(fs.existsSync(path.join(REPO, ...source.split('/'))), source);
    }
    const scanned = manifestFiles.map(rel);
    for (const manifest of [
      'package.json',
      'server-runtime/package.json',
      'server/package.json',
      'compact-sse-ro/package.json',
    ]) {
      assert.ok(scanned.includes(manifest), manifest);
    }
  });

  it('no test file passes { timeout } to a test, a suite or a hook', () => {
    const files = listed.map((source) => path.join(REPO, ...source.split('/')));
    const program = scanProgram(files);
    const found = files.flatMap((file) => sourceFindings(program, file));
    assert.deepEqual(found, []);
  });
});

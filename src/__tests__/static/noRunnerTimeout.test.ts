/**
 * The no-timeout scan over the repository's test files, a source check (D27;
 * spec §2 "No runner timeout"; `npm run check:sources`; the npm scripts and
 * the fixtures: `unit/sources/noRunnerTimeout.test.ts`): no test file passes
 * `{ timeout }` to a test, a suite or a hook. The test files are every
 * `….test.ts` under a `__tests__` directory, fixtures aside, listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out) — this one
 * among them — read with the TypeScript type checker over a program of
 * those files (`helpers/runnerTimeoutScan.ts`).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repoFiles } from '../unit/sources/helpers/repoFiles';
import {
  manifests,
  REPO,
  rel,
  scanProgram,
  sourceFindings,
} from '../unit/sources/helpers/runnerTimeoutScan';

const THIS_FILE = 'src/__tests__/static/noRunnerTimeout.test.ts';

/**
 * Every test file of the repository, as source paths: each `….test.ts`
 * under a `__tests__` directory, fixtures aside, from the source scans'
 * shared listing (`repoFiles.ts`: what is on disk, untracked included) — the
 * unit suite, the live suites, the runs of their own and these checks.
 */
function listedFiles(): string[] {
  return repoFiles(REPO).filter((file) => {
    const directories = file.split('/').slice(0, -1);
    return (
      file.endsWith('.test.ts') &&
      directories.includes('__tests__') &&
      !directories.includes('__fixtures__')
    );
  });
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

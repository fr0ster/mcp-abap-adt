/**
 * `exactOptionalPropertyTypes` is on in every TypeScript project of the
 * repository (spec §3, §6): read from each configuration as the compiler
 * reads it, `extends` followed, so a project that turns it off, or a new one
 * that never turned it on, is named. `tsconfig.paths.json` is no project: a
 * table of paths the others extend. The configurations are listed in this
 * process from what is on disk (`repoFiles.ts`: untracked files included,
 * its skipped directories left out); a source check (`npm run
 * check:sources`).
 */

import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import { REPO } from '../unit/sources/helpers/failureScan';
import { repoFiles } from '../unit/sources/helpers/repoFiles';

function projects(): string[] {
  // The source scans' shared listing: what is on disk, untracked included.
  return repoFiles(REPO).filter((file) => {
    const name = path.posix.basename(file);
    return (
      name.startsWith('tsconfig') &&
      name.endsWith('.json') &&
      name !== 'tsconfig.paths.json' &&
      !file.includes('__fixtures__')
    );
  });
}

function exactIn(tsconfig: string): boolean | undefined {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    path.join(REPO, tsconfig),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined },
  );
  return parsed?.options.exactOptionalPropertyTypes;
}

describe('every TypeScript project checks optional properties exactly', () => {
  const found = projects();

  it('finds the root, test and package projects', () => {
    for (const expected of [
      'tsconfig.json',
      'tsconfig.test.json',
      'tsconfig.node-test.json',
      'server-runtime/tsconfig.json',
      'server-runtime/tsconfig.test.json',
      'compact-modify/tsconfig.json',
    ]) {
      assert.ok(found.includes(expected), expected);
    }
  });

  it('turns exactOptionalPropertyTypes on in each', () => {
    assert.deepEqual(
      found.filter((tsconfig) => exactIn(tsconfig) !== true),
      [],
    );
  });
});

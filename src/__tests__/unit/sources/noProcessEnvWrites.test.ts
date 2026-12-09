/**
 * No production source writes `process.env` (D26 B4): a launcher resolves
 * its values — from its CLI, YAML, the destination's env file read as a
 * file, and the environment as the fallback — and passes them explicitly.
 * The scan (`helpers/processEnvWriteScan.ts`) reads the syntax tree of every
 * production `.ts` under a package's `src` (outside `__tests__`, test
 * helpers and fixtures) for every write form, on `process.env` and on its
 * aliases. Each fixture under `__fixtures__/processEnvWrites/refused` is one
 * write and must be reported; the one under `clean` must not be. The scan
 * of the repository's sources, listed by `git ls-files` (a process of its
 * own), is the platform part:
 * `unit/platform/sources/noProcessEnvWrites.test.ts`.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { REPO } from './helpers/failureScan';
import { envWritesIn } from './helpers/processEnvWriteScan';

describe('fixtures', () => {
  const root = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'processEnvWrites',
  );
  const listed = (dir: string) =>
    fs.readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`);

  for (const file of listed('refused')) {
    it(format('refuses %s', file), () => {
      assert.equal(envWritesIn([file], root).length, 1);
    });
  }

  for (const file of listed('clean')) {
    it(format('accepts %s', file), () => {
      assert.deepStrictEqual(envWritesIn([file], root), []);
    });
  }
});

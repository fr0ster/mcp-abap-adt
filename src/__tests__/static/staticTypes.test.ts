/**
 * The type-escape scan over the repository, a source check (`npm run
 * check:sources`; the Biome rules and the fixtures:
 * `unit/sources/staticTypes.test.ts`): every production source the regex
 * scan reads (`regexScan.ts` `productionSources()`) and every source of the
 * test infrastructure (`testInfrastructureSources()`), each listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out), holds no
 * escape, and a fixture tree laid out as a repository proves the discovery.
 */

import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { REPO, rel } from '../unit/sources/helpers/failureScan';
import {
  productionSources,
  testInfrastructureSources,
} from '../unit/sources/helpers/regexScan';
import {
  productionDirectories,
  scanFile,
} from '../unit/sources/helpers/typeEscapeScan';

describe('test infrastructure', () => {
  const files = testInfrastructureSources();
  const anys = files
    .flatMap((file) => scanFile(path.join(REPO, file)))
    .filter((one) => one.rule === 'any');

  it('reads every helpers and testers directory of the __tests__ trees', () => {
    assert.deepEqual(
      [
        'src/__tests__/helpers/fakeClient.ts',
        'src/__tests__/helpers/recordingConnection.ts',
        'src/__tests__/unit/sources/helpers/typeEscapeScan.ts',
        'src/__tests__/unit/platform/httpTransport/helpers/selfSignedCert.ts',
        'src/__tests__/integration/helpers/configHelpers.ts',
        'src/__tests__/integration/helpers/testers/LambdaTester.ts',
        'server-runtime/src/stdio/__tests__/helpers/loginStand.ts',
        'responsible-rules/src/__tests__/helpers/withRules.ts',
      ].filter((file) => !files.includes(file)),
      [],
    );
    assert.equal(
      files.some((file) => file.endsWith('.test.ts')),
      false,
    );
    assert.equal(
      files.some((file) => file.includes('__fixtures__')),
      false,
    );
  });

  it('holds no any', () => {
    assert.deepEqual(anys, []);
  });
});

describe('production sources', () => {
  const directories = productionDirectories();
  // The files the regex scan reads: every git-tracked production source, the
  // root's tools and each package's bin and scripts included.
  const files = productionSources().map((file) => path.join(REPO, file));
  const escapes = files.flatMap(scanFile);

  it('scans the root src, scripts and every package src', () => {
    assert.deepEqual(
      [
        'src',
        'scripts',
        'server/src',
        'server-runtime/src',
        'http/src',
        'sse/src',
        'compact-modify/src',
        'compact-readonly-entries/src',
        'background-runs-memory/src',
        'responsible-rules/src',
        'compact-sse-ro/src',
      ].filter((dir) => !directories.includes(dir)),
      [],
    );
    for (const dir of directories) {
      assert.equal(
        files.some((file) => rel(file).startsWith(`${dir}/`)),
        true,
        dir,
      );
    }
    const scanned = files.map(rel);
    assert.deepEqual(
      [
        'src/lib/batch/phases.ts',
        'scripts/list-tools.ts',
        'server-runtime/src/stdio/launcher.ts',
        'tools/run-tests.mjs',
        'server/bin/mcp-abap-adt.js',
      ].filter((file) => !scanned.includes(file)),
      [],
    );
    assert.equal(
      scanned.some((file) => file.includes('__tests__')),
      false,
    );
    assert.equal(
      scanned.some((file) => file.endsWith('.test.ts')),
      false,
    );
    assert.equal(
      scanned.some((file) => file.includes('__fixtures__')),
      false,
    );
  });

  it('holds no escape', () => {
    assert.deepEqual(escapes, []);
  });
});

describe('discovery reads every production source of a repository, tools and bin included', () => {
  // A fixture laid out as a repository: discovery runs over it as over the
  // real one, so a directory or an extension left out of discovery leaves its
  // fixture unfound — which a test of scanFile alone could not show.
  const tree = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'typeEscapes',
    'tree',
  );
  const found = productionSources(tree);
  const rulesOf = (file: string) =>
    new Set(scanFile(path.join(tree, file)).map((one) => one.rule));

  it('finds the tool, the bin, the package script and the clean source', () => {
    assert.deepEqual(found, [
      'pkg/bin/escape.mjs',
      'pkg/scripts/escape.ts',
      'pkg/src/clean.ts',
      'tools/escape.mjs',
    ]);
  });

  it('reports each under its rule, and nothing in the clean one', () => {
    assert.deepEqual(
      rulesOf('tools/escape.mjs'),
      new Set(['@ts-expect-error']),
    );
    assert.deepEqual(rulesOf('pkg/bin/escape.mjs'), new Set(['biome-ignore']));
    assert.deepEqual(rulesOf('pkg/scripts/escape.ts'), new Set(['assertion']));
    assert.deepEqual(rulesOf('pkg/src/clean.ts'), new Set());
  });
});

describe('discovery reads every helpers and testers source of a __tests__ tree', () => {
  const tree = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'typeEscapes',
    'tree',
  );
  const found = testInfrastructureSources(tree);
  const rulesOf = (file: string) =>
    new Set(scanFile(path.join(tree, file)).map((one) => one.rule));

  it('finds the helper and the tester, not the test file', () => {
    assert.deepEqual(found, [
      'pkg/src/__tests__/helpers/anyHelper.ts',
      'pkg/src/__tests__/integration/testers/typedTester.ts',
    ]);
  });

  it("refuses the helper's any, and nothing in the typed tester", () => {
    assert.deepEqual(
      rulesOf('pkg/src/__tests__/helpers/anyHelper.ts'),
      new Set(['any']),
    );
    assert.deepEqual(
      rulesOf('pkg/src/__tests__/integration/testers/typedTester.ts'),
      new Set(),
    );
  });
});

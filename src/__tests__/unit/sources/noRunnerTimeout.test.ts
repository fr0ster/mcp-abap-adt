/**
 * The no-timeout scan (D27; spec §2 "No runner timeout", §3 "No force
 * exit"). A test ends on its result: nothing the runner chooses cuts a test
 * or a hook. The one bound is the runner's own per-file bound of the unit
 * run (`--file-timeout`, the owner's decision of 2026-11-23): a hanging file
 * fails with its name instead of running until CI cancels the job; the
 * runner refuses it under a live npm script (`fileTimeout.test.ts`), and it
 * is none of the flags below. Refused:
 *
 * - `--test-timeout` in an npm script (node:test's per-test bound);
 * - `{ timeout }` on a `test`, `it`, `describe` / `suite` or hook (`before`,
 *   `after`, `beforeEach`, `afterEach`) in a node:test file, read with the
 *   TypeScript type checker over a program of those files: a call counts
 *   when its signature resolves to node:test's declaration, and an argument
 *   when its type may carry a `timeout` property, an object held in a
 *   variable included;
 * - `--test-force-exit` in an npm script (node:test's force exit);
 * - `--forceExit` in an npm script: none is allowed since the live
 *   scripts moved to node:test (`ALLOWED_FORCE_EXIT` is empty, D27 step 11).
 *
 * The npm scripts are every package manifest's: the root's and that of each
 * package directory at the root, found on disk. The test files the runner
 * selects (`tools/run-tests.mjs --list`, a child process) are scanned in the
 * platform part: `unit/platform/sources/noRunnerTimeout.test.ts`. Each
 * fixture under `__fixtures__/runnerTimeouts/refused` is refused by its own
 * check alone; the two under `clean` by none. No regular expression: a
 * script's words are read by `scriptWords`, a source by the type checker
 * (`helpers/runnerTimeoutScan.ts`).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import type * as ts from 'typescript';
import {
  ALLOWED_FORCE_EXIT,
  CHECKS,
  type Check,
  type Finding,
  manifests,
  outsideAllowed,
  REPO,
  scanProgram,
  scriptFindings,
  sourceFindings,
} from './helpers/runnerTimeoutScan';

const FIXTURES = path.join(
  REPO,
  'src',
  '__tests__',
  'unit',
  'sources',
  '__fixtures__',
  'runnerTimeouts',
);

// ---------------------------------------------------------------- the tests

describe("the repository's npm scripts", () => {
  const manifestFiles = manifests();
  const rootManifest = path.join(REPO, 'package.json');

  it('no npm script passes --test-timeout, --test-force-exit or --forceExit but the allowed pairs', () => {
    const found = manifestFiles.flatMap((file) =>
      file === rootManifest
        ? outsideAllowed(scriptFindings(file))
        : scriptFindings(file),
    );
    assert.deepEqual(found, []);
  });

  it("each allowed pair is still in package.json's scripts, and is one of Appendix D's four", () => {
    const found = scriptFindings(rootManifest);
    for (const script of ALLOWED_FORCE_EXIT) {
      assert.ok(
        found.some((one) => one.check === '--forceExit' && one.at === script),
        `${script} no longer passes --forceExit: remove it from the list`,
      );
      assert.ok(
        [
          'test:integration',
          'test:coverage-family',
          'test:high',
          'test:live-connection',
        ].includes(script),
        `${script} is not one of Appendix D's four`,
      );
    }
  });
});

describe('the scan refuses each fixture by its own check alone', () => {
  type Kind = 'refused' | 'clean';
  const KINDS: readonly Kind[] = ['refused', 'clean'];
  const fixture = (kind: Kind, name: string) => path.join(FIXTURES, kind, name);
  /** One program over every source fixture, built at the first scan. */
  let program: ts.Program | undefined;
  const sourceFixtures = (): ts.Program => {
    program ??= scanProgram(
      KINDS.flatMap((kind) =>
        fs
          .readdirSync(path.join(FIXTURES, kind))
          .filter((name) => name.endsWith('.ts'))
          .map((name) => fixture(kind, name)),
      ),
    );
    return program;
  };
  const scanFixture = (file: string): Finding[] =>
    file.endsWith('.json')
      ? outsideAllowed(scriptFindings(file))
      : sourceFindings(sourceFixtures(), file);
  /** Each refused fixture, its check, and how many findings it holds. */
  const REFUSED: ReadonlyArray<readonly [string, Check, number]> = [
    ['testTimeout.json', '--test-timeout', 4],
    ['testForceExit.json', '--test-force-exit', 3],
    ['forceExit.json', '--forceExit', 2],
    ['timeoutOnTest.ts', '{ timeout }', 13],
    ['timeoutOnIt.ts', '{ timeout }', 3],
    ['timeoutOnDescribe.ts', '{ timeout }', 3],
    ['timeoutOnHook.ts', '{ timeout }', 5],
  ];

  it('has one fixture per refusal, every check among them', () => {
    const onDisk = fs.readdirSync(path.join(FIXTURES, 'refused')).sort();
    assert.deepEqual(onDisk, REFUSED.map(([name]) => name).sort());
    assert.deepEqual(
      new Set(REFUSED.map(([, check]) => check)),
      new Set(CHECKS),
    );
    assert.deepEqual(fs.readdirSync(path.join(FIXTURES, 'clean')).sort(), [
      'clean.json',
      'clean.ts',
    ]);
  });

  for (const [name, check, count] of REFUSED) {
    it(`refuses ${name} under ${check} alone`, () => {
      const found = scanFixture(fixture('refused', name));
      assert.equal(found.length, count, JSON.stringify(found));
      assert.deepEqual(
        new Set(found.map((one) => one.check)),
        new Set([check]),
      );
    });
  }

  it('refuses --forceExit on every script: the allowed list is empty', () => {
    const found = scanFixture(fixture('refused', 'forceExit.json'));
    assert.deepEqual(
      found.map((one) => one.at),
      ['test:integration', 'shared:setup'],
    );
  });

  it('accepts clean.json and clean.ts', () => {
    assert.deepEqual(scanFixture(fixture('clean', 'clean.json')), []);
    assert.deepEqual(scanFixture(fixture('clean', 'clean.ts')), []);
  });
});

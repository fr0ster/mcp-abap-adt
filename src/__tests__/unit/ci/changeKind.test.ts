/**
 * scripts/ci/change-kind.ts: a pull request that changes only the CI, its
 * tests and its documents is `ci` (its run skips the development tests);
 * anything else, and anything unreadable, is `full`. `decide` runs on given
 * facts, `atMerge` against a scripted git — nothing reaches a real program.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  atMerge,
  decide,
  isCiPath,
  type Run,
} from '../../../../scripts/ci/change-kind';

describe('isCiPath: the CI, its tests and its documents', () => {
  it('takes the workflows, the CI scripts, the CI tests and the two CI documents', () => {
    for (const path of [
      '.github/workflows/ci.yml',
      '.github/workflows/release.yml',
      'scripts/ci/change-kind.ts',
      'scripts/ci/pr-merge.sh',
      'src/__tests__/unit/ci/workflowInventory.test.ts',
      'docs/deployment/GITHUB_ACTIONS.md',
      'docs/deployment/RELEASE.md',
    ])
      assert.equal(isCiPath(path), true, path);
  });

  it('takes nothing else: code, other tests, helpers, other documents, look-alikes', () => {
    for (const path of [
      'src/lib/access/sqlTables.ts',
      'src/__tests__/unit/access/sqlTables.test.ts',
      'src/__tests__/helpers/actionsExpression.ts',
      'src/__tests__/unit/ci',
      'src/__tests__/unit/cix/a.test.ts',
      'scripts/cix/a.ts',
      'scripts/release.mjs',
      '.github/dependabot.yml',
      '.github/workflows',
      'docs/deployment/README.md',
      'docs/deployment/GITHUB_ACTIONS.md.bak',
      'package.json',
      'package-lock.json',
      'CHANGELOG.md',
      'README.md',
      '',
    ])
      assert.equal(isCiPath(path), false, path);
  });
});

describe('decide: ci only when every changed path is the CI', () => {
  it('is ci for a change of the CI alone', () => {
    assert.equal(
      decide([
        '.github/workflows/ci.yml',
        'scripts/ci/change-kind.ts',
        'src/__tests__/unit/ci/changeKind.test.ts',
        'docs/deployment/GITHUB_ACTIONS.md',
      ]),
      'ci',
    );
  });

  it('is full when one path is not the CI, wherever it stands', () => {
    assert.equal(
      decide(['.github/workflows/ci.yml', 'src/lib/json.ts']),
      'full',
    );
    assert.equal(
      decide(['src/lib/json.ts', '.github/workflows/ci.yml']),
      'full',
    );
  });

  it('is full for no change at all', () => {
    assert.equal(decide([]), 'full');
  });
});

/** A scripted git: each answer by its command line; the calls recorded. */
function scripted(answers: Record<string, string | undefined>) {
  const calls: string[] = [];
  const run: Run = (program, args) => {
    const line = [program, ...args].join(' ');
    calls.push(line);
    return answers[line];
  };
  return { run, calls };
}

const DIFF = 'git diff --name-only --no-renames HEAD^1 HEAD';

describe('atMerge: the merge commit against its base', () => {
  it('reads the whole diff, renames as both paths, and decides on it', () => {
    const ci = scripted({
      [DIFF]: '.github/workflows/ci.yml\nscripts/ci/change-kind.ts\n',
    });
    assert.equal(atMerge(ci.run), 'ci');
    assert.deepStrictEqual(ci.calls, [DIFF]);
    const full = scripted({
      [DIFF]: '.github/workflows/ci.yml\n\n  src/lib/json.ts  \n',
    });
    assert.equal(atMerge(full.run), 'full');
  });

  it('is full when git cannot answer, or answers nothing', () => {
    assert.equal(atMerge(scripted({}).run), 'full');
    assert.equal(atMerge(scripted({ [DIFF]: '\n' }).run), 'full');
  });
});

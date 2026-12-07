/**
 * scripts/ci/change-kind.ts: a pull request that changes only the CI, its
 * tests and its documents is `ci` (its run skips the development tests);
 * anything else, and anything unreadable, is `full`. `decide` runs on given
 * facts, `atMerge` against a scripted git — nothing reaches a real program.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  atMerge,
  atMergeMain,
  changedLines,
  decide,
  isCiPath,
  jobOfLine,
  lineReadable,
  type Run,
  workflowKind,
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
      [DIFF]: '.github/workflows/release.yml\nscripts/ci/change-kind.ts\n',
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

/**
 * The entry ci.yml runs: the base's copy judges a pull request, so an entry
 * that wrote no kind would fail every pull request after it merged. This
 * runs the entry itself on a scripted git and a file standing for
 * `$GITHUB_OUTPUT`.
 */
describe('atMergeMain: the kind ci.yml reads', () => {
  it('appends kind=ci or kind=full to the output file, keeping what it held', () => {
    const dir = mkdtempSync(join(tmpdir(), 'change-kind-'));
    try {
      const output = join(dir, 'output');
      writeFileSync(output, 'path=/x\n');
      assert.equal(
        atMergeMain(
          scripted({ [DIFF]: 'scripts/ci/pr-merge.sh\n' }).run,
          output,
        ),
        0,
      );
      assert.equal(
        atMergeMain(scripted({ [DIFF]: 'src/lib/json.ts\n' }).run, output),
        0,
      );
      assert.equal(
        readFileSync(output, 'utf8'),
        'path=/x\nkind=ci\nkind=full\n',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails, writing nothing, with no output to write to', () => {
    const previous = process.exitCode;
    const git = scripted({ [DIFF]: 'scripts/ci/pr-merge.sh\n' });
    assert.equal(atMergeMain(git.run, ''), 1);
    assert.deepStrictEqual(git.calls, []);
    process.exitCode = previous;
  });
});

/** A small ci.yml: a top level, then three jobs, comments between them. */
const WORKFLOW = [
  'name: CI', // 1
  'on:', // 2
  '  pull_request:', // 3
  'permissions: {}', // 4
  'jobs:', // 5
  '  workflows-from-main:', // 6
  '    runs-on: ubuntu-latest', // 7
  '  # The matrix.', // 8
  '  build-and-test:', // 9
  '    runs-on: macos-latest', // 10
  '', // 11
  '  merge-ready:', // 12
  '    needs: [workflows-from-main, build-and-test]', // 13
];

describe('jobOfLine: the job a line of ci.yml is in', () => {
  it('names the job of each line; the top level is the empty name', () => {
    assert.deepStrictEqual(
      WORKFLOW.map((_, at) => jobOfLine(WORKFLOW, at + 1)),
      [
        '',
        '',
        '',
        '',
        '',
        'workflows-from-main',
        'workflows-from-main',
        'workflows-from-main',
        'build-and-test',
        'build-and-test',
        'build-and-test',
        'merge-ready',
        'merge-ready',
      ],
    );
  });
});

describe('changedLines: the lines a -U0 diff names', () => {
  it('reads removed and added lines, a count left out being one', () => {
    assert.deepStrictEqual(
      changedLines(
        'diff --git a/x b/x\n@@ -3,2 +3 @@ jobs\n-a\n-b\n+c\n@@ -10,0 +11,2 @@\n+d\n+e\n',
      ),
      { removed: [3, 4], added: [3, 11, 12] },
    );
  });

  it('refuses a header it cannot read', () => {
    assert.equal(changedLines('@@ x y @@\n'), undefined);
    assert.equal(changedLines('@@ -a,1 +1 @@\n'), undefined);
  });
});

describe('workflowKind: ci only when every changed line runs in a CI-only run', () => {
  const changed = (line: number, text: string): string[] =>
    WORKFLOW.map((row, at) => (at + 1 === line ? text : row));

  it('is ci for a change inside a job the CI-only run runs', () => {
    const merged = changed(7, '    runs-on: ubuntu-24.04');
    assert.equal(workflowKind(WORKFLOW, merged, '@@ -7 +7 @@\n-x\n+y\n'), 'ci');
    const ready = changed(13, '    needs: [workflows-from-main]');
    assert.equal(
      workflowKind(WORKFLOW, ready, '@@ -13 +13 @@\n-x\n+y\n'),
      'ci',
    );
  });

  it('is full for a change inside a skipped job, or at the top level', () => {
    const cell = changed(10, '    runs-on: macos-15');
    assert.equal(
      workflowKind(WORKFLOW, cell, '@@ -10 +10 @@\n-x\n+y\n'),
      'full',
    );
    const trigger = changed(3, '  push:');
    assert.equal(
      workflowKind(WORKFLOW, trigger, '@@ -3 +3 @@\n-x\n+y\n'),
      'full',
    );
  });

  it('is full for a line removed from a skipped job, judged in the base', () => {
    const merged = WORKFLOW.filter((_, at) => at + 1 !== 10);
    assert.equal(
      workflowKind(WORKFLOW, merged, '@@ -10 +9,0 @@\n-x\n'),
      'full',
    );
  });

  it('is full for a new job the CI-only run does not run', () => {
    const merged = [...WORKFLOW, '  new-job:', '    runs-on: ubuntu-latest'];
    assert.equal(
      workflowKind(WORKFLOW, merged, '@@ -13,0 +14,2 @@\n+a\n+b\n'),
      'full',
    );
  });

  it('counts a comment or a blank line too: inside a run block it is part of the script', () => {
    const comment = changed(11, '    # The cells run here.');
    assert.equal(
      workflowKind(WORKFLOW, comment, '@@ -11 +11 @@\n-x\n+y\n'),
      'full',
    );
    const blank = [...WORKFLOW.slice(0, 10), '', ...WORKFLOW.slice(10)];
    assert.equal(workflowKind(WORKFLOW, blank, '@@ -10,0 +11 @@\n+\n'), 'full');
    // In a job the CI-only run runs, a comment is ci like any line.
    const inGuard = [...WORKFLOW.slice(0, 7), '    # x', ...WORKFLOW.slice(7)];
    assert.equal(workflowKind(WORKFLOW, inGuard, '@@ -7,0 +8 @@\n+x\n'), 'ci');
  });

  it('is full for a top-level key after the jobs, and for what is under it', () => {
    const merged = [
      ...WORKFLOW,
      'env:',
      '  MEANING_REQUIRED: bge-m3',
      '  FLAG:',
    ];
    assert.deepStrictEqual(
      [14, 15, 16].map((line) => jobOfLine(merged, line)),
      ['', '', ''],
    );
    assert.equal(
      workflowKind(WORKFLOW, merged, '@@ -13,0 +14,3 @@\n+a\n+b\n+c\n'),
      'full',
    );
  });
});

describe('atMerge: a change to ci.yml is judged by the jobs it touches', () => {
  const NAMES = DIFF;
  const SHOW_BASE = 'git show HEAD^1:.github/workflows/ci.yml';
  const SHOW_MERGED = 'git show HEAD:.github/workflows/ci.yml';
  const HUNKS =
    'git diff -U0 --no-renames HEAD^1 HEAD -- .github/workflows/ci.yml';
  const text = WORKFLOW.join('\n');

  it('is ci for a change in a job the CI-only run runs, full for one in a cell', () => {
    const inGuard = scripted({
      [NAMES]: '.github/workflows/ci.yml\n',
      [SHOW_BASE]: text,
      [SHOW_MERGED]: text.replace('ubuntu-latest', 'ubuntu-24.04'),
      [HUNKS]: '@@ -7 +7 @@\n-x\n+y\n',
    });
    assert.equal(atMerge(inGuard.run), 'ci');
    const inCell = scripted({
      [NAMES]: '.github/workflows/ci.yml\n',
      [SHOW_BASE]: text,
      [SHOW_MERGED]: text.replace('macos-latest', 'macos-15'),
      [HUNKS]: '@@ -10 +10 @@\n-x\n+y\n',
    });
    assert.equal(atMerge(inCell.run), 'full');
  });

  it('is full when the file or its diff cannot be read', () => {
    assert.equal(
      atMerge(
        scripted({
          [NAMES]: '.github/workflows/ci.yml\n',
          [SHOW_MERGED]: text,
          [HUNKS]: '@@ -7 +7 @@\n',
        }).run,
      ),
      'full',
    );
  });

  it('reads no file when ci.yml is not among the changes', () => {
    const git = scripted({ [NAMES]: 'scripts/ci/pr-merge.sh\n' });
    assert.equal(atMerge(git.run), 'ci');
    assert.deepStrictEqual(git.calls, [NAMES]);
  });
});

/**
 * The forms the line reading cannot follow: a job written in flow style on
 * one line, and a YAML anchor or alias. A workflow holding one is judged
 * full on any change; ci.yml holds none (workflowInventory keeps it so).
 */
describe('lineReadable: a workflow the line reading can follow', () => {
  it("takes the block form, the test workflow and the repository's ci.yml", () => {
    assert.equal(lineReadable(WORKFLOW), true);
    assert.equal(
      lineReadable(
        readFileSync(
          join(process.cwd(), '.github/workflows/ci.yml'),
          'utf8',
        ).split('\n'),
      ),
      true,
    );
  });

  it('refuses a job in flow style, or with any value on its header line', () => {
    for (const header of [
      '  docs-check: {runs-on: ubuntu-latest, steps: [{run: echo docs}]}',
      '  docs-check: {}',
      '  docs-check:   # a comment after it',
    ])
      assert.equal(lineReadable([...WORKFLOW, header]), false, header);
  });

  it('refuses an anchor, an alias and a merge key, in a value or a list item', () => {
    for (const row of [
      '    runs-on: &runner ubuntu-latest',
      '    runs-on: *runner',
      '      - *step',
      '      - &step',
      '    <<: *defaults',
      '      - name: *name',
    ])
      assert.equal(
        lineReadable([...WORKFLOW.slice(0, 7), row, ...WORKFLOW.slice(7)]),
        false,
        row,
      );
  });

  it('takes what only looks like one: a glob or && in a command, a comment', () => {
    for (const row of [
      "          find . -name '*.ips' -newer package.json",
      '        if: ${{ a && b }}',
      '        run: ls *.ips',
      '    # runs-on: *runner',
    ])
      assert.equal(
        lineReadable([...WORKFLOW.slice(0, 7), row, ...WORKFLOW.slice(7)]),
        true,
        row,
      );
  });

  it('makes any change to such a workflow full, even in a job the CI-only run runs', () => {
    const merged = [
      ...WORKFLOW.slice(0, 6),
      '    runs-on: &runner ubuntu-24.04',
      ...WORKFLOW.slice(7),
    ];
    assert.equal(
      workflowKind(WORKFLOW, merged, '@@ -7 +7 @@\n-x\n+y\n'),
      'full',
    );
  });
});

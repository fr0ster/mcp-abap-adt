/**
 * What a pull request changes, for which jobs its run needs: the CI itself
 * (`ci`) or anything else (`full`).
 *
 * The CI, its own tests and its documentation are not what the development
 * tests test: a pull request that changes only them leaves every tested
 * object as main has it, so the suite on four platforms would retest main.
 * Its run checks the CI instead — the workflow guard, lint and the
 * type-checks (`static-checks`), and the CI's own tests (`ci-tests`) — and
 * the run itself is the check that the changed workflow runs. Any other
 * change, a test, a helper or a document included, is `full`: the whole
 * run, as before. A change to ci.yml is `ci` only when every changed line
 * lies in a job a CI-only run runs (`workflowKind`).
 *
 * ci.yml's job `change-kind` (after `workflows-from-main`) runs it with the base's copy of
 * this file, as it runs the workflow guard, so a pull request cannot change
 * the logic that judges it; only when the base has no such file yet (the
 * pull request that adds it) does the pull request's own copy run, and the
 * log says so:
 *
 *   KIND=<the base's copy> node -e "import(process.env.KIND).then((kind) => kind.atMergeMain())"
 *
 * It writes `kind=ci` or `kind=full` to `$GITHUB_OUTPUT`. Nothing it cannot
 * read is `ci`: a diff git cannot produce, or an empty one, is `full`.
 *
 * A merge commit whose run was `ci` carries no `Run tests` of the four cells,
 * so the release gate (scripts/ci/release-gate.ts) refuses a tag on it: a
 * release is tagged on the merge of a pull request whose run was `full`.
 *
 * Run by Node itself (type stripping: Node 22.18 or later). Type-checked by
 * `npm run test:check`; src/__tests__/unit/ci/changeKind.test.ts runs the
 * decision and the reader against a scripted git.
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export type ChangeKind = 'ci' | 'full';

/** The directories that hold only the CI and its tests. */
export const CI_DIRECTORIES: readonly string[] = [
  '.github/workflows/',
  'scripts/ci/',
  'src/__tests__/unit/ci/',
];

/** The documents of the CI and the release, which no test reads. */
export const CI_DOCUMENTS: readonly string[] = [
  'docs/deployment/GITHUB_ACTIONS.md',
  'docs/deployment/RELEASE.md',
];

/** Whether `path` is the CI's: under a CI directory, or a CI document. */
export function isCiPath(path: string): boolean {
  return (
    CI_DOCUMENTS.includes(path) ||
    CI_DIRECTORIES.some((directory) => path.startsWith(directory))
  );
}

/** `ci` when every changed path is the CI's and there is one; else `full`. */
export function decide(changed: readonly string[]): ChangeKind {
  if (changed.length === 0) return 'full';
  return changed.every(isCiPath) ? 'ci' : 'full';
}

/** Runs a program, its stdout as text; undefined when it fails. */
export type Run = (program: string, args: string[]) => string | undefined;

const lines = (output: string): string[] =>
  output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** The workflow whose jobs a CI-only run may skip. */
export const CI_WORKFLOW = '.github/workflows/ci.yml';

/**
 * The jobs of ci.yml a CI-only run runs: a change inside any other job (the
 * cells, meaning-vectors, a new job) would go unexercised, so it makes the
 * run full.
 */
export const RUN_IN_CI_KIND: readonly string[] = [
  'workflows-from-main',
  'change-kind',
  'static-checks',
  'ci-tests',
  'release-checks',
  'merge-ready',
];

/**
 * The job a line of ci.yml (1-based) belongs to: the id of the job header
 * (`  <id>:`, two spaces) it falls under inside `jobs:`; `''` for a line of
 * the top level — before `jobs:`, or under any other top-level key, also one
 * after the jobs (a workflow `env:` or `defaults:` there reaches every job).
 * Read top-down; plain line reading, no YAML parser and no regex.
 */
export function jobOfLine(text: readonly string[], line: number): string {
  let inJobs = false;
  let job = '';
  for (let at = 0; at < line && at < text.length; at += 1) {
    const row = text[at] ?? '';
    if (row !== '' && !row.startsWith(' ') && !row.startsWith('#')) {
      inJobs = row === 'jobs:';
      job = '';
    } else if (
      inJobs &&
      row.startsWith('  ') &&
      !row.startsWith('   ') &&
      !row.startsWith('  #') &&
      row.endsWith(':') &&
      !row.includes(' ', 2)
    ) {
      job = row.slice(2, -1);
    }
  }
  return inJobs ? job : '';
}

/** The lines a `git diff -U0` hunk header names: `@@ -a[,b] +c[,d] @@`. */
function hunkRange(field: string): { start: number; count: number } {
  const comma = field.indexOf(',');
  const start = Number(comma === -1 ? field : field.slice(0, comma));
  const count = comma === -1 ? 1 : Number(field.slice(comma + 1));
  return { start, count };
}

/**
 * The removed lines (of the base's file) and the added lines (of the merge
 * commit's), 1-based, of a `git diff -U0` of one file; undefined for a
 * header it cannot read.
 */
export function changedLines(
  diff: string,
): { removed: number[]; added: number[] } | undefined {
  const removed: number[] = [];
  const added: number[] = [];
  for (const row of diff.split('\n')) {
    if (!row.startsWith('@@ ')) continue;
    const [, oldField = '', newField = ''] = row.split(' ');
    if (!oldField.startsWith('-') || !newField.startsWith('+'))
      return undefined;
    const before = hunkRange(oldField.slice(1));
    const after = hunkRange(newField.slice(1));
    if (
      !Number.isInteger(before.start) ||
      !Number.isInteger(before.count) ||
      !Number.isInteger(after.start) ||
      !Number.isInteger(after.count)
    )
      return undefined;
    for (let n = 0; n < before.count; n += 1) removed.push(before.start + n);
    for (let n = 0; n < after.count; n += 1) added.push(after.start + n);
  }
  return { removed, added };
}

/**
 * Whether ci.yml is written so that its lines can be read one by one: every
 * job header inside `jobs:` is a block header (`  <id>:` alone, no flow
 * value such as `  <id>: {runs-on: …}`, which `jobOfLine` would not see), and
 * no value is a YAML anchor or alias (`&name`, `*name`, `<<:`), through
 * which a change on one job's line reaches another job. A workflow that is
 * not is judged `full` on any change.
 */
export function lineReadable(text: readonly string[]): boolean {
  let inJobs = false;
  for (const row of text) {
    if (row !== '' && !row.startsWith(' ') && !row.startsWith('#'))
      inJobs = row === 'jobs:';
    const trimmed = row.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    if (
      inJobs &&
      row.startsWith('  ') &&
      !row.startsWith('   ') &&
      !(row.endsWith(':') && !row.includes(' ', 2))
    )
      return false;
    const item = trimmed.startsWith('- ') ? trimmed.slice(2).trim() : trimmed;
    if (item.startsWith('&') || item.startsWith('*') || item.startsWith('<<:'))
      return false;
    const colon = item.indexOf(': ');
    if (colon !== -1) {
      const value = item.slice(colon + 2).trim();
      if (value.startsWith('&') || value.startsWith('*')) return false;
    }
  }
  return true;
}

/**
 * The kind of a change to ci.yml: `ci` when every changed line is inside a
 * job the CI-only run runs; `full` when one is at the top level (the
 * trigger, the permissions, a workflow `env:`) or in any other job. A
 * comment or blank line counts too: inside a block scalar (a `run: |`
 * script) it is part of what runs.
 */
export function workflowKind(
  base: readonly string[],
  merged: readonly string[],
  diff: string,
): ChangeKind {
  if (!lineReadable(base) || !lineReadable(merged)) return 'full';
  const changed = changedLines(diff);
  if (changed === undefined) return 'full';
  const touches = [
    ...changed.removed.map((line) => ({ text: base, line })),
    ...changed.added.map((line) => ({ text: merged, line })),
  ];
  for (const { text, line } of touches) {
    if (!RUN_IN_CI_KIND.includes(jobOfLine(text, line))) return 'full';
  }
  return 'ci';
}

/**
 * The kind of the pull request's merge commit (HEAD, checked out with its
 * parents): what it changes against its first parent, the base. A rename
 * counts both its paths; a change to ci.yml is judged by the jobs it
 * touches (`workflowKind`).
 */
export function atMerge(run: Run): ChangeKind {
  const diff = run('git', [
    'diff',
    '--name-only',
    '--no-renames',
    'HEAD^1',
    'HEAD',
  ]);
  if (diff === undefined) return 'full';
  const changed = lines(diff);
  if (decide(changed) === 'full') return 'full';
  if (!changed.includes(CI_WORKFLOW)) return 'ci';
  const base = run('git', ['show', `HEAD^1:${CI_WORKFLOW}`]);
  const merged = run('git', ['show', `HEAD:${CI_WORKFLOW}`]);
  const hunks = run('git', [
    'diff',
    '-U0',
    '--no-renames',
    'HEAD^1',
    'HEAD',
    '--',
    CI_WORKFLOW,
  ]);
  if (base === undefined || merged === undefined || hunks === undefined)
    return 'full';
  return workflowKind(base.split('\n'), merged.split('\n'), hunks);
}

const execRun: Run = (program, args) => {
  try {
    return execFileSync(program, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  } catch {
    return undefined;
  }
};

/**
 * ci.yml's entry: the kind to `$GITHUB_OUTPUT` (`output`, the path the
 * runner gives), and to the log. `run` and `output` default to git and the
 * environment; the tests give their own. Returns the exit code.
 */
export function atMergeMain(
  run: Run = execRun,
  output: string | undefined = process.env.GITHUB_OUTPUT,
): number {
  if (output === undefined || output === '') {
    process.stderr.write(
      'GITHUB_OUTPUT is not set: the kind has nowhere to go.\n',
    );
    process.exitCode = 1;
    return 1;
  }
  const kind = atMerge(run);
  appendFileSync(output, `kind=${kind}\n`);
  process.stdout.write(
    kind === 'ci'
      ? 'The pull request changes only the CI: the development tests do not run.\n'
      : 'The pull request changes more than the CI: the full run.\n',
  );
  return 0;
}

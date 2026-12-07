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
 * run, as before.
 *
 * ci.yml's first job (`workflows-from-main`) runs it with the base's copy of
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

/**
 * The kind of the pull request's merge commit (HEAD, checked out with its
 * parents): what it changes against its first parent, the base. A rename
 * counts both its paths.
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
  return decide(lines(diff));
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

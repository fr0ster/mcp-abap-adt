/**
 * The workflows come only from main: a branch never changes
 * `.github/workflows/**`. The one exception is a branch named `ci/*`, made
 * with the owner's approval only to change CI.
 *
 * Two places run this decision:
 *
 * - the git pre-push hook (`.husky/pre-push`, installed by `npm run prepare`):
 *   `prePush` reads the refs git is pushing (its stdin), fetches
 *   origin/main, and refuses a push to a branch (named by its destination
 *   ref) whose `.github/workflows/` differs from origin/main's;
 *
 *     node -e "import('./scripts/ci/workflow-guard.ts').then((guard) => guard.prePushMain())"
 *
 * - ci.yml's first job (`workflows-from-main`), with the base's copy of
 *   this file (so a pull request cannot change the logic that judges it):
 *   `atMerge` compares the
 *   pull request's merge commit with its first parent (the base) and fails
 *   the run — so merge-ready cannot be green — when the pull request changes
 *   a workflow and its head branch (`HEAD_REF`) is not `ci/*`;
 *
 *     HEAD_REF=<branch> GUARD=<the base's copy> node -e "import(process.env.GUARD).then((guard) => guard.atMergeMain())"
 *
 * Run by Node itself (type stripping: Node 22.18 or later). Type-checked by
 * `npm run test:check`; src/__tests__/unit/ci/workflowGuard.test.ts runs
 * the decision and both readers against a scripted git.
 *
 * What it cannot stop, and review sees in the pull request: a push with
 * `--no-verify` (the hook skipped; the merge-time job still fails), a branch
 * named `ci/*` without the owner's approval, and a pull request that changes
 * ci.yml so that this job no longer runs.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const WORKFLOWS = '.github/workflows';
export const CI_BRANCH_PREFIX = 'ci/';

export type GuardVerdict = { ok: true } | { ok: false; message: string };

/** The decision: a branch may change workflow files only when it is `ci/*`. */
export function decide(branch: string, changed: string[]): GuardVerdict {
  if (changed.length === 0) return { ok: true };
  if (
    branch.startsWith(CI_BRANCH_PREFIX) &&
    branch.length > CI_BRANCH_PREFIX.length
  )
    return { ok: true };
  return {
    ok: false,
    message: `Branch ${branch || '(unnamed)'} changes the workflows, which come only from main: ${changed.join(', ')}. Restore them from main (git checkout origin/main -- ${WORKFLOWS}), or update the branch from main if main changed them. Only a ci/* branch, made with the owner's approval to change CI, may change ${WORKFLOWS}.`,
  };
}

/** Runs a program, its stdout as text; undefined when it fails. */
export type Run = (program: string, args: string[]) => string | undefined;

/** git's all-zero object name: a ref deleted by the push. */
const isZeroSha = (sha: string): boolean =>
  sha !== '' && [...sha].every((char) => char === '0');

const lines = (output: string): string[] =>
  output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/**
 * The pre-push decision for every branch git is pushing. `pushed` is the
 * hook's stdin: `<local ref> <local sha> <remote ref> <remote sha>` per
 * line. The branch judged is the DESTINATION (the remote ref): pushing a
 * local `ci/x` to a remote `feat/y` is a push to `feat/y`. A deletion (local
 * sha all zeros) and a destination that is not a branch (a tag) are not
 * checked.
 */
export function prePush(pushed: string, run: Run): GuardVerdict {
  const branches: { name: string; sha: string }[] = [];
  for (const line of lines(pushed)) {
    const [, localSha = '', remoteRef = ''] = line.split(' ');
    if (!remoteRef.startsWith('refs/heads/') || isZeroSha(localSha)) continue;
    branches.push({
      name: remoteRef.slice('refs/heads/'.length),
      sha: localSha,
    });
  }
  if (branches.length === 0) return { ok: true };
  if (run('git', ['fetch', '--quiet', 'origin', 'main']) === undefined)
    return {
      ok: false,
      message:
        'git fetch origin main failed: the workflows cannot be compared with main, so the push is refused.',
    };
  for (const { name, sha } of branches) {
    const diff = run('git', [
      'diff',
      '--name-only',
      'refs/remotes/origin/main',
      sha,
      '--',
      WORKFLOWS,
    ]);
    if (diff === undefined)
      return {
        ok: false,
        message: `git could not compare ${name} with origin/main: the push is refused.`,
      };
    const verdict = decide(name, lines(diff));
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}

/**
 * The merge-time decision: what the pull request's merge commit (HEAD,
 * checked out with its parents) changes in the workflows against its first
 * parent, the base.
 */
export function atMerge(headRef: string, run: Run): GuardVerdict {
  const diff = run('git', [
    'diff',
    '--name-only',
    'HEAD^1',
    'HEAD',
    '--',
    WORKFLOWS,
  ]);
  if (diff === undefined)
    return {
      ok: false,
      message:
        'git could not compare the merge commit with its base: the workflows cannot be checked.',
    };
  return decide(headRef, lines(diff));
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

function report(verdict: GuardVerdict, prefix: string): void {
  if (verdict.ok) return;
  process.stderr.write(`${prefix}${verdict.message}\n`);
  process.exitCode = 1;
}

/** The pre-push hook's entry: git's refs on stdin. */
export function prePushMain(): void {
  report(prePush(readFileSync(0, 'utf8'), execRun), 'Push refused: ');
}

/** ci.yml's entry: the PR head branch in HEAD_REF. */
export function atMergeMain(): void {
  report(atMerge(process.env.HEAD_REF ?? '', execRun), '::error::');
}

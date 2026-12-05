/**
 * scripts/ci/change-documents.ts: AGENTS.md, "Change documents". A task's goal,
 * spec and plan live in docs/superpowers/ only while the task is open, so the
 * pull request's final merge-ready run refuses any of them the PR adds
 * (`<name>-goal.md`, `<name>-spec.md`, `<name>-plan.md`, directly under
 * docs/superpowers/). `-research.md` and every other file pass. Plain string
 * tests, no regular expression. A nested path (docs/superpowers/<dir>/…) is
 * not a change document: only directory membership `docs/superpowers/<name>`
 * counts.
 */

import { execFileSync } from 'node:child_process';

const DIRECTORY = 'docs/superpowers/';
/** The git arguments (after the range is appended): renames off, so a file moved into docs/superpowers is an addition. */
export const DIFF_ARGUMENTS = (base: string, head: string): string[] => [
  'diff',
  '--no-renames',
  '--diff-filter=A',
  '--name-only',
  `${base}...${head}`,
];

const SUFFIXES = ['-goal.md', '-spec.md', '-plan.md'] as const;

/** The files among `added` (repository-relative, `/`-separated) that are change documents. */
export function changeDocuments(added: readonly string[]): string[] {
  return added.filter((file) => {
    if (!file.startsWith(DIRECTORY)) return false;
    const name = file.slice(DIRECTORY.length);
    if (name.includes('/')) return false;
    return SUFFIXES.some((suffix) => name.endsWith(suffix));
  });
}

/** The verdict over the files a PR adds: ok, or the message naming every offender. */
export function checkChangeDocuments(
  added: readonly string[],
): { ok: true } | { ok: false; message: string } {
  const offenders = changeDocuments(added);
  if (offenders.length === 0) return { ok: true };
  return {
    ok: false,
    message: `This pull request adds change documents: ${offenders.join(', ')}. Remove them from this PR (delete the task's goal, spec and plan; history lives in git) before its final merge-ready run.`,
  };
}

/** The job's entry: `change-documents <base> <head>`; prints the verdict, sets the exit code. */
export function main(base: string | undefined, head: string | undefined): void {
  if (!base || !head) {
    process.stdout.write('::error::usage: change-documents <base> <head>\n');
    process.exitCode = 1;
    return;
  }
  let output: string;
  try {
    output = execFileSync('git', DIFF_ARGUMENTS(base, head), {
      encoding: 'utf8',
    });
  } catch {
    process.stdout.write(
      `::error::The pull request's diff could not be read (git diff ${base}...${head} failed).\n`,
    );
    process.exitCode = 1;
    return;
  }
  const added = output.split('\n').filter((line) => line !== '');
  const verdict = checkChangeDocuments(added);
  if (verdict.ok) {
    process.stdout.write(
      'No change documents are added by this pull request.\n',
    );
    return;
  }
  process.stdout.write(`::error::${verdict.message}\n`);
  process.exitCode = 1;
}

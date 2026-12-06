/**
 * scripts/ci/change-documents.ts: AGENTS.md, "Change documents". A task's goal,
 * spec and plan live in docs/superpowers/ only while the task is open, so
 * `npm run pr:merge` refuses to enable auto-merge on a pull request that adds
 * any of them (`<name>-goal.md`, `<name>-spec.md`, `<name>-plan.md`, directly
 * under docs/superpowers/). `-research.md` and every other file pass. Plain string
 * tests, no regular expression. A nested path (docs/superpowers/<dir>/…) is
 * not a change document: only directory membership `docs/superpowers/<name>`
 * counts.
 */

import { readFileSync } from 'node:fs';

const DIRECTORY = 'docs/superpowers/';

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
    message: `This pull request adds change documents: ${offenders.join(', ')}. Remove them from this PR (delete the task's goal, spec and plan; history lives in git) before merging; nothing was changed.`,
  };
}

/** The names in `input`: one per line, blank lines dropped. */
export function namesFrom(input: string): string[] {
  return input.split('\n').filter((line) => line !== '');
}

/**
 * The entry of `pr:merge` (scripts/ci/pr-merge.sh): the names of the files the
 * pull request adds on standard input, one per line. Prints the refusal to
 * standard error and sets exit code 1 when one is a change document.
 */
export function main(): void {
  const verdict = checkChangeDocuments(namesFrom(readFileSync(0, 'utf8')));
  if (verdict.ok) return;
  process.stderr.write(`${verdict.message}\n`);
  process.exitCode = 1;
}

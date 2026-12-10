/**
 * The source scans' one listing of the repository: every file on disk
 * under a root, read in this process with `readdirSync` — no git, no child
 * process — so every scan reads the same set. What is on disk is read,
 * untracked files included; what git ignores is read too unless its
 * directory is skipped here. Each scan narrows the listing to its own scope
 * (its extensions, `__tests__`, `__fixtures__`, …); the directories below
 * are skipped by every one of them.
 */

import { existsSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { repositoryRoot } from '../../../helpers/repoRoot';

/** The repository root, found from the test build too. */
export const REPO = repositoryRoot(__dirname);

/**
 * Directories no scan reads, wherever they lie: installed packages, build
 * output (each package's `dist`, a `build`), the test build, git's own.
 */
export const SKIPPED_EVERYWHERE: readonly string[] = [
  'node_modules',
  'dist',
  'build',
  '.test-build',
  '.git',
];

/**
 * Directories no scan reads at the root of the listing: the root's coverage
 * output (a `coverage` directory under `src` holds sources), the runner's
 * fixture repositories, worktrees, the working notes, the hooks' generated
 * files, and the server's local state and logs.
 */
export const SKIPPED_AT_ROOT: readonly string[] = [
  'coverage',
  '.test-fixtures',
  '.worktrees',
  '.superpowers',
  '.husky',
  '.smithery',
  '.locks',
  '.sessions',
  'logs',
];

/** Whether a directory named `name` is skipped; `atRoot` when it lies at the listing's root. */
export function skippedDirectory(name: string, atRoot: boolean): boolean {
  return (
    SKIPPED_EVERYWHERE.includes(name) ||
    (atRoot && SKIPPED_AT_ROOT.includes(name))
  );
}

/**
 * Every file under `dir`, as its path from `dir` with `/`, sorted: the
 * directories `skippedDirectory` names left out, the root-only ones when
 * `dir` is a listing's root. A `dir` that does not exist lists nothing (a
 * fixture tree holds only some of the scanned roots); a directory that
 * cannot be read fails the listing: a scan that skipped it would pass over
 * files it never read.
 */
function walkFiles(dir: string, rootSkips: boolean): string[] {
  const found: string[] = [];
  if (!existsSync(dir)) return found;
  const walk = (at: string, relative: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const next = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!skippedDirectory(entry.name, rootSkips && relative === ''))
          walk(path.join(at, entry.name), next);
      } else if (entry.isFile()) {
        found.push(next);
      }
    }
  };
  walk(dir, '');
  return found.sort();
}

/**
 * Every file under `root` (the repository by default), relative to it, with
 * `/`, sorted. A fixture tree laid out as a repository is a root of its own.
 */
export function repoFiles(root: string = REPO): string[] {
  return walkFiles(root, true);
}

/**
 * Every file under `dir`, a directory of the repository, as an absolute
 * path: the same listing as `repoFiles`, narrowed to `dir` (the root-only
 * skips apply when `dir` is the repository itself).
 */
export function filesUnder(dir: string): string[] {
  const resolved = path.resolve(dir);
  return walkFiles(resolved, resolved === path.resolve(REPO)).map((file) =>
    path.join(resolved, ...file.split('/')),
  );
}

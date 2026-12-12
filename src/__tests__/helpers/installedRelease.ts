import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { spawnOptionsForNpm } from './platform';
import { repositoryRoot } from './repoRoot';

/**
 * The repository root, where the library's own manifest lives — found from
 * here wherever this file was compiled to (`.test-build/` too).
 */
export const ROOT = repositoryRoot(__dirname);

/**
 * Every package of this repository's release, by directory, in publish order
 * (`scripts/publish-all.sh`): the packed-package inventory. A package another
 * one depends on is packed from this checkout with it, never fetched from the
 * registry — the versions being released are not there yet. The list is
 * `tools/release-dirs.json`, the one source CI reads too
 * (`scripts/ci/release-dirs.mjs`), so a package added there is packed, linted
 * and installed with no edit to a workflow.
 */
export const RELEASE_DIRS: readonly string[] = readReleaseDirs();

function readReleaseDirs(): string[] {
  const file = join(ROOT, 'tools', 'release-dirs.json');
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error(`${file}: not an array`);
  const entries: readonly unknown[] = parsed;
  const dirs: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string' || entry.length === 0)
      throw new Error(`${file}: an entry is not a directory name`);
    dirs.push(entry);
  }
  return dirs;
}

const run = (command: string, args: string[], cwd: string): string =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...spawnOptionsForNpm,
  });

/**
 * Packs the given packages of this repository into `workdir` and answers each
 * tarball's path, in the order of `dirs`. `dirs` are relative to the
 * repository root (`.` is the library), or absolute (a prepared copy of a
 * package). Packing reads each package's `dist/` as it stands: build first.
 */
export function packRelease(
  workdir: string,
  dirs: readonly string[],
): string[] {
  return dirs.map((dir) =>
    join(
      workdir,
      run(
        'npm',
        [
          'pack',
          isAbsolute(dir) ? dir : join(ROOT, dir),
          '--pack-destination',
          workdir,
        ],
        workdir,
      )
        .trim()
        .split('\n')
        .at(-1) as string,
    ),
  );
}

/**
 * Packs the given packages of this repository and installs the tarballs together
 * into `workdir`, the way a user's tree looks after `npm install` — without
 * publishing first. Each package depends on the others by version, and the
 * versions being released are not on the registry yet, so installing the
 * tarballs side by side is the only installed tree there is before a release.
 *
 * `dirs` are relative to the repository root (`.` is the library). Packing reads
 * each package's `dist/` as it stands: build first.
 */
export function installPackedRelease(workdir: string, dirs: string[]): void {
  const tarballs = packRelease(workdir, dirs);
  run('npm', ['init', '-y'], workdir);
  run(
    'npm',
    ['install', '--no-save', '--ignore-scripts', ...tarballs],
    workdir,
  );
}

/** Where an installed package's file lands under `workdir`. */
export const installedFile = (
  workdir: string,
  pkg: string,
  ...file: string[]
): string => join(workdir, 'node_modules', '@mcp-abap-adt', pkg, ...file);

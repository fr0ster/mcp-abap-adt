#!/usr/bin/env node
// The packages of the release, by directory, one per line, as a command
// takes them: `.` for the root, `./<dir>` for every other package (so
// `npm pack` reads a directory, never a registry name). With `--packages`,
// every package but the root. The list is `tools/release-dirs.json`, in
// publish order — the one source CI (`ci.yml`: the pack for the images, the
// packages' lint) and the install tests (`RELEASE_DIRS`) read, so a branch
// that adds a package edits that file and no workflow.
//
// CI reads it into a variable first (`dirs=$(node scripts/ci/release-dirs.mjs)`):
// under the step's `bash -e` a failed assignment ends the step, where a
// failed substitution in a `for` list would loop over nothing and pass.
// Exit 1 on an unreadable list, an empty one, or an entry that is not a
// plain directory name.
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

const args = process.argv.slice(2);
const packagesOnly = args.length === 1 && args[0] === '--packages';
if (args.length > 0 && !packagesOnly) {
  process.stderr.write('usage: release-dirs.mjs [--packages]\n');
  process.exit(1);
}

const list = JSON.parse(
  readFileSync(path.join(repo, 'tools', 'release-dirs.json'), 'utf8'),
);
const plain = (dir) =>
  typeof dir === 'string' &&
  dir.length > 0 &&
  (dir === '.' ||
    (!dir.includes('/') &&
      !dir.includes('\\') &&
      !dir.startsWith('.') &&
      dir.trim() === dir &&
      !dir.includes(' ')));
if (
  !Array.isArray(list) ||
  !list.includes('.') ||
  !list.every(plain) ||
  new Set(list).size !== list.length
) {
  process.stderr.write(
    'tools/release-dirs.json: expected an array of distinct package directory names, "." among them\n',
  );
  process.exit(1);
}

const dirs = packagesOnly ? list.filter((dir) => dir !== '.') : list;
process.stdout.write(
  dirs.map((dir) => (dir === '.' ? '.' : `./${dir}`)).join('\n') + '\n',
);

#!/usr/bin/env node
// The packages of the release, by directory, one per line, as a command
// takes them: `.` for the root, `./<dir>` for every other package (so
// `npm pack` reads a directory, never a registry name). The list is
// `tools/release-dirs.json`, in publish order — the one source CI (`ci.yml`:
// the pack for the images, the packages' lint and test type-checks) and the
// install tests (`RELEASE_DIRS`) read, so a branch that adds a package edits
// that file and no workflow.
//
//   node scripts/ci/release-dirs.mjs                    every package, the root first
//   node scripts/ci/release-dirs.mjs --packages         every package but the root
//   node scripts/ci/release-dirs.mjs --tested-packages  those of them with a tsconfig.test.json
//
// CI splits the output on whitespace unquoted, so a name is held to plain
// characters: lowercase letters, digits, `-` and `_`, not starting with `-`
// (no glob character, no whitespace, no path, no option). CI reads it into a
// variable first under `set -eu`: a failed assignment ends the step, where a
// failed substitution in a `for` list would loop over nothing and pass.
// Exit 1, printing nothing, on an unreadable list, one without the root, a
// repeated entry or an entry that is not a plain name.
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

const MODES = ['--packages', '--tested-packages'];
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && !MODES.includes(args[0]))) {
  process.stderr.write(
    'usage: release-dirs.mjs [--packages | --tested-packages]\n',
  );
  process.exit(1);
}
const mode = args[0];

const ALLOWED = 'abcdefghijklmnopqrstuvwxyz0123456789-_';
const plain = (dir) =>
  typeof dir === 'string' &&
  (dir === '.' ||
    (dir.length > 0 &&
      !dir.startsWith('-') &&
      [...dir].every((char) => ALLOWED.includes(char))));

const list = JSON.parse(
  readFileSync(path.join(repo, 'tools', 'release-dirs.json'), 'utf8'),
);
if (
  !Array.isArray(list) ||
  !list.includes('.') ||
  !list.every(plain) ||
  new Set(list).size !== list.length
) {
  process.stderr.write(
    'tools/release-dirs.json: expected an array of distinct package directory names (a-z, 0-9, - and _), "." among them\n',
  );
  process.exit(1);
}

const packages = list.filter((dir) => dir !== '.');
const dirs =
  mode === undefined
    ? list
    : mode === '--packages'
      ? packages
      : packages.filter((dir) =>
          existsSync(path.join(repo, dir, 'tsconfig.test.json')),
        );
const lines = dirs.map((dir) => (dir === '.' ? '.' : `./${dir}`));
process.stdout.write(`${lines.join('\n')}\n`);

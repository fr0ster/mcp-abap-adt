/**
 * The packages and commands fixed to one set and one profile are gone
 * (26.6.0): `--set` and `--profile` of the four binaries that stay choose
 * what each of them served. No tracked file names one as something to
 * install, start or build, and none of their directories or registry files is
 * back.
 *
 * Read as tokens, not searched as text: `mcp-abap-adt-http` is a token of its
 * own beside `mcp-abap-adt-http-ro`. Left out: what records the past (the
 * changelog, the migration guides, the former sets' lists) and the working
 * documents under `docs/superpowers`.
 *
 * In the platform part because it starts `git`, which lists the tracked files;
 * it reads the checkout and changes nothing.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);

/** The removed packages' directories, which were their names without the scope. */
const DIRECTORIES = [
  'core-ro',
  'http-ro',
  'compact-ro',
  'compact-http-ro',
  'tiny',
  'tiny-ro',
  'tiny-http',
  'tiny-http-ro',
] as const;

/** What each ended its command and its registry file with: core's carries no `core`. */
const endingOf = (directory: string): string =>
  directory === 'core-ro' ? 'ro' : directory;

const REMOVED: ReadonlySet<string> = new Set(
  DIRECTORIES.flatMap((directory) => [
    `@mcp-abap-adt/${directory}`,
    `mcp-abap-adt-${endingOf(directory)}`,
    `server-${endingOf(directory)}`,
  ]),
);

/** Records of the past, and this file, which names them all. */
const RECORDS = [
  'CHANGELOG.md',
  'docs/MIGRATION-',
  'docs/superpowers/',
  'tests/fixtures/sets/former-sets.json',
  'tests/fixtures/tools/release-core-prompts.json',
  'src/__tests__/unit/platform/removedPackages.test.ts',
];

const isTokenCharacter = (character: string): boolean =>
  (character >= 'a' && character <= 'z') ||
  (character >= 'A' && character <= 'Z') ||
  (character >= '0' && character <= '9') ||
  character === '-' ||
  character === '_' ||
  character === '@' ||
  character === '/';

/** The removed names `text` holds, each once, in order. */
function removedNamesIn(text: string): string[] {
  const found = new Set<string>();
  // Most files hold none of the names even as text: not taken apart.
  if (![...REMOVED].some((name) => text.includes(name))) return [];
  let token = '';
  for (const character of `${text} `) {
    if (isTokenCharacter(character)) {
      token += character;
      continue;
    }
    // A package name stands at the end of an npm URL too, a command in a path.
    const parts = token.split('/');
    const last = parts.at(-1) ?? '';
    const scoped = parts.length > 1 ? `${parts.at(-2)}/${last}` : last;
    for (const name of [last, scoped]) if (REMOVED.has(name)) found.add(name);
    // Below a package: `@mcp-abap-adt/tiny/package.json`.
    parts.forEach((part, at) => {
      const name = `${part}/${parts[at + 1] ?? ''}`;
      if (REMOVED.has(name)) found.add(name);
    });
    token = '';
  }
  return [...found];
}

/** The tracked files of the checkout that are still there, `/`-separated. */
const tracked = execFileSync('git', ['ls-files', '-z'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\0')
  .filter((file) => file !== '' && fs.existsSync(path.join(ROOT, file)));

describe('the packages fixed to a set and a profile are gone', () => {
  it('reads a name as a token: a longer command is not a shorter one', () => {
    assert.deepEqual(removedNamesIn('`mcp-abap-adt-http-ro --port=1`'), [
      'mcp-abap-adt-http-ro',
    ]);
    assert.deepEqual(
      removedNamesIn('https://www.npmjs.com/package/@mcp-abap-adt/tiny)'),
      ['@mcp-abap-adt/tiny'],
    );
    assert.deepEqual(removedNamesIn('"@mcp-abap-adt/core-ro/package.json"'), [
      '@mcp-abap-adt/core-ro',
    ]);
    assert.deepEqual(removedNamesIn('server-tiny-http.json'), [
      'server-tiny-http',
    ]);
    assert.deepEqual(
      removedNamesIn(
        'mcp-abap-adt mcp-abap-adt-http @mcp-abap-adt/compact-readonly-entries server-compact.json mcp-abap-adt-compact-http',
      ),
      [],
    );
  });

  it('no file of theirs is in the repository', () => {
    const roots = new Set<string>(DIRECTORIES);
    assert.ok(tracked.length > 1000, `${tracked.length} tracked files`);
    assert.deepEqual(
      tracked.filter(
        (file) =>
          roots.has(file.split('/')[0] ?? '') ||
          removedNamesIn(path.basename(file)).length > 0,
      ),
      [],
    );
  });

  it('no file names one, but the records of the past', () => {
    const naming = tracked
      .filter((file) => !RECORDS.some((record) => file.startsWith(record)))
      .flatMap((file) => {
        const names = removedNamesIn(
          fs.readFileSync(path.join(ROOT, file), 'utf8'),
        );
        return names.length === 0 ? [] : [{ file, names }];
      });
    assert.deepEqual(naming, []);
  });
});

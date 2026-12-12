/**
 * scripts/publish-all.sh, run by bash in a copy of the repository's release
 * scripts: it publishes the packages of `tools/release-dirs.json` (through
 * scripts/ci/release-dirs.mjs), in that order, and nothing when the list
 * cannot be read. The gate is a stand-in that lets every run through (the
 * gate itself is publishGate.test.ts's), and `npm` a stand-in on `PATH` that
 * records each call: `view` answers "not on the registry", `publish`
 * succeeds. No case reaches the registry.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from '../../../helpers/installedRelease';

const PUBLISH_ALL = join(ROOT, 'scripts', 'publish-all.sh');
const RELEASE_DIRS_SCRIPT = join(ROOT, 'scripts', 'ci', 'release-dirs.mjs');

/** The npm stand-in: every call appended to `$NPM_LOG`; `view` misses, the rest succeed. */
const FAKE_NPM = `#!/usr/bin/env bash
echo "$*" >> "$NPM_LOG"
if [ "$1" = "view" ]; then exit 1; fi
exit 0
`;

/**
 * A list reader that prints part of a list and then fails: what stops the
 * script then is its `set -e` around the read, not the empty-list check
 * after it (the list it printed is not empty).
 */
const PARTIAL_READER = `process.stdout.write('.\\n./alpha\\n');
process.exitCode = 1;
`;

/**
 * A copy of the release scripts with `dirs` as the list and a package in
 * each; `reader` replaces scripts/ci/release-dirs.mjs when given.
 */
function repositoryWith(
  listText: string,
  dirs: readonly string[],
  reader?: string,
): string {
  const work = mkdtempSync(join(tmpdir(), 'publish-all-'));
  mkdirSync(join(work, 'scripts', 'ci'), { recursive: true });
  mkdirSync(join(work, 'tools'));
  mkdirSync(join(work, 'bin'));
  copyFileSync(PUBLISH_ALL, join(work, 'scripts', 'publish-all.sh'));
  if (reader === undefined)
    copyFileSync(
      RELEASE_DIRS_SCRIPT,
      join(work, 'scripts', 'ci', 'release-dirs.mjs'),
    );
  else writeFileSync(join(work, 'scripts', 'ci', 'release-dirs.mjs'), reader);
  writeFileSync(
    join(work, 'scripts', 'ci', 'publish-gate.ts'),
    'export function main() {}\n',
  );
  writeFileSync(join(work, 'tools', 'release-dirs.json'), listText);
  for (const dir of dirs) {
    mkdirSync(join(work, dir), { recursive: true });
    writeFileSync(
      join(work, dir, 'package.json'),
      JSON.stringify({
        name: dir === '.' ? '@fixture/lib' : `@fixture/${dir}`,
        version: '1.0.0',
      }),
    );
  }
  const npm = join(work, 'bin', 'npm');
  writeFileSync(npm, FAKE_NPM);
  chmodSync(npm, 0o755);
  return work;
}

/** `publish-all.sh --dry-run` in `work`, and the npm calls it made. */
function dryRun(work: string) {
  const log = join(work, 'npm.log');
  const result = spawnSync(
    'bash',
    [join(work, 'scripts', 'publish-all.sh'), '--dry-run'],
    {
      cwd: work,
      encoding: 'utf8',
      env: {
        ...process.env,
        NPM_LOG: log,
        PATH: `${join(work, 'bin')}${delimiter}${process.env.PATH ?? ''}`,
      },
    },
  );
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
    : [];
  return { ...result, calls };
}

describe('publish-all.sh publishes the packages of tools/release-dirs.json', {
  skip:
    process.platform === 'win32'
      ? 'bash scripts are run on POSIX hosts'
      : false,
}, () => {
  it('with --dry-run: every listed package, in the list’s order, each publish a dry run', () => {
    const work = repositoryWith(JSON.stringify(['.', 'alpha', 'tiny']), [
      '.',
      'alpha',
      'tiny',
    ]);
    try {
      const run = dryRun(work);
      assert.equal(run.status, 0, run.stderr);
      assert.deepStrictEqual(
        run.calls.filter((call) => call.startsWith('publish ')),
        [
          'publish . --access public --dry-run',
          'publish ./alpha --access public --dry-run',
          'publish ./tiny --access public --dry-run',
        ],
      );
      assert.ok(run.stdout.includes('Published: 3  Skipped: 0'));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  for (const [what, text] of [
    ['an unreadable list', '['],
    ['a list without the root', '["alpha"]'],
  ] as const) {
    it(`stops on ${what}, before any npm call`, () => {
      const work = repositoryWith(text, ['.', 'alpha']);
      try {
        const run = dryRun(work);
        assert.notEqual(run.status, 0);
        assert.deepStrictEqual(run.calls, []);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    });
  }

  it('stops when the reader fails after printing part of the list (its set -e), before any npm call', () => {
    const work = repositoryWith(
      JSON.stringify(['.', 'alpha']),
      ['.', 'alpha'],
      PARTIAL_READER,
    );
    try {
      const run = dryRun(work);
      assert.notEqual(run.status, 0);
      assert.deepStrictEqual(run.calls, []);
      assert.ok(!run.stdout.includes('Published:'), run.stdout);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('holds no list of its own: no quoted package entry in the script', () => {
    const entries = readFileSync(PUBLISH_ALL, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line === '"."' || line.startsWith('"./'));
    assert.deepStrictEqual(entries, []);
  });
});

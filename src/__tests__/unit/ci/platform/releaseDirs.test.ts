/**
 * scripts/ci/release-dirs.mjs, run by node: what CI's pack and lint steps
 * read. It prints `tools/release-dirs.json` — the list the install tests read
 * as `RELEASE_DIRS` — as a command takes it (`.` and `./<dir>`), and refuses
 * a list it cannot use, so the step that reads it fails instead of packing or
 * linting nothing.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { RELEASE_DIRS, ROOT } from '../../../helpers/installedRelease';

const SCRIPT = join(ROOT, 'scripts', 'ci', 'release-dirs.mjs');

const run = (script: string, args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

const asArgument = (dir: string): string => (dir === '.' ? '.' : `./${dir}`);

describe('release-dirs.mjs prints the release packages from the repository', () => {
  it('prints every package of RELEASE_DIRS, in order, the root as .', () => {
    const result = run(SCRIPT, []);
    assert.equal(result.status, 0, result.stderr);
    assert.deepStrictEqual(result.stdout.split('\n'), [
      ...RELEASE_DIRS.map(asArgument),
      '',
    ]);
  });

  it('prints every package but the root with --packages', () => {
    const result = run(SCRIPT, ['--packages']);
    assert.equal(result.status, 0, result.stderr);
    assert.deepStrictEqual(result.stdout.split('\n'), [
      ...RELEASE_DIRS.filter((dir) => dir !== '.').map(asArgument),
      '',
    ]);
  });

  it('refuses an unknown argument', () => {
    const result = run(SCRIPT, ['--all']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  });

  describe('refuses a list it cannot use, printing nothing', () => {
    const work = mkdtempSync(join(tmpdir(), 'release-dirs-'));
    after(() => rmSync(work, { recursive: true, force: true }));
    mkdirSync(join(work, 'scripts', 'ci'), { recursive: true });
    mkdirSync(join(work, 'tools'));
    const copy = join(work, 'scripts', 'ci', 'release-dirs.mjs');
    copyFileSync(SCRIPT, copy);

    const cases: ReadonlyArray<readonly [string, string]> = [
      ['not JSON', '['],
      ['not an array', '{}'],
      ['empty', '[]'],
      ['no root', '["server"]'],
      ['a path, not a name', '[".", "../server"]'],
      ['a name with a space', '[".", "a b"]'],
      ['a repeated name', '[".", "server", "server"]'],
      ['a non-string', '[".", 1]'],
    ];
    for (const [what, text] of cases) {
      it(what, () => {
        writeFileSync(join(work, 'tools', 'release-dirs.json'), text);
        const result = run(copy, []);
        assert.equal(result.status, 1, what);
        assert.equal(result.stdout, '', what);
      });
    }
  });
});

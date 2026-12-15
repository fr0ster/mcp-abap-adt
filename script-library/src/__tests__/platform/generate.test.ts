/**
 * The generator (`tools/generate.mjs`, `npm run library:generate`) refuses
 * a script whose header's `@script` is not its file name, or whose `@set`
 * or `@group` is not its directory's
 * (`scripts/<group>/<set>/`), naming the source file, and writes nothing;
 * the provider serves a script by its path and relies on that. It runs on a
 * temporary tree (`--sources`, `--out`), in a child node.
 *
 * Runs in the platform part (`npm run test:platform`): it starts a child
 * node; a temporary directory, nothing else.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { repositoryRoot } from '../../../../src/__tests__/helpers/repoRoot';

const GENERATOR = join(
  repositoryRoot(__dirname),
  'script-library',
  'tools',
  'generate.mjs',
);

const work = mkdtempSync(join(tmpdir(), 'library-generate-'));
after(() => rmSync(work, { recursive: true, force: true }));

let trees = 0;

/** A tree holding `ga/core/a.js` with `@script`, `@set` and `@group` as given; the run's result. */
function generate(set: string, group: string, script = 'a') {
  trees += 1;
  const sources = join(work, `tree-${trees}`);
  mkdirSync(join(sources, 'ga', 'core'), { recursive: true });
  writeFileSync(
    join(sources, 'ga', 'core', 'a.js'),
    [
      '/**',
      ` * @script ${script}`,
      ' * @description Reads. Returns a URI; stores nothing.',
      ' * @input {"type": "object", "properties": {}}',
      ' * @output {"type": "string"}',
      ' * @calls GetClass',
      ` * @set ${set}`,
      ` * @group ${group}`,
      ' */',
      "return 'a';",
    ].join('\n'),
  );
  const out = join(sources, 'shipped.ts');
  const run = spawnSync(
    process.execPath,
    [GENERATOR, '--sources', sources, '--out', out],
    { encoding: 'utf8' },
  );
  return {
    status: run.status,
    stderr: run.stderr,
    written: existsSync(out),
    out,
  };
}

describe('the generator', () => {
  it('writes a script whose header matches its path', () => {
    const run = generate('core', 'ga');
    assert.equal(run.status, 0, run.stderr);
    assert.ok(readFileSync(run.out, 'utf8').includes("name: 'a',"));
  });

  it('refuses a script whose @script is not its file name, naming the file', () => {
    const run = generate('core', 'ga', 'b');
    assert.notEqual(run.status, 0);
    assert.ok(run.stderr.includes('scripts/ga/core/a.js'), run.stderr);
    assert.ok(run.stderr.includes('@script'), run.stderr);
    assert.equal(run.written, false);
  });

  it('refuses a script whose @set is not its directory’s, naming the file', () => {
    const run = generate('compact', 'ga');
    assert.notEqual(run.status, 0);
    assert.ok(run.stderr.includes('scripts/ga/core/a.js'), run.stderr);
    assert.ok(run.stderr.includes('@set'), run.stderr);
    assert.equal(run.written, false);
  });

  it('refuses a script whose @group is not its directory’s, naming the file', () => {
    const run = generate('core', 'gb');
    assert.notEqual(run.status, 0);
    assert.ok(run.stderr.includes('scripts/ga/core/a.js'), run.stderr);
    assert.ok(run.stderr.includes('@group'), run.stderr);
    assert.equal(run.written, false);
  });

  it('refuses a --sources that is not a directory, naming it, and writes nothing', () => {
    const out = join(work, 'never.ts');
    for (const sources of [
      join(work, 'no-such-tree'),
      GENERATOR, // a file, not a directory
    ]) {
      const run = spawnSync(
        process.execPath,
        [GENERATOR, '--sources', sources, '--out', out],
        { encoding: 'utf8' },
      );
      assert.notEqual(run.status, 0, sources);
      assert.ok(run.stderr.includes(sources), run.stderr);
      assert.equal(existsSync(out), false);
    }
  });
});

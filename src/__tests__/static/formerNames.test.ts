/**
 * The names the profiles had before `read-code`, `development` and `support`
 * are in no source, no generated piece and no user document: the twelve
 * tasks, and `analytics`, the former group of the library's scripts. None
 * was released. `code`, which `read-code` was, is a word, so it is looked for
 * where a start names it. Of the twelve, `debug` and `prepare-transport` are a word
 * and a use case's name today, so each is looked for as it stood: with its
 * group.
 *
 * Runs in the unit suite; it reads the repository's files alone. The tests
 * and the fixtures are not read: they hold the former names to compare with.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);

const FORMER = [
  'understand-development',
  'change-impact',
  'data-and-customizing',
  'authorization-analysis',
  'quality-and-readiness',
  'change-activate',
  'create-rap',
  'run-code',
  'development/prepare-transport',
  'support/debug',
  'support-debug',
  'diagnose-incident',
  'trace-profile',
  'analytics',
  '--profile code',
  '--profile=code',
];

/** What is read: the packages' sources, the scripts, the tools and the documents. */
const READ = [
  'README.md',
  'background-runs-memory/src',
  'compact/docs',
  'compact/src',
  'compact-http/src',
  'compact-modify/src',
  'compact-readonly-entries/src',
  'docs/MIGRATION-26.6.md',
  'docs/user-guide',
  'guides/README.md',
  'guides/src',
  'http/src',
  'responsible-rules/src',
  'script-library/README.md',
  'script-library/scripts',
  'script-library/src',
  'script-runs/src',
  'scripts',
  'server/src',
  'server-runtime/src',
  'src',
  'tools',
];

/** The files at or under `path`, from the root, without the tests. */
function filesOf(path: string): string[] {
  if (statSync(join(ROOT, path)).isFile()) return [path];
  return readdirSync(join(ROOT, path))
    .filter((name) => name !== '__tests__' && name !== 'node_modules')
    .flatMap((name) => filesOf(`${path}/${name}`));
}

describe('the former names of the profiles and of the script group', () => {
  it('are in no path and no text of the sources, the pieces and the documents', () => {
    const files = READ.flatMap(filesOf);
    assert.ok(files.length > 500, `${files.length} files`);
    assert.deepEqual(
      files.flatMap((file) => {
        const lines = [
          file,
          ...readFileSync(join(ROOT, file), 'utf8').split('\n'),
        ];
        return lines.flatMap((line, at) => {
          const found = FORMER.filter((name) =>
            line.toLowerCase().includes(name),
          );
          return found.length === 0
            ? []
            : [`${file}:${at} ${found.join(', ')}`];
        });
      }),
      [],
    );
  });
});

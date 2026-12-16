/**
 * Every YAML key a launcher reads has its row in
 * `docs/configuration/YAML_CONFIG.md` (owner, 2026-12-15: the YAML launch
 * configuration is part of the release): each `*_YAML` key lib's config
 * entry exports is the first cell of a table row there.
 *
 * Runs in the unit suite: it reads one file of the repository.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import * as config from '../../../lib/config';
import { repositoryRoot } from '../../helpers/repoRoot';

describe('YAML_CONFIG.md has a row for every YAML key', () => {
  const doc = readFileSync(
    join(repositoryRoot(__dirname), 'docs/configuration/YAML_CONFIG.md'),
    'utf8',
  );
  const keys = Object.entries(config).flatMap(([name, value]) =>
    name.endsWith('_YAML') && typeof value === 'string' ? [value] : [],
  );

  it('reads the keys the config entry exports', () => {
    assert.ok(keys.length >= 18, `${keys.length} keys`);
    for (const key of [
      'protocol',
      'guides.enabled',
      'tool-prompts.enabled',
      'script-library.enabled',
      'script-runs.nesting-depth',
      'script-runs.parallel-calls',
      'script-runs.parallel',
      'annotations.read-only-hint',
    ]) {
      assert.ok(keys.includes(key), key);
    }
  });

  for (const key of keys) {
    it(`${key} has its row`, () => {
      assert.ok(
        doc.split('\n').some((line) => line.startsWith(`| \`${key}\` |`)),
        key,
      );
    });
  }
});

/**
 * `docs/user-guide/PROMPTS.md` is generated (`npm run docs:tools`) from the
 * recorded listings alone (`tests/fixtures/tools/listed-prompts.json`), so
 * the committed page must be what the generator writes from the committed
 * fixture: a fixture re-recorded (`WRITE_LISTED_PROMPTS=1`) without the page
 * regenerated left the page stale, and nothing caught it (2026-12-29: the
 * compact `create` prompt's `cds_unit_test`). The other checks of the page
 * read parts of it (`promptListing.test.ts`, `promptClientForms.test.ts`).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';

const ROOT = repositoryRoot(__dirname);

const generator: {
  generatePromptsMarkdown(listed: unknown): string;
} = require(join(ROOT, 'tools', 'generate-tools-docs.js'));

describe('PROMPTS.md (npm run docs:tools)', () => {
  it('is what the generator writes from listed-prompts.json', () => {
    const listed: unknown = JSON.parse(
      readFileSync(
        join(ROOT, 'tests', 'fixtures', 'tools', 'listed-prompts.json'),
        'utf8',
      ),
    );
    assert.equal(
      readFileSync(join(ROOT, 'docs', 'user-guide', 'PROMPTS.md'), 'utf8'),
      generator.generatePromptsMarkdown(listed),
      'PROMPTS.md is stale: run `npm run docs:tools` and commit it',
    );
  });
});

/**
 * The minified-answers scan over the repository, a source check (terse
 * answers, decision 2; `npm run check:sources`; the fixtures:
 * `unit/sources/minifiedAnswers.test.ts`): no production source, listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out),
 * calls `JSON.stringify` with an indent, except the sites named in
 * `INDENT_KEPT` — a log line or console listing, or a file written to disk,
 * each call named on its own (`file#function#n`) with its reason.
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { REPO } from '../unit/sources/helpers/failureScan';
import { indentedStringifiesIn } from '../unit/sources/helpers/indentedStringifyScan';
import { productionSources } from '../unit/sources/helpers/regexScan';

/** The sites that keep an indent: none of them builds an answer. */
const INDENT_KEPT: Readonly<Record<string, string>> = {
  'scripts/list-tools.ts#<top>#1':
    'a developer script printing the tool listing to the console',
  'scripts/list-tools.ts#<top>#2':
    'the same script printing the visibility by set to stderr',
  'tools/debug-runtime-explorer.js#compact#1':
    'a hand-run explorer clipping a value for its console log',
  'tools/runtime-profiling-dumps-explorer.js#compact#1':
    'a hand-run explorer clipping a value for its console log',
};

it('scans src, the packages, scripts and tools', () => {
  const files = productionSources();
  assert.ok(files.includes('src/lib/answer.ts'));
  assert.ok(files.includes('compact-modify/src/handlers/handleHandlerLock.ts'));
  assert.ok(files.includes('scripts/list-tools.ts'));
  assert.equal(
    files.some((file) => file.split('/').includes('__tests__')),
    false,
  );
});

it('finds no indenting JSON.stringify outside the allowlist', () => {
  assert.deepStrictEqual(
    indentedStringifiesIn(productionSources(), REPO)
      .filter((found) => INDENT_KEPT[found.site] === undefined)
      .map((found) => found.where),
    [],
  );
});

it('names in the allowlist only sites that still indent', () => {
  const sites = new Set(
    indentedStringifiesIn(productionSources(), REPO).map((found) => found.site),
  );
  assert.deepStrictEqual(
    Object.keys(INDENT_KEPT).filter((site) => !sites.has(site)),
    [],
  );
});

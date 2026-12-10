/**
 * The no-regular-expression scan over the repository, a source check (`npm
 * run check:sources`; the fixtures: `unit/sources/noRegexOverInput.test.ts`):
 * every production source of every package, listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out), compiles no string to
 * a regular expression: no `match` / `matchAll` / `search` on a string. A
 * regex literal and any `RegExp` reference are Biome's (`biome.json`).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  productionSources,
  regexSitesIn,
} from '../unit/sources/helpers/regexScan';

describe('no string compiled to a regular expression in production code', () => {
  it('scans src, scripts, tools and every package, outside tests and fixtures', () => {
    const files = productionSources();
    const roots = new Set(files.map((file) => file.split('/')[0]));
    for (const root of ['src', 'scripts', 'tools', 'server-runtime']) {
      assert.equal(roots.has(root), true, root);
    }
    for (const extension of ['.cjs', '.mjs', '.js']) {
      assert.equal(
        files.some((file) => file.endsWith(extension)),
        true,
        extension,
      );
    }
    for (const excluded of ['__tests__', '__fixtures__', 'docs']) {
      assert.equal(
        files.some((file) => file.split('/').includes(excluded)),
        false,
        excluded,
      );
    }
  });

  it('finds none', () => {
    const found = regexSitesIn(productionSources()).map(
      (site) => `${site.where} ${site.text}`,
    );
    assert.deepEqual(found, []);
  });
});

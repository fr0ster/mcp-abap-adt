/**
 * No regular expression in production code. A regex literal and any
 * reference to `RegExp` are Biome's (`noRestrictedGlobals`,
 * `tools/biome/regex.grit`, on every build); what needs the type checker is
 * this scan's (`helpers/regexScan.ts`): over every production source of
 * every package — `src`, `scripts`, `tools` and each package's sources,
 * `.ts`, `.js`, `.mjs` and `.cjs` outside tests, fixtures and docs — a
 * `match` / `matchAll` / `search` on a receiver the type checker reads as a
 * string, or given a string, called or taken off it. There is no allowlist:
 * input is read with plain string code, `URL` / `URLSearchParams`,
 * character tests and the XML parser.
 *
 * Each fixture under `__fixtures__/regex/refused` is one such call
 * and must be reported; the one under `clean` must not be. The scan of the
 * repository's sources is a source check of its own (`npm run
 * check:sources`): `src/__tests__/static/noRegexOverInput.test.ts`.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { REPO } from './helpers/failureScan';
import { regexSitesIn } from './helpers/regexScan';

describe('no regular expression in production code', () => {
  describe('fixtures', () => {
    const root = path.join(
      REPO,
      'src',
      '__tests__',
      'unit',
      'sources',
      '__fixtures__',
      'regex',
    );
    const listed = (dir: string) =>
      fs.readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`);

    for (const file of listed('refused')) {
      it(`refuses ${file}`, () => {
        assert.equal(regexSitesIn([file], root).length, 1);
      });
    }

    for (const file of listed('clean')) {
      it(`accepts ${file}`, () => {
        assert.deepEqual(regexSitesIn([file], root), []);
      });
    }
  });
});

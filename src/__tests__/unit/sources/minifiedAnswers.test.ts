/**
 * Every answer is minified JSON (terse answers, decision 2): no production
 * source calls `JSON.stringify` with an indent, except the sites named in
 * its allowlist. The scan (`helpers/indentedStringifyScan.ts`) reads the
 * syntax tree of a source. Each fixture under
 * `__fixtures__/indentedStringify/refused` is one indenting call and must be
 * reported; the one under `clean` must not be. The scan of every production
 * source (`productionSources`: `src`, `scripts`, `tools` and every
 * package's sources, outside tests and fixtures, listed by `git ls-files`, a
 * process of its own) and the allowlist are the platform part:
 * `unit/platform/sources/minifiedAnswers.test.ts`.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { REPO } from './helpers/failureScan';
import { indentedStringifiesIn } from './helpers/indentedStringifyScan';

describe('fixtures', () => {
  const root = path.join(
    REPO,
    'src',
    '__tests__',
    'unit',
    'sources',
    '__fixtures__',
    'indentedStringify',
  );
  const listed = (dir: string) =>
    fs.readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`);

  for (const file of listed('refused')) {
    it(format('refuses %s', file), () => {
      assert.equal(indentedStringifiesIn([file], root).length, 1);
    });
  }

  it('names each indenting call of a function by its own position', () => {
    assert.deepStrictEqual(
      indentedStringifiesIn(['positions/twoInOne.ts'], root).map(
        (found) => found.site,
      ),
      ['positions/twoInOne.ts#answer#1', 'positions/twoInOne.ts#answer#2'],
    );
  });

  for (const file of listed('clean')) {
    it(format('accepts %s', file), () => {
      assert.deepStrictEqual(indentedStringifiesIn([file], root), []);
    });
  }
});

/**
 * The timers-import scan over the repository, a source check (`npm run
 * check:sources`; the import forms: `unit/testHelpers/noTimersImport.test.ts`):
 * no production source of any root — the regex scan's discovery
 * (`productionSources()`: `src`, `scripts`, `tools` and each package,
 * outside `__tests__`, fixtures and docs), listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out) — imports `timers` or
 * `node:timers` (or their `/promises` forms).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { REPO } from '../unit/sources/helpers/failureScan';
import { productionSources } from '../unit/sources/helpers/regexScan';
import { timersImports } from '../unit/testHelpers/timersImports';

describe('no production import of node:timers', () => {
  it('no production source imports timers, node:timers or their /promises forms', () => {
    const files = productionSources();
    assert.ok(files.includes('src/index.ts'), 'the discovery reads src');
    assert.ok(
      files.includes('tools/run-tests.mjs'),
      'the discovery reads tools',
    );
    const found = files.flatMap((file) =>
      timersImports(file, fs.readFileSync(path.join(REPO, file), 'utf8')),
    );
    assert.deepEqual(found, []);
  });
});

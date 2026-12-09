/**
 * The `process.env` write scan over the repository, a source check (D26 B4;
 * `npm run check:sources`; the fixtures:
 * `unit/sources/noProcessEnvWrites.test.ts`): no production `.ts` under a
 * package's `src`, listed in this process from what is on disk (`repoFiles.ts`: untracked
 * files included, its skipped directories left out), writes `process.env`.
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { REPO } from '../unit/sources/helpers/failureScan';
import { envWritesIn } from '../unit/sources/helpers/processEnvWriteScan';
import { productionSources } from '../unit/sources/helpers/regexScan';

/** Every production `.ts` under a package's `src`. */
function packageSources(): string[] {
  return productionSources().filter(
    (file) => file.endsWith('.ts') && file.split('/').includes('src'),
  );
}

it("scans src and server-runtime's src", () => {
  const files = packageSources();
  assert.ok(files.includes('server-runtime/src/stdio/launcher.ts'));
  assert.ok(files.includes('src/lib/connectionFactory.ts'));
  assert.equal(
    files.some((file) => file.split('/').includes('__tests__')),
    false,
  );
});

it('finds no write to process.env', () => {
  assert.deepStrictEqual(
    envWritesIn(packageSources(), REPO).map(
      (write) => `${write.where} ${write.form}`,
    ),
    [],
  );
});

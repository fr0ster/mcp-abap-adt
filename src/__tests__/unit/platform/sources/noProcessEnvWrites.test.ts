/**
 * The platform part of the `process.env` write scan (D26 B4; the fixtures:
 * `unit/sources/noProcessEnvWrites.test.ts`): no production `.ts` under a
 * package's `src`, as `git ls-files` (a process of its own) lists them
 * (`helpers/regexScan.ts`), writes `process.env`.
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { REPO } from '../../sources/helpers/failureScan';
import { envWritesIn } from '../../sources/helpers/processEnvWriteScan';
import { productionSources } from '../../sources/helpers/regexScan';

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

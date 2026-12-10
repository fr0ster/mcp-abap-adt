/**
 * The launchers' resource settings (spec §3.3, §3.4), as each reader reads
 * them: `--resource-max-mb` / `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb`
 * is the bound of one resource — a whole number from 4, at most the
 * representable limit, any other value refused at the read of the
 * configuration without repeating it. The store each launcher builds, and
 * an `MCP_RESOURCE_DIR` it cannot use, are the platform part:
 * `server-runtime/src/__tests__/platform/resourceLaunchers.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RESOURCE_MAX_MB_LIMIT } from '@mcp-abap-adt/lib/embeddable';
import { readHttpConfig } from '../http/config/httpParameters';
import { readSseConfig } from '../sse/config/sseParameters';
import { readCoreConfig } from '../stdio/config/coreParameters';

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
  ['sse', readSseConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --resource-max-mb is read`, () => {
    it('from the CLI, the environment and YAML; 4 when not given', () => {
      assert.equal(read([], {}, null).resourceMaxMb, 4);
      assert.equal(read(['--resource-max-mb=8'], {}, null).resourceMaxMb, 8);
      assert.equal(
        read([], { MCP_RESOURCE_MAX_MB: '6' }, null).resourceMaxMb,
        6,
      );
      assert.equal(
        read([], {}, { resources: { 'max-mb': 5 } }).resourceMaxMb,
        5,
      );
      assert.equal(
        read([`--resource-max-mb=${RESOURCE_MAX_MB_LIMIT}`], {}, null)
          .resourceMaxMb,
        RESOURCE_MAX_MB_LIMIT,
      );
    });

    it('a value below 4, not a whole number or past the limit is refused, never repeated', () => {
      for (const value of [
        '3',
        '0',
        '-4',
        '4.5',
        'abc',
        '1e3',
        String(RESOURCE_MAX_MB_LIMIT + 1),
      ]) {
        assert.throws(
          () => read([`--resource-max-mb=${value}`], {}, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message ===
              `Invalid --resource-max-mb: must be a whole number of megabytes from 4 to ${RESOURCE_MAX_MB_LIMIT}`,
        );
      }
      assert.throws(
        () => read([], {}, { resources: { 'max-mb': 2 } }),
        /Invalid resources\.max-mb/,
      );
    });
  });
}

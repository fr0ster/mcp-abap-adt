import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertThrows } from '../helpers/assertions';
import { testConfigPathFromEnv } from '../integration/helpers/testConfigPath';

/**
 * One checkout, one config per system: `MCP_TEST_CONFIG` names the file a run
 * reads instead of `tests/test-config.yaml`. A system whose test names collide
 * with someone else's objects needs its own names, and editing the one shared
 * file back and forth between systems is how a run ends up on the wrong one.
 * A name resolved to a file on disk is the platform part:
 * `unit/platform/testConfigPath.test.ts`.
 */
describe('the test config a run reads', () => {
  it('is the default file when nothing names another', () => {
    assert.equal(testConfigPathFromEnv({}), undefined);
  });

  it('refuses the variable set but naming no file', () => {
    assertThrows(
      () => testConfigPathFromEnv({ MCP_TEST_CONFIG: '' }),
      'MCP_TEST_CONFIG is set but names no file',
    );
    assertThrows(
      () => testConfigPathFromEnv({ MCP_TEST_CONFIG: '  ' }),
      'MCP_TEST_CONFIG is set but names no file',
    );
  });
});

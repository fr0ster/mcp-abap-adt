import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { assertThrows } from '../../helpers/assertions';
import { repositoryRoot } from '../../helpers/repoRoot';
import { testConfigPathFromEnv } from '../../integration/helpers/testConfigPath';

/**
 * The platform part of the test config a run reads (the rest:
 * `unit/testConfigPath.test.ts`): `MCP_TEST_CONFIG` resolved to a file on
 * disk — a missing one refused by its native path, a relative name resolved
 * against the repository root, an absolute path kept.
 */
describe('the test config a run reads, on disk', () => {
  const root = repositoryRoot(__dirname);

  it('refuses a named file that is not there', () => {
    assertThrows(
      () =>
        testConfigPathFromEnv({ MCP_TEST_CONFIG: 'tests/no-such-config.yaml' }),
      `MCP_TEST_CONFIG points to a missing file: ${path.join(root, 'tests', 'no-such-config.yaml')}`,
    );
  });

  it('resolves a relative name against the repository root', () => {
    // A file of this repository that is always there.
    assert.equal(
      testConfigPathFromEnv({ MCP_TEST_CONFIG: 'package.json' }),
      path.join(root, 'package.json'),
    );
  });

  it('keeps an absolute path as it is', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'test-config-'));
    const absolute = path.join(directory, 'config.yaml');
    fs.writeFileSync(absolute, '');
    try {
      assert.equal(
        testConfigPathFromEnv({ MCP_TEST_CONFIG: absolute }),
        absolute,
      );
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});

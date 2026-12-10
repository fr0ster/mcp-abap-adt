/**
 * The platform part of the module-mock helper (`helpers/moduleMock.ts`; the
 * rest: `unit/testHelpers/moduleMock.test.ts`): the real `mock.module` on the
 * line running it (the runner passes `--experimental-test-module-mocks`) —
 * Node 22 and 24 take the replacement differently, and Node 22 on Windows
 * reads a bare path as a URL (the helper's header).
 */
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { mockModuleExports } from '../../../helpers/moduleMock';

const ADT_CLIENTS = require.resolve('@mcp-abap-adt/adt-clients');

describe('on the running line', () => {
  it('replaces the named export, keeps the others real, restores the real module', () => {
    const real: typeof import('@mcp-abap-adt/adt-clients') =
      require(ADT_CLIENTS);
    const replacement = async () => undefined;
    const context = mockModuleExports(ADT_CLIENTS, {
      getSystemInformation: replacement,
    });
    try {
      const replaced: typeof import('@mcp-abap-adt/adt-clients') =
        require(ADT_CLIENTS);
      assert.equal(replaced.getSystemInformation, replacement);
      assert.equal(replaced.AdtRuntimeClient, real.AdtRuntimeClient);
    } finally {
      context.restore();
    }
    const after: typeof import('@mcp-abap-adt/adt-clients') =
      require(ADT_CLIENTS);
    assert.equal(after.getSystemInformation, real.getSystemInformation);
  });

  it('a workspace package required after the mock still loads through the name table', () => {
    // Not required before in this file: its first load comes after the mock,
    // through node:test's own loader (the helper's header).
    const name = '@mcp-abap-adt/background-runs-memory';
    const context = mockModuleExports(ADT_CLIENTS, {
      getSystemInformation: async () => undefined,
    });
    try {
      const loaded: unknown = require(name);
      assert.equal(typeof loaded, 'object');
      assert.ok(
        Object.keys(require.cache).some((file) =>
          file.includes(
            `${path.sep}background-runs-memory${path.sep}src${path.sep}`,
          ),
        ),
      );
    } finally {
      context.restore();
    }
  });

  it('refuses an empty replacement', () => {
    assert.throws(
      () => mockModuleExports(ADT_CLIENTS, {}),
      /nothing to replace/,
    );
  });
});

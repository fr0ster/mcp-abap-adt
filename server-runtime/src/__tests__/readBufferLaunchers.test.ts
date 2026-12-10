/**
 * The stdio launcher's read buffer, as its reader reads it: a bound beside
 * the buffer off is refused at the read of the configuration. What the
 * three launchers hand their host is the platform part:
 * `server-runtime/src/__tests__/platform/readBufferLaunchers.test.ts`.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readCoreConfig } from '../stdio/config/coreParameters';

describe('stdio: the launcher’s read buffer', () => {
  it('a bound beside the buffer off is refused at the read of the configuration', () => {
    assert.throws(
      () =>
        readCoreConfig(['--read-buffer=false', '--read-buffer-mb=5'], {}, null),
      /--read-buffer-mb is given while --read-buffer turns the read buffer off/,
    );
  });
});

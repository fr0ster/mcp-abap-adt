/**
 * Port 0 on the Streamable HTTP server: the system chooses a free port, and
 * the server announces the port it is bound to — on its listening line and
 * through `listeningPort()` — so a caller (a test above all) binds no port it
 * chose before the server did. `--port=0` is accepted.
 *
 * The listening itself — a port the system chose, announced and accepting —
 * is the platform part: `server-runtime/src/__tests__/platform/http/ephemeralPort.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readHttpConfig } from '../config/httpParameters';

describe('Streamable HTTP on port 0: the system chooses, the server announces it', () => {
  it('--port=0 is read as 0', () => {
    assert.equal(
      readHttpConfig(['--system-type=onprem', '--port=0'], {}, null).port,
      0,
    );
  });
});

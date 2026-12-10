/**
 * Port 0 on the SSE server: the system chooses a free port, and the server
 * announces the port it is bound to — on its listening line and through
 * `listeningPort()`. `--sse-port=0` is accepted.
 *
 * The listening itself — a port the system chose, announced and accepting —
 * is the platform part: `server-runtime/src/__tests__/platform/sse/ephemeralPort.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readSseConfig } from '../config/sseParameters';

describe('SSE on port 0: the system chooses, the server announces it', () => {
  it('--sse-port=0 is read as 0', () => {
    assert.equal(
      readSseConfig(['--system-type=onprem', '--sse-port=0'], {}, null).port,
      0,
    );
  });
});

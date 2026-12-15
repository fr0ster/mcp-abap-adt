/**
 * The readers of a 2026-07-28 request's `_meta` (spec §1, §4): the protocol
 * version it claims, and whether its client capabilities name the tasks
 * extension. A `_meta` is a raw JSON-RPC value: anything that is not the
 * expected shape, a throwing getter and a hostile Proxy included, reads as
 * absent.
 *
 * Runs in the unit suite: plain values, nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CLIENT_CAPABILITIES_META,
  claimedVersion,
  MODERN_PROTOCOL_VERSION,
  namesTasksExtension,
  PROTOCOL_VERSION_META,
  SERVER_INFO_META,
  TASKS_EXTENSION,
} from '../../../lib/protocol/modern';

/** An object every read of which throws. */
const throwing = new Proxy(
  {},
  {
    get() {
      throw new Error('read');
    },
  },
);

describe('the wire constants', () => {
  it('are the 2026-07-28 values', () => {
    assert.equal(MODERN_PROTOCOL_VERSION, '2026-07-28');
    assert.equal(
      PROTOCOL_VERSION_META,
      'io.modelcontextprotocol/protocolVersion',
    );
    assert.equal(
      CLIENT_CAPABILITIES_META,
      'io.modelcontextprotocol/clientCapabilities',
    );
    assert.equal(SERVER_INFO_META, 'io.modelcontextprotocol/serverInfo');
    assert.equal(TASKS_EXTENSION, 'io.modelcontextprotocol/tasks');
  });
});

describe('claimedVersion', () => {
  it('reads the version a request claims', () => {
    assert.equal(
      claimedVersion({ _meta: { [PROTOCOL_VERSION_META]: '2026-07-28' } }),
      '2026-07-28',
    );
  });

  it('is undefined without params', () => {
    assert.equal(claimedVersion(undefined), undefined);
  });

  it('is undefined for a _meta that is not an object', () => {
    assert.equal(claimedVersion({ _meta: 'x' }), undefined);
  });

  it('is undefined for a version that is a number', () => {
    assert.equal(
      claimedVersion({ _meta: { [PROTOCOL_VERSION_META]: 20260728 } }),
      undefined,
    );
  });

  it('is undefined for a _meta whose getter throws', () => {
    const params = {
      get _meta(): unknown {
        throw new Error('read');
      },
    };
    assert.equal(claimedVersion(params), undefined);
  });
});

describe('namesTasksExtension', () => {
  it('is true where the client capabilities name the extension', () => {
    assert.equal(
      namesTasksExtension({
        [CLIENT_CAPABILITIES_META]: { extensions: { [TASKS_EXTENSION]: {} } },
      }),
      true,
    );
  });

  it('is false for empty capabilities', () => {
    assert.equal(
      namesTasksExtension({ [CLIENT_CAPABILITIES_META]: {} }),
      false,
    );
  });

  it('is false for extensions that are an array', () => {
    assert.equal(
      namesTasksExtension({ [CLIENT_CAPABILITIES_META]: { extensions: [] } }),
      false,
    );
  });

  it('is false for a Proxy whose get throws', () => {
    assert.equal(namesTasksExtension(throwing), false);
    assert.equal(
      namesTasksExtension({ [CLIENT_CAPABILITIES_META]: throwing }),
      false,
    );
    assert.equal(
      namesTasksExtension({
        [CLIENT_CAPABILITIES_META]: { extensions: throwing },
      }),
      false,
    );
  });
});

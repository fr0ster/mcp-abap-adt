/**
 * The readers of a 2026-07-28 request's `_meta` (spec §1): the protocol
 * version it claims. A `_meta` is a raw JSON-RPC value: anything that is
 * not the expected shape, a throwing getter included, reads as absent.
 *
 * Runs in the unit suite: plain values, nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CLIENT_CAPABILITIES_META,
  claimedVersion,
  MODERN_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META,
  SERVER_INFO_META,
} from '../../../lib/protocol/modern';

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

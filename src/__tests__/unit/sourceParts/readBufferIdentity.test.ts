/**
 * The identity a call's kept answers belong to (spec §4.4,
 * `readBufferIdentityOf`): a request's `x-sap-*` headers by their digest —
 * another system, client or user is another identity, and no header value
 * is in it; a destination by its name; an injected connection by itself;
 * anything else none (the call reads whole).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ConnectionSource } from '../../../embeddable/ConnectionContext';
import { headerContext } from '../../../lib/httpTransport/headerSource';
import { readBufferIdentityOf } from '../../../lib/sourceParts/readBufferIdentity';
import { recordingConnection } from '../../helpers/recordingConnection';

const BASIC = {
  'x-sap-url': 'https://system-a.invalid',
  'x-sap-client': '100',
  'x-sap-login': 'USER_A',
  'x-sap-password': 'secret-password-a',
};
const JWT = {
  'x-sap-url': 'https://system-a.invalid',
  'x-sap-jwt-token': 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyIn0.signature',
};

const of = (headers: Record<string, string>) =>
  readBufferIdentityOf(headerContext(headers));

const source: ConnectionSource = {
  resolve: async () => {
    throw new Error('not resolved here');
  },
};

describe('the identity of a call', () => {
  it('the same headers: the same identity', () => {
    assert.equal(of(BASIC), of({ ...BASIC }));
    assert.equal(of(JWT), of({ ...JWT }));
  });

  it('another user, system, client or token: another identity', () => {
    const base = of(BASIC);
    for (const other of [
      { ...BASIC, 'x-sap-login': 'USER_B' },
      { ...BASIC, 'x-sap-url': 'https://system-b.invalid' },
      { ...BASIC, 'x-sap-client': '200' },
      JWT,
    ])
      assert.notEqual(of(other), base);
    assert.notEqual(
      of({
        ...JWT,
        'x-sap-jwt-token': 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ2In0.x',
      }),
      of(JWT),
    );
  });

  it('no header value is in the identity', () => {
    for (const headers of [BASIC, JWT]) {
      const identity = of(headers);
      assert.equal(typeof identity, 'string');
      for (const value of Object.values(headers))
        assert.ok(!String(identity).includes(value), value);
    }
  });

  it('a destination: its name; an injected connection: the connection', () => {
    assert.equal(
      readBufferIdentityOf({ kind: 'built', source, destination: 'DEV' }),
      'destination:DEV',
    );
    const connection = recordingConnection();
    assert.equal(
      readBufferIdentityOf({ kind: 'injected', connection }),
      connection,
    );
  });

  it('no context, or a built source naming neither: none', () => {
    assert.equal(readBufferIdentityOf(null), undefined);
    assert.equal(readBufferIdentityOf({ kind: 'built', source }), undefined);
  });
});

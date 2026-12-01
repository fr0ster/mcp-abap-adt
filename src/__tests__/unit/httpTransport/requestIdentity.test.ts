/**
 * Who a request calls as, for routing it to a kept instance
 * (`requestIdentityOf`): its system through the platform URL parser —
 * scheme and host case, a default port and trailing slashes make no other
 * system —, its client trimmed (absent is `''`, another than `'100'`), and
 * a basic logon's login upper-cased; a JWT logon is its system and client
 * alone. No header value but the URL, client and login is in it.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  requestIdentityOf,
  requestSystemOf,
} from '../../../lib/httpTransport/headerSource';

const BASIC = {
  'x-sap-url': 'https://host.invalid',
  'x-sap-client': '100',
  'x-sap-login': 'USER_A',
  'x-sap-password': 'secret-a',
};
const JWT = {
  'x-sap-url': 'https://host.invalid',
  'x-sap-client': '100',
  'x-sap-jwt-token': 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJhIn0.sig',
};

describe('the system a request names', () => {
  it('scheme and host case, a default port and trailing slashes name the same system', () => {
    const plain = requestSystemOf('https://host.invalid', undefined);
    for (const url of [
      'https://HOST.invalid:443/',
      'HTTPS://Host.Invalid',
      ' https://host.invalid// ',
    ])
      assert.deepStrictEqual(requestSystemOf(url, undefined), plain, url);
    assert.deepStrictEqual(
      requestSystemOf('http://host.invalid:80', undefined),
      requestSystemOf('http://host.invalid', undefined),
    );
  });

  it('another port, scheme or path is another system', () => {
    const plain = requestSystemOf('https://host.invalid', undefined).system;
    for (const url of [
      'https://host.invalid:8443',
      'http://host.invalid',
      'https://host.invalid/other',
    ])
      assert.notEqual(requestSystemOf(url, undefined).system, plain, url);
  });

  it("the client trimmed; absent is '' and another than '100'", () => {
    assert.equal(requestSystemOf('https://h.invalid', ' 100 ').client, '100');
    assert.equal(requestSystemOf('https://h.invalid', undefined).client, '');
  });
});

describe('who a request calls as', () => {
  it('the same headers, or the same login renewed or in another case: the same identity', () => {
    const a = requestIdentityOf(BASIC);
    assert.equal(requestIdentityOf({ ...BASIC }), a);
    assert.equal(
      requestIdentityOf({ ...BASIC, 'x-sap-password': 'renewed' }),
      a,
    );
    assert.equal(requestIdentityOf({ ...BASIC, 'x-sap-login': 'user_a' }), a);
    assert.equal(
      requestIdentityOf({ ...BASIC, 'x-sap-url': 'https://HOST.invalid:443/' }),
      a,
    );
  });

  it('another login, URL or client: another identity', () => {
    const a = requestIdentityOf(BASIC);
    for (const other of [
      { ...BASIC, 'x-sap-login': 'USER_B' },
      { ...BASIC, 'x-sap-url': 'https://other.invalid' },
      { ...BASIC, 'x-sap-client': '200' },
    ])
      assert.notEqual(requestIdentityOf(other), a);
    const { 'x-sap-client': _client, ...withoutClient } = BASIC;
    assert.notEqual(requestIdentityOf(withoutClient), a);
    assert.equal(
      requestIdentityOf(withoutClient),
      requestIdentityOf({ ...withoutClient }),
    );
  });

  it('a JWT logon: its system and client alone; another token is the same identity', () => {
    const j = requestIdentityOf(JWT);
    assert.equal(
      requestIdentityOf({ ...JWT, 'x-sap-jwt-token': 'eyJ.other.sig' }),
      j,
    );
    assert.notEqual(j, requestIdentityOf(BASIC));
    assert.notEqual(requestIdentityOf({ ...JWT, 'x-sap-client': '200' }), j);
  });

  it('no secret is in it', () => {
    for (const secret of [BASIC['x-sap-password'], JWT['x-sap-jwt-token']]) {
      assert.ok(!requestIdentityOf(BASIC).includes(secret));
      assert.ok(!requestIdentityOf(JWT).includes(secret));
    }
  });
});

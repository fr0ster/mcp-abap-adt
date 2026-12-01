/**
 * Who a request calls as, for routing it to a kept instance
 * (`requestIdentityOf`): its system through the platform URL parser —
 * scheme and host case, a default port and trailing slashes make no other
 * system —, its client trimmed (absent is `''`, another than `'100'`), and
 * a basic logon's login upper-cased; a JWT logon its token's `iss`, `sub`
 * and tenant (`zid`, else `tid`), read unverified. Answered as a hex
 * digest: nothing of a header is readable in it.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  requestIdentityOf,
  requestSystemOf,
} from '../../../lib/httpTransport/headerSource';
import { jwtOf } from '../../helpers/jwtOf';

const BASIC = {
  'x-sap-url': 'https://host.invalid',
  'x-sap-client': '100',
  'x-sap-login': 'USER_A',
  'x-sap-password': 'secret-a',
};
const USER_CLAIMS = {
  iss: 'https://tenant.authentication.invalid/oauth/token',
  sub: 'user-a-subject',
  zid: 'zone-a',
  exp: 1_900_000_000,
};
const JWT = {
  'x-sap-url': 'https://host.invalid',
  'x-sap-client': '100',
  'x-sap-jwt-token': jwtOf(USER_CLAIMS),
};
const withToken = (token: string) => ({ ...JWT, 'x-sap-jwt-token': token });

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

  it("the query is the system's, as the parser writes it; a fragment is not", () => {
    const plain = requestSystemOf('https://h.invalid', undefined).system;
    const query = requestSystemOf(
      'https://h.invalid?sap-client=200',
      undefined,
    ).system;
    assert.notEqual(query, plain);
    assert.equal(
      requestSystemOf('https://H.invalid:443/?sap-client=200', undefined)
        .system,
      query,
    );
    assert.equal(
      requestSystemOf('https://h.invalid#part', undefined).system,
      plain,
    );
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

  it('a JWT logon: a renewed token of the same user is the same identity', () => {
    const j = requestIdentityOf(JWT);
    assert.equal(typeof j, 'string');
    assert.equal(
      requestIdentityOf(
        withToken(jwtOf({ ...USER_CLAIMS, exp: 1_900_003_600 }, 'renewed')),
      ),
      j,
    );
    assert.notEqual(requestIdentityOf({ ...JWT, 'x-sap-client': '200' }), j);
  });

  it('a JWT of another subject, issuer or tenant: another identity', () => {
    const j = requestIdentityOf(JWT);
    for (const claims of [
      { ...USER_CLAIMS, sub: 'user-b-subject' },
      { ...USER_CLAIMS, iss: 'https://other.authentication.invalid' },
      { ...USER_CLAIMS, zid: 'zone-b' },
    ])
      assert.notEqual(requestIdentityOf(withToken(jwtOf(claims))), j);
    const { zid: _zid, ...noZone } = USER_CLAIMS;
    const tid = (value: string) =>
      requestIdentityOf(withToken(jwtOf({ ...noZone, tid: value })));
    assert.notEqual(tid('t1'), tid('t2'));
    assert.equal(tid('t1'), tid('t1'));
    // zid first: a tid beside it changes nothing.
    assert.equal(
      requestIdentityOf(withToken(jwtOf({ ...USER_CLAIMS, tid: 'other' }))),
      j,
    );
  });

  it('a token that names no user, or is not strictly a JWT: no identity, nothing thrown', () => {
    const { sub: _sub, ...noSub } = USER_CLAIMS;
    const { zid: _zid, ...noZid } = USER_CLAIMS;
    const base64 = (claims: object) =>
      Buffer.from(JSON.stringify(claims)).toString('base64url');
    const withPayload = (payload: string) =>
      `eyJhbGciOiJub25lIn0.${payload}.sig`;
    // 'eyJzdWIiOiJhIn0' is {"sub":"a"}; its last character carries spare
    // bits: changed from '0' to '1' it decodes the same and re-encodes
    // to another text.
    const canonical = base64({ sub: 'a' });
    const nonCanonical = `${canonical.slice(0, -1)}1`;
    assert.equal(
      Buffer.from(nonCanonical, 'base64url').toString('utf8'),
      Buffer.from(canonical, 'base64url').toString('utf8'),
    );
    for (const token of [
      'not-a-jwt',
      'two.parts',
      'a.b.c.d',
      'header..signature',
      `${jwtOf(USER_CLAIMS).split('.')[0]}.not-json!.sig`,
      jwtOf(noSub),
      jwtOf({ ...USER_CLAIMS, sub: 42 }),
      jwtOf({ ...USER_CLAIMS, sub: '' }),
      jwtOf({ ...USER_CLAIMS, sub: null }),
      jwtOf({ ...USER_CLAIMS, iss: 7 }),
      jwtOf({ ...USER_CLAIMS, zid: { id: 'z' } }),
      jwtOf({ ...noZid, tid: ['t'] }),
      `x.${Buffer.from('"just a string"').toString('base64url')}.y`,
      withPayload(`${base64(USER_CLAIMS)}=`),
      withPayload(`+${base64(USER_CLAIMS).slice(1)}`),
      withPayload(`/${base64(USER_CLAIMS).slice(1)}`),
      // Base64url that does not re-encode to itself (spare low bits set).
      withPayload(nonCanonical),
      // Bytes that are not UTF-8, inside an otherwise valid payload.
      withPayload(
        Buffer.concat([
          Buffer.from('{"sub":"a'),
          Buffer.from([0xff]),
          Buffer.from('"}'),
        ]).toString('base64url'),
      ),
      // Deep nesting within the bound: an array, so no `sub` and no identity,
      // and nothing throws out. (A depth that would overflow the stack is
      // larger than the bound and is refused before the parse.)
      withPayload(
        Buffer.from('['.repeat(3000) + ']'.repeat(3000)).toString('base64url'),
      ),
      // Over the payload bound.
      withPayload(
        Buffer.from(
          JSON.stringify({ ...USER_CLAIMS, pad: 'x'.repeat(20_000) }),
        ).toString('base64url'),
      ),
      'a.b.',
      '.b.c',
    ])
      assert.doesNotThrow(() => {
        assert.equal(requestIdentityOf(withToken(token)), undefined, token);
      }, token);
  });

  it('basic and JWT never meet, even for the same user name', () => {
    const basic = requestIdentityOf(BASIC);
    assert.equal(typeof basic, 'string');
    for (const claims of [
      { sub: 'USER_A' },
      { ...USER_CLAIMS, sub: 'USER_A' },
    ]) {
      const jwt = requestIdentityOf(withToken(jwtOf(claims)));
      assert.equal(typeof jwt, 'string');
      assert.notEqual(jwt, basic);
    }
  });

  it('each identity is the SHA-256 hex of its canonical form', () => {
    const sha = (canonical: unknown[]) =>
      createHash('sha256')
        .update(JSON.stringify(canonical), 'utf8')
        .digest('hex');
    assert.equal(
      requestIdentityOf(BASIC),
      sha(['https://host.invalid', '100', 'USER_A']),
    );
    assert.equal(
      requestIdentityOf(JWT),
      sha([
        'https://host.invalid',
        '100',
        null,
        'https://tenant.authentication.invalid/oauth/token',
        'user-a-subject',
        'zone-a',
      ]),
    );
    assert.equal(
      requestIdentityOf(withToken(jwtOf({ sub: 'only-sub' }))),
      sha(['https://host.invalid', '100', null, '', 'only-sub', '']),
    );
  });

  it('a JWT identity is a 64-character hex digest: no claim is readable in it', () => {
    const identity = String(requestIdentityOf(JWT));
    assert.match(identity, /^[0-9a-f]{64}$/);
    for (const plain of ['user-a-subject', 'zone-a', 'authentication'])
      assert.ok(!identity.includes(plain), plain);
  });

  it('no secret is in it: no password, token, URL user or URL password', () => {
    const withUser = {
      ...BASIC,
      'x-sap-url': 'https://url-user:url-pass@host.invalid',
    };
    for (const headers of [BASIC, JWT, withUser]) {
      const identity = requestIdentityOf(headers);
      assert.equal(typeof identity, 'string');
      for (const secret of [
        BASIC['x-sap-password'],
        JWT['x-sap-jwt-token'],
        'url-user',
        'url-pass',
      ])
        assert.ok(!String(identity).includes(secret), secret);
    }
    assert.equal(requestIdentityOf(withUser), requestIdentityOf(BASIC));
  });

  it('it is a 64-character hex digest: neither the login, the query nor the host is readable in it', () => {
    const headers = {
      ...BASIC,
      'x-sap-url': 'https://host.invalid/sap?token=query-secret',
    };
    const identity = requestIdentityOf(headers);
    assert.equal(typeof identity, 'string');
    assert.match(String(identity), /^[0-9a-f]{64}$/);
    for (const plain of ['user_a', 'query-secret', 'token', 'host.invalid'])
      assert.ok(!String(identity).toLowerCase().includes(plain), plain);
  });

  it('two different query values: two identities; the same query: one', () => {
    const withQuery = (query: string) =>
      requestIdentityOf({
        ...BASIC,
        'x-sap-url': `https://host.invalid?${query}`,
      });
    assert.notEqual(withQuery('sap-client=100'), withQuery('sap-client=200'));
    assert.notEqual(withQuery('sap-client=100'), requestIdentityOf(BASIC));
    assert.equal(withQuery('sap-client=100'), withQuery('sap-client=100'));
  });

  it('a URL the parser refuses: no identity', () => {
    assert.equal(
      requestIdentityOf({ ...BASIC, 'x-sap-url': 'not a url' }),
      undefined,
    );
  });
});

/**
 * `requestCaller`: who a Streamable HTTP request is, as its `x-sap-*`
 * headers state it — the target system and the SAP user, the pair a long
 * session's handle is checked with. A key, never a secret: no password and
 * no token is in it.
 *
 * Runs in the unit suite: plain values, nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { requestCaller } from '../../../lib/httpTransport/headerSource';

const basic = (login: string, password: string, extra = {}) => ({
  'x-sap-url': 'https://sap.example:44300',
  'x-sap-client': '100',
  'x-sap-login': login,
  'x-sap-password': password,
  ...extra,
});

const part = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload: object) =>
  `${part({ alg: 'none' })}.${part(payload)}.sig`;
const token = (value: string, extra = {}) => ({
  'x-sap-url': 'https://sap.example:44300',
  'x-sap-client': '100',
  'x-sap-jwt-token': value,
  ...extra,
});

describe('requestCaller', () => {
  it('one user on one system is one caller, whatever the password, the case of the login or a trailing slash', () => {
    const one = requestCaller(basic('user_a', 'pass-1'));
    assert.equal(requestCaller(basic('USER_A', 'pass-2')), one);
    assert.equal(
      requestCaller(
        basic('User_A', 'pass-3', {
          'x-sap-url': 'https://sap.example:44300/',
        }),
      ),
      one,
    );
  });

  it('another user, another client or another system is another caller', () => {
    const one = requestCaller(basic('USER_A', 'p'));
    assert.notEqual(requestCaller(basic('USER_B', 'p')), one);
    assert.notEqual(
      requestCaller(basic('USER_A', 'p', { 'x-sap-client': '200' })),
      one,
    );
    assert.notEqual(
      requestCaller(basic('USER_A', 'p', { 'x-sap-url': 'https://other:443' })),
      one,
    );
  });

  it("a JWT is the user it names (user_name, else sub), the same caller as that user's basic login", () => {
    const one = requestCaller(basic('USER_A', 'p'));
    assert.equal(requestCaller(token(jwt({ user_name: 'user_a' }))), one);
    assert.equal(requestCaller(token(jwt({ sub: 'USER_A' }))), one);
    assert.equal(
      requestCaller(token(jwt({ user_name: 'USER_A', sub: 'someone-else' }))),
      one,
    );
    assert.notEqual(requestCaller(token(jwt({ user_name: 'USER_B' }))), one);
  });

  it("a token that names no readable user is the system's anonymous caller", () => {
    const anonymous = requestCaller(token('opaque-token'));
    assert.equal(requestCaller(token('another.opaque.token')), anonymous);
    assert.equal(requestCaller(token(jwt({ aud: 'x' }))), anonymous);
    assert.notEqual(anonymous, requestCaller(basic('USER_A', 'p')));
  });

  it('no secret is in the key', () => {
    const secret = 'S3cret-Pa55';
    const tokenValue = jwt({ user_name: 'USER_A', secret });
    for (const key of [
      requestCaller(basic('USER_A', secret)),
      requestCaller(token(tokenValue)),
    ]) {
      assert.ok(key !== undefined);
      assert.ok(!key.includes(secret), key);
      assert.ok(!key.includes(tokenValue), key);
    }
  });

  it('no system or no credential: no caller', () => {
    assert.equal(requestCaller({}), undefined);
    assert.equal(
      requestCaller({ 'x-sap-url': 'https://sap.example:44300' }),
      undefined,
    );
    assert.equal(
      requestCaller({ 'x-sap-login': 'USER_A', 'x-sap-password': 'p' }),
      undefined,
    );
  });
});

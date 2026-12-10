/**
 * The three places a credential comes from: a caller's `SapConfig`
 * (`credentialFromSapConfig`), the request headers (`credentialFromHeaders`)
 * and a destination — the broker's `getProvider`, whose answer a source
 * hands on as it came (`credentialFromDestination`).
 *
 * Each answers a `SourcedCredential`, the one credential the connection
 * factory takes (`createAbapConnection`): only this module makes one, so a
 * provider that went through none of its producers does not compile there.
 * The type guarantees the producer, not the provenance:
 * `credentialFromDestination` takes any `IAuthProvider`, and nothing in the
 * type says which destination or request a credential belongs to — keeping
 * that right is the caller's. Each is its own
 * function, none inside the connector construction: the factory is handed
 * a credential and builds nothing from `settings`.
 */

import {
  BasicAuthProvider,
  CertificateAuthProvider,
  FileCertificateMaterialLoader,
  SamlAuthProvider,
  TokenAuthProvider,
} from '@mcp-abap-adt/auth-providers';
import type { SapConfig, SapHttpConfig } from '@mcp-abap-adt/connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import type { CurrentCredential } from './auth/currentCredential';

/** Only this module mints a sourced credential. */
const sourced: unique symbol = Symbol('sourced credential');

/**
 * A credential from one of the three sources, as the source answered it
 * (`provider`): the only credential the connection factory takes. Nominal —
 * only this module's sources make one.
 */
export class SourcedCredential {
  readonly #sourced = true;

  constructor(
    token: typeof sourced,
    readonly provider: IAuthProvider,
  ) {
    void token;
    void this.#sourced;
  }
}

/**
 * A destination's credential: the provider the broker's
 * `getProvider(destination, { signal })` answered, handed on as it came.
 * A `ConnectionSource` of a destination answers it as its `credential`.
 */
export function credentialFromDestination(
  provider: IAuthProvider,
): SourcedCredential {
  return new SourcedCredential(sourced, provider);
}

/**
 * The credential a held connection presents (`CurrentCredential`): it holds
 * only sourced credentials, the one in force put there by `take`.
 */
export function heldCredential(current: CurrentCredential): SourcedCredential {
  return new SourcedCredential(sourced, current);
}

/** A certificate credential asked for an RFC config. */
export const CERTIFICATE_OVER_RFC_WORDS =
  'A client certificate logs on over HTTP: the RFC wire does not take one — SAP_AUTH_TYPE, SAP_CONNECTION_TYPE';

/** Kerberos has no credential provider — see the upstream issue. */
function refuseKerberos(): never {
  throw new Error(
    'Kerberos authentication is not available: @mcp-abap-adt/connection 6.0 removed ' +
      'KerberosAbapConnection without a replacement (it was single-leg and untested ' +
      'against a live KDC — fr0ster/mcp-abap-adt-connection#35). Use basic, jwt, saml ' +
      'or certificate authentication.',
  );
}

/** A field the `SapConfig` must hold for its `authType`: a non-empty string. */
function required(
  config: SapConfig,
  authType: string,
  field: 'username' | 'password' | 'jwtToken' | 'sessionCookies',
): string {
  const value = config[field];
  if (value === undefined || value === '') {
    throw new Error(
      `The SapConfig for ${authType} authentication has no \`${field}\``,
    );
  }
  return value;
}

/**
 * The credential a caller's `SapConfig` describes: `basic`, `jwt`, `saml`,
 * `certificate`. Nothing is guessed: any other `authType` is refused
 * naming the field — `snc` is served through a destination of mcp-abap-adt
 * (stdio), `kerberos` has no provider — and so is a missing user, password,
 * token or cookies. A refusal names the field, never a value.
 */
export function credentialFromSapConfig(config: SapConfig): SourcedCredential {
  return new SourcedCredential(sourced, providerOf(config));
}

/** The provider a caller's `SapConfig` describes (`credentialFromSapConfig`). */
function providerOf(config: SapConfig): IAuthProvider {
  switch (config.authType) {
    case 'basic':
      return new BasicAuthProvider(
        required(config, 'basic', 'username'),
        required(config, 'basic', 'password'),
      );
    case 'jwt':
      // A token against an on-premise system is ordinary; the system kind is
      // stated separately.
      return TokenAuthProvider.fixed(required(config, 'jwt', 'jwtToken'));
    case 'saml':
      return new SamlAuthProvider(required(config, 'saml', 'sessionCookies'));
    case 'certificate':
      // The RFC wire takes no TLS material: refused before anything is sent.
      if (config.connectionType === 'rfc') {
        throw new Error(CERTIFICATE_OVER_RFC_WORDS);
      }
      return new CertificateAuthProvider(
        new FileCertificateMaterialLoader(),
        config,
      );
    case 'kerberos':
      return refuseKerberos();
    case 'snc':
      throw new Error(
        'The SapConfig `authType` snc is served through a destination of mcp-abap-adt (stdio)',
      );
    default:
      throw new Error(
        'The SapConfig `authType` must be basic, jwt, saml or certificate',
      );
  }
}

/**
 * The settings and the credential a direct request carries in its headers:
 * `x-sap-jwt-token`, or `x-sap-login` with `x-sap-password`. The settings hold
 * no secret; the credential holds it.
 */
export function credentialFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): { settings: SapHttpConfig; credential: SourcedCredential } {
  const getHeader = (name: string): string | undefined => {
    const value = headers[name] ?? headers[name.toUpperCase()];
    return Array.isArray(value) ? value[0] : value;
  };

  const url = getHeader('x-sap-url');
  const jwtToken = getHeader('x-sap-jwt-token');
  const username = getHeader('x-sap-login');
  const password = getHeader('x-sap-password');
  const client = getHeader('x-sap-client') || '';

  if (!url) {
    throw new Error('x-sap-url header is required for direct SAP connection');
  }
  if (jwtToken) {
    return {
      settings: { url, client, authType: 'jwt' },
      credential: new SourcedCredential(
        sourced,
        TokenAuthProvider.fixed(jwtToken),
      ),
    };
  }
  if (username && password) {
    return {
      settings: { url, client, authType: 'basic' },
      credential: new SourcedCredential(
        sourced,
        new BasicAuthProvider(username, password),
      ),
    };
  }
  throw new Error(
    'Either x-sap-jwt-token or x-sap-login+x-sap-password headers are required',
  );
}

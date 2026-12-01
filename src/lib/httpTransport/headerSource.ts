/**
 * The header connection source: what the Streamable
 * HTTP and the SSE transports take credentials from — only the `x-sap-*`
 * headers of a request (http: each request; sse: the `GET` that opens a
 * connection) — and how a request they refuse is answered. One
 * implementation for both transports, so neither imports the other.
 *
 * Nothing is stored, shared or cached here: each call builds its own
 * credential from the headers it is given.
 */

import { createHash } from 'node:crypto';
import type {
  ConnectionContext,
  ConnectionSource,
  ResolvedConnection,
} from '../../embeddable/ConnectionContext';
import { withoutTrailingSlashes } from '../adtHeaders/systemKey';
import { failureLogLine } from '../auth/answerFailure';
import { failureOf, readGuarded, readOwn } from '../auth/failures';
import {
  DESTINATIONS_ONLY_STDIO_WORDS,
  ServerRefusal,
  serverRefusalOf,
} from '../auth/serverRefusal';
import { credentialFromHeaders } from '../credentialSources';
import { type JsonValue, parseJson } from '../json';

export type RequestHeaders = Record<string, string | string[] | undefined>;

/** A header's first value; node lowercases names, an embedder's object may not. */
function header(headers: RequestHeaders, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toUpperCase()];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * `x-mcp-destination` is refused, never ignored: destinations are
 * served only by core's stdio binary. Any value, an empty one included.
 */
export function refuseDestinationHeader(headers: RequestHeaders): void {
  if (
    headers['x-mcp-destination'] !== undefined ||
    headers['X-MCP-DESTINATION'] !== undefined
  ) {
    throw new ServerRefusal(
      'destination_refused',
      DESTINATIONS_ONLY_STDIO_WORDS,
    );
  }
}

/** `x-sap-url` with `x-sap-jwt-token`, or with `x-sap-login` and `x-sap-password`. */
export function hasHeaderCredentials(headers: RequestHeaders): boolean {
  const url = header(headers, 'x-sap-url');
  const token = header(headers, 'x-sap-jwt-token');
  const login = header(headers, 'x-sap-login');
  const password = header(headers, 'x-sap-password');
  return Boolean(url && (token || (login && password)));
}

/**
 * The headers as a `ConnectionSource`: `credentialFromHeaders` once, here —
 * `TokenAuthProvider.fixed(token)` or `new BasicAuthProvider(user,
 * password)` — and the same answer to every `resolve`. A pooled HTTP
 * instance's held connection takes each request's credential
 * (`CurrentCredential`); a new instance builds its connection with it. A
 * basic connection logs on as `x-sap-login`: that is
 * its login, the responsible when none is stated.
 *
 * Refused with `destination_refused` when `x-mcp-destination` is present,
 * with `credentials_required` when the credentials are not there.
 */
export function headerSource(headers: RequestHeaders): ConnectionSource {
  refuseDestinationHeader(headers);
  if (!hasHeaderCredentials(headers)) {
    throw new ServerRefusal('credentials_required');
  }
  const { settings, credential } = credentialFromHeaders(headers);
  const login =
    settings.authType === 'basic' ? header(headers, 'x-sap-login') : undefined;
  const resolved: ResolvedConnection = {
    settings,
    credential,
    ...(login ? { systemContext: { login } } : {}),
  };
  return { resolve: async () => resolved };
}

/**
 * The instance's context from the headers: `headerSource`, and who the
 * request calls as (`requestIdentityOf`, when its user can be read). What the
 * request states beside its credential (`x-sap-master-system`,
 * `x-sap-responsible`, `x-sap-language`) is carried by the request scope
 * (`runWithRequestContext`) per dispatch; nothing reaches the
 * process-global system context (#110).
 */
export function headerContext(headers: RequestHeaders): ConnectionContext {
  // The system context headers enter the request scope
  // (`requestContextFromHeaders`), never the connection context.
  const source = headerSource(headers);
  const requestIdentity = requestIdentityOf(headers);
  return {
    kind: 'built',
    source,
    sessionDigest: sessionDigestOf(headers),
    ...(requestIdentity !== undefined && { requestIdentity }),
  };
}

/**
 * The SAP system a request names, as one string: `x-sap-url` through the
 * platform URL parser — scheme and host lower-cased, a default port
 * dropped (the parser's serialisation) — its path without trailing
 * slashes and its query as the parser serialises it; a fragment and a
 * user or password are never in it. `x-sap-client` trimmed (absent:
 * `''`). A URL the parser refuses names no system (`undefined`). Kept
 * apart from `adtSystemKey`, which other keys (the header pairs, abapGit
 * availability, background runs) read as it is.
 */
export function requestSystemOf(
  url: string,
  client: string | undefined,
): { system: string | undefined; client: string } {
  const given = url.trim();
  const system = URL.canParse(given)
    ? systemOfParsed(new URL(given))
    : undefined;
  return { system, client: (client ?? '').trim() };
}

/** What a parsed URL names: scheme, host, path, query — no user, password or fragment. */
function systemOfParsed(parsed: URL): string {
  return `${parsed.protocol}//${parsed.host}${withoutTrailingSlashes(parsed.pathname)}${parsed.search}`;
}

/** The claims of a JWT that name its user: issuer, subject, tenant. */
interface TokenUser {
  readonly iss: string | undefined;
  readonly sub: string;
  readonly tenant: string | undefined;
}

/**
 * A claim of `payload`: `absent` when it is not there, its value when it is
 * a string, `invalid` when it is there and is anything else (a JWT claim
 * that names a user is a string; another value fails the read closed).
 */
function claimOf(
  payload: JsonValue,
  name: string,
): { readonly value: string | undefined } | 'invalid' {
  const value = readOwn(payload, name);
  if (value === undefined) return { value: undefined };
  return typeof value === 'string' ? { value } : 'invalid';
}

/**
 * The most characters a token's payload segment may have: the HTTP
 * header limit Node applies by default (`--max-http-header-size`, 16 KiB),
 * so with that default no payload the server accepts is cut; nothing larger
 * is parsed (a larger token, under a raised limit, gives no identity).
 */
const MAX_PAYLOAD_CHARS = 16 * 1024;

/** Whether `segment` is base64url alphabet only (A–Z a–z 0–9 - _), no padding. */
function isBase64UrlSegment(segment: string): boolean {
  for (let index = 0; index < segment.length; index += 1) {
    const code = segment.charCodeAt(index);
    const letterOrDigit =
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a) ||
      (code >= 0x30 && code <= 0x39);
    if (!letterOrDigit && code !== 0x2d && code !== 0x5f) return false;
  }
  return true;
}

/**
 * Who a JWT names, read from its payload without verifying the signature —
 * these claims bind a handle, they do not authenticate (SAP verifies the
 * token): `iss`, `sub`, and the tenant (`zid` for XSUAA, else `tid`).
 * Strict, and closed on every fault — none (`undefined`) for:
 * - not three non-empty parts;
 * - a payload segment over `MAX_PAYLOAD_CHARS`, with a character outside
 *   the base64url alphabet (padding `=`, `+`, `/` included), or that does
 *   not re-encode to itself;
 * - bytes that are not UTF-8 (a fatal decoder);
 * - a text that is not JSON, or whose parse throws (deep nesting included);
 * - no `sub`, or a `sub` that is not a non-empty string;
 * - an `iss`, `zid` or `tid` present and not a string.
 * An absent `iss` or tenant is `undefined`. Nothing is logged.
 */
function tokenUserOf(token: string): TokenUser | undefined {
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts.some((part) => part === '')) return undefined;
  const segment = parts[1];
  if (
    segment === undefined ||
    segment.length > MAX_PAYLOAD_CHARS ||
    !isBase64UrlSegment(segment)
  )
    return undefined;
  let payload: JsonValue | undefined;
  try {
    const bytes = Buffer.from(segment, 'base64url');
    if (bytes.toString('base64url') !== segment) return undefined;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // Read as JSON and checked (`parseJson`): no value typed `any`. A
    // throw from the parse or the check (a RangeError on deep nesting) is
    // caught here with the rest.
    payload = parseJson(text);
  } catch {
    return undefined;
  }
  if (payload === undefined) return undefined;
  const sub = claimOf(payload, 'sub');
  const iss = claimOf(payload, 'iss');
  const zid = claimOf(payload, 'zid');
  const tid = claimOf(payload, 'tid');
  if (sub === 'invalid' || sub.value === undefined || sub.value === '')
    return undefined;
  if (iss === 'invalid' || zid === 'invalid' || tid === 'invalid')
    return undefined;
  return {
    iss: iss.value,
    sub: sub.value,
    tenant: zid.value ?? tid.value,
  };
}

/**
 * Who a request's `x-sap-*` headers call as, for routing it to a kept
 * instance (spec §4.4; the owner's rule: a handle is not authorization):
 * its system and client (`requestSystemOf`) and its user — for a basic
 * logon the login, trimmed and upper-cased as SAP keeps user names; for a
 * JWT logon the token's `iss`, `sub` and tenant (`tokenUserOf`, read
 * unverified: they bind the handle, SAP authenticates), so a renewed token
 * of the same user is the same identity and another user's is not. The
 * two shapes never meet: `[system, client, login]` for basic,
 * `[system, client, null, iss, sub, tenant]` for a JWT. Answered as the
 * hex SHA-256 of that canonical form: nothing of the URL, its query, the
 * login or a claim is readable in it. A URL the parser refuses, or a token
 * that names no user, gives none (`undefined`): such a request reaches no
 * kept instance. Refused as `headerContext` refuses.
 */
export function requestIdentityOf(headers: RequestHeaders): string | undefined {
  refuseDestinationHeader(headers);
  if (!hasHeaderCredentials(headers)) {
    throw new ServerRefusal('credentials_required');
  }
  const { settings } = credentialFromHeaders(headers);
  const { system, client } = requestSystemOf(
    settings.url,
    header(headers, 'x-sap-client'),
  );
  if (system === undefined) return undefined;
  let canonical: string;
  if (settings.authType === 'basic') {
    const login = (header(headers, 'x-sap-login') ?? '').trim().toUpperCase();
    canonical = JSON.stringify([system, client, login]);
  } else {
    const user = tokenUserOf(header(headers, 'x-sap-jwt-token') ?? '');
    if (user === undefined) return undefined;
    canonical = JSON.stringify([
      system,
      client,
      null,
      user.iss ?? '',
      user.sub,
      user.tenant ?? '',
    ]);
  }
  // Hashed: the query may carry a token, the login and the claims name a
  // user; the pool compares identities by equality alone.
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** The headers whose values name the destination and its credential (`credentialFromHeaders`). */
const SESSION_HEADERS = [
  'x-sap-url',
  'x-sap-client',
  'x-sap-jwt-token',
  'x-sap-login',
  'x-sap-password',
] as const;

/**
 * SHA-256 of the request's destination and credential headers, each name
 * with its value, an absent one marked absent: the same headers give the
 * same digest, whatever context object carries it. The value never leaves
 * the hash.
 */
export function sessionDigestOf(headers: RequestHeaders): Buffer {
  const hash = createHash('sha256');
  for (const name of SESSION_HEADERS) {
    const value = header(headers, name);
    hash.update(
      JSON.stringify([name, value === undefined ? null : value]),
      'utf8',
    );
  }
  return hash.digest();
}

/** How a transport answers a request it could not serve. */
export interface RequestFailureAnswer {
  status: number;
  text: string;
  /** Whether the text is the failure's own vetted words. */
  known: boolean;
  /** What stderr gets of a read failure. */
  logLine?: string;
}

/**
 * A refused request is the client's (`400`, the refusal's fixed words); a
 * failure lib's reader knows is answered in the failure answer's words, with `logLine`
 * for stderr (`logFields`); anything else as `Internal Server Error`,
 * without its message.
 */
export function requestFailureAnswer(error: unknown): RequestFailureAnswer {
  const refusal = serverRefusalOf(error);
  if (
    refusal !== undefined &&
    (refusal.code === 'credentials_required' ||
      refusal.code === 'destination_refused')
  ) {
    return { status: 400, text: refusal.words, known: true };
  }
  const answer = readGuarded(failureOf, error);
  if (answer !== undefined) {
    const text = [answer.message, answer.hint, answer.server]
      .filter((line): line is string => line !== undefined)
      .join('\n');
    return {
      status: 500,
      text,
      known: true,
      logLine: failureLogLine('request', answer),
    };
  }
  return { status: 500, text: 'Internal Server Error', known: false };
}

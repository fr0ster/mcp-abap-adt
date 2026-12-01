/**
 * Whose kept answers a call reads: the SAP system and the SAP user the
 * call's connection runs as, from what the instance already holds of its
 * connection context — never a token or a password in the clear.
 */

import type { ConnectionContext } from '../../embeddable/ConnectionContext';
import type { ReadBufferIdentity } from './readBuffer';

/**
 * The identity of the calls made under `context`:
 *
 * - a context built from a request's `x-sap-*` headers (Streamable HTTP,
 *   SSE): the user it calls as (`requestIdentity`, `requestIdentityOf`: a
 *   hash of the system, client and user — the one that binds a state
 *   handle), so the same user's renewed token or password keeps the kept
 *   answers, and another system, client or user is another identity; no
 *   header value is in it. A request whose user cannot be read (a token
 *   naming no user, a URL the parser refuses) has none;
 * - a context built for a destination (stdio): the destination — its system
 *   and its user are fixed for the process;
 * - an injected connection (an embedder's): the connection itself, one per
 *   instance — whose system and user it runs as is the embedder's;
 * - anything else (no context, a built source naming neither): none, and
 *   the call reads whole.
 */
export function readBufferIdentityOf(
  context: ConnectionContext | null,
): ReadBufferIdentity | undefined {
  if (context === null) return undefined;
  if (context.kind === 'injected') return context.connection;
  if (context.requestIdentity !== undefined)
    return `identity:${context.requestIdentity}`;
  // Built from headers, its user not read: no identity, the call reads whole.
  if (context.sessionDigest !== undefined) return undefined;
  if (context.destination !== undefined)
    return `destination:${context.destination}`;
  return undefined;
}

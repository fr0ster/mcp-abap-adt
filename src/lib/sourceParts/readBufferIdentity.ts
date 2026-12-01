/**
 * Whose kept answers a call reads (spec §4.4): the SAP system and the SAP
 * user the call's connection runs as, from what the instance already holds
 * of its connection context — never a token or a password in the clear.
 */

import type { ConnectionContext } from '../../embeddable/ConnectionContext';
import type { ReadBufferIdentity } from './readBuffer';

/**
 * The identity of the calls made under `context`:
 *
 * - a context built from a request's `x-sap-*` headers (Streamable HTTP,
 *   SSE): its `sessionDigest` — SHA-256 of the URL, client, login,
 *   password and JWT headers (`sessionDigestOf`), so another system, client
 *   or user (another credential) is another identity; the value never
 *   leaves the hash;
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
  if (context.sessionDigest !== undefined)
    return `digest:${context.sessionDigest.toString('hex')}`;
  if (context.destination !== undefined)
    return `destination:${context.destination}`;
  return undefined;
}

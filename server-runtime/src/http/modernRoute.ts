/**
 * The 2026-07-28 Streamable HTTP binding (spec §1, §7.2): what a POST's
 * body says of its era, the binding's header rules for a modern request,
 * and the one-exchange transport a modern POST is served through.
 *
 * - **The era of a POST** (`postEraOf`): a body is modern when its method
 *   is `server/discover` or its `_meta` claims a protocol version (every
 *   2026-07-28 request does). A notification whose body claims none takes
 *   the era of its `MCP-Protocol-Version` header — agy's
 *   `notifications/roots/list_changed` carries the header and no claim, and
 *   the spec defines no header rule for one ("header requirements for
 *   notification POSTs are not defined by this revision"). A claim
 *   of another version than `2026-07-28` is answered in band, `-32022`,
 *   before any header is read. An array holding a modern element is
 *   refused `400` `-32600`. Anything else is legacy and served as before.
 * - **The binding** (`bindingFault`): a modern request carries
 *   `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method` equal to its method and,
 *   for the methods that name something, `Mcp-Name` equal to that name
 *   (`decodeMcpName`: plain, or the `=?base64?…?=` sentinel). A fault is
 *   `400` `-32020` in fixed words: no header or body value is echoed. A
 *   notification is exempt.
 * - **The exchange** (`ExchangeTransport`): one message in, its one answer
 *   out; no stream, no session.
 *
 * Header values and the body are data from outside the type system: read
 * by plain code here, never by a regular expression.
 */
import type { IncomingHttpHeaders } from 'node:http';
import {
  claimedVersion,
  MODERN_PROTOCOL_VERSION,
} from '@mcp-abap-adt/lib/embeddable';
import { type JsonValue, jsonAt } from '@mcp-abap-adt/lib/utils';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  ErrorCode,
  type JSONRPCError,
  type JSONRPCMessage,
  type MessageExtraInfo,
} from '@modelcontextprotocol/sdk/types.js';
import { unsupportedVersionError } from '../protocol/wire.js';

/** The request headers a route reads. */
export type RequestHeaders = IncomingHttpHeaders;

/** What a POST's body says of its era. */
export type PostEra =
  | { readonly era: 'legacy' }
  | {
      readonly era: 'modern';
      readonly method: string;
      readonly isRequest: boolean;
    }
  /** A request claiming a version this server does not speak: `-32022` in band. */
  | { readonly era: 'unsupported'; readonly requested: string }
  | {
      readonly era: 'refused';
      readonly status: 400;
      readonly error: JSONRPCError['error'];
    };

/** The JSON-RPC error of a binding header fault (SEP-2243 `HeaderMismatch`). */
export const HEADER_MISMATCH = -32020;

/** The words of a modern element in a JSON-RPC batch. */
export const MODERN_BATCH_WORDS =
  'batches are not served on the 2026-07-28 era';

/** The fixed words of each binding fault: no header or body value in them. */
export const BINDING_FAULT_WORDS = {
  version: 'the MCP-Protocol-Version header must name 2026-07-28',
  method: "the Mcp-Method header must name the body's method",
  nameMissing: 'the Mcp-Name header is missing',
  nameUndecodable: 'the Mcp-Name header is not a valid Base64 sentinel',
  nameDifferent: "the Mcp-Name header does not name the body's target",
} as const;

/** The body field `Mcp-Name` mirrors, per method (SEP-2243, SEP-2663). */
const NAME_SOURCE: ReadonlyMap<string, string> = new Map([
  ['tools/call', 'name'],
  ['prompts/get', 'name'],
  ['resources/read', 'uri'],
  ['tasks/get', 'taskId'],
  ['tasks/update', 'taskId'],
  ['tasks/cancel', 'taskId'],
]);

/** Whether one message of a body is of the modern era (claimed or discover). */
function claimsModern(message: JsonValue | undefined): boolean {
  return (
    jsonAt(message, 'method') === 'server/discover' ||
    claimedVersion(jsonAt(message, 'params')) !== undefined
  );
}

/**
 * The era of a POST: its body (`express.json()`'s parse, checked as JSON),
 * else, for a notification whose body claims nothing, its
 * `MCP-Protocol-Version` header.
 */
export function postEraOf(
  body: JsonValue | undefined,
  headers: RequestHeaders,
): PostEra {
  if (Array.isArray(body)) {
    return body.some(claimsModern)
      ? {
          era: 'refused',
          status: 400,
          error: {
            code: ErrorCode.InvalidRequest,
            message: MODERN_BATCH_WORDS,
          },
        }
      : { era: 'legacy' };
  }
  const method = jsonAt(body, 'method');
  if (typeof method !== 'string') return { era: 'legacy' };
  const isRequest = jsonAt(body, 'id') !== undefined;
  // A request is modern by its body alone (every 2026-07-28 request claims
  // its version); a notification without a claim, by its header.
  if (
    !claimsModern(body) &&
    (isRequest ||
      headerOf(headers, 'mcp-protocol-version') !== MODERN_PROTOCOL_VERSION)
  ) {
    return { era: 'legacy' };
  }
  const claimed = claimedVersion(jsonAt(body, 'params'));
  if (claimed !== undefined && claimed !== MODERN_PROTOCOL_VERSION) {
    // A notification has no answer in band: refused on the wire.
    return isRequest
      ? { era: 'unsupported', requested: claimed }
      : {
          era: 'refused',
          status: 400,
          error: unsupportedVersionError(claimed),
        };
  }
  return { era: 'modern', method, isRequest };
}

/** One header's value: a single string, else absent. */
function headerOf(headers: RequestHeaders, name: string): string | undefined {
  const value = headers[name];
  return typeof value === 'string' ? value : undefined;
}

function fault(message: string): JSONRPCError['error'] {
  return { code: HEADER_MISMATCH, message };
}

/**
 * The binding's fault of a modern request (its `method` and `params`), or
 * `undefined` when its headers agree with its body. Notifications are not
 * checked here: the route calls this for requests only.
 */
export function bindingFault(
  headers: RequestHeaders,
  method: string,
  params: JsonValue | undefined,
): JSONRPCError['error'] | undefined {
  if (headerOf(headers, 'mcp-protocol-version') !== MODERN_PROTOCOL_VERSION) {
    return fault(BINDING_FAULT_WORDS.version);
  }
  if (headerOf(headers, 'mcp-method') !== method) {
    return fault(BINDING_FAULT_WORDS.method);
  }
  const field = NAME_SOURCE.get(method);
  if (field === undefined) return undefined;
  const source = jsonAt(params, field);
  const bodyValue = typeof source === 'string' ? source : undefined;
  const header = headerOf(headers, 'mcp-name');
  if (header === undefined) {
    return bodyValue === undefined
      ? undefined
      : fault(BINDING_FAULT_WORDS.nameMissing);
  }
  const decoded = decodeMcpName(header);
  if (decoded === undefined) return fault(BINDING_FAULT_WORDS.nameUndecodable);
  if (bodyValue !== undefined && decoded !== bodyValue) {
    return fault(BINDING_FAULT_WORDS.nameDifferent);
  }
  return undefined;
}

const SENTINEL_PREFIX = '=?base64?';
const SENTINEL_SUFFIX = '?=';

/**
 * An `Mcp-Name` value as the client meant it: a plain value as it is; a
 * `=?base64?…?=` sentinel decoded — `undefined` when its payload is not
 * canonical Base64 of UTF-8.
 */
export function decodeMcpName(value: string): string | undefined {
  if (!value.startsWith(SENTINEL_PREFIX) || !value.endsWith(SENTINEL_SUFFIX)) {
    return value;
  }
  if (value.length < SENTINEL_PREFIX.length + SENTINEL_SUFFIX.length) {
    return undefined;
  }
  const payload = value.slice(
    SENTINEL_PREFIX.length,
    value.length - SENTINEL_SUFFIX.length,
  );
  const bytes = Buffer.from(payload, 'base64');
  // Canonical only: Node's decoder skips what is not Base64, so the bytes
  // must encode back to the very payload.
  if (bytes.toString('base64') !== payload) return undefined;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * One exchange as a `Transport`: `start()` delivers the message, `send()`
 * takes the one response to it, `close()` ends the exchange (and tells the
 * protocol, so its instance can be connected again). Anything else the
 * server sends has no stream to travel on and is dropped.
 */
export class ExchangeTransport implements Transport {
  readonly #message: JSONRPCMessage;
  readonly #answered: Promise<JSONRPCMessage | undefined>;
  #settle: (answer: JSONRPCMessage | undefined) => void = () => {};
  #started = false;
  #closed = false;
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: <T extends JSONRPCMessage>(
    message: T,
    extra?: MessageExtraInfo,
  ) => void;

  constructor(message: JSONRPCMessage) {
    this.#message = message;
    this.#answered = new Promise((resolve) => {
      this.#settle = resolve;
    });
  }

  /** The one response to the message (a request), or undefined for a notification once delivered. */
  answered(): Promise<JSONRPCMessage | undefined> {
    return this.#answered;
  }

  async start(): Promise<void> {
    if (this.#started) return;
    this.#started = true;
    const message = this.#message;
    this.onmessage?.(message);
    if (!('id' in message)) this.#settle(undefined);
  }

  async send(message: JSONRPCMessage): Promise<void> {
    const request = this.#message;
    if (!('id' in request) || 'method' in message) return;
    if (!('id' in message) || message.id !== request.id) return;
    this.#settle(message);
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    // An exchange closed before its answer ends with none.
    this.#settle(undefined);
    this.onclose?.();
  }
}

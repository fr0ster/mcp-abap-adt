/**
 * The 2026-07-28 shim (spec §1, §2): a `Transport` decorator between an
 * instance and its transport, on SDK 1.32. The SDK server stays the only
 * dispatcher of every request it serves; the shim decides the era, answers
 * what that era adds, and stamps the SDK's answers.
 *
 * - **The era.** `first-request` (stdio): unpinned until the first request
 *   that decides — `initialize` pins legacy; `server/discover`, or a
 *   request whose `_meta` claims `2026-07-28`, pins modern. A request that
 *   decides nothing (no claim) is passed as it is, nothing pinned.
 *   `modern` (an HTTP modern POST): modern from the start. The instance
 *   is told the era once, at the pin (`setRequestEra`).
 * - **Legacy, and unpinned:** every message passes as the same object,
 *   both ways — byte for byte what the SDK sends without the shim.
 * - **Modern:** a request claiming another version is answered `-32022`;
 *   `server/discover` is answered from `discovery()`;
 *   `subscriptions/listen` is answered `-32601`; every other request goes
 *   to the SDK, and its result is stamped (`resultType`, and the cache
 *   fields on the cacheable methods); an error answer passes as it is. A
 *   server notification is dropped: one may travel only on a listen
 *   stream. A client notification is passed on.
 *
 * `onclose` / `onerror` / `onmessage` are accessor pairs over stored
 * fields, as `SdkTransport`'s: the getter answers the handler stored, or a
 * stable no-op, never a reader of the current field (the protocol's
 * `connect` saves the getter's answer and sets a handler that calls it).
 * The inner transport's events are taken once, at construction.
 */
import {
  claimedVersion,
  MODERN_PROTOCOL_VERSION,
  type ProtocolEra,
  type ServerDiscovery,
} from '@mcp-abap-adt/lib/embeddable';
import type {
  Transport,
  TransportSendOptions,
} from '@modelcontextprotocol/sdk/shared/transport.js';
import type {
  JSONRPCError,
  JSONRPCMessage,
  JSONRPCRequest,
  MessageExtraInfo,
  RequestId,
  Result,
} from '@modelcontextprotocol/sdk/types.js';
import {
  discoverResult,
  methodNotFoundError,
  stampedResult,
  unsupportedVersionError,
} from './wire.js';

/** What the shim asks of the instance it serves. */
export interface ShimTarget {
  /** What `server/discover` states of the instance. */
  discovery(): ServerDiscovery;
  /** The era of the request the instance serves now. */
  setRequestEra(era: ProtocolEra): void;
}

export interface ModernEraShimOptions {
  /** 'first-request': stdio, pinned by the first request; 'modern': an HTTP modern POST. */
  readonly era: 'first-request' | 'modern';
  readonly target: ShimTarget;
}

type CloseHandler = () => void;
type ErrorHandler = (error: Error) => void;
type MessageHandler = <T extends JSONRPCMessage>(
  message: T,
  extra?: MessageExtraInfo,
) => void;

const NO_CLOSE: CloseHandler = () => {};
const NO_ERROR: ErrorHandler = () => {};
const NO_MESSAGE: MessageHandler = () => {};

/** The words of a failed send of the shim's own answer. */
const UNSENT_ANSWER_WORDS = 'the protocol shim could not send its answer';

export class ModernEraShim implements Transport {
  /** The transport the shim decorates: what it reads from and writes to. */
  readonly inner: Transport;
  readonly #target: ShimTarget;
  #era: ProtocolEra | undefined;
  /** The modern requests passed to the SDK, by id: the method each answer is stamped for. */
  readonly #modernRequests = new Map<RequestId, string>();
  #onclose: CloseHandler | undefined;
  #onerror: ErrorHandler | undefined;
  #onmessage: MessageHandler | undefined;

  constructor(inner: Transport, options: ModernEraShimOptions) {
    this.inner = inner;
    this.#target = options.target;
    if (options.era === 'modern') this.#pin('modern');
    inner.onclose = () => {
      this.#onclose?.();
    };
    inner.onerror = (error) => {
      this.#onerror?.(error);
    };
    inner.onmessage = (message, extra) => {
      this.#receive(message, extra);
    };
  }

  get onclose(): CloseHandler {
    return this.#onclose ?? NO_CLOSE;
  }

  set onclose(handler: CloseHandler) {
    this.#onclose = handler;
  }

  get onerror(): ErrorHandler {
    return this.#onerror ?? NO_ERROR;
  }

  set onerror(handler: ErrorHandler) {
    this.#onerror = handler;
  }

  get onmessage(): MessageHandler {
    return this.#onmessage ?? NO_MESSAGE;
  }

  set onmessage(handler: MessageHandler) {
    this.#onmessage = handler;
  }

  start(): Promise<void> {
    return this.inner.start();
  }

  close(): Promise<void> {
    return this.inner.close();
  }

  /**
   * The SDK's message out: on the modern era a notification is dropped and
   * the result of a recorded request stamped; anything else goes as the
   * same object.
   */
  send(message: JSONRPCMessage, options?: TransportSendOptions): Promise<void> {
    if (this.#era !== 'modern') return this.inner.send(message, options);
    if ('method' in message) {
      // A notification may travel only on a listen stream, which this
      // server does not serve; a request goes as it is.
      if (!('id' in message)) return Promise.resolve();
      return this.inner.send(message, options);
    }
    if (message.id === undefined) return this.inner.send(message, options);
    const method = this.#modernRequests.get(message.id);
    if (method === undefined) return this.inner.send(message, options);
    this.#modernRequests.delete(message.id);
    if (!('result' in message)) return this.inner.send(message, options);
    return this.inner.send(
      { ...message, result: stampedResult(method, message.result) },
      options,
    );
  }

  /** A message in: decided, answered here, or passed to the SDK. */
  #receive(message: JSONRPCMessage, extra?: MessageExtraInfo): void {
    // A notification or a response decides nothing: passed on.
    if (!('method' in message) || !('id' in message)) {
      this.#pass(message, extra);
      return;
    }
    if (this.#era === 'legacy') {
      this.#pass(message, extra);
      return;
    }
    if (this.#era === undefined && message.method === 'initialize') {
      this.#pin('legacy');
      this.#pass(message, extra);
      return;
    }
    const claimed = claimedVersion(message.params);
    if (claimed !== undefined && claimed !== MODERN_PROTOCOL_VERSION) {
      this.#answerError(message.id, unsupportedVersionError(claimed));
      return;
    }
    if (this.#era === undefined) {
      if (message.method !== 'server/discover' && claimed === undefined) {
        this.#pass(message, extra);
        return;
      }
      this.#pin('modern');
    }
    this.#modern(message, extra);
  }

  /** A request of the modern era. */
  #modern(request: JSONRPCRequest, extra?: MessageExtraInfo): void {
    if (request.method === 'server/discover') {
      this.#answer(request.id, discoverResult(this.#target.discovery(), false));
      return;
    }
    if (request.method === 'subscriptions/listen') {
      this.#answerError(request.id, methodNotFoundError(request.method));
      return;
    }
    this.#modernRequests.set(request.id, request.method);
    this.#pass(request, extra);
  }

  #pin(era: ProtocolEra): void {
    this.#era = era;
    this.#target.setRequestEra(era);
  }

  #pass(message: JSONRPCMessage, extra?: MessageExtraInfo): void {
    this.#onmessage?.(message, extra);
  }

  #answer(id: RequestId, result: Result): void {
    this.#write({ jsonrpc: '2.0', id, result });
  }

  #answerError(id: RequestId, error: JSONRPCError['error']): void {
    this.#write({ jsonrpc: '2.0', id, error });
  }

  /** The shim's own answer, straight to the inner transport. */
  #write(message: JSONRPCMessage): void {
    this.inner.send(message).catch(() => {
      this.#onerror?.(new Error(UNSENT_ANSWER_WORDS));
    });
  }
}

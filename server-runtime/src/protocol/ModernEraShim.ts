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
 *   stream. A client notification is passed on; a `notifications/cancelled`
 *   drops the record of the request it names, so an answer the SDK still
 *   sends for that id goes unstamped, as an unrecorded one.
 * - **Tasks (spec §3, §4, §7):** a modern `tools/call` of a task tool
 *   (`TASK_TOOLS`) whose `_meta` names the tasks extension is recorded as
 *   task-eligible; when its answer carries the instance's marker
 *   (`SCRIPT_TASK_MARKER`) it is answered as a task (`taskCreatedResult`),
 *   and `onTaskCreated` is told. The marker is stripped from every other
 *   answer, on every era: it never reaches a client. `tasks/get`,
 *   `tasks/cancel` and `tasks/update` are answered on the modern era from
 *   the instance's `scriptRunTasks()`; a task that is not available —
 *   unknown, another session's, no `taskId` — is `TASK_NOT_FOUND`, all
 *   alike. `server/discover` names the tasks extension only where the
 *   instance serves a task tool.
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
  namesTasksExtension,
  type ProtocolEra,
  type ScriptRunTasks,
  type ServerDiscovery,
  TASK_TOOLS,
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
  markerOf,
  methodNotFoundError,
  stampedResult,
  TASK_NOT_FOUND,
  TASK_UNREADABLE,
  taskCreatedResult,
  taskGetResult,
  unsupportedVersionError,
  withoutMarker,
} from './wire.js';

/** What the shim asks of the instance it serves. */
export interface ShimTarget {
  /** What `server/discover` states of the instance. */
  discovery(): ServerDiscovery;
  /** The era of the request the instance serves now. */
  setRequestEra(era: ProtocolEra): void;
  /** The tasks of the instance's script runs; `undefined`: none to ask. */
  scriptRunTasks(): ScriptRunTasks | undefined;
  /** Whether the instance serves a tool that may run as a task. */
  servesScriptTasks(): boolean;
}

export interface ModernEraShimOptions {
  /** 'first-request': stdio, pinned by the first request; 'modern': an HTTP modern POST. */
  readonly era: 'first-request' | 'modern';
  readonly target: ShimTarget;
  /** Told each task the shim answered a `tools/call` with, by its id. */
  readonly onTaskCreated?: ((taskId: string) => void) | undefined;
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

/** The task methods the shim answers on the modern era. */
const TASK_METHODS: ReadonlySet<string> = new Set([
  'tasks/get',
  'tasks/cancel',
  'tasks/update',
]);

/** The answer to `tasks/cancel` and `tasks/update`: an empty ack. */
const TASK_ACK = { resultType: 'complete' } as const;

/** `message` with its result's marker stripped (`withoutMarker`); the same object without one. */
function unmarked(message: JSONRPCMessage): JSONRPCMessage {
  if (!('result' in message)) return message;
  const result = withoutMarker(message.result);
  return result === message.result ? message : { ...message, result };
}

export class ModernEraShim implements Transport {
  /** The transport the shim decorates: what it reads from and writes to. */
  readonly inner: Transport;
  readonly #target: ShimTarget;
  #era: ProtocolEra | undefined;
  /** The modern requests passed to the SDK, by id: the method each answer is stamped for. */
  readonly #modernRequests = new Map<RequestId, string>();
  /** The recorded `tools/call` ids whose answer may be a task. */
  readonly #taskCalls = new Set<RequestId>();
  readonly #onTaskCreated: ((taskId: string) => void) | undefined;
  #onclose: CloseHandler | undefined;
  #onerror: ErrorHandler | undefined;
  #onmessage: MessageHandler | undefined;

  constructor(inner: Transport, options: ModernEraShimOptions) {
    this.inner = inner;
    this.#target = options.target;
    this.#onTaskCreated = options.onTaskCreated;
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
   * The SDK's message out: on the modern era a notification is dropped, the
   * result of a recorded request stamped, and a task-eligible call's marked
   * result answered as a task; the marker is stripped from every other
   * result; anything else goes as the same object.
   */
  send(message: JSONRPCMessage, options?: TransportSendOptions): Promise<void> {
    if (this.#era !== 'modern') {
      return this.inner.send(unmarked(message), options);
    }
    if ('method' in message) {
      // A notification may travel only on a listen stream, which this
      // server does not serve; a request goes as it is.
      if (!('id' in message)) return Promise.resolve();
      return this.inner.send(message, options);
    }
    if (message.id === undefined) {
      return this.inner.send(unmarked(message), options);
    }
    const method = this.#modernRequests.get(message.id);
    if (method === undefined) {
      return this.inner.send(unmarked(message), options);
    }
    this.#modernRequests.delete(message.id);
    const taskCall = this.#taskCalls.delete(message.id);
    if (!('result' in message)) return this.inner.send(message, options);
    const marker = taskCall ? markerOf(message.result) : undefined;
    if (marker !== undefined) {
      this.#onTaskCreated?.(marker.handle);
      return this.inner.send(
        { ...message, result: taskCreatedResult(marker) },
        options,
      );
    }
    return this.inner.send(
      {
        ...message,
        result: stampedResult(method, withoutMarker(message.result)),
      },
      options,
    );
  }

  /** A message in: decided, answered here, or passed to the SDK. */
  #receive(message: JSONRPCMessage, extra?: MessageExtraInfo): void {
    // A notification or a response decides nothing: passed on.
    if (!('method' in message) || !('id' in message)) {
      if ('method' in message && message.method === 'notifications/cancelled') {
        this.#forget(message.params?.requestId);
      }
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
      this.#answer(
        request.id,
        discoverResult(
          this.#target.discovery(),
          this.#target.servesScriptTasks(),
        ),
      );
      return;
    }
    if (request.method === 'subscriptions/listen') {
      this.#answerError(request.id, methodNotFoundError(request.method));
      return;
    }
    if (TASK_METHODS.has(request.method)) {
      void this.#task(request);
      return;
    }
    this.#modernRequests.set(request.id, request.method);
    if (request.method === 'tools/call' && taskEligible(request)) {
      this.#taskCalls.add(request.id);
    }
    this.#pass(request, extra);
  }

  /**
   * A `tasks/*` of the modern era, answered from the instance's tasks: a
   * task not available is `TASK_NOT_FOUND`; a store that failed,
   * `TASK_UNREADABLE`, in fixed words.
   */
  async #task(request: JSONRPCRequest): Promise<void> {
    const taskId = request.params?.taskId;
    const tasks = this.#target.scriptRunTasks();
    if (typeof taskId !== 'string' || tasks === undefined) {
      this.#answerError(request.id, TASK_NOT_FOUND);
      return;
    }
    let result: Result | undefined;
    try {
      if (request.method === 'tasks/cancel') {
        result =
          (await tasks.cancel(taskId)) === undefined ? undefined : TASK_ACK;
      } else {
        const view = await tasks.get(taskId);
        result =
          view === undefined
            ? undefined
            : request.method === 'tasks/get'
              ? taskGetResult(taskId, view)
              : TASK_ACK;
      }
    } catch {
      this.#answerError(request.id, TASK_UNREADABLE);
      return;
    }
    if (result === undefined) this.#answerError(request.id, TASK_NOT_FOUND);
    else this.#answer(request.id, result);
  }

  /** A cancelled request's record dropped: its id is answered no more as recorded. */
  #forget(requestId: unknown): void {
    if (typeof requestId !== 'string' && typeof requestId !== 'number') return;
    this.#modernRequests.delete(requestId);
    this.#taskCalls.delete(requestId);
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

/** Whether `request` (a `tools/call`) names a task tool and, in its `_meta`, the tasks extension. */
function taskEligible(request: JSONRPCRequest): boolean {
  const name = request.params?.name;
  return (
    typeof name === 'string' &&
    TASK_TOOLS.has(name) &&
    namesTasksExtension(request.params?._meta)
  );
}

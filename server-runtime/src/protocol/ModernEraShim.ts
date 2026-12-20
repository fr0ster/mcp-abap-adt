/**
 * The 2026-07-28 shim (spec §1, §2): a `Transport` decorator between an
 * instance and its transport, on SDK 1.32. The SDK server stays the only
 * dispatcher of every request it serves; the shim decides the era, answers
 * what that era adds, and stamps the SDK's answers.
 *
 * - **The era.** `first-request` (stdio): unpinned until the first request
 *   that decides — `initialize` pins legacy; `server/discover`, or a
 *   request whose `_meta` claims `2026-07-28`, pins modern. A request that
 *   decides nothing (no claim) is passed as it is, nothing pinned. An
 *   `initialize` after a modern pin is a client that fell back to an
 *   earlier era (its `server/discover` probe gave up): the connection is
 *   pinned again, legacy, so its notifications reach it (owner,
 *   2026-12-16) — the modern bookkeeping dropped, a held answer sent.
 *   `modern` (an HTTP modern POST): modern from the start, never re-pinned.
 *   The instance is told the era at each pin (`setRequestEra`).
 * - **Legacy, and unpinned:** every message passes as the same object,
 *   both ways — byte for byte what the SDK sends without the shim.
 * - **Modern:** a request claiming another version is answered `-32022`;
 *   `server/discover` is answered from `discovery()`;
 *   every other request goes to the SDK, and its result is stamped
 *   (`resultType`, and the cache fields on the cacheable methods); an
 *   error answer passes as it is. A client notification is passed on; a
 *   `notifications/cancelled` drops the record of the request it names, so
 *   an answer the SDK still sends for that id goes unstamped, as an
 *   unrecorded one.
 * - **The listen stream (`./listen.ts`):** `subscriptions/listen` is
 *   acknowledged with the part of its filter the server delivers and held
 *   open; a server list change goes, stamped, on each listen that asked
 *   for it, and any other server notification is dropped (one travels only
 *   on a listen). A cancel ends a listen; the close ends every one with its
 *   empty result.
 * - **The held switch (`UseProfile`):** once a tools list change went out
 *   on a listen, `UseProfile`'s answer is held until the client's
 *   `tools/list` has been answered or another request arrives, whichever
 *   comes first — no timer; a cancel drops it, the close sends it.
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
  type ListenFilter,
  MODERN_PROTOCOL_VERSION,
  namesTasksExtension,
  type ProtocolEra,
  requestedListenFilter,
  type ScriptRunTasks,
  type ServerDiscovery,
  TASK_TOOLS,
} from '@mcp-abap-adt/lib/embeddable';
import { USE_PROFILE } from '@mcp-abap-adt/lib/tool-set';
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
  acknowledgedNotification,
  deliversNothing,
  honoredFilter,
  INVALID_LISTEN_ERROR,
  LISTEN_GATED,
  listenClosedAnswer,
  stampedNotification,
} from './listen.js';
import {
  discoverResult,
  markerOf,
  stampedResult,
  TASK_METHODS,
  taskAnswer,
  taskCreatedResult,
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
  /** Whether the first request pins the era (stdio): only then may an `initialize` pin it again. */
  readonly #firstRequest: boolean;
  #era: ProtocolEra | undefined;
  /** The modern requests passed to the SDK, by id: the method each answer is stamped for. */
  readonly #modernRequests = new Map<RequestId, string>();
  /** The recorded `tools/call` ids whose answer may be a task. */
  readonly #taskCalls = new Set<RequestId>();
  readonly #onTaskCreated: ((taskId: string) => void) | undefined;
  /** The open listen subscriptions, by the listen request's id: what each receives. */
  readonly #listens = new Map<RequestId, ListenFilter>();
  /** The `UseProfile` calls in flight whose answer may be held, by id: none once another request arrived. */
  readonly #switchCalls = new Set<RequestId>();
  /** A tools list change went out on a listen and the client has not re-listed since. */
  #relistExpected = false;
  /**
   * `UseProfile` answers held until the client re-lists or sends any
   * other request, whichever comes first (no timer): released right after
   * the next `tools/list` answer, so the model's next request carries the
   * new tools, or before the other request is passed on. Held only after a
   * tools list change went out on a listen, so a client that never
   * subscribed is answered at once. By the call's id: a cancel drops it.
   */
  readonly #held = new Map<
    RequestId,
    {
      readonly message: JSONRPCMessage;
      readonly options: TransportSendOptions | undefined;
    }
  >();
  #onclose: CloseHandler | undefined;
  #onerror: ErrorHandler | undefined;
  #onmessage: MessageHandler | undefined;
  /**
   * The inner transport's session ID, as `SdkTransport` carries it: the SDK
   * reads a transport's `sessionId` into each handler's `extra`. Declared,
   * not initialised: absent when the inner has none. (`setProtocolVersion`
   * is not forwarded: only the SDK's client calls it.)
   */
  declare sessionId?: string;

  constructor(inner: Transport, options: ModernEraShimOptions) {
    this.inner = inner;
    this.#target = options.target;
    this.#onTaskCreated = options.onTaskCreated;
    this.#firstRequest = options.era === 'first-request';
    if (options.era === 'modern') this.#pin('modern');
    inner.onclose = () => {
      this.#onclose?.();
    };
    inner.onerror = (error) => {
      this.#onerror?.(error);
    };
    inner.onmessage = (message, extra) => {
      this.#copySessionId();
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

  /**
   * The close (the connection's end, the shutdown): every held answer
   * released, every open listen closed with its empty result, then the
   * inner transport closed. A write that fails changes nothing of the close.
   */
  async close(): Promise<void> {
    await this.#release().catch(() => undefined);
    const listens = [...this.#listens.keys()];
    this.#listens.clear();
    const serverInfo = this.#target.discovery().serverInfo;
    for (const id of listens) {
      await this.inner
        .send(listenClosedAnswer(id, serverInfo))
        .catch(() => undefined);
    }
    return this.inner.close();
  }

  /** The inner transport's session ID, copied before each message reaches the SDK (`#copySessionId`). */
  #copySessionId(): void {
    const sessionId = this.inner.sessionId;
    if (sessionId !== undefined) this.sessionId = sessionId;
    else delete this.sessionId;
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
      // A notification travels only on a listen stream: a list change,
      // stamped, on each subscription that asked for it; any other
      // dropped. A request goes as it is.
      if (!('id' in message)) return this.#onListens(message, options);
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
    const switchCall = this.#switchCalls.delete(message.id);
    if (!('result' in message)) return this.inner.send(message, options);
    if (switchCall && this.#relistExpected) {
      this.#held.set(message.id, {
        message: {
          ...message,
          result: stampedResult(method, withoutMarker(message.result)),
        },
        options,
      });
      return Promise.resolve();
    }
    if (method === 'tools/list') {
      this.#relistExpected = false;
      return this.inner
        .send(
          { ...message, result: stampedResult(method, message.result) },
          options,
        )
        .then(() => this.#release());
    }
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
        // A cancelled listen receives nothing more; a cancelled held
        // answer is never sent.
        const cancelled = message.params?.requestId;
        if (typeof cancelled === 'string' || typeof cancelled === 'number') {
          this.#listens.delete(cancelled);
          this.#held.delete(cancelled);
        }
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
    if (
      this.#era === 'modern' &&
      this.#firstRequest &&
      message.method === 'initialize'
    ) {
      this.#fallBack(message, extra);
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
    // Any request but a re-list releases a held answer before it is
    // served; a re-list releases it after its own answer. A switch still
    // in flight is released too: its answer goes out as soon as it is there.
    // The re-list is expected no more, also where the held answer was
    // cancelled: a later switch is held only for a change of its own.
    if (request.method !== 'tools/list') {
      this.#switchCalls.clear();
      this.#relistExpected = false;
      if (this.#held.size > 0) {
        void this.#release().catch(() => {
          this.#onerror?.(new Error(UNSENT_ANSWER_WORDS));
        });
      }
    }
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
      this.#listen(request);
      return;
    }
    if (TASK_METHODS.has(request.method)) {
      void this.#task(request);
      return;
    }
    this.#modernRequests.set(request.id, request.method);
    if (
      request.method === 'tools/call' &&
      request.params?.name === USE_PROFILE
    ) {
      this.#switchCalls.add(request.id);
    }
    if (request.method === 'tools/call' && taskEligible(request)) {
      this.#taskCalls.add(request.id);
    }
    this.#pass(request, extra);
  }

  /** A `tasks/*` of the modern era, answered from the instance's tasks (`taskAnswer`). */
  async #task(request: JSONRPCRequest): Promise<void> {
    const answer = await taskAnswer(
      request.method,
      request.params?.taskId,
      this.#target.scriptRunTasks(),
    );
    if ('error' in answer) this.#answerError(request.id, answer.error);
    else this.#answer(request.id, answer.result);
  }

  /**
   * A `subscriptions/listen` (stdio): acknowledged with the part of its
   * filter the server delivers and held open — no answer while the
   * connection lives —, or, when that part is empty, closed right after
   * the acknowledgment. One whose `notifications` is not an object is
   * refused `-32602`.
   */
  #listen(request: JSONRPCRequest): void {
    const requested = requestedListenFilter(request.params);
    if (requested === undefined) {
      this.#answerError(request.id, INVALID_LISTEN_ERROR);
      return;
    }
    const discovery = this.#target.discovery();
    const honored = honoredFilter(requested, discovery.capabilities);
    this.#write(acknowledgedNotification(request.id, honored));
    if (deliversNothing(honored)) {
      this.#write(listenClosedAnswer(request.id, discovery.serverInfo));
      return;
    }
    this.#listens.set(request.id, honored);
  }

  /** A server notification on the modern era: a gated list change to each listen that asked for it; any other dropped. */
  async #onListens(
    message: JSONRPCMessage,
    options?: TransportSendOptions,
  ): Promise<void> {
    if (!('method' in message) || 'id' in message) return;
    const field = LISTEN_GATED.get(message.method);
    if (field === undefined) return;
    for (const [id, filter] of this.#listens) {
      if (filter[field] !== true) continue;
      if (field === 'toolsListChanged') this.#relistExpected = true;
      await this.inner.send(stampedNotification(message, id), options);
    }
  }

  /** Every held `UseProfile` answer sent, in the order held. */
  async #release(): Promise<void> {
    const held = [...this.#held.values()];
    this.#held.clear();
    for (const each of held) await this.inner.send(each.message, each.options);
  }

  /**
   * An `initialize` on a connection pinned modern (stdio): the client fell
   * back to an earlier era. Every held answer is sent, the modern records
   * and open listens dropped (a legacy client reads notifications as they
   * come), the connection pinned legacy, and the `initialize` passed on.
   */
  #fallBack(message: JSONRPCRequest, extra?: MessageExtraInfo): void {
    this.#relistExpected = false;
    void this.#release().catch(() => {
      this.#onerror?.(new Error(UNSENT_ANSWER_WORDS));
    });
    this.#modernRequests.clear();
    this.#taskCalls.clear();
    this.#switchCalls.clear();
    this.#listens.clear();
    this.#pin('legacy');
    this.#pass(message, extra);
  }

  /** A cancelled request's record dropped: its id is answered no more as recorded. */
  #forget(requestId: unknown): void {
    if (typeof requestId !== 'string' && typeof requestId !== 'number') return;
    this.#modernRequests.delete(requestId);
    this.#taskCalls.delete(requestId);
    // A cancelled switch is answered no more: a reused id is no switch.
    this.#switchCalls.delete(requestId);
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

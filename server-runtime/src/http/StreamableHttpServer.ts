import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAccessChecks } from '@mcp-abap-adt/lib';
import { errorClassOf } from '@mcp-abap-adt/lib/auth';
import {
  type AbapGitRestrictionSignal,
  readOnlyHintOption,
  type TlsConfig,
  type ToolAnnotationsOption,
} from '@mcp-abap-adt/lib/config';
import type {
  ConnectionContext,
  IHttpApplication,
  RouteRegistrationOptions,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type AdtHeaderPairs,
  type BackgroundRunOwner,
  BaseMcpServer,
  type CodeAnalyzerFactory,
  closeInstance,
  type IBackgroundRuns,
  InstanceBatch,
  InstanceEnvelopes,
  type InstanceReadBuffer,
  type InstructionScope,
  type LineMatchStrategy,
  type OwnPromptsHost,
  type ProtocolOption,
  type ReadBufferSettings,
  type ResourceProvider,
  readBufferMaker,
  requestedListenFilter,
  type SapAnswerStrategy,
  type ScriptRunOwner,
  StartSelections,
  sessionKeepAliveMsOf,
  sessionStoresOf,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type IHandlersRegistry,
  modelRunServed,
  type SapEnvironment,
  toolSetKindOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  createServerListener,
  getProtocol,
  headerContext,
  refuseDestinationHeader,
  refuseIncompleteDnsRebinding,
  refuseListenerOptionsBesideApp,
  requestFailureAnswer,
  withDnsRebindingProtection,
} from '@mcp-abap-adt/lib/http-transport';
import { noopLogger } from '@mcp-abap-adt/lib/logger';
import {
  defaultSystemContextResolver,
  requestContextFromHeaders,
  runWithRequestContext,
} from '@mcp-abap-adt/lib/request-context';
import {
  HeldLocks,
  LiveSessionKeys,
  LongSession,
  STATE_UNAVAILABLE_WORDS,
  type StateLogger,
  StateUnavailableError,
  stateLoggerOf,
} from '@mcp-abap-adt/lib/state';
import {
  type InstructionProfile,
  isProfileSwitchCall,
  type ProfileRules,
  type ToolProfileSwitch,
} from '@mcp-abap-adt/lib/tool-set';
import { type JsonValue, jsonAt, jsonOf } from '@mcp-abap-adt/lib/utils';
import type { Logger } from '@mcp-abap-adt/logger';
import { responsibleRules } from '@mcp-abap-adt/responsible-rules';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  ErrorCode,
  type JSONRPCError,
  type JSONRPCMessage,
  JSONRPCMessageSchema,
  type RequestId,
} from '@modelcontextprotocol/sdk/types.js';
import express, { type Request, type Response } from 'express';
import {
  discoverResult,
  ModernEraShim,
  type ShimTarget,
  stampedResult,
  unsupportedVersionError,
} from '../protocol/index.js';
import {
  deliveredCapabilities,
  INVALID_LISTEN_ERROR,
} from '../protocol/listen.js';
import { RUNTIME_VERSION } from '../runtimeVersion.js';
import { SdkTransport } from '../sdkTransport.js';
import {
  BATCH_WITH_HANDLE_WORDS,
  BatchWithHandleError,
  handleFrom,
  InstancePool,
  POOL_CLOSED_WORDS,
  type Poolable,
  PoolClosedError,
  STATE_HANDLE_HEADER,
} from './InstancePool.js';
import { type ListenSource, ListenStreams } from './listenStreams.js';
import {
  bindingFault,
  ExchangeTransport,
  type PostEra,
  postEraOf,
} from './modernRoute.js';

export interface StreamableHttpServerOptions {
  /**
   * The SAP system type: the kind of every connection the server builds and
   * hands a tool, and the tools it lists. The launcher passes the one it
   * resolved; absent, `SAP_SYSTEM_TYPE` as it is at construction answers —
   * one kind for the server's life.
   */
  systemType?: SapEnvironment | undefined;
  /**
   * The idle bound on held state, in minutes: each instance's state ends
   * after this long without a tool call. At least 30; default 30.
   */
  stateIdleMinutes?: number | undefined;
  /**
   * The session keep-alive's interval in milliseconds, for each instance
   * (`--session-keep-alive-minutes` × 60 000): its built connection is
   * pinged once no request went over it for that long. `0`: off. Absent:
   * the base's default, 10 minutes.
   */
  sessionKeepAliveMs?: number | undefined;
  /** Where the state's lifecycle lines go; default stderr, always on. */
  stateLogger?: StateLogger | undefined;
  /**
   * Batch mode: each pooled instance (`createPerRequestServer`) gets an
   * `InstanceBatch` of its own, created with these settings (the
   * launcher's). Absent: no instance has one, and the batch tools answer
   * `batch_mode_unavailable`.
   */
  batch?: { keepRawParts: boolean; openEnvelopes?: number | undefined };
  /**
   * The read buffer of each pooled instance (ARCHITECTURE.md "Transport Servers"): its bound in
   * megabytes, made with the instance (beside its long session), never
   * shared; an instance that lasts one request ends with its buffer.
   * `false`: none, every read is whole. Absent: on,
   * unbounded. A bound that is not a positive whole number
   * is refused at construction.
   */
  readBuffer?: ReadBufferSettings | undefined;
  structuredContent?: boolean | undefined;
  /**
   * The tools' MCP annotations (`--read-only-hint-actions`): `readOnlyHint`
   * lists the tools registered with `readOnlyHint: true`; `[]` none.
   * Absent: none. A value pattern is refused
   * at construction.
   */
  toolAnnotations?: ToolAnnotationsOption | undefined;
  /**
   * Host to bind to (refused beside an external app)
   * @default "127.0.0.1"
   */
  host?: string | undefined;
  /**
   * Port to listen on (refused beside an external app)
   * @default 3000
   */
  port?: number | undefined;
  /**
   * Whether to return JSON responses (vs SSE streams)
   * @default true
   */
  enableJsonResponse?: boolean | undefined;
  /**
   * Path for the MCP endpoint
   * @default "/mcp/stream/http"
   */
  path?: string | undefined;
  /**
   * Logger instance
   */
  logger?: Logger | undefined;
  /**
   * Server version
   */
  version?: string | undefined;
  /**
   * External HTTP application to register routes on
   * When provided, start() will only register routes without creating a server
   * This enables integration with existing Express/CDS/CAP servers
   */
  app?: IHttpApplication | undefined;
  /**
   * TLS configuration for HTTPS support
   */
  tls?: TlsConfig | undefined;
  /** Allowed Host header values (DNS-rebinding protection; exact, incl. port) */
  allowedHosts?: string[] | undefined;
  /** Allowed Origin header values (DNS-rebinding protection; exact, incl. scheme) */
  allowedOrigins?: string[] | undefined;
  /**
   * Enable DNS-rebinding protection: with allowedHosts and/or allowedOrigins.
   * Either without the other is refused at construction
   * (`DnsRebindingSettingsRefusal`): it would check nothing.
   */
  enableDnsRebindingProtection?: boolean | undefined;
  /**
   * Where background runs and their answers are kept, handed to every
   * instance (the launcher's `InMemoryBackgroundRuns` of
   * `@mcp-abap-adt/background-runs-memory`). Absent:
   * `background: true` is refused.
   */
  backgroundRuns?: IBackgroundRuns | undefined;
  /**
   * The owner of the process's script runs, handed to every instance (the
   * launcher's: lib's `ScriptRunOwner` over `@mcp-abap-adt/script-runs`):
   * a run belongs to the long session that started it and is read and
   * stopped only inside that session; another session's handle answers as
   * an unknown one. The end of the long session — its close, the idle
   * bound, the shutdown — stops its runs and drops their records. Absent:
   * no script-run tool is listed.
   */
  scriptRunOwner?: ScriptRunOwner | undefined;
  /**
   * Whether a script run may create temporary objects
   * (`--allow-temporary-objects`), handed to every instance
   * (BaseMcpServer's `allowTemporaryObjects`). Default `false`.
   */
  allowTemporaryObjects?: boolean | undefined;
  /**
   * What `mcp.writes` tells a script run: whether the served set writes
   * (`--set rw`), handed to every instance (BaseMcpServer's
   * `scriptWrites`). Default `false`.
   */
  scriptWrites?: boolean | undefined;
  /**
   * The registry of live session keys (spec §2.3), handed to every
   * instance: created by the host beside its stores (the launcher's), the
   * one port to them. Absent: this server makes its own over the stores
   * it is given (`sessionStoresOf`: the script-run owner's resource and run
   * stores, the background-run store). A
   * registry given here must hold every store the instances are given.
   */
  liveSessionKeys?: LiveSessionKeys | undefined;
  /**
   * The access checks every call of this server is checked by (spec
   * §3.2); one strategy for every instance it makes. Absent: none.
   */
  accessChecks?: IAccessChecks | undefined;
  /** Which access restrictions the start configured (`restrictedStart`), for every instance. Absent: none. */
  abapGitRestrictions?: AbapGitRestrictionSignal | undefined;
  /**
   * `SearchSource`'s SAP-answer strategy, handed to every instance (the
   * launcher's: the shipped `skipSapAnswers`). Absent: the handler's default.
   */
  sapAnswerStrategy?: SapAnswerStrategy | undefined;
  /**
   * `SearchSource`'s line-match strategy, handed to every instance (the
   * launcher's: the shipped `substringLineMatch`). Absent: the handler's default.
   */
  lineMatchStrategy?: LineMatchStrategy | undefined;
  /**
   * The analyzer the source-parts reads call, handed to the instance (the
   * launcher's: the shipped `shippedCodeAnalyzer`). Absent: the handler's default.
   */
  codeAnalyzer?: CodeAnalyzerFactory | undefined;
  /**
   * The consumer's bound on the parts (requests) one ADT batch envelope of a call
   * carries (`--batch-parts-per-envelope`), handed to every instance.
   * Absent: no bound.
   */
  partsPerEnvelope?: number | undefined;
  /**
   * The consumer's bound on the requests a call keeps in flight
   * (`--requests-in-flight`), handed to every instance. Absent: one at a
   * time.
   */
  requestsInFlight?: number | undefined;
  /**
   * How the data tools send an SQL statement's line breaks
   * (`--sql-line-break`), handed to every instance. Absent: nothing is
   * passed, and adt-clients sends CRLF.
   */
  sqlLineBreak?: SqlLineBreak | undefined;
  /**
   * Read-only resources served beside the store (`resourceProviders` of
   * `BaseMcpServer`, spec §1), handed to every instance: listed and read by
   * `ListResources` / `ReadResource`, and by the native MCP resources —
   * which serve the providers' entries alone here (`nativeResources`
   * `http`). Absent: none.
   */
  resourceProviders?: readonly ResourceProvider[] | undefined;
  /**
   * `--tool-prompts`: every instance lists the operation prompts
   * (`toolPrompts` of `BaseMcpServer`). Absent: `false`, the guides'
   * catalog alone.
   */
  toolPrompts?: boolean | undefined;
  /**
   * `--profile`: which of the providers' prompts every instance lists, by
   * name (`providerPrompts` of `BaseMcpServer`). Absent: all.
   */
  providerPrompts?: ReadonlySet<string> | undefined;
  /**
   * `--profile`: the profile every instance's instructions name, with its
   * purpose. Absent: none, every tool is served.
   */
  profile?: InstructionProfile | undefined;
  /**
   * `UseProfile`: the profiles the model may switch a long session's tools
   * to, within the launch bound (`profileSwitch` of `BaseMcpServer`), handed
   * to every instance. Absent: no `UseProfile`.
   */
  profileSwitch?: ToolProfileSwitch | undefined;
  /** What an own profile is judged by when it is written (`profileRules` of `BaseMcpServer`), for every instance. */
  profileRules?: ProfileRules | undefined;
  /** The own prompts offered beside the server's (`ownPrompts` of `BaseMcpServer`), one host for every instance. */
  ownPrompts?: OwnPromptsHost | undefined;
  /**
   * `--protocol` (spec §7.8): `auto` (absent) serves the 2026-07-28 era
   * beside the legacy one, per POST (`postEraOf`); `legacy` serves every
   * POST as 26.5 did — a 2026-07-28 request meets the SDK transport's own
   * refusal.
   */
  protocol?: ProtocolOption | undefined;
}

/**
 * What the pool keeps of a per-request server, and what the request handler
 * drives on it: the 2026-07-28 shim's target too.
 */
interface PerRequestServerApi extends Poolable, ShimTarget, ListenSource {
  /** Whether it serves `UseProfile`: the only list changes it makes. */
  servesProfileSwitch(): boolean;
  servesOwnPrompts(): boolean;
  connect: BaseMcpServer['connect'];
  close(): Promise<void>;
  idle(): Promise<void>;
  /** The request's own source (its `x-sap-*` headers), set on every request. */
  useConnectionContext(context: ConnectionContext): void;
  /** Whether the request carried a `state_handle`, set on every request (spec §1.2). */
  useRequestHandle(carried: boolean): void;
  /** A client's `notifications/cancelled` of its long session: the waiting call of that id aborted. */
  cancelRequest: BaseMcpServer['cancelRequest'];
  /** A `tools/call` admitted to its long session: filed until its POST ends (the answer). */
  callAdmitted: BaseMcpServer['callAdmitted'];
}

/** Whether a request body is, or holds, a `tools/call`: a JSON-RPC batch counts by its elements. */
function carriesToolCall(body: JsonValue | undefined): boolean {
  const isCall = (m: JsonValue | undefined) =>
    jsonAt(m, 'method') === 'tools/call';
  return Array.isArray(body) ? body.some(isCall) : isCall(body);
}

/** The request ids of the `tools/call` requests a body is or holds: a JSON-RPC batch by its elements. */
function toolCallIds(body: JsonValue | undefined): RequestId[] {
  const messages = Array.isArray(body) ? body : [body];
  const ids: RequestId[] = [];
  for (const message of messages) {
    if (jsonAt(message, 'method') !== 'tools/call') continue;
    const id = jsonAt(message, 'id');
    if (typeof id === 'string' || typeof id === 'number') ids.push(id);
  }
  return ids;
}

/** Whether `message` is a `tools/call` of `UseProfile` (compact: HandlerHelp's use_profile). */
function isSwitchCall(message: JSONRPCMessage): boolean {
  return (
    'method' in message &&
    'id' in message &&
    message.method === 'tools/call' &&
    isProfileSwitchCall(message.params?.name, message.params?.arguments)
  );
}

/** The words of a modern POST whose body is no JSON-RPC message. */
const NOT_A_MESSAGE_WORDS = 'the request body is not a JSON-RPC message';

/** The words of a modern request the server never answered (its exchange closed first). */
const UNANSWERED_WORDS = 'the request was not answered';

/** A JSON-RPC error answer of the modern route; `id` null when the body's cannot be echoed. */
function errorAnswer(
  id: RequestId | null,
  error: JSONRPCError['error'],
): { jsonrpc: '2.0'; id: RequestId | null; error: JSONRPCError['error'] } {
  return { jsonrpc: '2.0', id, error };
}

/**
 * The HTTP status of a modern answer: the 2026-07-28 binding answers a
 * method the server does not implement `404 Not Found` with `-32601`
 * ("If the server does not implement the requested RPC method, it MUST
 * respond with 404 Not Found and a JSON-RPC error with code -32601");
 * every other answer `200`.
 */
function modernStatusOf(answer: JSONRPCMessage): 200 | 404 {
  return 'error' in answer && answer.error.code === ErrorCode.MethodNotFound
    ? 404
    : 200;
}

/** The body's request id, when it is one JSON-RPC can carry. */
function requestIdOf(body: JsonValue | undefined): RequestId | null {
  const id = jsonAt(body, 'id');
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

/** The tool error a request of the body is answered: its own `id`, as the client sent it. */
interface NotAvailableAnswer {
  readonly jsonrpc: '2.0';
  readonly id: JsonValue;
  readonly result: {
    readonly content: readonly {
      readonly type: 'text';
      readonly text: string;
    }[];
    readonly isError: true;
  };
}

/** One tool error per request (an element with an id), in the body's shape; none: nothing to answer. */
function notAvailableAnswers(
  body: JsonValue | undefined,
): NotAvailableAnswer | NotAvailableAnswer[] | undefined {
  const answerOf = (
    m: JsonValue | undefined,
  ): NotAvailableAnswer | undefined => {
    const id = jsonAt(m, 'id');
    return id === undefined
      ? undefined
      : {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: STATE_UNAVAILABLE_WORDS }],
            isError: true,
          },
        };
  };
  if (!Array.isArray(body)) return answerOf(body);
  const answers = body
    .map(answerOf)
    .filter((a): a is NotAvailableAnswer => a !== undefined);
  return answers.length > 0 ? answers : undefined;
}

/**
 * The Streamable HTTP server. Each HTTP POST is an MCP session of its own, on
 * a new server instance or the pooled one its `state_handle` names.
 * Credentials come only from each request's `x-sap-*` headers, through
 * lib's `headerSource`: nothing is stored, shared or cached across requests,
 * except the connections held state opened. A request without them is
 * answered `400` (`ping` excepted), and so is one carrying
 * `x-mcp-destination` — destinations are core's (stdio).
 *
 * Supports two modes:
 * 1. Standalone mode: Creates its own Express server (when no app option provided)
 * 2. Embedded mode: Registers routes on external app (when app option provided)
 */
export class StreamableHttpServer extends BaseMcpServer {
  private readonly host: string;
  private readonly port: number;
  private readonly enableJsonResponse: boolean;
  private readonly path: string;
  private readonly externalApp?: IHttpApplication | undefined;
  private readonly version: string;
  private standaloneServer?: HttpServer | HttpsServer | undefined;
  /** The listener stopped, until its last connections are closed after the last step. */
  private stoppedListener?: HttpServer | HttpsServer | undefined;
  private readonly tls?: TlsConfig | undefined;
  private readonly allowedHosts?: string[] | undefined;
  private readonly allowedOrigins?: string[] | undefined;
  private readonly enableDnsRebindingProtection?: boolean | undefined;
  /** The instances that hold state between requests (spec D9). */
  private readonly pool = new InstancePool<PerRequestServerApi>();
  private readonly stateIdleMinutes?: number | undefined;
  /** Each pooled instance's keep-alive interval (`sessionKeepAliveMs`). */
  private readonly sessionKeepAliveMs?: number | undefined;
  private readonly stateLogger: StateLogger;
  private readonly backgroundRunsStore: IBackgroundRuns | undefined;
  private readonly instanceScriptRunOwner: ScriptRunOwner | undefined;
  /** Whether a script run may create temporary objects (`allowTemporaryObjects`). */
  private readonly instanceAllowTemporaryObjects: boolean;
  /** What `mcp.writes` tells a script run (`scriptWrites`). */
  private readonly instanceScriptWrites: boolean;
  /**
   * The live session keys, shared by every pooled instance: a long
   * session's key is minted at its `SessionOpen` and retired at its end
   * (`SessionClose`, the idle bound).
   */
  private readonly instanceSessionKeys: LiveSessionKeys;
  private readonly instanceAccessChecks: IAccessChecks | undefined;
  private readonly instanceAbapGitRestrictions:
    | AbapGitRestrictionSignal
    | undefined;
  private readonly sapAnswerStrategy: SapAnswerStrategy | undefined;
  private readonly lineMatchStrategy: LineMatchStrategy | undefined;
  private readonly codeAnalyzer: CodeAnalyzerFactory | undefined;
  private readonly partsPerEnvelope: number | undefined;
  private readonly requestsInFlight: number | undefined;
  private readonly sqlLineBreak: SqlLineBreak | undefined;
  /** The resource providers every instance serves (`resourceProviders`). */
  private readonly instanceResourceProviders:
    | readonly ResourceProvider[]
    | undefined;
  /** What the providers serve from the start, selected once for every instance (`startSelections`). */
  private readonly instanceStartSelections = new StartSelections();
  /** Whether every instance lists the operation prompts (`toolPrompts`). */
  private readonly instanceToolPrompts: boolean;
  /** Which of the providers' prompts every instance lists (`providerPrompts`). */
  private readonly instanceProviderPrompts: ReadonlySet<string> | undefined;
  /** The profile the instructions name (`profile`). */
  private readonly instanceProfile: InstructionProfile | undefined;
  /** `UseProfile`'s switch every instance serves (`profileSwitch`). */
  private readonly instanceProfileSwitch: ToolProfileSwitch | undefined;
  /** What an own profile is judged by when it is written (`profileRules`). */
  private readonly instanceProfileRules: ProfileRules | undefined;
  /** The own prompts every instance offers (`ownPrompts`). */
  private readonly instanceOwnPrompts: OwnPromptsHost | undefined;
  /** The long sessions' listen streams and held `UseProfile` answers. */
  private readonly listens = new ListenStreams<PerRequestServerApi>();
  private readonly batchSettings:
    | { keepRawParts: boolean; openEnvelopes?: number | undefined }
    | undefined;
  /** Makes each pooled instance its own read buffer (or none). */
  private readonly structuredAnswersEnabled: boolean;
  private readonly toolAnnotations: ToolAnnotationsOption | undefined;
  private readonly makeReadBuffer: () => InstanceReadBuffer | false;
  /** `--protocol`: `auto` serves the 2026-07-28 era per POST, `legacy` none. */
  private readonly protocol: ProtocolOption;

  constructor(
    private readonly handlersRegistry: IHandlersRegistry,
    opts?: StreamableHttpServerOptions,
  ) {
    super({
      name: 'mcp-abap-adt',
      version: opts?.version ?? RUNTIME_VERSION,
      logger: opts?.logger ?? noopLogger,
      systemType: opts?.systemType,
      // Validated by the base: a misconfiguration stops the start.
      stateIdleMinutes: opts?.stateIdleMinutes,
      // The routing server builds no connection of its own: nothing to keep
      // alive. Each pooled instance keeps its own (`createPerRequestServer`).
      sessionKeepAliveMs: 0,
      // From the options as given: the silent default above is never the state's.
      stateLogger: stateLoggerOf(opts ?? {}),
      // The routing server reads nothing: each pooled instance holds its own.
      readBuffer: false,
      structuredContent: opts?.structuredContent,
      // The routing server is no long session: each pooled instance's
      // `SessionOpen` begins one.
      beginsLongSession: false,
      // The responsible rules, once per connection, when it is created.
      systemContextResolver: defaultSystemContextResolver,
      systemContextRules: responsibleRules,
    });
    this.stateIdleMinutes = opts?.stateIdleMinutes;
    // Refused here, at startup, rather than at a pooled instance's birth.
    this.sessionKeepAliveMs =
      opts?.sessionKeepAliveMs === undefined
        ? undefined
        : sessionKeepAliveMsOf(opts.sessionKeepAliveMs, 'sessionKeepAliveMs');
    this.stateLogger = stateLoggerOf(opts ?? {});
    this.backgroundRunsStore = opts?.backgroundRuns;
    this.instanceScriptRunOwner = opts?.scriptRunOwner;
    this.instanceAllowTemporaryObjects = opts?.allowTemporaryObjects === true;
    this.instanceScriptWrites = opts?.scriptWrites === true;
    this.instanceSessionKeys =
      opts?.liveSessionKeys ??
      new LiveSessionKeys({
        logger: this.stateLogger,
        stores: sessionStoresOf({
          scriptRunOwner: opts?.scriptRunOwner,
          backgroundRuns: opts?.backgroundRuns,
        }),
      });
    this.instanceAccessChecks = opts?.accessChecks;
    this.instanceAbapGitRestrictions = opts?.abapGitRestrictions;
    this.sapAnswerStrategy = opts?.sapAnswerStrategy;
    this.lineMatchStrategy = opts?.lineMatchStrategy;
    this.codeAnalyzer = opts?.codeAnalyzer;
    this.partsPerEnvelope = opts?.partsPerEnvelope;
    this.requestsInFlight = opts?.requestsInFlight;
    this.sqlLineBreak = opts?.sqlLineBreak;
    this.instanceResourceProviders = opts?.resourceProviders;
    this.instanceToolPrompts = opts?.toolPrompts === true;
    this.instanceProviderPrompts = opts?.providerPrompts;
    this.instanceProfile = opts?.profile;
    this.instanceProfileSwitch = opts?.profileSwitch;
    this.instanceProfileRules = opts?.profileRules;
    this.instanceOwnPrompts = opts?.ownPrompts;
    // An instance leaving the pool ends its listens and releases its held answers.
    this.pool.onLeave((instance) => this.listens.closeFor(instance));
    this.batchSettings =
      opts?.batch === undefined
        ? undefined
        : {
            keepRawParts: opts.batch.keepRawParts === true,
            openEnvelopes: opts.batch.openEnvelopes,
          };
    // The bound is refused here, at startup, rather than at an instance's birth.
    this.makeReadBuffer = readBufferMaker(opts?.readBuffer);
    this.structuredAnswersEnabled = opts?.structuredContent === true;
    // A value pattern is refused here, at startup.
    readOnlyHintOption(opts?.toolAnnotations);
    this.toolAnnotations = opts?.toolAnnotations;
    this.version = opts?.version ?? RUNTIME_VERSION;
    this.host = opts?.host ?? '127.0.0.1';
    this.port = opts?.port ?? 3000;
    this.enableJsonResponse = opts?.enableJsonResponse ?? true;
    this.path = opts?.path ?? '/mcp/stream/http';
    this.externalApp = opts?.app;
    this.tls = opts?.tls;
    // Incomplete DNS-rebinding settings check nothing: refused here.
    refuseIncompleteDnsRebinding(opts ?? {});
    // The listener's own options beside an embedder's app: read by nothing.
    refuseListenerOptionsBesideApp(opts ?? {});
    this.allowedHosts = opts?.allowedHosts;
    this.allowedOrigins = opts?.allowedOrigins;
    this.enableDnsRebindingProtection = opts?.enableDnsRebindingProtection;
    this.protocol = opts?.protocol ?? 'auto';
    // Register handlers once for shared MCP server
    this.registerHandlers(this.handlersRegistry);
  }

  /**
   * Creates the request handler function
   * Can be used to register on external app or internal Express
   */
  private createRequestHandler(): (
    req: Request,
    res: Response,
  ) => Promise<void> {
    return async (req: Request, res: Response) => {
      const clientId = `${req.socket.remoteAddress}:${req.socket.remotePort}`;
      // express.json()'s parse, checked once as JSON: typed from here on.
      const body = jsonOf(req.body);
      const method = jsonAt(body, 'method');
      const mcpMethod = typeof method === 'string' ? method : undefined;
      const mcpId = jsonAt(body, 'id');
      const name = jsonAt(body, 'params', 'name');
      const toolName =
        mcpMethod === 'tools/call' && typeof name === 'string'
          ? name
          : undefined;
      const methodInfo = toolName
        ? `${mcpMethod} -> ${toolName}`
        : (mcpMethod ?? 'unknown');
      const isPing = mcpMethod === 'ping';
      if (!isPing) {
        console.error(
          `[StreamableHttpServer] ${req.method} ${req.path} from ${clientId} | ${methodInfo} (id=${mcpId ?? '-'})`,
        );
      }

      try {
        // The era of this POST (spec §1): a modern one is the binding's.
        const era: PostEra =
          this.protocol === 'legacy'
            ? { era: 'legacy' }
            : postEraOf(body, req.headers);
        if (era.era !== 'legacy') {
          await this.serveModern(req, res, body, era);
          if (!isPing) {
            console.error(
              `[StreamableHttpServer] ${methodInfo} (id=${mcpId ?? '-'}) completed`,
            );
          }
          return;
        }
        // A header this server no longer serves is refused, never ignored.
        refuseDestinationHeader(req.headers);
        // The request's own source, from its x-sap-* headers alone; `ping`
        // is a protocol-level check and answers without them.
        const context = isPing ? undefined : headerContext(req.headers);

        // The handle: the `x-mcp-state-handle` header first, else the
        // `tools/call` argument. A bearer value: never logged.
        let handle: string | undefined;
        try {
          handle = handleFrom(req.headers, body);
        } catch (err) {
          if (err instanceof BatchWithHandleError) {
            res.status(400).send(BATCH_WITH_HANDLE_WORDS);
            return;
          }
          throw err;
        }

        if (!isPing) {
          console.error(
            `[StreamableHttpServer] ${methodInfo} | auth: x-sap-* headers`,
          );
        }
        // A request to a long session releases its held switch answer.
        this.releaseHeldFor(handle);
        if (this.cancelledInLongSession(body, handle)) {
          res.status(202).end();
          return;
        }

        const admitted = this.admitToLongSession(body, handle);
        try {
          await this.pool.serve(
            { handle, refuseUnknown: carriesToolCall(body) },
            () => this.createPerRequestServer(),
            async (server) => {
              // A client that left while this request waited for the lease gets nothing.
              if (res.destroyed) return;
              this.listens.otherRequest(server);
              // No sessionIdGenerator: stateless mode, to avoid ID collisions.
              const transport = new StreamableHTTPServerTransport({
                enableJsonResponse: this.enableJsonResponse,
              });
              let transportClosed: Promise<void> | undefined;
              const closeTransport = () => {
                transportClosed ??= transport.close().catch(() => undefined);
                return transportClosed;
              };
              const disconnected = new Promise<void>((resolve) =>
                res.once('close', () => {
                  void closeTransport();
                  resolve();
                }),
              );
              try {
                // The request's own credentials, every time — also on a kept
                // instance: its tool calls build their connections from them.
                if (context) server.useConnectionContext(context);
                // Whether its calls carry a handle: outside a long session a
                // call that creates state is refused (spec §1.2).
                server.useRequestHandle(handle !== undefined);
                // The era of this POST: a kept instance may have served a
                // modern one before.
                server.setRequestEra('legacy');

                await server.connect(new SdkTransport(transport));
                // Scope what the request states — x-sap-language, x-sap-responsible,
                // x-sap-master-system — to this request's dispatch, so it cannot
                // leak into other requests/modes via a process-global cache (#110).
                const dispatch = runWithRequestContext(
                  requestContextFromHeaders(req.headers),
                  () => transport.handleRequest(req, res, req.body),
                );
                // JSON mode answers when the handler has; SSE mode when the stream
                // ends. A client that disconnects first must not hold the lease on
                // a dispatch that waits for a handler.
                let failed: { error: unknown } | undefined;
                await Promise.race([
                  dispatch.catch((error) => {
                    failed = { error };
                  }),
                  disconnected,
                ]);
                // A dispatch that failed is answered below, as before the pool.
                if (failed) throw failed.error;
              } finally {
                await closeTransport();
                // The instance goes back only when its tool handlers have settled:
                // they do not consume the transport's abort signal.
                await server.idle();
              }
            },
          );
        } finally {
          admitted();
        }
        if (!isPing) {
          console.error(
            `[StreamableHttpServer] ${methodInfo} (id=${mcpId ?? '-'}) completed`,
          );
        }
      } catch (err) {
        if (err instanceof PoolClosedError) {
          if (!res.headersSent) res.status(503).send(POOL_CLOSED_WORDS);
          return;
        }
        // A tool call whose handle names no state: the pool's answer, as a
        // tool's — no instance was made, nothing logged on.
        if (err instanceof StateUnavailableError) {
          if (!res.headersSent) {
            const answered = notAvailableAnswers(body);
            if (answered === undefined) res.status(202).end();
            else res.status(200).json(answered);
          }
          return;
        }
        const answer = requestFailureAnswer(err);
        if (answer.logLine !== undefined) console.error(answer.logLine);
        if (!answer.known) {
          // No words for it: its class only — a message may quote a file (H4).
          console.error(
            `[StreamableHttpServer] ${methodInfo} (id=${mcpId ?? '-'}) FAILED: ${errorClassOf(err)}`,
          );
        } else {
          console.error(
            `[StreamableHttpServer] ${methodInfo} (id=${mcpId ?? '-'}) FAILED: ${answer.text}`,
          );
        }
        if (!res.headersSent) {
          res.status(answer.status).send(answer.text);
        }
      }
    };
  }

  /**
   * A POST of the 2026-07-28 era (spec §1, §7.2): refused or answered in
   * band before any header is read; then the binding's headers; then
   * `server/discover` from a fresh instance, and any other message through
   * the pool as the legacy path serves it, on a one-exchange transport
   * behind the shim.
   */
  private async serveModern(
    req: Request,
    res: Response,
    body: JsonValue | undefined,
    era: Exclude<PostEra, { era: 'legacy' }>,
  ): Promise<void> {
    const id = requestIdOf(body);
    if (era.era === 'refused') {
      res.status(era.status).json(errorAnswer(id, era.error));
      return;
    }
    if (era.era === 'unsupported') {
      res
        .status(200)
        .json(errorAnswer(id, unsupportedVersionError(era.requested)));
      return;
    }
    const params = jsonAt(body, 'params');
    const fault = era.isRequest
      ? bindingFault(req.headers, era.method, params)
      : undefined;
    if (fault !== undefined) {
      res.status(400).json(errorAnswer(id, fault));
      return;
    }
    const parsed = JSONRPCMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(
        errorAnswer(id, {
          code: ErrorCode.InvalidRequest,
          message: NOT_A_MESSAGE_WORDS,
        }),
      );
      return;
    }
    const message = parsed.data;
    // A header this server no longer serves is refused, never ignored.
    refuseDestinationHeader(req.headers);
    const handle = handleFrom(req.headers, body);
    // Any request to a long session releases its held switch answer; its
    // re-list does so after its own answer (`exchange`).
    if (!(era.isRequest && era.method === 'tools/list')) {
      this.releaseHeldFor(handle);
    }
    if (this.cancelledInLongSession(body, handle)) {
      res.status(202).end();
      return;
    }
    // It takes no pool instance's turn, but is admitted as every POST is:
    // once the shutdown stops admission, `503` (PoolClosedError).
    if (era.isRequest && era.method === 'server/discover') {
      await this.pool.aside(async () => {
        // A fresh instance states what every call's instance states; it
        // serves nothing and is closed after the answer.
        const instance = this.createPerRequestServer();
        try {
          const discovery = instance.discovery();
          res.status(200).json({
            jsonrpc: '2.0',
            id,
            result: discoverResult({
              ...discovery,
              // A list change is delivered only where one is made: a
              // profile switch, or an own prompt stored or discarded,
              // on a long session's listen.
              capabilities: deliveredCapabilities(
                discovery.capabilities,
                instance.servesProfileSwitch(),
                instance.servesOwnPrompts(),
              ),
            }),
          });
        } finally {
          await instance.close();
        }
      });
      return;
    }
    if (era.isRequest && era.method === 'subscriptions/listen') {
      this.serveListen(req, res, params, id);
      return;
    }
    // The request's own source, from its x-sap-* headers alone; `ping` is a
    // protocol-level check and answers without them, as on the legacy path.
    const context =
      era.isRequest && era.method === 'ping'
        ? undefined
        : headerContext(req.headers);
    const admitted = this.admitToLongSession(body, handle);
    try {
      await this.pool.serve(
        { handle, refuseUnknown: carriesToolCall(body) },
        () => this.createPerRequestServer(),
        (server) =>
          this.exchange(req, res, message, era.isRequest, server, {
            context,
            carriesHandle: handle !== undefined,
          }),
      );
    } catch (err) {
      // A tool call whose handle names no state: the pool's answer, as a
      // tool's, stamped for this era.
      if (!(err instanceof StateUnavailableError)) throw err;
      if (res.headersSent) return;
      if (id === null) {
        res.status(202).end();
        return;
      }
      res.status(200).json({
        jsonrpc: '2.0',
        id,
        result: stampedResult('tools/call', {
          content: [{ type: 'text', text: STATE_UNAVAILABLE_WORDS }],
          isError: true,
        }),
      });
    } finally {
      admitted();
    }
  }

  /**
   * One modern message on `server`, its lease held: delivered through the
   * shim on a one-exchange transport, its answer written as JSON (a
   * notification: `202`); then the exchange closed — the SDK binds one
   * transport at a time, and a long session's instance serves the next
   * POST — and the instance's handlers settled, as the legacy path does.
   */
  private async exchange(
    req: Request,
    res: Response,
    message: JSONRPCMessage,
    isRequest: boolean,
    server: PerRequestServerApi,
    request: { context: ConnectionContext | undefined; carriesHandle: boolean },
  ): Promise<void> {
    // A client that left while this request waited for the lease gets nothing.
    if (res.destroyed) return;
    // A switch that answered while this request waited for its turn: held
    // since, and released by this request as if it had just arrived.
    const relists = 'method' in message && message.method === 'tools/list';
    if (!relists) this.listens.otherRequest(server);
    const exchange = new ExchangeTransport(message);
    const shim = new ModernEraShim(exchange, {
      era: 'modern',
      target: server,
    });
    const disconnected = new Promise<undefined>((resolve) =>
      res.once('close', () => resolve(undefined)),
    );
    try {
      if (request.context) server.useConnectionContext(request.context);
      server.useRequestHandle(request.carriesHandle);
      const answer = await runWithRequestContext(
        requestContextFromHeaders(req.headers),
        async () => {
          await server.connect(shim);
          return Promise.race([exchange.answered(), disconnected]);
        },
      );
      if (res.destroyed) return;
      // UseProfile's answer, once its change went out on a listen: held
      // until the long session's re-list or next request.
      if (
        answer !== undefined &&
        'result' in answer &&
        isSwitchCall(message) &&
        this.listens.holdSwitchAnswer(server, res, answer)
      ) {
        return;
      }
      if (answer !== undefined) res.status(modernStatusOf(answer)).json(answer);
      else if (!isRequest) res.status(202).end();
      else res.status(500).send(UNANSWERED_WORDS);
      if (relists) {
        this.listens.relisted(server);
      }
    } finally {
      await shim.close();
      // The instance goes back only when its tool handlers have settled.
      await server.idle();
    }
  }

  /**
   * A `subscriptions/listen` POST (the 2026-07-28 era): served outside any
   * instance's turn, following the long session its `x-mcp-state-handle`
   * header names (`ListenStreams`); one whose `notifications` is not an
   * object is refused `-32602`. Refused `503` once the shutdown began.
   */
  private serveListen(
    req: Request,
    res: Response,
    params: JsonValue | undefined,
    id: RequestId | null,
  ): void {
    if (!this.pool.isAdmitting()) {
      res.status(503).send(POOL_CLOSED_WORDS);
      return;
    }
    const requested = requestedListenFilter(params);
    if (requested === undefined || id === null) {
      res.status(200).json(errorAnswer(id, INVALID_LISTEN_ERROR));
      return;
    }
    const header = req.headers[STATE_HANDLE_HEADER];
    const instance = this.pool.longSessionInstance(
      typeof header === 'string' && header !== '' ? header : undefined,
    );
    this.listens.open(
      res,
      id,
      requested,
      instance,
      instance === undefined ? this.discovery() : instance.discovery(),
    );
  }

  /**
   * A `notifications/cancelled` to the long session `handle` names: handed
   * to its instance at once, outside any turn — the call it cancels holds
   * the turn —, and answered `202` here. The instance aborts the waiting
   * call of that `requestId` alone, or keeps the cancel for its start when
   * the call still queues; an id it does not know changes nothing, with the
   * same answer. Any other message, a handle that names no open long
   * session, or a POST read once the shutdown stopped admission: `false`,
   * served as before.
   */
  private cancelledInLongSession(
    body: JsonValue | undefined,
    handle: string | undefined,
  ): boolean {
    if (
      jsonAt(body, 'method') !== 'notifications/cancelled' ||
      jsonAt(body, 'id') !== undefined
    ) {
      return false;
    }
    // Once the shutdown stops admission the cancel is served as every POST
    // then is: refused `503` by the pool.
    if (!this.pool.isAdmitting()) return false;
    const instance = this.pool.longSessionInstance(handle);
    if (instance === undefined) return false;
    const requestId = jsonAt(body, 'params', 'requestId');
    if (typeof requestId === 'string' || typeof requestId === 'number') {
      instance.cancelRequest(requestId);
    }
    return true;
  }

  /**
   * The `tools/call` requests of a POST to the long session `handle` names,
   * filed with its instance from their admission (`callAdmitted`): a cancel
   * that comes while they queue behind another call of the session reaches
   * their start. Answers what ends the filing, called once the POST was
   * served or refused; a POST to no open long session files nothing.
   */
  private admitToLongSession(
    body: JsonValue | undefined,
    handle: string | undefined,
  ): () => void {
    const instance = this.pool.longSessionInstance(handle);
    if (instance === undefined) return () => {};
    const ended = toolCallIds(body).map((id) => instance.callAdmitted(id));
    return () => {
      for (const end of ended) end();
    };
  }

  /** A request to the long session `handle` names: its held switch answers released first. */
  private releaseHeldFor(handle: string | undefined): void {
    const instance = this.pool.longSessionInstance(handle);
    if (instance !== undefined) this.listens.otherRequest(instance);
  }

  /**
   * Register routes on an external HTTP application
   * Use this when integrating with existing Express/CDS/CAP server
   *
   * @param app - External HTTP application (Express, CDS, etc.)
   * @param options - Route registration options
   */
  registerRoutes(
    app: IHttpApplication,
    _options?: RouteRegistrationOptions,
  ): void {
    const handler = this.createRequestHandler();

    // Health check endpoint — lightweight, no MCP protocol logic
    app.get('/mcp/health', (_req: Request, res: Response) => {
      res.json({
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        version: this.version,
        transport: 'http',
      });
    });

    const dnsOpts = {
      enable: this.enableDnsRebindingProtection,
      allowedHosts: this.allowedHosts,
      allowedOrigins: this.allowedOrigins,
    };

    // Only handle POST requests - GET SSE streams cause abort errors on disconnect
    app.post(this.path, withDnsRebindingProtection(handler, dnsOpts));

    // Return 405 for other methods to avoid SSE stream issues
    app.all(
      this.path,
      withDnsRebindingProtection((_req: Request, res: Response) => {
        res.status(405).send('Method Not Allowed');
      }, dnsOpts),
    );

    console.error(
      `[StreamableHttpServer] Routes registered on external app at ${this.path}`,
    );
    console.error(
      `[StreamableHttpServer] JSON response mode: ${this.enableJsonResponse}`,
    );
  }

  /**
   * Get the configured endpoint path
   */
  getPath(): string {
    return this.path;
  }

  /**
   * Start the server
   *
   * In standalone mode (no external app): Creates Express server and starts listening
   * In embedded mode (external app provided): Only registers routes on external app
   */
  async start(): Promise<void> {
    // If external app was provided in constructor, register routes on it
    if (this.externalApp) {
      this.registerRoutes(this.externalApp);
      return;
    }

    // Standalone mode: create own Express server
    const app = express();
    app.use(express.json());

    this.registerRoutes(app);

    await new Promise<void>((resolve, reject) => {
      const protocol = getProtocol(this.tls);
      const server = createServerListener(app, this.tls);
      this.standaloneServer = server;

      server.listen(this.port, this.host);
      server.once('listening', () => {
        // The port bound, not the one configured: 0 is the system's choice.
        const port = this.listeningPort() ?? this.port;
        console.error(
          `[StreamableHttpServer] Server started on ${this.host}:${port}`,
        );
        console.error(
          `[StreamableHttpServer] Endpoint: ${protocol}://${this.host}:${port}${this.path}`,
        );
        resolve();
      });
      server.once('error', (error: Error) => reject(error));
    });
  }

  /**
   * The shutdown's first step, in the latch's tick: the pool stops
   * admitting — every later request is answered `503`.
   */
  beginShutdown(): void {
    this.pool.stopAdmitting();
    // Every listen ends with its empty result; every held answer is sent.
    this.listens.closeAll();
  }

  /**
   * The port the standalone listener is bound to — the system's choice when
   * the configured port is 0 — while it listens; undefined before the start,
   * after the stop and on an external app.
   */
  listeningPort(): number | undefined {
    const address = this.standaloneServer?.address();
    return address !== null && typeof address === 'object'
      ? address.port
      : undefined;
  }

  /** Stops taking connections. Embedded on an external app there is no listener of its own. */
  stopListening(): void {
    const server = this.standaloneServer;
    if (server) {
      this.standaloneServer = undefined;
      this.stoppedListener = server;
      server.close();
      server.closeIdleConnections();
    }
  }

  /**
   * The launcher's shutdown, after the logoffs (lib's
   * `installTransportShutdown`), and `stop()`: nothing is answered any more —
   * the connections still open on the stopped listener (a request whose tool
   * was interrupted, a client's idle keep-alive) are closed, so none keeps
   * the process alive.
   */
  releaseConnections(): void {
    this.stoppedListener?.closeAllConnections();
    this.stoppedListener = undefined;
  }

  /**
   * For a host that stops the server itself (embedded): admission stops, the
   * listener closes, then the pool's shutdown (no timer). Rejects with what
   * could not be undone. A launcher's shutdown does not run this: it logs
   * every owned connection off at once and interrupts the running tools
   * (lib's `installTransportShutdown`).
   */
  async stop(): Promise<void> {
    this.beginShutdown();
    this.stopListening();
    const failures = await this.pool.shutdown();
    this.releaseConnections();
    if (failures.length) {
      throw new Error(`state cleanup failed: ${failures.join('; ')}`);
    }
  }

  private createPerRequestServer(): PerRequestServerApi {
    class PerRequestServer extends BaseMcpServer {
      constructor(
        private readonly registry: IHandlersRegistry,
        version: string,
        logger: Logger,
        state: {
          systemType?: SapEnvironment | undefined;
          systemTypeFromEnvironment?: false;
          stateIdleMinutes?: number | undefined;
          sessionKeepAliveMs?: number | undefined;
          stateLogger?: StateLogger;
          isStateHandleTaken?: (handle: string) => boolean;
          backgroundRuns?: IBackgroundRuns;
          accessChecks?: IAccessChecks;
          abapGitRestrictions?: AbapGitRestrictionSignal;
          backgroundRunOwner?: BackgroundRunOwner;
          scriptRunOwner?: ScriptRunOwner;
          allowTemporaryObjects?: boolean;
          scriptWrites?: boolean;
          sapAnswerStrategy?: SapAnswerStrategy;
          lineMatchStrategy?: LineMatchStrategy;
          codeAnalyzer?: CodeAnalyzerFactory;
          partsPerEnvelope?: number;
          requestsInFlight?: number;
          sqlLineBreak?: SqlLineBreak;
          batch?: InstanceBatch;
          envelopes?: InstanceEnvelopes;
          heldLocks?: HeldLocks;
          longSession?: LongSession;
          liveSessionKeys: LiveSessionKeys;
          readBuffer: InstanceReadBuffer | false;
          structuredContent: boolean;
          toolAnnotations?: ToolAnnotationsOption;
          adtHeaderPairs?: AdtHeaderPairs;
          resourceProviders?: readonly ResourceProvider[];
          startSelections: StartSelections;
          toolPrompts: boolean;
          providerPrompts?: ReadonlySet<string>;
          profileSwitch?: ToolProfileSwitch;
          profileRules?: ProfileRules | undefined;
          ownPrompts?: OwnPromptsHost | undefined;
          instructionScope: InstructionScope;
          toolSetKind?: 'core' | 'compact';
        },
      ) {
        // A transport per request: the client's disconnect closes that
        // transport and ends no call — an admitted call goes on to its end —
        // but inside a long session, where a waiting script run's call is
        // stopped by the close of its own response or by the client's
        // `notifications/cancelled` (`cancelRequest`). The instance's calls
        // end with its close or the process shutdown.
        super({
          name: 'mcp-abap-adt',
          version,
          logger,
          ...state,
          transportCloseEndsSession: false,
          // The pool routes a call by its `state_handle` argument: every
          // tool declares it, so a client that sets no header can send it.
          stateHandleArgument: true,
          // A native resource request carries no state_handle: the
          // providers' entries alone (spec §5).
          nativeResources: 'http',
          // The buffer serves a kept instance only: a one-request call
          // could never use what it keeps, so it reads whole.
          readBufferOnlyWhileHolding: true,
          // The responsible rules, once, when the instance's connection is
          // created: kept with it in the pool.
          systemContextResolver: defaultSystemContextResolver,
          systemContextRules: responsibleRules,
        });
        this.registerHandlers(this.registry);
      }

      public useConnectionContext(context: ConnectionContext): void {
        this.setConnectionContext(context);
      }

      public useRequestHandle(carried: boolean): void {
        this.setRequestHandle(carried);
      }

      /**
       * A pooled instance ends with its state: after the idle bound's stop,
       * whatever its undo answered, every connection it owns is closed with
       * a logoff — not only the state's own.
       */
      protected override idleStopped(): Promise<void> {
        return this.terminalClose();
      }

      /**
       * A long session's close, started by the pool once the close call's
       * answer is written: lib's instance close, one per instance.
       */
      public instanceClose(): Promise<void> {
        return closeInstance(this);
      }
    }
    // The family the instructions name: the registry's declared one.
    const toolSetKind = toolSetKindOf(this.handlersRegistry);
    return new PerRequestServer(
      this.handlersRegistry,
      this.version,
      this.logger,
      {
        // Every pooled instance builds for the server's kind.
        systemType: this.systemType,
        // The server's one kind, fixed at its construction: never re-read.
        systemTypeFromEnvironment: false,
        stateIdleMinutes: this.stateIdleMinutes,
        // A kept instance's connection stays alive until its state ends; an
        // instance that holds nothing leaves the pool after its request.
        sessionKeepAliveMs: this.sessionKeepAliveMs,
        stateLogger: this.stateLogger,
        // A handle the pool already files is drawn again.
        isStateHandleTaken: this.pool.isHandleTaken,
        ...(this.sapAnswerStrategy !== undefined && {
          sapAnswerStrategy: this.sapAnswerStrategy,
        }),
        ...(this.lineMatchStrategy !== undefined && {
          lineMatchStrategy: this.lineMatchStrategy,
        }),
        ...(this.codeAnalyzer !== undefined && {
          codeAnalyzer: this.codeAnalyzer,
        }),
        ...(this.partsPerEnvelope !== undefined && {
          partsPerEnvelope: this.partsPerEnvelope,
        }),
        ...(this.requestsInFlight !== undefined && {
          requestsInFlight: this.requestsInFlight,
        }),
        ...(this.sqlLineBreak !== undefined && {
          sqlLineBreak: this.sqlLineBreak,
        }),
        ...(this.instanceAccessChecks !== undefined && {
          accessChecks: this.instanceAccessChecks,
        }),
        ...(this.instanceAbapGitRestrictions !== undefined && {
          abapGitRestrictions: this.instanceAbapGitRestrictions,
        }),
        ...(this.backgroundRunsStore !== undefined && {
          backgroundRuns: this.backgroundRunsStore,
          // The running runs' owner is this server's, shared by every
          // instance it makes: a discard reaching any of them cancels.
          backgroundRunOwner: this.runOwner,
        }),
        // The process's script runs: one owner for every instance.
        ...(this.instanceScriptRunOwner !== undefined && {
          scriptRunOwner: this.instanceScriptRunOwner,
        }),
        allowTemporaryObjects: this.instanceAllowTemporaryObjects,
        scriptWrites: this.instanceScriptWrites,
        // Batch mode: this pooled instance's own, never shared with another.
        ...(this.batchSettings !== undefined && {
          batch: new InstanceBatch(this.batchSettings),
          // The read envelopes: this instance's own, never shared.
          envelopes: new InstanceEnvelopes(this.batchSettings),
        }),
        // An instance lasts one request unless its long session is open: a
        // lock is taken only inside one (spec §1.2), so the write and the
        // unlock under it reach this instance (and its SAP session) by the
        // session's state_handle; the refusal names it.
        heldLocks: new HeldLocks({ routedByStateHandle: true }),
        // The long session the model opens: while open the pool keeps this
        // instance, and its SAP connection serves every call carrying its
        // state_handle; outside it no call creates state.
        longSession: new LongSession(),
        // The live session keys: this server's, shared by every instance.
        liveSessionKeys: this.instanceSessionKeys,
        // The read buffer: this pooled instance's own, made with it; it
        // serves only the calls made while the instance holds state (a long
        // session, a handle-routed kept instance) and ends with it.
        readBuffer: this.makeReadBuffer(),
        structuredContent: this.structuredAnswersEnabled,
        ...(this.toolAnnotations !== undefined && {
          toolAnnotations: this.toolAnnotations,
        }),
        // The corrected header pairs: the process's, shared by every
        // instance.
        adtHeaderPairs: this.adtHeaderPairs,
        ...(this.instanceResourceProviders !== undefined && {
          resourceProviders: this.instanceResourceProviders,
        }),
        // Selected once for the server: an instance takes it.
        startSelections: this.instanceStartSelections,
        toolPrompts: this.instanceToolPrompts,
        ...(this.instanceProviderPrompts !== undefined && {
          providerPrompts: this.instanceProviderPrompts,
        }),
        profileRules: this.instanceProfileRules,
        ownPrompts: this.instanceOwnPrompts,
        ...(this.instanceProfileSwitch !== undefined && {
          profileSwitch: this.instanceProfileSwitch,
        }),
        // The instructions name a run only where the model is served one,
        // and the profile of the start.
        instructionScope: {
          scriptRuns:
            this.instanceScriptRunOwner !== undefined &&
            modelRunServed(this.handlersRegistry),
          profile: this.instanceProfile,
        },
        ...(toolSetKind !== undefined && { toolSetKind }),
      },
    );
  }
}

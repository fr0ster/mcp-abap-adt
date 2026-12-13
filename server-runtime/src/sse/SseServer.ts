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
  CodeAnalyzerFactory,
  ConnectionContext,
  IBackgroundRuns,
  IHttpApplication,
  InstanceReadBuffer,
  LineMatchStrategy,
  ReadBufferSettings,
  ResourceProvider,
  RouteRegistrationOptions,
  SapAnswerStrategy,
  ScriptRunOwner,
} from '@mcp-abap-adt/lib/embeddable';
import {
  AdtHeaderPairs,
  BackgroundRunOwner,
  BaseMcpServer,
  closeInstance,
  InstanceBatch,
  InstanceEnvelopes,
  readBufferMaker,
  sessionKeepAliveMsOf,
  sessionStoresOf,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type IHandlersRegistry,
  type SapEnvironment,
  statedEnvironment,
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
  type RequestContext,
  requestContextFromHeaders,
  runWithRequestContext,
} from '@mcp-abap-adt/lib/request-context';
import {
  HeldLocks,
  isLatched,
  LiveSessionKeys,
  type StateLogger,
  stateIdleMinutesOf,
  stateLoggerOf,
} from '@mcp-abap-adt/lib/state';
import { jsonAt, jsonOf } from '@mcp-abap-adt/lib/utils';
import type { Logger } from '@mcp-abap-adt/logger';
import { responsibleRules } from '@mcp-abap-adt/responsible-rules';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import express, { type Request, type Response } from 'express';
import { RUNTIME_VERSION } from '../runtimeVersion.js';
import { SdkTransport } from '../sdkTransport.js';
import { toolSetKindOf } from '../toolSetKind.js';

export interface SseServerOptions {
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
   * Batch mode: each SSE connection's instance gets an `InstanceBatch` of
   * its own, created with these settings (the launcher's). Absent: no
   * instance has one, and the batch tools answer `batch_mode_unavailable`.
   */
  batch?: { keepRawParts: boolean; openEnvelopes?: number | undefined };
  /**
   * The read buffer of each SSE connection's instance (ARCHITECTURE.md "Transport Servers"): its bound in
   * megabytes, each instance's own, never shared; `false`: none, every
   * read is whole. Absent: on, unbounded. A bound that
   * is not a positive whole number is refused at construction.
   */
  readBuffer?: ReadBufferSettings | undefined;
  structuredContent?: boolean | undefined;
  /**
   * The tools' MCP annotations (`--read-only-hint-actions`): `readOnlyHint`
   * lists the tools registered with `readOnlyHint: true`; `[]` none.
   * Absent: the run tools of the read-only sets. A value pattern is refused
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
   * @default 3001
   */
  port?: number | undefined;
  /**
   * Path for SSE GET endpoint
   * @default "/sse"
   */
  ssePath?: string | undefined;
  /**
   * Path for POST messages endpoint
   * @default "/messages"
   */
  postPath?: string | undefined;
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
   * The owner of the process's script runs, handed to every stream's
   * instance (the launcher's: lib's `ScriptRunOwner` over
   * `@mcp-abap-adt/script-runs`): a run is read and stopped from any
   * stream of its owner; a stream's close stops the runs it started.
   * Absent: no script-run tool is listed.
   */
  scriptRunOwner?: ScriptRunOwner | undefined;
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
   * `BaseMcpServer`, spec §1), handed to every stream's instance: listed
   * and read by `ListResources` / `ReadResource`, and by the native MCP
   * resources — which serve the providers' entries alone here
   * (`nativeResources` `sse`). Absent: none.
   */
  resourceProviders?: readonly ResourceProvider[] | undefined;
}

type SessionEntry = {
  server: BaseMcpServer;
  transport: SSEServerTransport;
  /**
   * What the session's headers state (x-sap-language, x-sap-responsible,
   * x-sap-master-system), scoped around each POST dispatch (#110).
   */
  requestContext: RequestContext;
};

/**
 * The SSE server: a `GET` opens a connection and builds one
 * `BaseMcpServer` for it, whose source is that `GET`'s `x-sap-*` headers
 * (lib's `headerSource`) — one per connection, shared with no other and
 * outliving none. A `POST` is routed by its `sessionId` alone: its own
 * `x-sap-*` headers are not read. A `GET` without credentials, and a `GET` or
 * a `POST` carrying `x-mcp-destination`, are answered `400`.
 *
 * Supports two modes:
 * 1. Standalone mode: Creates its own Express server (when no app option provided)
 * 2. Embedded mode: Registers routes on external app (when app option provided)
 */
export class SseServer {
  private readonly host: string;
  private readonly port: number;
  private readonly ssePath: string;
  private readonly postPath: string;
  private readonly sessions = new Map<string, SessionEntry>();
  /**
   * Every connection from its `GET` until its close settled — being set up,
   * open, or closing — with its one cleanup (the instance close): a
   * shutdown runs it for the open ones and joins the ones already closing
   * A close that settled before the shutdown is only logged.
   */
  private readonly connections = new Map<
    BaseMcpServer,
    { sessionId: string; close: () => Promise<void> }
  >();
  private readonly logger: Logger;
  private readonly version: string;
  private readonly externalApp?: IHttpApplication | undefined;
  private standaloneServer?: HttpServer | HttpsServer | undefined;
  /** The listener stopped, until its last connections are closed after the last step. */
  private stoppedListener?: HttpServer | HttpsServer | undefined;
  private readonly tls?: TlsConfig | undefined;
  private readonly allowedHosts?: string[] | undefined;
  private readonly allowedOrigins?: string[] | undefined;
  private readonly enableDnsRebindingProtection?: boolean | undefined;
  private readonly stateIdleMinutes?: number | undefined;
  /** Each stream's instance's keep-alive interval (`sessionKeepAliveMs`). */
  private readonly sessionKeepAliveMs?: number | undefined;
  private readonly stateLogger: StateLogger;
  private readonly backgroundRuns: IBackgroundRuns | undefined;
  private readonly scriptRunOwner: ScriptRunOwner | undefined;
  /**
   * The live session keys: each stream's instance is a long session, its
   * key minted with the instance and retired when the stream closes.
   */
  private readonly liveSessionKeys: LiveSessionKeys;
  private readonly accessChecks: IAccessChecks | undefined;
  private readonly abapGitRestrictions: AbapGitRestrictionSignal | undefined;
  private readonly sapAnswerStrategy: SapAnswerStrategy | undefined;
  private readonly lineMatchStrategy: LineMatchStrategy | undefined;
  private readonly codeAnalyzer: CodeAnalyzerFactory | undefined;
  private readonly partsPerEnvelope: number | undefined;
  private readonly requestsInFlight: number | undefined;
  private readonly sqlLineBreak: SqlLineBreak | undefined;
  /** The resource providers every stream's instance serves (`resourceProviders`). */
  private readonly instanceResourceProviders:
    | readonly ResourceProvider[]
    | undefined;
  /** The SAP system type every stream's instance builds for. */
  private readonly systemType: SapEnvironment | undefined;
  /** The running background runs' owner: this server's, shared by every stream's instance. */
  private readonly runOwner = new BackgroundRunOwner();
  private readonly batchSettings:
    | { keepRawParts: boolean; openEnvelopes?: number | undefined }
    | undefined;
  /** The corrected header pairs: the process's, shared by every stream's instance. */
  private readonly adtHeaderPairs = new AdtHeaderPairs();
  /** Makes each stream's instance its own read buffer (or none). */
  private readonly structuredAnswersEnabled: boolean;
  private readonly toolAnnotations: ToolAnnotationsOption | undefined;
  private readonly makeReadBuffer: () => InstanceReadBuffer | false;

  constructor(
    private readonly handlersRegistry: IHandlersRegistry,
    opts?: SseServerOptions,
  ) {
    // One kind per server, fixed here: the stated `systemType`, else
    // `SAP_SYSTEM_TYPE` as it is now; every stream's instance takes it.
    this.systemType =
      opts?.systemType ?? statedEnvironment(process.env.SAP_SYSTEM_TYPE);
    this.host = opts?.host ?? '127.0.0.1';
    this.port = opts?.port ?? 3001;
    this.ssePath = opts?.ssePath ?? '/sse';
    this.postPath = opts?.postPath ?? '/messages';
    this.logger = opts?.logger ?? noopLogger;
    this.version = opts?.version ?? RUNTIME_VERSION;
    this.externalApp = opts?.app;
    this.tls = opts?.tls;
    // Incomplete DNS-rebinding settings check nothing: refused here.
    refuseIncompleteDnsRebinding(opts ?? {});
    // The listener's own options beside an embedder's app: read by nothing.
    refuseListenerOptionsBesideApp(opts ?? {});
    this.allowedHosts = opts?.allowedHosts;
    this.allowedOrigins = opts?.allowedOrigins;
    this.enableDnsRebindingProtection = opts?.enableDnsRebindingProtection;
    // Refused here, at startup, rather than at a session's first request.
    this.stateIdleMinutes =
      opts?.stateIdleMinutes === undefined
        ? undefined
        : stateIdleMinutesOf(opts.stateIdleMinutes, 'stateIdleMinutes');
    // Refused here, at startup, rather than at a stream's first connection.
    this.sessionKeepAliveMs =
      opts?.sessionKeepAliveMs === undefined
        ? undefined
        : sessionKeepAliveMsOf(opts.sessionKeepAliveMs, 'sessionKeepAliveMs');
    // From the options as given: the silent default of `this.logger` is never the state's.
    this.stateLogger = stateLoggerOf(opts ?? {});
    this.backgroundRuns = opts?.backgroundRuns;
    this.scriptRunOwner = opts?.scriptRunOwner;
    this.liveSessionKeys =
      opts?.liveSessionKeys ??
      new LiveSessionKeys({
        logger: this.stateLogger,
        stores: sessionStoresOf({
          scriptRunOwner: opts?.scriptRunOwner,
          backgroundRuns: opts?.backgroundRuns,
        }),
      });
    this.accessChecks = opts?.accessChecks;
    this.abapGitRestrictions = opts?.abapGitRestrictions;
    this.sapAnswerStrategy = opts?.sapAnswerStrategy;
    this.lineMatchStrategy = opts?.lineMatchStrategy;
    this.codeAnalyzer = opts?.codeAnalyzer;
    this.partsPerEnvelope = opts?.partsPerEnvelope;
    this.requestsInFlight = opts?.requestsInFlight;
    this.sqlLineBreak = opts?.sqlLineBreak;
    this.instanceResourceProviders = opts?.resourceProviders;
    this.batchSettings =
      opts?.batch === undefined
        ? undefined
        : {
            keepRawParts: opts.batch.keepRawParts === true,
            openEnvelopes: opts.batch.openEnvelopes,
          };
    // The bound is refused here, at startup, rather than at a stream's GET.
    this.makeReadBuffer = readBufferMaker(opts?.readBuffer);
    this.structuredAnswersEnabled = opts?.structuredContent === true;
    // A value pattern is refused here, at startup.
    readOnlyHintOption(opts?.toolAnnotations);
    this.toolAnnotations = opts?.toolAnnotations;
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
    // Health check endpoint — lightweight, no MCP protocol logic
    app.get('/mcp/health', (_req: Request, res: Response) => {
      res.json({
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        version: this.version,
        transport: 'sse',
        activeSessions: this.sessions.size,
      });
    });

    const dnsOpts = {
      enable: this.enableDnsRebindingProtection,
      allowedHosts: this.allowedHosts,
      allowedOrigins: this.allowedOrigins,
    };

    app.get(
      this.ssePath,
      withDnsRebindingProtection(async (req: Request, res: Response) => {
        await this.handleGet(req, res);
      }, dnsOpts),
    );

    app.post(
      this.postPath,
      withDnsRebindingProtection(async (req: Request, res: Response) => {
        const url = new URL(req.originalUrl, `http://${req.headers.host}`);
        await this.handlePost(req, res, url);
      }, dnsOpts),
    );

    console.error(`[SseServer] Routes registered on external app`);
    console.error(`[SseServer] SSE endpoint: ${this.ssePath}`);
    console.error(`[SseServer] POST endpoint: ${this.postPath}`);
  }

  /**
   * Get the configured SSE endpoint path
   */
  getSsePath(): string {
    return this.ssePath;
  }

  /**
   * Get the configured POST endpoint path
   */
  getPostPath(): string {
    return this.postPath;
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
        console.error(`[SseServer] Server started on ${this.host}:${port}`);
        console.error(
          `[SseServer] SSE endpoint: ${protocol}://${this.host}:${port}${this.ssePath}`,
        );
        console.error(
          `[SseServer] POST endpoint: ${protocol}://${this.host}:${port}${this.postPath}`,
        );
        resolve();
      });
      server.once('error', (error: Error) => reject(error));
    });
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
   * For a host that stops the server itself (embedded): the listener
   * closes, then every connection's instance close — its connections logged
   * off at once, its calls interrupted (no tool awaited, no timer). A
   * launcher's shutdown does not run this: it logs every connection the
   * process owns off at once and interrupts every running tool (lib's
   * `installTransportShutdown`).
   */
  async stop(): Promise<void> {
    this.stopListening();
    await this.closeAll();
    this.releaseConnections();
  }

  /** The instance close of every connection, joined where one runs already. */
  private async closeAll(): Promise<void> {
    await Promise.all([...this.connections.values()].map((c) => c.close()));
  }

  /**
   * A stream's instance, on the server's settings: the process's owners
   * (background runs, script runs) and header pairs shared, its batch
   * state, envelopes, locks and read buffer its own. The GET gives it its
   * connection source (`init`).
   */
  private createSessionServer() {
    class SessionServer extends BaseMcpServer {
      constructor(
        private readonly registry: IHandlersRegistry,
        readonly loggerImpl: Logger,
        readonly ver: string,
        state: {
          systemType?: SapEnvironment | undefined;
          systemTypeFromEnvironment?: false;
          stateIdleMinutes?: number | undefined;
          sessionKeepAliveMs?: number | undefined;
          stateLogger?: StateLogger;
          backgroundRuns?: IBackgroundRuns;
          accessChecks?: IAccessChecks;
          abapGitRestrictions?: AbapGitRestrictionSignal;
          backgroundRunOwner?: BackgroundRunOwner;
          scriptRunOwner?: ScriptRunOwner;
          liveSessionKeys: LiveSessionKeys;
          sapAnswerStrategy?: SapAnswerStrategy;
          lineMatchStrategy?: LineMatchStrategy;
          codeAnalyzer?: CodeAnalyzerFactory;
          partsPerEnvelope?: number;
          requestsInFlight?: number;
          sqlLineBreak?: SqlLineBreak;
          batch?: InstanceBatch;
          envelopes?: InstanceEnvelopes;
          heldLocks: HeldLocks;
          readBuffer: InstanceReadBuffer | false;
          structuredContent: boolean;
          toolAnnotations?: ToolAnnotationsOption;
          adtHeaderPairs?: AdtHeaderPairs;
          resourceProviders?: readonly ResourceProvider[];
          toolSetKind?: 'core' | 'compact';
        },
      ) {
        super({
          name: 'mcp-abap-adt-sse',
          version: ver,
          logger: loggerImpl,
          ...state,
          // A native resource request names no session: the providers'
          // entries alone (spec §5).
          nativeResources: 'sse',
          // The responsible rules, once per stream, when its connection is
          // created.
          systemContextResolver: defaultSystemContextResolver,
          systemContextRules: responsibleRules,
        });
      }

      init(connectionContext: ConnectionContext) {
        this.setConnectionContext(connectionContext);
        this.registerHandlers(this.registry);
      }
    }

    // The family the instructions name: the registry's declared one.
    const toolSetKind = toolSetKindOf(this.handlersRegistry);
    return new SessionServer(this.handlersRegistry, this.logger, this.version, {
      // Every stream's instance builds for the server's kind.
      systemType: this.systemType,
      // The server's one kind, fixed at its construction: never re-read.
      systemTypeFromEnvironment: false,
      stateIdleMinutes: this.stateIdleMinutes,
      // The stream's held connection is kept alive while the stream is open.
      sessionKeepAliveMs: this.sessionKeepAliveMs,
      stateLogger: this.stateLogger,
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
      ...(this.accessChecks !== undefined && {
        accessChecks: this.accessChecks,
      }),
      ...(this.abapGitRestrictions !== undefined && {
        abapGitRestrictions: this.abapGitRestrictions,
      }),
      ...(this.backgroundRuns !== undefined && {
        backgroundRuns: this.backgroundRuns,
        // The running runs' owner is this server's, shared by every
        // instance it makes: a discard reaching any of them cancels.
        backgroundRunOwner: this.runOwner,
      }),
      // The process's script runs: one owner for every stream.
      ...(this.scriptRunOwner !== undefined && {
        scriptRunOwner: this.scriptRunOwner,
      }),
      // The live session keys: this server's, shared by every stream's
      // instance; the stream's close retires its instance's key.
      liveSessionKeys: this.liveSessionKeys,
      // Batch mode: this connection's own, never shared with another.
      ...(this.batchSettings !== undefined && {
        batch: new InstanceBatch(this.batchSettings),
        // The read envelopes: this instance's own, never shared.
        envelopes: new InstanceEnvelopes(this.batchSettings),
      }),
      // The locks this connection's instance took: a write, a delete or
      // an unlock under a lock_handle is sent only under one it holds.
      heldLocks: new HeldLocks(),
      // The read buffer: this connection's instance's own, never shared.
      readBuffer: this.makeReadBuffer(),
      structuredContent: this.structuredAnswersEnabled,
      ...(this.toolAnnotations !== undefined && {
        toolAnnotations: this.toolAnnotations,
      }),
      adtHeaderPairs: this.adtHeaderPairs,
      ...(this.instanceResourceProviders !== undefined && {
        resourceProviders: this.instanceResourceProviders,
      }),
      ...(toolSetKind !== undefined && { toolSetKind }),
    });
  }

  private async handleGet(req: Request, res: Response): Promise<void> {
    // The shutdown began: no new connection (embedded hosts keep their
    // listener; a launcher's is closed already).
    if (isLatched()) {
      if (!res.headersSent)
        res.writeHead(503).end('the server is shutting down');
      return;
    }
    // The connection's source, from this GET's x-sap-* headers alone; a
    // header this server no longer serves is refused, never ignored.
    let context: ConnectionContext;
    try {
      context = headerContext(req.headers);
    } catch (error) {
      this.answerFailure(res, error);
      return;
    }

    this.logger.debug('SSE GET: credentials from x-sap-* headers');

    const server = this.createSessionServer();
    server.init(context);

    const transport = new SSEServerTransport(this.postPath, res);
    const sessionId = transport.sessionId;

    console.error(`[SSE GET] Created session ${sessionId}`);
    // Capture what the session states (x-sap-language, x-sap-responsible,
    // x-sap-master-system) once at connection time; it is scoped around each
    // POST dispatch below so it never leaks into other sessions via a
    // process-global cache (#110).
    const requestContext = requestContextFromHeaders(req.headers);

    // The close tracking comes first, before the first setup await: the response's close, the stream's failure and a rejected
    // connect all reach this one cleanup — the instance close, once.
    let cleanup: Promise<void> | undefined;
    const close = (): Promise<void> => {
      cleanup ??= this.closeConnection(sessionId, server);
      return cleanup;
    };
    this.connections.set(server, { sessionId, close });
    res.on('close', () => {
      console.error(`[SSE CLOSE] Connection closed for session ${sessionId}`);
      void close();
    });
    res.on('error', () => {
      void close();
    });

    try {
      await server.connect(new SdkTransport(transport));
      this.logger.debug(`SSE GET: server connected for session ${sessionId}`);
    } catch (error) {
      this.logger.error(
        `SSE GET: failed to connect for session ${sessionId}: ${this.failureWords(error)}`,
      );
      if (!res.headersSent) {
        res.writeHead(500).end('Internal Server Error');
      }
      void close();
      return;
    }

    // An instance whose connection closed during setup is never published.
    if (cleanup !== undefined) return;
    this.sessions.set(sessionId, { server, transport, requestContext });
    console.error(
      `[SSE GET] Session stored, total sessions: ${this.sessions.size}`,
    );
  }

  /**
   * One connection's cleanup — the client closed its stream, as a
   * stdio client closes stdin: the session leaves the routing map first
   * (main's: a later `POST` for it is an unknown session), then the instance
   * close — the instance latch, its connections logged off at once and its
   * running and queued calls interrupted in the same tick (no tool awaited),
   * its state let go, its MCP server and stream closed.
   */
  private async closeConnection(
    sessionId: string,
    server: BaseMcpServer,
  ): Promise<void> {
    if (this.sessions.get(sessionId)?.server === server) {
      this.sessions.delete(sessionId);
    }
    try {
      await closeInstance(server);
    } finally {
      this.connections.delete(server);
    }
  }

  private async handlePost(
    req: Request,
    res: Response,
    url?: URL,
  ): Promise<void> {
    // A header this server no longer serves is refused on a POST too; the
    // POST's own x-sap-* headers are not read (the connection's are its GET's).
    try {
      refuseDestinationHeader(req.headers);
    } catch (error) {
      this.answerFailure(res, error);
      return;
    }

    const header = req.headers['x-session-id'];
    const sessionId =
      url?.searchParams.get('sessionId') ||
      (typeof header === 'string' ? header : undefined) ||
      '';

    // express.json()'s parse, checked once as JSON: typed from here on.
    const isPing = jsonAt(jsonOf(req.body), 'method') === 'ping';

    if (!isPing) {
      console.error(
        `[SSE POST] sessionId=${sessionId}, activeSessions=${this.sessions.size}, keys=[${Array.from(this.sessions.keys()).join(', ')}]`,
      );
    }

    const entry = this.sessions.get(sessionId);
    if (!entry) {
      console.error(
        `[SSE POST] Invalid session ${sessionId} - session not found!`,
      );
      res.writeHead(400).end('Invalid session');
      return;
    }

    // Pass pre-parsed body from express.json() middleware (like reference implementation)
    // express.json() already read and parsed the body into req.body
    if (!isPing) {
      console.error(
        `[SSE POST] Calling handlePostMessage with req.body for session ${sessionId}`,
      );
    }

    try {
      await runWithRequestContext({ ...entry.requestContext }, () =>
        entry.transport.handlePostMessage(req, res, req.body),
      );
      if (!isPing) {
        console.error(
          `[SSE POST] Successfully processed for session ${sessionId}`,
        );
      }
    } catch (error) {
      // Fixed words and what the reader makes of it — never its message.
      console.error(
        `[SSE POST] FAILED for session ${sessionId}: ${this.failureWords(error)}`,
      );
      if (!res.headersSent) {
        res.writeHead(500).end('Internal Server Error');
      }
    }
  }

  /**
   * What a log line says of a thrown value: `logFields` of the failure the
   * reader knows, else its class only — a message may quote a file.
   */
  private failureWords(error: unknown): string {
    const answer = requestFailureAnswer(error);
    return answer.logLine ?? errorClassOf(error);
  }

  /** A request refused or failed: the refusal's words (400), the reader's, or as before. */
  private answerFailure(res: Response, error: unknown): void {
    const answer = requestFailureAnswer(error);
    if (answer.logLine !== undefined) console.error(answer.logLine);
    if (answer.known) {
      console.error(`[SSE] FAILED: ${answer.text}`);
    } else {
      // No words for it: its class only — a message may quote a file (H4).
      console.error(`[SSE] FAILED: ${errorClassOf(error)}`);
    }
    if (!res.headersSent) {
      res.status(answer.status).send(answer.text);
    }
  }
}

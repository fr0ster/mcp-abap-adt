import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import { BaseMcpServer } from '../../embeddable/BaseMcpServer';
import type { HandlerContext } from '../../handlers/interfaces';
import type { AbapGitRestrictionSignal } from '../../lib/abapGit/admission';
import {
  type ApprovedEndpointConfig,
  parseApprovedEndpoints,
} from '../../lib/abapGit/approvedEndpoints';
import type { IAccessChecks } from '../../lib/access/accessChecks';
import type { AdtHeaderPairs } from '../../lib/adtHeaders/AdtHeaderPairs';
import type { IBackgroundRuns } from '../../lib/backgroundRuns/contract';
import type { InstanceBatch } from '../../lib/batch/InstanceBatch';
import type { InstanceEnvelopes } from '../../lib/batch/InstanceEnvelopes';
import { noopLogger } from '../../lib/handlerLogger';
import { BackgroundRunHandlersGroup } from '../../lib/handlers/groups/BackgroundRunHandlersGroup';
import { DataHandlersGroup } from '../../lib/handlers/groups/DataHandlersGroup';
import { HighLevelHandlersGroup } from '../../lib/handlers/groups/HighLevelHandlersGroup';
import { ReadOnlyHandlersGroup } from '../../lib/handlers/groups/ReadOnlyHandlersGroup';
import { RuntimeRunHandlersGroup } from '../../lib/handlers/groups/RuntimeRunHandlersGroup';
import { SearchHandlersGroup } from '../../lib/handlers/groups/SearchHandlersGroup';
import { SystemHandlersGroup } from '../../lib/handlers/groups/SystemHandlersGroup';
import {
  type IReadOnlyDedupStrategy,
  NoDedupStrategy,
} from '../../lib/handlers/groups/strategies/index';
import type {
  IHandlerGroup,
  IHandlersRegistry,
  SapEnvironment,
} from '../../lib/handlers/interfaces';
import { noConnection } from '../../lib/handlers/noConnection';
import {
  CompositeHandlersRegistry,
  toolSetKindOf,
} from '../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../lib/packageSessions';
import type {
  SystemContextResolver,
  SystemContextRules,
} from '../../lib/requestSystemResolution';
import type { ProfileRules } from '../../lib/resources/ownProfiles';
import type { ScriptRunOwner } from '../../lib/scriptRuns/owner';
import type { LineMatchStrategy } from '../../lib/search-source/lineMatch';
import type { SapAnswerStrategy } from '../../lib/search-source/readFailure';
import type { ReadBufferScope } from '../../lib/sourceParts/readBuffer';
import type { CodeAnalyzerFactory } from '../../lib/sourceParts/types';
import type { HeldLocks } from '../../lib/state/heldLocks';
import type { StateLogger } from '../../lib/state/InstanceState';
import type { StateIdleBound } from '../../lib/state/idleBound';
import type { LongSession } from '../../lib/state/longSession';
import type { LiveSessionKeys } from '../../lib/state/sessionKeys';
import type { IAdtSystemContext } from '../../lib/systemContext';

const DEFAULT_VERSION = process.env.npm_package_version ?? '1.0.0';

/**
 * A `BaseMcpServer` over an injected connection, for tests only: it builds
 * one server instance the way a test needs it (a connection given, a default
 * registry from `exposition`, or a registry given). No server of ours is this
 * class; an embedder uses `HandlerExporter`.
 */

/**
 * The 26.2.0 script-runs option: its owner and the script-run tools it states.: its owner and the script-run tools it states.
 *
 * @deprecated Give the script runs to `HandlerExporterOptions.scriptRuns`
 * (an owner and a strategy) and hand the server `createRegistry()`: the
 * registry carries them, on every channel the exporter serves.
 */
export interface TestScriptRuns {
  readonly owner: ScriptRunOwner;
  /** The full names (`RunScript`, …) or the compact ones (`HandlerScriptRun`, …). */
  readonly tools: 'full' | 'compact';
  /** `reads`: the run tagged `[read-only]`, as in the `-ro` sets; `all` otherwise. */
  readonly scope: 'all' | 'reads';
}

/** The options of {@link TestMcpServer} whichever registry it serves. */
export interface TestMcpServerBaseOptions {
  /**
   * ABAP connection to use for all handler calls
   * Injected by the consumer (its own connection, e.g. one built on the Cloud SDK)
   */
  connection: IAbapConnection;

  /**
   * A connection of its own for an operation that needs a new ABAP session:
   * RFC CreatePackage / LockPackage, DeletePackage with force_new_connection
   * (and a debug session's own connections). The connection is built by you,
   * with its credential. The factory receives no signal: a fresh connection
   * is made inside a started tool, and the server ends it with a logoff (at
   * the latest when the client closes or the process ends). A package lock's
   * and a debug session's connection outlive the request that opened them.
   * Once returned it is the server's: the server
   * connects it (`connect()`), holds it for the operation (or under the
   * package lock's handle), and closes it with `disconnect()` like its own.
   * Without it those operations are refused (`fresh_connection_unavailable`);
   * the server never builds one from the injected connection's configuration.
   * The latest injection of a connection object decides: the same object
   * injected again without a factory forgets the earlier one.
   */
  freshConnection?: () => Promise<IAbapConnection>;

  /**
   * Where background runs and their answers are kept: your strategy
   * (`IBackgroundRuns` — a store of your choosing, your own routing between
   * replicas; `@mcp-abap-adt/background-runs-memory`'s `InMemoryBackgroundRuns`
   * keeps them in this process's memory).
   * A run tool called with `background: true` runs on a connection of its
   * own — from `freshConnection` on an injected connection — and its answer
   * is handed to the strategy; a listed long tool runs in the background
   * with `background: true` (by default it answers in the call), and the
   * server serves the background-run tools beside any long
   * tool its registry carries. Without it, a code run's `background: true` and the
   * background-run tools are refused (`background_runs_unavailable`), and a
   * long tool answers in the call.
   */
  backgroundRuns?: IBackgroundRuns;
  /**
   * The process's script runs (`RunScript`, `StopScript`, `GetScriptRun`, or
   * compact's `HandlerScriptRun`, `HandlerScriptStop`, `HandlerScriptGet`):
   * `owner` is one `ScriptRunOwner` you create from a store (`IScriptRuns` —
   * `@mcp-abap-adt/script-runs`' `scriptRunOwner()` builds it over
   * `InMemoryScriptRuns` and that package's runner) and hand to every
   * instance you make, so a run started on one is read and stopped on
   * another. Each run works on a connection of its own, from
   * `freshConnection`. The instance's session-ending close stops the runs it
   * started; your process's shutdown calls `owner.killAll()`, which ends
   * every run's child at once.
   *
   * `tools` and `scope` state which script-run tools are added beside a
   * registry that carries none (yours, or the default one): the full names
   * or the compact ones, and `scope` `reads` tagging the run `[read-only]`
   * where your tools change nothing. The server infers neither from the
   * registry's names; a registry that already carries them (a shipped set)
   * is served as it is. Without `scriptRuns`, no script-run tool is listed.
   *
   * A registry that carries script runs (`HandlerExporter.createRegistry()`
   * of an exporter given `scriptRuns`) decides instead: this option is then
   * not read, and one `warn` line says so at construction.
   *
   * @deprecated Give the script runs to `HandlerExporterOptions.scriptRuns`
   * (an owner and a strategy, `IScriptTools`) and hand this server that
   * exporter's `createRegistry()`. It keeps working as in 26.2.0 (no
   * strategy asked, no embedder tools) where the registry carries none.
   */
  scriptRuns?: TestScriptRuns;
  /** What `mcp.writes` tells a script run (BaseMcpServer's `scriptWrites`). Absent: `false`. */
  scriptWrites?: boolean;
  /**
   * Not read since 26.5.1: a script run belongs to the long session that
   * started it — this instance's session —, never to a principal or a SAP
   * user; runs are kept, read and stopped per session.
   *
   * @deprecated Give each user of yours an instance (a session) of its own.
   */
  scriptRunPrincipal?: string;
  /**
   * The access checks every call of this server is checked by (spec
   * §3.2); one strategy for every instance it makes. Absent: none.
   */
  accessChecks?: IAccessChecks | undefined;
  /**
   * Which access restrictions the host configured, for the abapGit
   * admission: while allowed packages or requests are configured, link and
   * pull are refused (spec §4.3). `IAccessChecks` exposes only `check`, so
   * the host states it. Absent: none.
   */
  abapGitRestrictions?: AbapGitRestrictionSignal | undefined;
  /**
   * The approved git endpoints of this instance (spec §5.1, §5.2): each
   * remote URL with the user and the token SAP's abapGit is to send it, and
   * its trusted aliases — what stdio's endpoints file holds. A call whose
   * remote is one of them, exactly, goes with its credential; any other goes
   * without one. Checked when the instance is created: a URL or alias with
   * userinfo, a query or a fragment, or an empty user or token, throws
   * `ApprovedEndpointError`, naming the entry by its place, never a value.
   * One list for the instance: give each of your users an instance with
   * theirs. Absent: none — every abapGit call goes without a credential.
   */
  abapGitEndpoints?: readonly ApprovedEndpointConfig[] | undefined;

  /**
   * The system the injected connection reaches, as a key of your choosing,
   * when the connection answers no URL (`getBaseUrl()` answers `undefined`:
   * RFC). It names the system of a script run's connection identity (since
   * 26.5.1 a run belongs to its long session, not to a system or user); a
   * connection that answers a URL is named by it, and this is not read.
   * Without a URL and without it, script runs are refused
   * (`script_runs_unavailable`).
   */
  system?: string;

  /**
   * `SearchSource`'s SAP-answer strategy (DO22): what a SAP answer to a
   * failed read leads to (`'skip' | 'end' | 'throw'`), asked once per SAP
   * answer with its place. Only SAP answers reach it: a credential refusal
   * ends the call, a failed batch envelope and anything that is no SAP
   * answer are thrown, before any strategy. Absent: the shipped one,
   * `skipSapAnswers`.
   */
  sapAnswerStrategy?: SapAnswerStrategy;
  /**
   * `SearchSource`'s line-match strategy (DO24): which lines of a source are
   * hits. Absent: the shipped one, `substringLineMatch`.
   */
  lineMatchStrategy?: LineMatchStrategy;
  /**
   * The analyzer the source-parts reads call (`GetSourcePart`, the outline
   * views): `codeAnalyzer(client, connection)` builds it per call. Absent:
   * the shipped one, `shippedCodeAnalyzer`.
   */
  codeAnalyzer?: CodeAnalyzerFactory;
  /**
   * The consumer's bound on the parts (requests) one ADT batch envelope of a call
   * carries: a positive whole number, else the constructor throws. Absent: no
   * bound — a phase's independent reads go in one envelope.
   */
  partsPerEnvelope?: number;
  /**
   * The consumer's bound on the requests a call keeps in flight at once
   * where it reads several objects one request each: a positive whole
   * number, else the constructor throws. Absent: one at a time.
   */
  requestsInFlight?: number;
  /**
   * How the data tools send every line break of an SQL statement: `'crlf'`
   * or `'lf'`, the consumer's for the destination. Absent: nothing is
   * passed, and adt-clients sends CRLF (SAP_BASIS 751 needs it).
   */
  sqlLineBreak?: SqlLineBreak;

  /**
   * The corrected request header pairs of the systems this instance talks
   * to — `new AdtHeaderPairs()`, one an embedder may share between its
   * instances: a pair SAP answered `406`/`415` to, corrected by the server
   * (whatever connection it is given), is sent from then on to that system
   * for that operation. Absent: the instance keeps its own.
   */
  adtHeaderPairs?: AdtHeaderPairs;

  /**
   * The owner of this instance's batch state (batch mode), created by the
   * embedder for this instance alone — `new InstanceBatch({ keepRawParts })`
   * — never shared with another instance. Absent: the batch tools answer
   * `batch_mode_unavailable`.
   */
  batch?: InstanceBatch;

  /**
   * The owner of this instance's read envelopes, created by the embedder for
   * this instance alone — `new InstanceEnvelopes({ keepRawParts,
   * openEnvelopes })`, `openEnvelopes` the consumer's bound on the
   * envelopes one long session holds open (a positive whole number, else the owner's constructor
   * throws; absent, no bound) — never shared with another instance.
   * Absent: the envelope tools answer `envelopes_unavailable`.
   */
  envelopes?: InstanceEnvelopes;

  /**
   * The locks this instance takes, created by the embedder for this instance
   * alone — `new HeldLocks()` — never shared with another instance: compact
   * `HandlerLock` keeps the handle it answered there, and a write, a delete
   * or an unlock under a `lock_handle` is sent only under one it keeps.
   * Absent: the instance makes its own, as it is constructed. A host that
   * makes an instance per request and keeps a lock across requests hands
   * each request's instance the owner it keeps for that caller.
   */
  heldLocks?: HeldLocks;

  /**
   * The registry of live session keys (`LiveSessionKeys`), created by you
   * beside the stores you share and handed to every instance you make: the
   * instance is a long session, its key minted when it is constructed and
   * retired by its close (`closeInstance`), whose end then drops the
   * session's state from each store the registry was given. Absent: the
   * instance makes its own, with no store.
   */
  liveSessionKeys?: LiveSessionKeys;

  /**
   * The read buffer of the long session this instance serves: a scope the
   * embedder holds — `buffer.scope(<session key>)` of one
   * `new InstanceReadBuffer({ maxMegabytes })` the embedder keeps for the
   * session — handed to every instance of that session. The source-parts
   * reads (`GetSourcePart`, the outline views) keep what they fetched under
   * it and use it only when SAP answers `304` to the conditional request
   * standing for it; each call reads through it over its own HTTP
   * connection, so instances built per request with a new connection share
   * what the session kept (an envelope and an RFC connection read whole).
   * The session belongs to one SAP user: a scope is never handed to another
   * user's instances. Absent: no buffer, every read is whole.
   */
  readBuffer?: ReadBufferScope;
  structuredContent?: boolean;

  /**
   * Logger instance
   * @default defaultLogger
   */
  logger?: Logger | undefined;

  /**
   * Handlers registry to use
   * If not provided, default registry is created based on exposition option
   */
  handlersRegistry?: IHandlersRegistry;

  /**
   * Exposition levels to include when creating default registry.
   * `data` adds the data tools (`GetSqlQuery`, `GetTableContents`), which
   * are opt-in: no default names it. SAP API Policy FAQ v1.3 (June 2026),
   * Q33, says ADT APIs are not intended for reading application tables,
   * exporting business data or running SQL against SAP systems; whether to
   * serve them is the customer's decision.
   * @default ['readonly', 'high']
   */
  exposition?: ('readonly' | 'high' | 'system' | 'search' | 'data')[];

  /**
   * Server version
   * @default from package.json or '1.0.0'
   */
  version?: string;

  /**
   * System context (masterSystem, responsible, masterLanguage) of this
   * instance's calls, where the request states none: per instance, never
   * the process's (two instances keep their own). Without it, the process
   * configuration answers.
   */
  systemContext?: Partial<IAdtSystemContext>;

  /**
   * SAP system type for this server instance: the kind of every connection
   * it builds — the logon, a leftover session taken up or logged off, its
   * runtime file — and hands a tool, and which tools are registered via the
   * `available_in` filter (none stated: every tool is listed). It wins over
   * the process-global `SAP_SYSTEM_TYPE` env var, which answers only when
   * the option is absent.
   *
   * Use this when a single host serves multiple SAP systems (e.g., a proxy
   * that handles both OnPremise and cloud destinations per request) —
   * mutating `process.env.SAP_SYSTEM_TYPE` per instance is not safe.
   *
   * It also states the injected connection's kind, by which the rules
   * (`systemContextRules`) read its system's answer. The URL is never
   * consulted. Not required: what a missing kind means is the rules'.
   */
  systemType?: SapEnvironment;

  /**
   * Optional strategy that decides which further readonly handlers to hide
   * when overriding groups (high) are also exposed.
   *
   * Default: `NoDedupStrategy` — the readonly handlers as they are. Supply a
   * custom implementation for bespoke role-based rules.
   *
   * Whatever the strategy, a readonly tool with the same NAME as a tool of an
   * exposed high group (the object reads `Get<Type>`, GetUnitTestResult) is
   * registered once, from that group.
   */
  readOnlyDedupStrategy?: IReadOnlyDedupStrategy;

  /**
   * Asks the connection's system for the responsible person and master
   * system when the connection's parameters are made — before its first
   * tool. It answers only what the system said: an answer naming the user
   * (`responsible`, a non-blank string) is the information; `null`, an
   * answer without a user, or a throw other than a credential failure, is
   * no information. A credential failure (a chain failure, a `401`) is the
   * call's as it came, and its tool does not run. Default: none — nothing
   * is looked up. `defaultSystemContextResolver`
   * (`@mcp-abap-adt/lib/request-context`) asks `systeminformation`.
   */
  systemContextResolver?: SystemContextResolver | null;

  /**
   * The rules that make the connection's parameters — the responsible and
   * master system every call takes, the debugger's request user, a
   * background run's caller — from the lookup, once
   * (`@mcp-abap-adt/responsible-rules`, which the transports pass). A
   * refusal of theirs is the call's, and nothing is kept. Default: none —
   * the information is applied, no information leaves the configured
   * values as they are, and nothing is refused for it.
   */
  systemContextRules?: SystemContextRules | null;

  /**
   * The idle bound on held state (a debug session): it ends after this many
   * minutes without a tool call on this instance. A call in flight pauses
   * it; a listener's own background re-poll does not count. A whole number,
   * at least 30; anything else is refused at construction. `NO_IDLE_BOUND`
   * (exported from the embeddable entry): none — no timer is ever armed, and
   * held state ends only through its stop tool, `dispose()` /
   * `shutdownState()`, or the system; for a host that keeps the instance as
   * long as a session of its own.
   * @default 30
   */
  stateIdleMinutes?: StateIdleBound | undefined;

  /**
   * Whether the transport's close ends this instance's session — it is then
   * the instance's close (`closeInstance`): every connection the server owns
   * for it logged off at once, every live call interrupted, its state let
   * go. `false` for a host that connects a transport
   * per request: the client's disconnect closes that request's transport and
   * ends no call; the instance's close or the process shutdown does.
   * @default true
   */
  transportCloseEndsSession?: boolean;

  /**
   * Whether every tool's input schema declares an optional string
   * `state_handle` (a tool declaring its own keeps it as declared): stated by
   * a host whose instances last one request each and that routes a call to
   * the instance holding its long session by that argument, so a client that
   * sets no header can send it. The argument routes the call and reaches no
   * handler that did not declare it. Routing is the host's: this instance
   * only declares the argument. Absent: the schemas as the tools declare
   * them.
   */
  stateHandleArgument?: boolean | undefined;

  /**
   * The long session of this instance, created by the host for this
   * instance alone — `new LongSession()` — beside `stateHandleArgument: true`
   * and a registry holding the session tools (`SessionOpen` /
   * `SessionClose`, compact `HandlerSession`: the `http` transport's tool
   * sets). `SessionOpen` opens it and answers the instance's `stateHandle`;
   * a call that creates state is admitted only when the host stated that
   * its request carried a handle (`useRequestHandle(true)`, before the
   * request is dispatched), else refused `long_session_required`,
   * nothing sent; `SessionClose` asks for the instance's close
   * (`closeAsked()`). Keeping the instance while its session is open,
   * routing each call carrying the handle to it, answering an unknown handle
   * and closing the instance after `SessionClose` are the host's
   * (ARCHITECTURE.md, "TestMcpServer": the long session). Absent: the
   * instance is its long session, as before.
   */
  longSession?: LongSession | undefined;

  /**
   * Where the state's lifecycle lines go: the idle bound's end of a state, a
   * cleanup that failed, an observer that threw. Never a state handle.
   * @default stderr, always on
   */
  stateLogger?: StateLogger;

  /**
   * Whether the prompts of the common ABAP work are registered, built from
   * the tools this instance lists on its kind. `false`: none is, and no
   * `prompts` capability is declared.
   * @default true
   */
  prompts?: boolean;
  /**
   * Whether the operation prompts are registered (`toolPrompts` of
   * `BaseMcpServer`, `--tool-prompts`).
   * @default false
   */
  toolPrompts?: boolean;
  /** What an own profile is judged by when it is written (`profileRules` of `BaseMcpServer`). */
  profileRules?: ProfileRules;
}

/**
 * {@link TestMcpServer}'s options: a `handlersRegistry` given, or the
 * default registry built from `exposition` and `readOnlyDedupStrategy` —
 * never both, since a given registry replaces the default one and the two
 * would do nothing beside it.
 */
export type TestMcpServerOptions =
  | (TestMcpServerBaseOptions & {
      handlersRegistry: IHandlersRegistry;
      exposition?: never;
      readOnlyDedupStrategy?: never;
    })
  | (TestMcpServerBaseOptions & { handlersRegistry?: undefined });

/**
 * A server instance over a connection the test injects, used as given.
 *
 * Usage:
 * ```typescript
 * // Create connection (consumer's own implementation)
 * const connection = new CloudSdkAbapConnection(config);
 *
 * // Create the server with an injected connection
 * const server = new TestMcpServer({
 *   connection,
 *   logger: myLogger,
 *   exposition: ['readonly', 'high'],
 * });
 *
 * // Connect transport and handle request
 * await server.connect(transport);
 * ```
 */
export class TestMcpServer extends BaseMcpServer {
  constructor(options: TestMcpServerOptions) {
    // The registry first — the given one, else the default — so its script
    // runs are read once, before the base constructor (spec §4.3).
    const registry =
      options.handlersRegistry ??
      createDefaultRegistry(
        options.exposition ?? ['readonly', 'high'],
        options.logger,
        options.readOnlyDedupStrategy,
      );
    const carried = registry.scriptRunConfiguration?.();
    super({
      name: 'mcp-abap-adt',
      version: options.version ?? DEFAULT_VERSION,
      logger: options.logger,
      // The registry's family: what the instructions and the view name.
      toolSetKind: toolSetKindOf(registry),
      // No native resources: this server takes no resource provider, and
      // a native request names no session of a host's transport (spec §5).
      nativeResources: false,
      systemType: options.systemType,
      // This instance's own: never merged into the process context.
      systemContext: options.systemContext,
      systemContextResolver: options.systemContextResolver,
      systemContextRules: options.systemContextRules,
      stateIdleMinutes: options.stateIdleMinutes,
      // The connection is the host's (injected): the keep-alive pings only a
      // connection the server built, so this instance arms no timer.
      sessionKeepAliveMs: 0,
      stateLogger: options.stateLogger,
      prompts: options.prompts,
      toolPrompts: options.toolPrompts,
      profileRules: options.profileRules,
      ...(options.transportCloseEndsSession !== undefined && {
        transportCloseEndsSession: options.transportCloseEndsSession,
      }),
      ...(options.stateHandleArgument !== undefined && {
        stateHandleArgument: options.stateHandleArgument,
      }),
      ...(options.longSession !== undefined && {
        longSession: options.longSession,
      }),
      ...(options.abapGitRestrictions !== undefined && {
        abapGitRestrictions: options.abapGitRestrictions,
      }),
      ...(options.abapGitEndpoints !== undefined && {
        abapGitEndpoints: parseApprovedEndpoints(
          options.abapGitEndpoints,
          'abapGitEndpoints',
        ),
      }),
      ...(options.accessChecks !== undefined && {
        accessChecks: options.accessChecks,
      }),
      ...(options.backgroundRuns !== undefined && {
        backgroundRuns: options.backgroundRuns,
      }),
      // A registry that carries script runs decides (spec §9); else the
      // deprecated option, as in 26.2.0.
      ...(carried !== undefined
        ? {
            scriptRunOwner: carried.owner,
            scriptRunStrategy: carried.tools,
          }
        : options.scriptRuns !== undefined && {
            scriptRunOwner: options.scriptRuns.owner,
            scriptRunTools: {
              tools: options.scriptRuns.tools,
              scope: options.scriptRuns.scope,
            },
          }),
      ...(options.scriptWrites !== undefined && {
        scriptWrites: options.scriptWrites,
      }),
      ...(options.sapAnswerStrategy !== undefined && {
        sapAnswerStrategy: options.sapAnswerStrategy,
      }),
      ...(options.lineMatchStrategy !== undefined && {
        lineMatchStrategy: options.lineMatchStrategy,
      }),
      ...(options.codeAnalyzer !== undefined && {
        codeAnalyzer: options.codeAnalyzer,
      }),
      ...(options.partsPerEnvelope !== undefined && {
        partsPerEnvelope: options.partsPerEnvelope,
      }),
      ...(options.requestsInFlight !== undefined && {
        requestsInFlight: options.requestsInFlight,
      }),
      ...(options.sqlLineBreak !== undefined && {
        sqlLineBreak: options.sqlLineBreak,
      }),
      ...(options.batch !== undefined && { batch: options.batch }),
      ...(options.envelopes !== undefined && { envelopes: options.envelopes }),
      ...(options.heldLocks !== undefined && {
        heldLocks: options.heldLocks,
      }),
      ...(options.liveSessionKeys !== undefined && {
        liveSessionKeys: options.liveSessionKeys,
      }),
      // The session's scope when the embedder gives one; else no buffer.
      structuredContent: options.structuredContent,
      ...(options.readBuffer !== undefined
        ? { readBufferScope: options.readBuffer }
        : { readBuffer: false as const }),
      ...(options.adtHeaderPairs !== undefined && {
        adtHeaderPairs: options.adtHeaderPairs,
      }),
    });

    // Used as given: no credential built, no wrap, no connect().
    this.setConnectionContext({
      kind: 'injected',
      connection: options.connection,
      ...(options.system !== undefined && { system: options.system }),
    });

    if (carried !== undefined && options.scriptRuns !== undefined) {
      this.logger.warn(SCRIPT_RUNS_NOT_READ_WORDS);
    }

    // The latest injection of this connection decides.
    registerFreshConnectionFactory(options.connection, options.freshConnection);

    this.registerHandlers(registry);
  }

  /**
   * Whether the request this instance serves now carried a `state_handle` —
   * in a header (`x-mcp-state-handle`) or as the `tools/call` argument:
   * called by the host before it dispatches each request, as the `http`
   * transport's pool does for its instances. Read only on an instance given
   * `stateHandleArgument: true` and a `longSession`: `true` admits a call
   * that creates state while the long session is open (`state is not
   * available` when it is not); `false` (the default) refuses it
   * `long_session_required`, nothing sent.
   */
  useRequestHandle(carried: boolean): void {
    this.setRequestHandle(carried);
  }
}

/**
 * The `warn` line of an instance given both the deprecated `scriptRuns` and
 * a registry that carries script runs (spec §9).
 */
const SCRIPT_RUNS_NOT_READ_WORDS =
  'scriptRuns is deprecated and not read: the registry carries the script runs of its HandlerExporter';

/**
 * Creates default handlers registry based on exposition levels: before the
 * server's base constructor, which is why it reads nothing of an instance.
 */
function createDefaultRegistry(
  exposition: NonNullable<TestMcpServerOptions['exposition']>,
  logger?: Logger | undefined,
  readOnlyDedupStrategy: IReadOnlyDedupStrategy = new NoDedupStrategy(),
): IHandlersRegistry {
  // A registration-only context: BaseMcpServer.registerHandlers() gives
  // every call a context of its own (getConnection()); this connection
  // refuses any use in words.
  const dummyContext: HandlerContext = {
    connection: noConnection,
    logger: logger ?? noopLogger,
  };

  // Build non-readonly groups first so their tool names can feed the
  // readonly dedup.
  const overridingGroups: IHandlerGroup[] = [];
  if (exposition.includes('high')) {
    overridingGroups.push(new HighLevelHandlersGroup(dummyContext));
  }

  const overridingToolNames = new Set<string>();
  for (const g of overridingGroups) {
    for (const e of g.getHandlers()) {
      overridingToolNames.add(e.toolDefinition.name);
    }
  }

  const groups: IHandlerGroup[] = [];
  if (exposition.includes('readonly')) {
    groups.push(
      new ReadOnlyHandlersGroup(
        dummyContext,
        overridingToolNames,
        readOnlyDedupStrategy,
      ),
    );
  }
  groups.push(...overridingGroups);
  if (exposition.includes('system')) {
    groups.push(new SystemHandlersGroup(dummyContext));
    groups.push(new RuntimeRunHandlersGroup(dummyContext));
    // Beside the run tools: their background runs (`backgroundRuns`).
    groups.push(new BackgroundRunHandlersGroup(dummyContext));
  }
  if (exposition.includes('search')) {
    groups.push(new SearchHandlersGroup(dummyContext));
  }
  // The data tools, opt-in: only when the exposition names `data`.
  if (exposition.includes('data')) {
    groups.push(new DataHandlersGroup(dummyContext));
  }

  return new CompositeHandlersRegistry(groups);
}

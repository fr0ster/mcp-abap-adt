import type { IAdtError, SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { IAuthProviderError } from '@mcp-abap-adt/interfaces-auth';
import type { IAccessChecks } from '@mcp-abap-adt/lib';
import {
  connectionCauseOf,
  noConnectionWords,
  type ReadFailure,
  readGuarded,
  ServerRefusal,
} from '@mcp-abap-adt/lib/auth';
import type {
  AbapGitRestrictionSignal,
  ApprovedEndpoint,
  ToolAnnotationsOption,
} from '@mcp-abap-adt/lib/config';
import {
  BaseMcpServer,
  type CodeAnalyzerFactory,
  type IBackgroundRuns,
  type InstanceBatch,
  type InstanceEnvelopes,
  type LeftoverSessions,
  type LineMatchStrategy,
  type OwnPromptsHost,
  type ProtocolOption,
  type ReadBufferSettings,
  type ResolvedConnection,
  type ResourceProvider,
  readBufferMaker,
  type SapAnswerStrategy,
  type ScriptRunOwner,
  type StartedConnection,
  sapAnswerOf,
} from '@mcp-abap-adt/lib/embeddable';
import {
  type IHandlersRegistry,
  modelRunServed,
  type SapEnvironment,
  toolSetKindOf,
} from '@mcp-abap-adt/lib/handlers';
import { noopLogger } from '@mcp-abap-adt/lib/logger';
import { defaultSystemContextResolver } from '@mcp-abap-adt/lib/request-context';
import {
  HeldLocks,
  type LiveSessionKeys,
  NO_IDLE_BOUND,
  type StateLogger,
  stateLoggerOf,
} from '@mcp-abap-adt/lib/state';
import type {
  InstructionProfile,
  ProfileRules,
  ToolProfileSwitch,
} from '@mcp-abap-adt/lib/tool-set';
import type { Logger } from '@mcp-abap-adt/logger';
import { responsibleRules } from '@mcp-abap-adt/responsible-rules';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { ModernEraShim } from '../protocol/index.js';
import { RUNTIME_VERSION } from '../runtimeVersion.js';
import { destinationFailureOf } from './auth/destinationFailure';
import type { IDestinations } from './auth/IAuthBrokerFactory.js';
import {
  BoundedStdioServerTransport,
  frameCapOf,
  STDIO_MESSAGE_LIMIT,
} from './boundedStdioTransport.js';
import { destinationSource } from './destinationSource.js';

export interface StdioServerOptions {
  name?: string;
  /**
   * The SAP system type: the kind of every connection the server builds and
   * hands a tool, and the tools it lists. The launcher passes the one it
   * resolved; absent, `SAP_SYSTEM_TYPE` answers.
   */
  systemType?: SapEnvironment | undefined;
  /**
   * The destination's connection type, as the launcher resolved it: a
   * library script that needs RFC (`@rfc`) is listed on `rfc`, and on `http`
   * where the destination states an RFC address for its scripts.
   */
  connectionType?: 'http' | 'rfc' | undefined;
  version?: string;
  logger?: Logger;
  /** Where the state's lifecycle lines go; default stderr, always on. */
  stateLogger?: StateLogger;
  /** The server's own sentence beside a chain failure: the factory's `sentenceFor`. */
  sentenceFor?: (error: IAuthProviderError) => string | undefined;
  /**
   * The owner of the process's runtime session files (the launcher's): the
   * SAP sessions this server holds, kept until their logoff completed (written and answered), and
   * the leftover-session tools. Absent: none kept, the tools not available.
   */
  leftoverSessions?: LeftoverSessions;
  /**
   * Where background runs and their answers are kept (the launcher's
   * `InMemoryBackgroundRuns` of
   * `@mcp-abap-adt/background-runs-memory`). Absent: `background: true` is refused.
   */
  backgroundRuns?: IBackgroundRuns;
  /**
   * The owner of the process's script runs (the launcher's: lib's
   * `ScriptRunOwner` over `@mcp-abap-adt/script-runs`). The client's close
   * stops the runs this server started; the process's shutdown kills every
   * child (`killAll`). Absent: no script-run tool is listed.
   */
  scriptRunOwner?: ScriptRunOwner;
  /**
   * Whether a script run may create temporary objects
   * (`--allow-workaround`; BaseMcpServer's `allowWorkaround`).
   * Default `false`.
   */
  allowWorkaround?: boolean | undefined;
  /**
   * What `mcp.writes` tells a script run: whether the served set writes
   * (`--set rw`; BaseMcpServer's `scriptWrites`). Default `false`.
   */
  scriptWrites?: boolean | undefined;
  /**
   * The registry of live session keys (spec §2.3), the launcher's, created
   * beside its stores: the process is the one long session, its key minted
   * at the server's start and retired when the client closes. Absent: the
   * server makes its own, with no store.
   */
  liveSessionKeys?: LiveSessionKeys | undefined;
  /**
   * The access checks every call of this server is checked by (spec
   * §3.2); one strategy for every instance it makes. Absent: none.
   */
  accessChecks?: IAccessChecks | undefined;
  /**
   * `SearchSource`'s SAP-answer strategy, handed to the instance (the
   * launcher's: the shipped `skipSapAnswers`). Absent: the handler's default.
   */
  sapAnswerStrategy?: SapAnswerStrategy;
  /**
   * `SearchSource`'s line-match strategy, handed to the instance (the
   * launcher's: the shipped `substringLineMatch`). Absent: the handler's default.
   */
  lineMatchStrategy?: LineMatchStrategy;
  /**
   * The analyzer the source-parts reads call, handed to the instance (the
   * launcher's: the shipped `shippedCodeAnalyzer`). Absent: the handler's default.
   */
  codeAnalyzer?: CodeAnalyzerFactory;
  /**
   * The consumer's bound on the parts (requests) one ADT batch envelope of a call
   * carries (`--batch-parts-per-envelope`), handed to the instance. Absent:
   * no bound.
   */
  partsPerEnvelope?: number | undefined;
  /**
   * The consumer's bound on the requests a call keeps in flight
   * (`--requests-in-flight`), handed to the instance. Absent: one at a time.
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
   * `ListResources` / `ReadResource` and the native MCP resources. Absent:
   * none.
   */
  resourceProviders?: readonly ResourceProvider[] | undefined;
  /**
   * `--tool-prompts`: the operation prompts are listed (`toolPrompts` of
   * `BaseMcpServer`). Absent: `false`, the guides' catalog alone.
   */
  toolPrompts?: boolean | undefined;
  /**
   * `--profile`: which of the providers' prompts are listed, by name (the
   * profile page's; `providerPrompts` of `BaseMcpServer`). Absent: all.
   */
  providerPrompts?: ReadonlySet<string> | undefined;
  /** `UseProfile`: the switch the launcher built (`profileSwitch` of `BaseMcpServer`). */
  profileSwitch?: ToolProfileSwitch | undefined;
  /** What an own profile is judged by when it is written (`profileRules` of `BaseMcpServer`). */
  profileRules?: ProfileRules | undefined;
  /** The own prompts offered beside the server's (`ownPrompts` of `BaseMcpServer`). */
  ownPrompts?: OwnPromptsHost | undefined;
  /**
   * `--profile`: the profile the instructions name, with its purpose.
   * Absent: none, every tool is served.
   */
  profile?: InstructionProfile | undefined;
  /**
   * The owner of this instance's batch state (the launcher's, one for the
   * process's one instance). Absent: the batch tools answer
   * `batch_mode_unavailable`.
   */
  batch?: InstanceBatch;
  /**
   * The owner of this instance's read envelopes (the launcher's, one for
   * the process's one instance). Absent: the envelope tools answer
   * `envelopes_unavailable`.
   */
  envelopes?: InstanceEnvelopes;
  /**
   * The read buffer of the process's one instance (ARCHITECTURE.md "Transport Servers"): its bound in
   * megabytes, each instance's own, never shared; `false`: none, every
   * read is whole. Absent: on, unbounded. A bound that
   * is not a positive whole number is refused at construction.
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
   * `--deferred-logon`: the launcher calls no `connectAtStart`; the first
   * tool call that needs the connection makes it. Absent: `false`.
   */
  deferredLogon?: boolean;
  /**
   * `--stdio-message-limit`: the most bytes the stdio client buffers for one
   * message. Absent: the MCP SDK client's default read buffer
   * (`STDIO_DEFAULT_MAX_BUFFER_SIZE`, 10 MiB).
   */
  stdioMessageLimit?: number | undefined;
  /**
   * `--deferred-logon` with `--restore-session`: the instance's first birth
   * takes up the destination's one leftover session. Absent: `false`.
   */
  restoreAtFirstBirth?: boolean;
  /**
   * The session keep-alive's interval in milliseconds, for each instance
   * (`--session-keep-alive-minutes` × 60 000): its built connection is
   * pinged once no request went over it for that long. `0`: off. Absent:
   * the base's default, 10 minutes.
   */
  sessionKeepAliveMs?: number | undefined;
  /**
   * The approved git endpoints of the destination (its endpoints file beside
   * its `.env`, read at the start; spec §5.2). Absent: none.
   */
  abapGitEndpoints?: readonly ApprovedEndpoint[] | undefined;
  /** Which access restrictions the start configured (`restrictedStart`). Absent: none. */
  abapGitRestrictions?: AbapGitRestrictionSignal | undefined;
  /**
   * `--protocol`: `auto` serves the 2026-07-28 era to a client whose first
   * request asks for it (`ModernEraShim`) and every earlier one as before;
   * `legacy` installs no shim, every message is the SDK's. Absent: `auto`.
   */
  protocol?: ProtocolOption | undefined;
}

/**
 * The stdio server: one instance, one destination. Its source is the
 * destination (`destinationSource`), set once at startup; the settings and
 * the provider come from `IDestinations` — the factory — per request. The
 * launcher has its connection born before the transport opens
 * (`connectAtStart`): the destination's one leftover session taken up, or a
 * logon, and the system information with it.
 * Without destinations the server is in inspection-only mode: the tools are
 * listed, and a tool call answers the server's own `inspection_only` refusal
 * before any connection is built.
 */
export class StdioServer extends BaseMcpServer {
  private readonly sentenceFor:
    | ((error: IAuthProviderError) => string | undefined)
    | undefined;
  /** The destination served, named by a refusal whose error does not carry it. */
  private destination: string | undefined;
  /** `--deferred-logon`: a failed build answers `no_connection` (#353). */
  private readonly deferredLogon: boolean;
  /** `--stdio-message-limit`: what the stdio client buffers at most, in bytes. */
  private readonly stdioMessageLimit: number;
  /** `--protocol`: whether the 2026-07-28 shim is installed. */
  private readonly protocol: ProtocolOption;

  constructor(
    private readonly handlersRegistry: IHandlersRegistry,
    private readonly destinations: IDestinations | undefined,
    opts?: StdioServerOptions,
  ) {
    super({
      name: opts?.name ?? 'mcp-abap-adt',
      version: opts?.version ?? RUNTIME_VERSION,
      logger: opts?.logger ?? noopLogger,
      systemType: opts?.systemType,
      ...(opts?.connectionType !== undefined && {
        connectionType: opts.connectionType,
      }),
      // No idle bound on stdio: the server's life and its state are the
      // client's — a stop tool, the client closing stdin, the backend's
      // answer or the process's shutdown ends them, never the server's clock.
      stateIdleMinutes: NO_IDLE_BOUND,
      // From the options as given: the silent default above is never the state's.
      stateLogger: stateLoggerOf(opts ?? {}),
      ...(opts?.leftoverSessions !== undefined && {
        leftoverSessions: opts.leftoverSessions,
      }),
      ...(opts?.accessChecks !== undefined && {
        accessChecks: opts.accessChecks,
      }),
      ...(opts?.backgroundRuns !== undefined && {
        backgroundRuns: opts.backgroundRuns,
      }),
      ...(opts?.scriptRunOwner !== undefined && {
        scriptRunOwner: opts.scriptRunOwner,
      }),
      allowWorkaround: opts?.allowWorkaround === true,
      scriptWrites: opts?.scriptWrites === true,
      ...(opts?.liveSessionKeys !== undefined && {
        liveSessionKeys: opts.liveSessionKeys,
      }),
      ...(opts?.sapAnswerStrategy !== undefined && {
        sapAnswerStrategy: opts.sapAnswerStrategy,
      }),
      ...(opts?.lineMatchStrategy !== undefined && {
        lineMatchStrategy: opts.lineMatchStrategy,
      }),
      ...(opts?.codeAnalyzer !== undefined && {
        codeAnalyzer: opts.codeAnalyzer,
      }),
      ...(opts?.partsPerEnvelope !== undefined && {
        partsPerEnvelope: opts.partsPerEnvelope,
      }),
      ...(opts?.requestsInFlight !== undefined && {
        requestsInFlight: opts.requestsInFlight,
      }),
      ...(opts?.sqlLineBreak !== undefined && {
        sqlLineBreak: opts.sqlLineBreak,
      }),
      ...(opts?.resourceProviders !== undefined && {
        resourceProviders: opts.resourceProviders,
      }),
      // --tool-prompts: the operation prompts beside the catalog.
      toolPrompts: opts?.toolPrompts === true,
      ...(opts?.providerPrompts !== undefined && {
        providerPrompts: opts.providerPrompts,
      }),
      profileRules: opts?.profileRules,
      ownPrompts: opts?.ownPrompts,
      ...(opts?.profileSwitch !== undefined && {
        profileSwitch: opts.profileSwitch,
      }),
      // The family the instructions and the view name: the registry's.
      toolSetKind: toolSetKindOf(handlersRegistry),
      // The instructions name a run only where the model is served one,
      // and the profile of the start.
      instructionScope: {
        scriptRuns:
          opts?.scriptRunOwner !== undefined &&
          modelRunServed(handlersRegistry),
        profile: opts?.profile,
      },
      // The process is one session: the native resources answer what
      // ListResources answers in it, the store's included (spec §5).
      nativeResources: 'stdio',
      ...(opts?.batch !== undefined && { batch: opts.batch }),
      ...(opts?.envelopes !== undefined && { envelopes: opts.envelopes }),
      // --deferred-logon --restore-session: the first call's birth takes up
      // the destination's leftover session.
      restoreAtFirstBirth: opts?.restoreAtFirstBirth === true,
      ...(opts?.sessionKeepAliveMs !== undefined && {
        sessionKeepAliveMs: opts.sessionKeepAliveMs,
      }),
      ...(opts?.abapGitEndpoints !== undefined && {
        abapGitEndpoints: opts.abapGitEndpoints,
      }),
      ...(opts?.abapGitRestrictions !== undefined && {
        abapGitRestrictions: opts.abapGitRestrictions,
      }),
      // The locks the instance took: a write, a delete or an unlock under a
      // lock_handle is sent only under one it holds.
      heldLocks: new HeldLocks(),
      // The read buffer: the process's one instance's own.
      readBuffer: readBufferMaker(opts?.readBuffer)(),
      structuredContent: opts?.structuredContent,
      ...(opts?.toolAnnotations !== undefined && {
        toolAnnotations: opts.toolAnnotations,
      }),
      // The responsible rules, once, at the start (`connectAtStart`).
      systemContextResolver: defaultSystemContextResolver,
      systemContextRules: responsibleRules,
    });
    this.sentenceFor = opts?.sentenceFor;
    this.deferredLogon = opts?.deferredLogon === true;
    this.stdioMessageLimit = opts?.stdioMessageLimit ?? STDIO_MESSAGE_LIMIT;
    this.protocol = opts?.protocol ?? 'auto';
  }

  /**
   * The destination layer's failures first, then lib's reader: bound to
   * the sentence and the destination served now, not to this instance.
   */
  protected override failureReader(): (
    thrown: unknown,
  ) => ReadFailure | undefined {
    const sentenceFor = this.sentenceFor;
    const destination = this.destination;
    return (thrown) =>
      destinationFailureOf(thrown, {
        sentenceFor,
        ...(destination !== undefined && { destination }),
      });
  }

  /**
   * The connection to `destination` born before the transport opens: the
   * destination's one leftover session taken up, or a logon (an interactive
   * login included: its prompts go to stderr), and the system information
   * (BaseMcpServer's `bornAtStart`). Rejects with what failed; the
   * launcher ends the process with it. The start's own signal, aborted once
   * the birth ended, as the startup check's.
   */
  async connectAtStart(destination: string): Promise<StartedConnection> {
    if (!this.destinations) throw new ServerRefusal('inspection_only');
    await this.serve(destination);
    const startup = new AbortController();
    try {
      return await this.bornAtStart(startup.signal);
    } finally {
      startup.abort();
    }
  }

  /**
   * The stdio transport this server serves on when no other is passed: no
   * frame longer than `--stdio-message-limit` less one pipe read.
   */
  stdioTransport(): BoundedStdioServerTransport {
    return new BoundedStdioServerTransport(frameCapOf(this.stdioMessageLimit));
  }

  /**
   * Serves `destination` (none: inspection-only mode) over `transport` —
   * stdio unless a host passes its own. Its connection is the one
   * `connectAtStart` made, when the launcher called it; otherwise the first
   * tool call makes it. The stdio transport writes no message longer than a
   * stdio client reads (`BoundedStdioServerTransport`, its cap from
   * `stdioMessageLimit`). Unless `protocol` is `legacy`, the transport is
   * wrapped in the 2026-07-28 shim, the era pinned by the first request;
   * the given transport stays the inner one, so the bounded transport's
   * cap measures the frame the shim stamped.
   */
  async start(
    destination: string | undefined,
    transport: Transport = this.stdioTransport(),
  ): Promise<void> {
    if (destination !== undefined && this.destinations) {
      await this.serve(destination);
    }
    this.registerHandlers(this.handlersRegistry);
    await this.connect(
      this.protocol === 'legacy'
        ? transport
        : new ModernEraShim(transport, { era: 'first-request', target: this }),
    );
  }

  /**
   * The destination's source, set once, stating the destination's transport
   * read from its settings (read once per process by the factory), so the
   * listing of `@rfc` scripts knows it before any call. Settings that cannot
   * be read state none: the first call that needs them reports why.
   */
  private async serve(destination: string): Promise<void> {
    if (this.destination !== undefined || !this.destinations) return;
    this.destination = destination;
    const destinations = this.destinations;
    const connectionType = await destinations.settingsFor(destination).then(
      (settings) => settings.connectionType ?? 'http',
      () => undefined,
    );
    const scriptRfc = await (
      destinations.scriptRfcFor?.(destination) ?? Promise.resolve(undefined)
    ).then(
      (address) => address !== undefined,
      () => false,
    );
    this.setConnectionContext({
      kind: 'built',
      // The user is fixed for the process: getProvider answers the same
      // provider while the session is renewed (refresh, or a new login when
      // the refresh fails) and written back, so the connection is replaced
      // only when SAP lost its session.
      source: destinationSource(
        destination,
        destinations,
        connectionType,
        scriptRfc,
      ),
      // Who calls, for the leftover sessions: on stdio the destination —
      // its user and credential are fixed for the process.
      destination,
    });
  }

  /**
   * Inspection-only mode refuses here, before any connection is built. A
   * login ends with its result, the server (the bound, the shutdown) or the
   * session — never by another call's cancel, since a tool call cannot be
   * cancelled — so nothing is retried.
   */
  protected override async getConnection(
    signal: AbortSignal,
  ): Promise<IAbapConnection> {
    if (!this.destinations) throw new ServerRefusal('inspection_only');
    if (!this.deferredLogon) return super.getConnection(signal);
    try {
      return await super.getConnection(signal);
    } catch (thrown) {
      throw this.noConnectionOf(thrown) ?? thrown;
    }
  }

  /**
   * `--deferred-logon`: a build of the instance's connection that failed
   * because the system cannot be reached — no failure the reader reads, no
   * answer from SAP, and a listed cause code (`connectionCauseOf`) — is
   * `no_connection`, naming the code alone. Anything else is answered as
   * it came. The value is from outside the type system: read guarded.
   */
  private noConnectionOf(thrown: unknown): ServerRefusal | undefined {
    if (readGuarded((t) => this.readFailure(t), thrown) !== undefined) {
      return undefined;
    }
    if (sapAnswerOf(thrown) !== undefined) return undefined;
    const cause = connectionCauseOf(thrown);
    return cause === undefined
      ? undefined
      : new ServerRefusal('no_connection', cause);
  }

  /**
   * `--deferred-logon`: a request on the connection already made that
   * reached no answer — no response, and a cause code adt-clients names from
   * its listed codes (`IAdtError.connectionCause`) — is `no_connection`,
   * naming the code alone. Its message, request and anything else of the
   * failure are not read. Anything else is answered as it came.
   */
  protected override readAdtFailure(
    failed: IAdtError,
  ): ReadFailure | undefined {
    if (!this.deferredLogon) return undefined;
    if (failed.response !== undefined) return undefined;
    const cause = failed.connectionCause;
    if (cause === undefined) return undefined;
    return { error: 'no_connection', message: noConnectionWords(cause) };
  }

  /** Inspection-only mode refuses the leftover-session tools too, before anything is read. */
  protected override resolveCaller(
    signal: AbortSignal,
  ): Promise<ResolvedConnection> {
    if (!this.destinations) throw new ServerRefusal('inspection_only');
    return super.resolveCaller(signal);
  }
}

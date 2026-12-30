import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ILogger } from '@mcp-abap-adt/interfaces-utils';
import type { AbapGitAdmission } from '../lib/abapGit/admission';
import type { IAccessChecks } from '../lib/access/accessChecks';
import type { AdtHeaderPort } from '../lib/adtHeaders/AdtHeaderPairs';
import type { BackgroundRunTools } from '../lib/backgroundRuns/port';
import type { BatchAvailability } from '../lib/batch/availability';
import type { InstanceBatch } from '../lib/batch/InstanceBatch';
import type { InstanceEnvelopes } from '../lib/batch/InstanceEnvelopes';
import type { CapabilityMap } from '../lib/capabilities/capabilityMap';
import type { DebuggerInstance } from '../lib/debugger/DebuggerInstance';
import type { LeftoverSessions } from '../lib/leftoverSessions/LeftoverSessions';
import type { LeftoverSessionTools } from '../lib/leftoverSessions/port';
import type {
  SystemContextResolver,
  SystemContextRules,
} from '../lib/requestSystemResolution';
import type { ResourceTools } from '../lib/resources/port';
import type { ViewTool } from '../lib/resources/providerView';
import type {
  ScriptRunBatchTools,
  ScriptRunTools,
} from '../lib/scriptRuns/port';
import type { LineMatchStrategy } from '../lib/search-source/lineMatch';
import type { SapAnswerStrategy } from '../lib/search-source/readFailure';
import type { ReadBufferScope } from '../lib/sourceParts/readBuffer';
import type { CodeAnalyzerFactory } from '../lib/sourceParts/types';
import type { HeldLockPort } from '../lib/state/heldLocks';
import type { InstanceState } from '../lib/state/InstanceState';
import type { LongSessionPort } from '../lib/state/longSession';
import type { SessionKey } from '../lib/state/sessionKeys';

/**
 * Handler context containing connection and logger
 * Injected automatically by BaseMcpServer.registerHandlers()
 */
export interface HandlerContext {
  connection: IAbapConnection;
  logger?: ILogger | undefined;
  /** What the server instance holds between tool calls, and its handle; absent where no instance state is served. */
  state?: InstanceState;
  /**
   * The host declares `state_handle` on its tools (Streamable HTTP): only
   * there does a call that opens state answer the handle of `state`, since a
   * call can send back only what its schema declares; stdio declares none.
   */
  stateHandleDeclared?: boolean;
  /** The instance's debugger, created on first use and attached to `state`. */
  debugger?: () => DebuggerInstance;
  /**
   * The process's runtime files of the SAP sessions it holds (their owner,
   * given by the host); absent where none was given. A connection opened
   * beside the call's (a debugger's own) is kept there.
   */
  sessionFiles?: LeftoverSessions;
  /** The leftover-session tools' port, for this instance and this call. */
  leftoverSessions?: LeftoverSessionTools;
  /**
   * The background-run tools' port, for this instance and this call: the
   * host's strategy and the call's caller; absent where the host gave none.
   */
  backgroundRuns?: BackgroundRunTools;
  /**
   * The script-run tools' port, for this instance and this call: the
   * process's runs and the call's caller; absent where the host gave no
   * owner of script runs.
   */
  scriptRuns?: ScriptRunTools;
  /**
   * RunScripts' port, for this instance and this call — apart from
   * `scriptRuns`, so a context serving only `RunScript` still type-checks;
   * absent, `RunScripts` answers `script_runs_unavailable`.
   */
  scriptRunBatch?: ScriptRunBatchTools;
  /**
   * @internal Set by the server; not part of the context a consumer builds.
   * The tools the call's caller — the model, or a script — is served, by
   * name, as they are registered: an answer names a tool as the next step
   * only where its reader has it. Absent: not known.
   */
  servedTools?: () => ReadonlyMap<string, ViewTool>;
  /** Resources of the authenticated caller, including in a detached script. */
  resources?: ResourceTools;
  /**
   * The owner of this instance's batch state (the host's, `batch` option),
   * for the batch tools; absent where the host gave none — they answer
   * `batch_mode_unavailable` then.
   */
  batch?: InstanceBatch;
  /**
   * The instance's read envelopes (spec §3), and the key of the long
   * session the call runs in (`undefined` outside one): what the envelope
   * tools and a read given an `envelope_handle` work on. No owner:
   * `envelopes_unavailable`.
   */
  envelopes?: InstanceEnvelopes;
  envelopeKey?: () => SessionKey | undefined;
  /**
   * Whether the call's destination has the communication batch, for the
   * internal batches of the multi-request reads (`runPhase`,
   * `withSequentialFallback`): the port of the destination record the
   * dispatch found for the call — one per destination, never per
   * connection — kept in every context derived from this one (a long
   * call's own connection, an inner handler's). Absent where the call has
   * no destination record — a host's injected connection, and a host's own
   * registration of a handler group (`BaseHandlerGroup.registerHandlers` on
   * a plain McpServer, whose calls take the group's constructor context):
   * every phase then sends its envelope, and only that call falls back.
   */
  batchAvailability?: BatchAvailability;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. `SearchSource`'s SAP-answer strategy (DO22): what a SAP
   * answer to a failed read leads to. Absent, the handler takes the shipped
   * one (`skipSapAnswers`). Kept in every context derived from this one.
   */
  sapAnswerStrategy?: SapAnswerStrategy;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. `SearchSource`'s line-match strategy (DO24): which lines
   * of a source are hits. Absent, the handler takes the shipped one
   * (`substringLineMatch`). Kept in every context derived from this one.
   */
  lineMatchStrategy?: LineMatchStrategy;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. The analyzer the source-parts reads call (`GetSourcePart`,
   * the outline views): the embedder's factory. Absent, the tools take the
   * shipped one (`shippedCodeAnalyzer`). Kept in every context derived from
   * this one.
   */
  codeAnalyzer?: CodeAnalyzerFactory;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. The consumer's bound on the parts (requests) one ADT batch
   * envelope of the call carries (`envelopeBound`, `src/lib/batch/phases.ts`):
   * a positive whole number. Absent: the default, 100 parts. Kept in every
   * context derived from this one.
   */
  partsPerEnvelope?: number;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. The consumer's bound on the requests a call keeps in
   * flight at once where it reads several objects one request each
   * (`--requests-in-flight`): a positive whole number. Absent: one at a time.
   * A connection that answers one call at a time (RFC) keeps one whatever
   * this says (`readsInFlight`). Kept in every context derived from this one.
   */
  requestsInFlight?: number;
  /**
   * @internal Set by the server from its options; not part of the context a
   * consumer builds. How the data tools send every line break of an SQL
   * statement (`--sql-line-break`, the destination's): passed to
   * `getSqlQuery` as `lineBreak`. Absent: nothing is passed, and adt-clients
   * sends CRLF. Kept in every context derived from this one.
   */
  sqlLineBreak?: SqlLineBreak;
  /**
   * Which of the tool's optional tables (`OPTIONAL_TABLES`) this call may
   * read: those the access checks allow, every one where none is configured
   * (`readableTablesOf`). Asked only where the tool would read one, once per
   * call, with the call's signal. Absent: the call came by a path that does
   * not check the table lists — the tool reads no optional table, and its
   * answer says so where that matters.
   */
  readableTables?: () => Promise<readonly string[]>;
  /**
   * The request header pairs of the call's system (`AdtHeaderPairs`): the
   * pair a header-taking member is called with (`withAdtHeaders`), and
   * where a corrected one is kept. Kept in every context derived from this
   * one. Absent: the default pairs, nothing kept.
   */
  adtHeaders?: AdtHeaderPort;
  /**
   * The capability map of the call's system (`capabilities/capabilityMap.ts`):
   * built from the discovery its logon read, kept for the system with its
   * header pairs (`AdtHeaderPairs`) — a tool reads it, never the discovery.
   * Kept in every context derived from this one. Absent: every capability
   * `unknown`.
   */
  capabilities?: CapabilityMap;
  /**
   * The locks this instance holds between requests (`HeldLocks`): every
   * server instance's own. Absent (a group registered on a plain McpServer):
   * no lock is taken, and nothing is sent under a `lock_handle`.
   */
  heldLocks?: HeldLockPort;
  /**
   * The read buffer scope the call reads through
   * (docs/architecture/ARCHITECTURE.md "Transport Servers"): in the
   * binaries the instance's buffer under the instance's one scope, so every
   * call of the instance reads the same kept texts; for an embedder the
   * long session's scope it holds (`buffer.scope(<session key>)`), the same
   * for every call of the session whatever its connection. The
   * source-parts reads (`codeAnalyzerOf`) read
   * through it over the call's own HTTP connection, and GetATCResult keeps
   * a stored result it read whole there, by display id, to answer a range
   * of its findings (#497); an envelope's or a
   * batch's connection, and an RFC connection, read whole. Absent: every
   * read is whole — no buffer, a one-request Streamable HTTP call, or a
   * recorded call's context (batch mode, an envelope).
   */
  readBuffer?: ReadBufferScope;
  /**
   * The access checks a plain registration of this group applies to every
   * call (spec §3.2, path 2), with the tools the `-ro` twins serve
   * (`readOnlyToolNames()`): set on the context a group is built with
   * (`HandlerExporter`'s `accessChecks`, an embedder's own). Absent: none.
   */
  accessChecks?: {
    readonly checks: IAccessChecks;
    readonly readOnly: ReadonlySet<string>;
  };
  /**
   * The instance's long session (`LongSession`), given by a host whose
   * instances last one request each (Streamable HTTP); absent on stdio,
   * whose instance keeps its session between calls.
   */
  longSession?: LongSessionPort;
  /**
   * Sends on the instance's connection through its main flow: directly from a
   * call that holds it, else in turn. `send` is handed the connection to send
   * on — the holding call's, or the one taken inside the flow (a session lost
   * by the call ahead already replaced) — and must capture none of its own. For a tool outside the flow (the
   * debugger's) that still asks something of the instance's connection.
   */
  onMainConnection?: <T>(
    send: (connection: IAbapConnection) => Promise<T>,
  ) => Promise<T>;
  /**
   * The system kind stated for a connection the factory did not build: in a
   * server instance's context, its `systemType` option — absent where it
   * states none, and `SAP_SYSTEM_TYPE` then decides; in the context of a
   * handler group registered on a plain McpServer (`HandlerExporter`'s
   * `systemType`), the only source — its tools are listed and called on
   * this kind, `SAP_SYSTEM_TYPE` is not read, and with none stated every
   * call that would reach a system is refused `system_type_required`. See
   * `systemKindOf`.
   */
  systemType?: string;
  /**
   * For a handler group registered on its own (`registerHandlers` on a
   * plain McpServer): the resolver its tools ask before they run, and the
   * rules that make the connection's parameters from it. Absent: nothing is
   * looked up, no rule applied. The server's own instances use their
   * options, not these.
   */
  systemContextResolver?: SystemContextResolver;
  systemContextRules?: SystemContextRules;
  /**
   * A call recorded in the debugger batch: its own context, before the
   * dispatch handed it the per-call recorder as its connection. The debug
   * sessions are bound to it, so a connection they open later derives from
   * the call's connection, never from a recorder of an ended batch.
   */
  recordedFrom?: HandlerContext;
  /**
   * An abapGit call's admission (`admitAbapGitCall`): the R1 entry it is
   * addressed to, and the URL and credential its request sends. Set only
   * for abapGit tools; a background run gets it in memory, never in its
   * record.
   */
  abapGitAdmission?: AbapGitAdmission;
}

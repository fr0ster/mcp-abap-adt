import type { SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { Logger } from '@mcp-abap-adt/logger';
import type {
  McpServer,
  RegisteredTool,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type { HandlerContext } from '../../handlers/interfaces.js';
import {
  type AbapGitRestrictionSignal,
  admitAbapGitCall,
  NO_ABAPGIT_RESTRICTIONS,
  type RawAdmissionContext,
  rawAbapGitRefusal,
} from '../abapGit/admission.js';
import {
  type ApprovedEndpoint,
  type ApprovedEndpointConfig,
  parseApprovedEndpoints,
} from '../abapGit/approvedEndpoints.js';
import { abapGitServedIn } from '../abapGit/availability.js';
import { deniedActionIn } from '../abapGit/deniedAction.js';
import { endpointsOfCall } from '../abapGit/endpointSources.js';
import { isAbapGitTool } from '../abapGit/tools.js';
import type { IAccessChecks } from '../access/accessChecks.js';
import {
  accessCallOf,
  checkedArgumentsOf,
} from '../access/checkedArguments.js';
import type {
  DeniedActions,
  ToolActionPolicy,
} from '../access/deniedActions.js';
import { refusalOf } from '../access/listedAccessChecks.js';
import { readableTablesField } from '../access/optionalTables.js';
import { lazyPackageReader } from '../access/packageReader.js';
import {
  type Caller,
  type ToolAccess,
  type ToolProfile,
  toolAccess,
} from '../access/toolAccess.js';
import { AdtHeaderPairs } from '../adtHeaders/AdtHeaderPairs.js';
import {
  NO_RUN_CONNECTION_SOURCE_WORDS,
  ServerRefusal,
} from '../auth/serverRefusal.js';
import {
  isBackgroundRunTool,
  isBackgroundTool,
  longToolInTheCall,
  withoutBackgroundParameter,
} from '../backgroundRuns/tools.js';
import { partsPerEnvelopeOf } from '../batch/phases.js';
import { capabilityRefusal } from '../capabilities/capabilityCheck.js';
import {
  type CapabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../capabilities/capabilityMap.js';
import {
  readOnlyHintAnnotations,
  readOnlyHintOption,
  type ToolAnnotationsOption,
  type ToolPattern,
} from '../config/readOnlyHint.js';
import { siblingRecordOf } from '../connectionFactory.js';
import { requestsInFlightOf } from '../connectionKind.js';
import { noopLogger } from '../handlerLogger.js';
import { instructionsFor } from '../instructions.js';
import { listedTool, statedEnvironment } from '../listedTool.js';
import { isLongTool } from '../longTools.js';
import {
  currentRequestSignal,
  raceRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../requestSignal.js';
import {
  isCredentialFailure,
  type SystemContextResolver,
  type SystemContextRules,
} from '../requestSystemResolution.js';
import { READ_RESOURCE, ResourceHandlersGroup } from '../resources/group.js';
import { guideToolsGroup } from '../resources/guideTools.js';
import {
  type IResourceStore,
  offeredResourceKinds,
  offeredResourceScopes,
  type ResourceKind,
} from '../resources/index.js';
import {
  type NativeResourcesTransport,
  registerNativeResources,
} from '../resources/native.js';
import type { ProfileRules } from '../resources/ownProfiles.js';
import { type ResourceTools, resourceTools } from '../resources/port.js';
import { NO_PROFILES, type ResourceProvider } from '../resources/providers.js';
import {
  offersValue,
  type ProviderView,
  providerViewOf,
  rfcViewOf,
  type ViewTool,
  viewToolOf,
} from '../resources/providerView.js';
import { StartSelections } from '../resources/startSelections.js';
import { scriptEligible } from '../scriptRuns/eligibility.js';
import {
  exporterCaller,
  exporterRunContext,
  exporterSystemKey,
  type RunEntry,
} from '../scriptRuns/exporterContext.js';
import { captureScriptTools, declaredReadOnly } from '../scriptRuns/front.js';
import { ConnectionUsers } from '../scriptRuns/identity.js';
import type { ScriptRunOwner } from '../scriptRuns/owner.js';
import {
  type ScriptRunBatchTools,
  type ScriptRunTools,
  scriptRunPorts,
} from '../scriptRuns/port.js';
import type { IScriptTools } from '../scriptRuns/scriptTools.js';
import { sessionScriptRuns } from '../scriptRuns/sessionRuns.js';
import {
  temporaryLinksServed,
  temporaryObjectsServed,
} from '../scriptRuns/temporaryObjects.js';
import { isScriptRunTool, servesScriptRun } from '../scriptRuns/tools.js';
import type { LineMatchStrategy } from '../search-source/lineMatch.js';
import type { SapAnswerStrategy } from '../search-source/readFailure.js';
import type { CodeAnalyzerFactory } from '../sourceParts/types.js';
import { stateLoggerOf } from '../state/InstanceState.js';
import { LiveSessionKeys, type SessionKey } from '../state/sessionKeys.js';
import {
  registerStructuredTool,
  type StructuredContentOptions,
} from '../structuredAnswers/registration';
import { statedCodeRuns, statedSystemKind } from '../systemKind.js';
import { plainToolAnswer } from '../toolResult.js';
import { defaultProfileRules, readOnlyToolNames } from '../toolSet.js';
import { return_error } from '../utils.js';
import type { BaseHandlerGroup } from './base/BaseHandlerGroup.js';
import { AbapGitHandlersGroup } from './groups/AbapGitHandlersGroup.js';
import { DataHandlersGroup } from './groups/DataHandlersGroup.js';
import { HighLevelHandlersGroup } from './groups/HighLevelHandlersGroup.js';
import { ReadOnlyHandlersGroup } from './groups/ReadOnlyHandlersGroup.js';
import { RuntimeRunHandlersGroup } from './groups/RuntimeRunHandlersGroup.js';
import {
  ScriptRunHandlersGroup,
  type ScriptRunScope,
} from './groups/ScriptRunHandlersGroup.js';
import { SearchHandlersGroup } from './groups/SearchHandlersGroup.js';
import { SystemHandlersGroup } from './groups/SystemHandlersGroup.js';
import { NoDedupStrategy } from './groups/strategies/index.js';
import type {
  HandlerEntry,
  IHandlerGroup,
  IHandlersRegistry,
  SapEnvironment,
  ToolArgs,
} from './interfaces.js';
import { argumentsRefusalOf, schemaOn } from './interfaces.js';
import { noConnection } from './noConnection.js';
import {
  CompositeHandlersRegistry,
  type ScriptView,
} from './registry/CompositeHandlersRegistry.js';
import { type CallContext, inStatedScope } from './utils/handlerCall.js';

/**
 * The run tools as the exporter hands them out: without `background`, since
 * it keeps no background-run store (`withoutBackgroundParameter`).
 */
class ExportedRuntimeRunHandlersGroup extends RuntimeRunHandlersGroup {
  override getHandlers(): HandlerEntry[] {
    return super.getHandlers().map((entry) => ({
      ...entry,
      toolDefinition: withoutBackgroundParameter(entry.toolDefinition),
    }));
  }
}

/** How the exporter admits one abapGit call and runs it (`HandlerExporter.admittedAbapGitCall`). */
type AdmittedAbapGitCall = (
  entry: HandlerEntry,
  context: HandlerContext,
  args: ToolArgs,
) => ReturnType<HandlerEntry['call']>;

/**
 * The abapGit tools as the exporter's own paths hand them out
 * (`includeAbapGit`): each call admitted by the exporter
 * (`admitAbapGitCall`, the server's admission) before its handler runs, the
 * admission handed to it as `abapGitAdmission` — one a caller's context
 * carries is never taken. Link, pull and push without `background`: the
 * exporter keeps no background runs, as its run tools. A server given
 * `createRegistry()` admits the calls itself: its registry carries the
 * plain group (`AbapGitHandlersGroup`).
 */
class ExportedAbapGitHandlersGroup extends AbapGitHandlersGroup {
  constructor(
    context: HandlerContext,
    /** `reads`: the reads alone, as `fullReadOnlyToolSet` serves them. */
    readonly abapGitScope: 'all' | 'reads',
    private readonly admitted: AdmittedAbapGitCall,
  ) {
    super(context, abapGitScope);
  }

  override getHandlers(): HandlerEntry[] {
    return super.getHandlers().map((entry) => ({
      ...entry,
      toolDefinition: isBackgroundTool(entry.toolDefinition.name)
        ? withoutBackgroundParameter(entry.toolDefinition)
        : entry.toolDefinition,
      call: (context, args) => this.admitted(entry, context, args),
    }));
  }
}

/**
 * The registry `createRegistry()` hands out. A server (`BaseMcpServer`)
 * reads its groups and runs the run tools as it runs its own: `background`
 * kept, served with the server's background runs and refused in words
 * without them. A plain registration (`registerAllTools` on an
 * `McpServer`) keeps no runs: it registers the run tools without
 * `background`, as `getHandlerEntries()` hands them out.
 */
class ExportedRegistry extends CompositeHandlersRegistry {
  /** What a server reads (`getHandlerGroups`); the exporter's list copied. */
  private servedGroups: IHandlerGroup[];

  constructor(
    servedGroups: BaseHandlerGroup[],
    plainGroups: BaseHandlerGroup[],
    private readonly scriptRuns: ScriptRunConfiguration | undefined,
    filterImplicitGroups: (groups: IHandlerGroup[]) => IHandlerGroup[],
    scriptView: ScriptView<IHandlerGroup> | undefined,
    /** The exporter's read-only-hint list: a plain registration's when it states none. */
    private readonly readOnlyHint: readonly ToolPattern[] | undefined,
    /** The exporter's access predicate and ceiling, carried for a server's provider view. */
    decision: { readonly may: ToolAccess['may']; readonly ceiling: boolean },
  ) {
    // The plain groups copied: a group this registry adds or removes reaches
    // no other registry and none of the exporter's own paths.
    super([...plainGroups], true, filterImplicitGroups, {
      forModel: filterImplicitGroups,
      script: scriptView,
      may: decision.may,
      ceiling: decision.ceiling,
      // The exporter builds core groups only.
      setKind: 'core',
    });
    this.servedGroups = [...servedGroups];
  }

  override getHandlerGroups(): IHandlerGroup[] {
    return [...this.servedGroups];
  }

  /**
   * A plain registration (`registerAllTools` on an `McpServer`) with the
   * exporter's `toolAnnotations` where the options state no list of their
   * own; a server reading the groups applies its own.
   */
  override registerAllTools(
    server: McpServer,
    options: StructuredContentOptions = {},
  ): void {
    super.registerAllTools(server, this.withReadOnlyHint(options));
  }

  /** One tool as `registerAllTools` registers it: the exporter's list where the options state none. */
  override registerTool(
    server: McpServer,
    entry: HandlerEntry,
    options: StructuredContentOptions = {},
  ): void {
    super.registerTool(server, entry, this.withReadOnlyHint(options));
  }

  private withReadOnlyHint(
    options: StructuredContentOptions,
  ): StructuredContentOptions {
    return options.readOnlyHint !== undefined || this.readOnlyHint === undefined
      ? options
      : { ...options, readOnlyHint: this.readOnlyHint };
  }

  /**
   * Adds the group to the served groups too, through the model's view of
   * the exporter's access decision, as `CompositeHandlersRegistry` adds it
   * to its own groups (and through the script view to its script view).
   */
  override addHandlerGroup(group: IHandlerGroup): void {
    super.addHandlerGroup(group);
    this.servedGroups.push(...this.modelViewOf(group));
  }

  /** Removes the group from the served groups too. */
  override removeHandlerGroup(groupName: string): void {
    super.removeHandlerGroup(groupName);
    this.servedGroups = this.servedGroups.filter(
      (group) => group.getName() !== groupName,
    );
  }

  /**
   * The exporter's `scriptRuns` (spec §4.3): a server given this registry
   * serves the script-run tools its groups carry with this owner and
   * strategy; `undefined` without them.
   */
  scriptRunConfiguration(): ScriptRunConfiguration | undefined {
    return this.scriptRuns;
  }
}

/** What `IHandlersRegistry.scriptRunConfiguration()` answers. */
type ScriptRunConfiguration = NonNullable<
  ReturnType<NonNullable<IHandlersRegistry['scriptRunConfiguration']>>
>;

/**
 * The connection one call of a tool registered with
 * `HandlerExporter.registerOnServer` runs on: called for each call, sync or
 * async. What it returns is the call's; its lifetime is the embedder's.
 */
export type ConnectionProvider = () =>
  | IAbapConnection
  | Promise<IAbapConnection>;

/**
 * The script runs an exporter serves (spec §3): the process's owner of
 * script runs, the strategy a script's calls meet, and how a run opens
 * connections of its own when the call's connection is not one the library
 * built.
 */
export interface HandlerExporterScriptRuns {
  /** The process's, from `scriptRunOwner()`; its shutdown (`killAll()`) is the host's. */
  readonly owner: ScriptRunOwner;
  /** The strategy; required — no strategy, no script tools. */
  readonly tools: IScriptTools;
  /**
   * Opens a run's own connection (its main one, its replacements, its lock
   * sessions and long reads) beside `from`, the starting call's connection:
   * a new connection, authenticated as the same SAP user on the same system
   * and client (a documented expectation, not checked beyond the first
   * connection's user). Absent: only a connection the library built
   * (`createAbapConnection`) can start a run; any other is refused
   * `fresh_connection_unavailable` before anything is reserved.
   */
  readonly freshConnection?:
    | ((from: IAbapConnection) => Promise<IAbapConnection>)
    | undefined;
  /**
   * The registry of live session keys the runs' sessions are minted in
   * (spec §2.3): each `registerOnServer(server)` and each
   * `getHandlerEntries()` call is one long session, its key taken here. A
   * registry given here must hold `owner.store` (and `owner.resources`), so
   * a session's end drops its records. Absent: the exporter makes its own
   * over them.
   */
  readonly keys?: LiveSessionKeys | undefined;
}

/**
 * What `registerOnServer` throws when the server already has a tool of a
 * script tool's name (spec §4.2): the script tools it registered in that
 * step are removed first.
 */
const SCRIPT_TOOL_NAME_TAKEN_WORDS =
  'a script tool could not be registered: the server already has a tool of its name';

/** The run's map on a path (spec §4.0), read at each run's start. */
type RunMap = () => ReadonlyMap<string, RunEntry>;

/** The script runs as an exporter keeps them. */
interface ExporterScriptRuns {
  readonly config: HandlerExporterScriptRuns;
  /**
   * The script-run tools for a scope (`reads` or `all`) in one view, the
   * ones that view's access decision denies removed: each path decides
   * RunScript's scope from its own map. The model's are handed out and
   * registered; the script's are what a run's map holds — a script starts
   * its sub-runs only where the script view keeps the tools.
   */
  readonly groupsOf: (
    scope: ScriptRunScope,
    view: Caller,
  ) => BaseHandlerGroup[];
  /**
   * The strategy's `embedderTools` as they were at construction: RunScript's
   * scope reads their presence, and every run's start asks their `list` for
   * that run's tools and dispatcher (spec §3).
   */
  readonly embedderTools: IScriptTools['embedderTools'];
  /** The tools that change nothing (`readOnlyToolNames`): `readOnly` of a script's call. */
  readonly readOnly: ReadonlySet<string>;
  /** The registry the sessions' keys are minted in (`keys`, else the exporter's own). */
  readonly keys: LiveSessionKeys;
}

/**
 * The resource tools the exporter's own paths serve, per view, the denied
 * removed: over the store (`scriptRuns.owner.resources`) and the resource
 * providers; the providers alone (ListResources and ReadResource) without a
 * store; none without either.
 */
interface ExporterResources {
  /** The store and the live keys its port goes through; `undefined`: the providers alone. */
  readonly backing:
    | {
        readonly store: IResourceStore;
        readonly kinds: readonly ResourceKind[];
        readonly keys: LiveSessionKeys;
        readonly profileRules: ProfileRules;
      }
    | undefined;
  readonly entries: Readonly<Record<Caller, readonly HandlerEntry[]>>;
  /**
   * Whether `ReadResource` is served in either view: RunScript then takes
   * `script_uri`.
   */
  readonly readsScripts: boolean;
}

/** A path's provider view, built on its first use, once the path's tools are known. */
type ViewOf = () => ProviderView;

/**
 * Options for creating handler exporter
 */
export interface HandlerExporterOptions extends ToolActionPolicy {
  structuredContent?: boolean;
  /**
   * The MCP annotations of the tools this exporter registers
   * (`registerOnServer`): `readOnlyHint` lists the tools registered with
   * `readOnlyHint: true` — tool names, `Prefix*`, `*`; `[]` none. Absent:
   * the tools tagged `[read-only]`, without those whose calls stand in an
   * order, and the run tools of the read-only script view (RunScripts
   * design, "readOnlyHint"). A value pattern (`HandlerRead.CLASS`) makes the
   * constructor throw. `createRegistry().registerAllTools(server)` applies
   * it too; a server hosting `createRegistry()` applies its own list when
   * it states one, otherwise its default — never the exporter's (it takes
   * the hosting server's options, as `systemType`).
   */
  toolAnnotations?: ToolAnnotationsOption | undefined;
  /**
   * The logger of the handlers' context: the handlers `getHandlerEntries()`
   * hands out run with it, over the embedder's context logger, and a plain
   * registration (`registerOnServer`) uses it. On `createRegistry()` the
   * hosting server's logger applies. Absent: the embedder's context logger
   * (no logging on the exporter's own paths).
   */
  logger?: Logger | undefined;

  /**
   * `SearchSource`'s SAP-answer strategy (DO22): what a SAP answer to a
   * failed read leads to (`'skip' | 'end' | 'throw'`). Only SAP answers
   * reach it: a credential refusal ends the call, a failed batch envelope
   * and anything that is no SAP answer are thrown. It applies to the entries
   * of `getHandlerEntries()` and to `registerOnServer`; on `createRegistry()`
   * the tools run in the contexts of the server the registry is handed to,
   * with that server's own `sapAnswerStrategy` option. Absent: the shipped
   * one, `skipSapAnswers`.
   */
  sapAnswerStrategy?: SapAnswerStrategy;

  /**
   * `SearchSource`'s line-match strategy (DO24): which lines of a source are
   * hits. As `sapAnswerStrategy`, on `getHandlerEntries()` and
   * `registerOnServer`; on `createRegistry()` the hosting server's option
   * applies. Absent: the shipped one, `substringLineMatch`.
   */
  lineMatchStrategy?: LineMatchStrategy;

  /**
   * The analyzer the source-parts reads call (`GetSourcePart`, the outline
   * views). As `sapAnswerStrategy`, on `getHandlerEntries()` and
   * `registerOnServer`; on `createRegistry()` the hosting server's option
   * applies. Absent: the shipped one, `shippedCodeAnalyzer`.
   */
  codeAnalyzer?: CodeAnalyzerFactory;

  /**
   * The consumer's bound on the parts (requests) one ADT batch envelope of a call
   * carries: a positive whole number, else the constructor throws. As
   * `sapAnswerStrategy`, on `getHandlerEntries()` and `registerOnServer`;
   * on `createRegistry()` the hosting server's option applies. Absent: the
   * default, 100 parts (`DEFAULT_PARTS_PER_ENVELOPE`: large envelopes load
   * the system).
   */
  partsPerEnvelope?: number;

  /**
   * The consumer's bound on the requests a call keeps in flight at once
   * where it reads several objects one request each: a positive whole
   * number, else the constructor throws. As `partsPerEnvelope`. Absent: one
   * at a time.
   */
  requestsInFlight?: number;

  /**
   * How the data tools send every line break of an SQL statement: `'crlf'`
   * or `'lf'`, the consumer's for the destination. As `partsPerEnvelope`.
   * Absent: nothing is passed, and adt-clients sends CRLF.
   */
  sqlLineBreak?: SqlLineBreak;

  /**
   * The denied actions (`readAccessRestrictions`, `parseDeniedEntry`):
   * applied once to the exporter's groups (`toolAccess`), so a denied
   * tool is in none of `getHandlerEntries()`, `registerOnServer()` and
   * `createRegistry()`. A `Tool.value` entry matches only a compact tool's
   * values; the full set's tools carry none. Absent or empty: nothing denied.
   */
  deniedActions?: DeniedActions | undefined;

  /**
   * The only tools the model may see, the lists narrowing within them
   * (`toolAccess`, `SCRIPT_MODEL_CEILING`): `getHandlerEntries()`, `registerOnServer()`
   * and `createRegistry()` hand out and list only these tools, and a script
   * run started there calls on the script view (the lists alone). With
   * `scriptOnlyActions` (inherited from `ToolActionPolicy`), a script-only
   * tool is likewise out of every path's model view and in its runs' map.
   * Absent, and no script-only list: one view, as before.
   */
  modelCeiling?: ReadonlySet<string> | undefined;

  /**
   * A named tool profile (`toolAccess`'s `profile`; named tool profiles):
   * every path serves only what the profile and the lists both allow — the
   * intersection, never the union —, within the ceiling. An embedder
   * builds one with `toolProfileOf`, from the guides' `shippedProfiles` or
   * its own lists. Absent: none.
   */
  profile?: ToolProfile | undefined;

  /**
   * The access checks (spec §3.2): applied to every call of the entries
   * `getHandlerEntries()` hands out (before the handler runs, on the
   * connection the embedder gives) and of the tools `registerOnServer()`
   * registers (before the call's connection is asked for). On
   * `createRegistry()` the hosting server's own `accessChecks` applies.
   * Absent: no call is checked.
   */
  accessChecks?: IAccessChecks | undefined;

  /**
   * Include readonly handlers (getProgram, getClass, etc.)
   * @default true
   */
  includeReadOnly?: boolean;

  /**
   * Include high-level handlers
   * @default true
   */
  includeHighLevel?: boolean;

  /**
   * Include system handlers
   * @default true
   */
  includeSystem?: boolean;

  /**
   * Include search handlers
   * @default true
   */
  includeSearch?: boolean;

  /**
   * Include the data tools (`GetSqlQuery`, `GetTableContents`). Unlike the
   * other `include…` options, off unless stated: `true` turns them on, and
   * nothing else does. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT
   * APIs are not intended for reading application tables, exporting
   * business data or running SQL against SAP systems; whether to serve them
   * is the customer's decision.
   * @default false
   */
  includeData?: boolean;

  /**
   * Include the abapGit tools. Off unless stated, like `includeData`:
   * `true` hands out every abapGit tool (as `fullToolSet`), `'reads'` the
   * reads alone (as `fullReadOnlyToolSet`); denied actions apply as to any
   * tool. On the exporter's own paths — the entries of
   * `getHandlerEntries()`, the tools `registerOnServer()` registers, and a
   * script run's calls through either — every call is admitted as the
   * server admits it (`admitAbapGitCall`, the same steps in the same order:
   * the raw refusals, the system's capability map (`adtHeaderPairs`; refused
   * `abapgit_not_served` only where it reads `abapgit/repos` not served,
   * no discovery read by the exporter), the repository
   * pre-read, the package check through `accessChecks`, the run-log
   * pairing, the endpoint binding with `abapGitEndpoints`), on the call's
   * connection and before the handler runs; a refused call sends nothing
   * but what its admission read. A tool `registerOnServer()` registered gets
   * the SDK's validation first, as on any plain `McpServer`: an undeclared
   * argument (`overwrite`, `background`) is stripped there before the raw
   * refusals see it. A script run's `admit` still decides each
   * call first. Link, pull and push are handed out without `background`:
   * the exporter keeps no background runs. A server given `createRegistry()`
   * admits the calls itself, with its own endpoints and restrictions; this
   * exporter's do not apply there.
   * @default false
   */
  includeAbapGit?: boolean | 'reads';

  /**
   * The approved git endpoints of the exporter's own paths (as
   * `BaseMcpServer`'s `abapGitEndpoints`): a call whose remote is one
   * of them, or one of its trusted aliases, goes to SAP with that
   * endpoint's credential; any other goes without one. Checked once, here:
   * an entry that cannot be an endpoint makes the constructor throw an
   * `ApprovedEndpointError` naming its place (`abapGitEndpoints: endpoint
   * <n>`), never a value. As at `BaseMcpServer`, a remote the
   * request context carries (the server's own HTTP transport, when
   * the exporter is called inside one of its requests) replaces this list
   * for that call. Absent: no endpoint.
   */
  abapGitEndpoints?: readonly ApprovedEndpointConfig[] | undefined;

  /**
   * Which access restrictions the host configured, for the abapGit
   * admission on the exporter's own paths: with an allowed-packages or
   * allowed-requests entry, link and pull are refused
   * `abapgit_import_not_allowed`. Absent: none.
   */
  abapGitRestrictions?: AbapGitRestrictionSignal | undefined;

  /**
   * The SAP system kind the exporter's own paths serve: the kind every
   * handler `getHandlerEntries()` hands out runs on, the variant a plain
   * registration (`registerOnServer`, `createRegistry().registerAllTools(mcpServer)`)
   * lists and calls on — that variant's tools, descriptions and schemas —
   * and the kind the rules (`systemContextRules`) read a lookup by. Never
   * guessed: without it the definitions are listed as they are and every
   * call that would reach a system is refused `system_type_required`;
   * `SAP_SYSTEM_TYPE` is not read on either path. A `createRegistry()`
   * registry handed to a server (`BaseMcpServer`)
   * runs in that server's contexts: the server's `systemType`, resolver,
   * rules and logger apply there, never this option.
   */
  systemType?: SapEnvironment;

  /**
   * The connection type of the destination the exporter's paths serve
   * (`http` or `rfc`), as the embedder states it: a library script that
   * needs RFC (`@rfc`) is listed only on `rfc`, with its modules on the
   * script-run owner's allow list (`rfcModules`). Absent: such a script is
   * not listed; a run's `mcp.rfcCall` reads its own connection either way.
   */
  connectionType?: 'http' | 'rfc' | undefined;

  /**
   * Asks the connection's system for the responsible person and master
   * system before each wrapped handler runs, once per connection: an
   * answer naming the user is the information. A credential failure (a
   * chain failure, a `401`) is thrown as it came, and the handler does not
   * run. Default: none — nothing is looked up (`getHandlerEntries()` still
   * wraps each handler in the call-transport scope). `defaultSystemContextResolver`
   * (`@mcp-abap-adt/lib/request-context`) asks `systeminformation`.
   */
  systemContextResolver?: SystemContextResolver | null;

  /**
   * The rules that make the connection's parameters from the lookup
   * (`@mcp-abap-adt/responsible-rules`), once per connection; a refusal of
   * theirs is thrown and the handler does not run. Default: none — the
   * information is applied, no information leaves the configured values.
   */
  systemContextRules?: SystemContextRules | null;

  /**
   * The script runs (spec §3): given, `getHandlerEntries()` hands out
   * `RunScript`, `StopScript` and `GetScriptRun`, `registerOnServer()`
   * registers them and a server given `createRegistry()` serves them with
   * this owner and strategy (`scriptRunConfiguration()`) — a script's calls reach exactly the tools that path
   * hands out or lists, each through the same wrapping, after the library's
   * exclusions and the strategy (`tools`). `RunScript` is `[read-only]` when
   * every tool of the path is read-only and the strategy offers no
   * `embedderTools`. `createRegistry().registerAllTools()` registers none. The strategy's `embedderTools` are taken at
   * construction (ones set later are not): `RunScript`'s scope depends on
   * their presence alone. Each run's own tools and dispatcher are what
   * their `list` answers inside that run's starting call; its `admit` is
   * read at each run's start. `deniedActions` apply to the three as to any tool. Runs
   * are bound to the long session of the server they were registered on
   * (`registerOnServer`) or of the entry list they came with
   * (`getHandlerEntries`): only that session sees them, and they end by
   * their result, `StopScript`, the session's end (the server's close,
   * `endSession`), or the host's `owner.killAll()`.
   * With a resource store (`owner.resources`), `getHandlerEntries()` and
   * `registerOnServer()` also serve `ReadResource`, `WriteResource`,
   * `ListResources` and `DiscardResource` (denied actions apply), each call
   * bound to the long session of that entry list or server (a registered
   * one asks no connection provider); a server given `createRegistry()`
   * adds them itself.
   * Where either view serves `ReadResource` (the model's or a script's),
   * `RunScript` takes `script_uri` (a
   * `script` resource; another kind is refused `resource_kind_mismatch`),
   * and a script's resource calls reach the store under its run's session.
   * Absent: no script tool.
   */
  scriptRuns?: HandlerExporterScriptRuns | undefined;
  /**
   * Whether the library's workaround scripts are served
   * (`--allow-workaround`, the group `workaround`: without it none is
   * listed, found, run or offered as a prompt) and a script run may
   * create temporary objects: a class in the local package under the
   * server's prefix, and change, activate, run and delete only the classes
   * that run created; what it leaves is deleted by its cleanup. Never on
   * ABAP Cloud (`systemType` `cloud`), which has no local package. It
   * reaches script runs alone: the model's calls stay as the registered
   * groups give them, and only the class tools those groups serve can be
   * called. Default `false`.
   */
  allowWorkaround?: boolean | undefined;
  /**
   * What `mcp.writes` tells every script run of this exporter: whether the
   * groups it hands out write (the launchers: `--set rw`). It tells, and
   * bounds nothing: a script that writes reads it and refuses its own
   * writing actions where it is `false`. Default `false`.
   */
  scriptWrites?: boolean | undefined;
  /**
   * The owner of the request header pairs and the capability maps, by
   * system (`AdtHeaderPairs`): the host's, the one it gives its servers
   * (`BaseMcpServer`'s `adtHeaderPairs`). Every handed-out call and every
   * script run (`mcp.capabilities()`) reads the capability map of its
   * system there, by `exporterSystemKey` — the map built from the discovery
   * a server's logon to that system read. The exporter itself logs on to
   * nothing and reads no discovery: a system no server logged on to, or no
   * owner given, has every capability `unknown`.
   */
  adtHeaderPairs?: AdtHeaderPairs | undefined;
  /**
   * Read-only resources served beside the store (spec §1): each provider's
   * entries are listed by `ListResources` after the store's, a URI under
   * its prefix is read from it — a provider `script` entry runs by its URI
   * as `script_uri` —, and none is written or discarded. Each path that
   * serves calls (`registerOnServer()`, `getHandlerEntries()`) asks them
   * with its own `ProviderView`, built from the tools it serves. Without a
   * store (`scriptRuns.owner.resources`), `ListResources` and
   * `ReadResource` are served for the providers alone. Absent or empty:
   * none.
   */
  resourceProviders?: readonly ResourceProvider[] | undefined;
  /**
   * What a tool profile written as a resource is judged by
   * (`profileRulesOf`). Absent: the core tools, and the names the
   * shipped profiles and prompts have. A server given `createRegistry()` goes by its own option.
   */
  profileRules?: ProfileRules | undefined;
}

/**
 * Handler Exporter - factory for creating handlers registry
 *
 * This class provides a way to create handlers registry with configurable
 * exposition levels. Hand its registry to a
 * `BaseMcpServer`, or register the tools on your own `McpServer` with
 * `registerOnServer`, each call on the connection your provider returns.
 *
 * Usage:
 * ```typescript
 * import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';
 *
 * // Create exporter with specific handlers
 * const exporter = new HandlerExporter({
 *   systemType: 'onprem',
 *   includeReadOnly: true,
 *   includeHighLevel: true,
 * });
 *
 * // Register the tools on your own McpServer
 * exporter.registerOnServer(mcpServer, () => myConnection);
 * ```
 */
export class HandlerExporter {
  private readonly structuredContent: boolean;
  /** The configured read-only-hint list; absent, each definition's mark. */
  private readonly readOnlyHint: readonly ToolPattern[] | undefined;
  private readonly logger: Logger;
  /** The tool policy on a server's own groups: the model view. */
  private readonly filterImplicitGroups: (
    groups: IHandlerGroup[],
  ) => IHandlerGroup[];
  /** The tool policy on a server's own groups: the script view. */
  private readonly filterImplicitScriptGroups: (
    groups: IHandlerGroup[],
  ) => IHandlerGroup[];
  /** Whether a script-only list or a model ceiling is given (`hasScriptView`). */
  private readonly scriptView: boolean;
  /** The `logger` option as given: a handed-out handler's logger when stated. */
  private readonly statedLogger: Logger | undefined;
  /** The groups the model sees on the exporter's own paths. */
  private readonly handlerGroups: BaseHandlerGroup[];
  /**
   * The groups a script run calls on the exporter's own paths: the model's
   * without a script view.
   */
  private readonly scriptHandlerGroups: BaseHandlerGroup[];
  /**
   * The groups `createRegistry()` hands a server: the same, but the run
   * tools keep `background` — the hosting server lists it when it has
   * background runs, and strips it when it has none.
   */
  private readonly registryGroups: BaseHandlerGroup[];
  /** `registryGroups` in the script view: the model's without a script view. */
  private readonly scriptRegistryGroups: BaseHandlerGroup[];
  private readonly systemContextResolver: SystemContextResolver | null;
  private readonly systemContextRules: SystemContextRules | null;
  private readonly systemType: SapEnvironment | undefined;
  /** Whether the workaround scripts are served and a script run may create temporary objects (`allowWorkaround`). */
  private readonly allowWorkaround: boolean;
  /** What `mcp.writes` tells a script run (`scriptWrites`). */
  private readonly scriptWrites: boolean;
  /** The host's owner of the capability maps (`adtHeaderPairs`), else one of its own. */
  private readonly adtHeaderPairs: AdtHeaderPairs;
  private readonly connectionType: 'http' | 'rfc' | undefined;
  private readonly sapAnswerStrategy: SapAnswerStrategy | undefined;
  private readonly lineMatchStrategy: LineMatchStrategy | undefined;
  private readonly codeAnalyzer: CodeAnalyzerFactory | undefined;
  private readonly partsPerEnvelope: number | undefined;
  private readonly requestsInFlight: number | undefined;
  private readonly sqlLineBreak: SqlLineBreak | undefined;
  private readonly access:
    | { readonly checks: IAccessChecks; readonly readOnly: ReadonlySet<string> }
    | undefined;
  /** The approved git endpoints of the exporter's own paths (`abapGitEndpoints`). */
  private readonly abapGitEndpoints: readonly ApprovedEndpoint[];
  /** The access restrictions the abapGit admission reads (`abapGitRestrictions`). */
  private readonly abapGitRestrictions: AbapGitRestrictionSignal;
  /**
   * Each abapGit tool handed out, its schema on the exporter's kind: what
   * a denied compact action is read from (`deniedActionIn`), as the server
   * reads it.
   */
  private readonly abapGitSchemas: ReadonlyMap<
    string,
    ReturnType<typeof schemaOn>
  >;
  /** The script runs given, with the read-only tool names their map reads. */
  private readonly scriptRuns: ExporterScriptRuns | undefined;
  /** The resource tools the paths serve; `undefined`: none. */
  private readonly resources: ExporterResources | undefined;
  /** The resource providers (`resourceProviders`); none by default. */
  private readonly resourceProviders: readonly ResourceProvider[];
  /** The access decision's own predicate and ceiling: what a path's provider view reads. */
  private readonly accessDecision: {
    readonly may: ToolAccess['may'];
    readonly ceiling: boolean;
  };
  /** The script-run tools handed out: none without `scriptRuns`, the denied removed. */
  private readonly scriptRunGroups: BaseHandlerGroup[];
  /** The script-run tools a run's map holds: the script view's (the model's without one). */
  private readonly scriptRunScriptGroups: BaseHandlerGroup[];

  constructor(options?: HandlerExporterOptions) {
    this.structuredContent = options?.structuredContent === true;
    this.readOnlyHint = readOnlyHintOption(options?.toolAnnotations);
    this.logger = options?.logger ?? noopLogger;
    this.statedLogger = options?.logger;
    this.sapAnswerStrategy = options?.sapAnswerStrategy;
    this.lineMatchStrategy = options?.lineMatchStrategy;
    this.codeAnalyzer = options?.codeAnalyzer;
    this.partsPerEnvelope =
      options?.partsPerEnvelope === undefined
        ? undefined
        : partsPerEnvelopeOf(options.partsPerEnvelope, 'partsPerEnvelope');
    this.requestsInFlight =
      options?.requestsInFlight === undefined
        ? undefined
        : requestsInFlightOf(options.requestsInFlight, 'requestsInFlight');
    this.sqlLineBreak = options?.sqlLineBreak;
    this.systemType = options?.systemType;
    this.allowWorkaround = options?.allowWorkaround === true;
    this.scriptWrites = options?.scriptWrites === true;
    this.adtHeaderPairs = options?.adtHeaderPairs ?? new AdtHeaderPairs();
    this.connectionType = options?.connectionType;
    this.systemContextResolver = options?.systemContextResolver ?? null;
    this.systemContextRules = options?.systemContextRules ?? null;
    this.access =
      options?.accessChecks === undefined
        ? undefined
        : { checks: options.accessChecks, readOnly: readOnlyToolNames() };
    this.abapGitEndpoints =
      options?.abapGitEndpoints === undefined
        ? []
        : parseApprovedEndpoints(options.abapGitEndpoints, 'abapGitEndpoints');
    this.abapGitRestrictions =
      options?.abapGitRestrictions ?? NO_ABAPGIT_RESTRICTIONS;

    // Create dummy context for group instantiation. A call's real context
    // is given by the server instance (BaseMcpServer.registerHandlers(), via
    // getConnection()) or made per call by registerOnServer (its provider's
    // connection).
    const dummyContext: HandlerContext = {
      connection: noConnection,
      logger: this.logger,
      ...(options?.systemType !== undefined && {
        systemType: options.systemType,
      }),
      // A plain registration's calls (`registerOnServer`) are checked by
      // the groups (`BaseHandlerGroup.registerToolOnServer`).
      ...(this.access !== undefined && { accessChecks: this.access }),
    };

    // Build handler groups based on options
    this.handlerGroups = [];

    // High is built first: a readonly tool that is a copy of one of
    // theirs under the same name is withheld from the readonly group, so a
    // tool appears once and comes from high. No other readonly tool is hidden
    // here (NoDedupStrategy).
    const overridingGroups: BaseHandlerGroup[] = [];
    if (options?.includeHighLevel !== false) {
      overridingGroups.push(new HighLevelHandlersGroup(dummyContext));
    }
    const overridingToolNames = new Set<string>();
    for (const g of overridingGroups) {
      for (const e of g.getHandlers()) {
        overridingToolNames.add(e.toolDefinition.name);
      }
    }

    if (options?.includeReadOnly !== false) {
      this.handlerGroups.push(
        new ReadOnlyHandlersGroup(
          dummyContext,
          overridingToolNames,
          new NoDedupStrategy(),
        ),
      );
    }
    this.handlerGroups.push(...overridingGroups);
    if (options?.includeSystem !== false) {
      this.handlerGroups.push(new SystemHandlersGroup(dummyContext));
      // The run tools without `background`: the exporter keeps no
      // background-run store, so it hands out neither the parameter nor the
      // background-run tools.
      this.handlerGroups.push(
        new ExportedRuntimeRunHandlersGroup(dummyContext),
      );
    }
    if (options?.includeSearch !== false) {
      this.handlerGroups.push(new SearchHandlersGroup(dummyContext));
    }
    // The data tools, opt-in: only when stated.
    if (options?.includeData === true) {
      this.handlerGroups.push(new DataHandlersGroup(dummyContext));
    }
    // abapGit, opt-in: only when stated. Its calls are checked by their
    // admission (the package check among its steps), not by the plain
    // registration's access check: its group states no `accessChecks`.
    const includeAbapGit = options?.includeAbapGit;
    if (includeAbapGit === true || includeAbapGit === 'reads') {
      const { accessChecks: _admitted, ...admittedContext } = dummyContext;
      this.handlerGroups.push(
        new ExportedAbapGitHandlersGroup(
          admittedContext,
          includeAbapGit === true ? 'all' : 'reads',
          (entry, context, args) =>
            this.admittedAbapGitCall(entry, context, args),
        ),
      );
    }
    // A server given the registry runs the run tools with `background` and
    // admits the abapGit calls itself: the plain groups there.
    const registryGroups = this.handlerGroups.map((group) =>
      group instanceof ExportedRuntimeRunHandlersGroup
        ? new RuntimeRunHandlersGroup(dummyContext)
        : group instanceof ExportedAbapGitHandlersGroup
          ? new AbapGitHandlersGroup(dummyContext, group.abapGitScope)
          : group,
    );
    // The one access decision, in two views (`toolAccess`): the model's
    // and a script's. Nothing configured, one view: the script's is the
    // model's.
    const access = toolAccess(options?.deniedActions ?? [], options, {
      modelCeiling: options?.modelCeiling,
      profile: options?.profile,
    });
    this.scriptView = access.hasScriptView();
    this.accessDecision = {
      may: (caller, tool, value) => access.may(caller, tool, value),
      ceiling: options?.modelCeiling !== undefined,
    };
    this.resourceProviders = [...(options?.resourceProviders ?? [])];
    // The tool policy also applies to groups a server adds to an exported registry.
    this.filterImplicitGroups = (groups) => access.forModel(groups);
    this.filterImplicitScriptGroups = this.scriptView
      ? (groups) => access.forScripts(groups)
      : this.filterImplicitGroups;
    // The denied actions, applied once: every path starts from these groups.
    const builtGroups = this.handlerGroups;
    this.handlerGroups = access.forModel(builtGroups);
    this.scriptHandlerGroups = this.scriptView
      ? access.forScripts(builtGroups)
      : this.handlerGroups;
    this.registryGroups = access.forModel(registryGroups);
    this.scriptRegistryGroups = this.scriptView
      ? access.forScripts(registryGroups)
      : this.registryGroups;
    const abapGitKind = this.abapGitRawKind();
    this.abapGitSchemas = new Map(
      this.handlerGroups
        .flatMap((group) => group.getHandlers())
        .filter((entry) => isAbapGitTool(entry.toolDefinition.name))
        .map((entry) => [
          entry.toolDefinition.name,
          schemaOn(entry.toolDefinition, abapGitKind),
        ]),
    );

    // The script-run tools, in a group of their own: `getHandlerEntries()`
    // hands them out with RunScript's scope decided here, once, from the
    // tools handed out and the strategy as it is now; `registerOnServer()`
    // decides it from the tools it lists (`registerScriptTools`).
    const scriptRuns = options?.scriptRuns;
    const store = scriptRuns?.owner.resources;
    // The store's scopes, an embedder's values: checked once, here — a
    // malformed set refuses the construction.
    const resourceScopes =
      store === undefined ? [] : offeredResourceScopes(store);
    // The resource tools, as a server serves them beside an owner with a
    // store — or, without one, beside resource providers alone: subject to
    // the same access decision as any group, per view.
    const resourceGroups =
      store !== undefined
        ? [new ResourceHandlersGroup(dummyContext, resourceScopes)]
        : this.resourceProviders.length > 0
          ? [new ResourceHandlersGroup(dummyContext, [], 'providers-only')]
          : [];
    const modelResources = access
      .forModel(resourceGroups)
      .flatMap((group) => group.getHandlers());
    const resourceEntries: Readonly<Record<Caller, readonly HandlerEntry[]>> = {
      model: modelResources,
      script: this.scriptView
        ? access
            .forScripts(resourceGroups)
            .flatMap((group) => group.getHandlers())
        : modelResources,
    };
    if (scriptRuns === undefined) {
      this.scriptRuns = undefined;
      this.scriptRunGroups = [];
      this.scriptRunScriptGroups = [];
    } else {
      const readOnly = this.access?.readOnly ?? readOnlyToolNames();
      // The strategy's `embedderTools` as they are now — ones given later are
      // not taken: RunScript's scope reads their presence, each run's start
      // their `list` (that run's tools and dispatcher). Its `admit` is read
      // at each run's start (spec §2.3).
      const embedderTools = scriptRuns.tools.embedderTools;
      this.scriptRuns = {
        config: { ...scriptRuns },
        // Per view: the model's verdict for the tools handed out, the
        // script view's for the ones a run's map holds.
        groupsOf: (scope, view) => {
          const groups = [
            new ScriptRunHandlersGroup(
              dummyContext,
              scope,
              scriptRuns.owner.parallelCalls,
              scriptRuns.owner.scriptRunsParallel,
            ),
          ];
          return view === 'script' && this.scriptView
            ? access.forScripts(groups)
            : access.forModel(groups);
        },
        embedderTools,
        readOnly,
        keys:
          scriptRuns.keys ??
          new LiveSessionKeys({
            logger: stateLoggerOf({ logger: this.statedLogger }),
            stores:
              scriptRuns.owner.resources === undefined
                ? [scriptRuns.owner.store]
                : [scriptRuns.owner.store, scriptRuns.owner.resources],
          }),
      };
      // RunScript's scope reads what a script may call: the script view.
      const scope = this.scriptRunScope(
        this.libraryEntries('script'),
        this.scriptRuns,
      );
      this.scriptRunGroups = this.scriptRuns.groupsOf(scope, 'model');
      this.scriptRunScriptGroups = this.scriptRuns.groupsOf(scope, 'script');
    }
    this.resources =
      resourceGroups.length === 0
        ? undefined
        : {
            backing:
              store === undefined || this.scriptRuns === undefined
                ? undefined
                : {
                    store,
                    kinds: offeredResourceKinds(resourceScopes),
                    keys: this.scriptRuns.keys,
                    profileRules:
                      options?.profileRules ?? defaultProfileRules('core'),
                  },
            entries: resourceEntries,
            // Either view serving ReadResource (script-only spec §5.5).
            readsScripts: [
              ...resourceEntries.model,
              ...resourceEntries.script,
            ].some((entry) => entry.toolDefinition.name === READ_RESOURCE),
          };
  }

  /**
   * Get all handler entries
   * Useful for inspection or custom registration logic
   *
   * Embedders call these handlers themselves, so each one is wrapped: it
   * runs on the kind this exporter states (`systemType`, stated on the
   * call's connection; none stated, none — `SAP_SYSTEM_TYPE` is not read),
   * and with a resolver the responsible person and master system are filled
   * from the connection's parameters (see `systemContextResolver`,
   * `systemContextRules`) before it runs — a credential failure or a
   * refusal of the rules is thrown, and the handler does not run. An
   * embedder calls an entry as `entry.call(context, args)`.
   *
   * With `scriptRuns`, each call of it is one long session (spec §1.1): the
   * script runs started through the entries it answers are that session's,
   * by a key minted here, and only those entries see them. The session
   * lasts until `endSession(entries)` — its executing runs stopped, its
   * records dropped; nothing else ends it.
   */
  getHandlerEntries(): HandlerEntry[] {
    const scriptRuns = this.scriptRuns;
    const key = scriptRuns?.keys.begin();
    // The providers' view of this entry list: the entries it hands out and
    // its runs' map, built on its first use.
    const viewOf = lazyView(() =>
      this.providerViewOf(
        handed,
        scriptRuns === undefined ? [] : this.handedOut(key, 'script', viewOf),
        'handed',
      ),
    );
    const handed = this.handedOut(key, 'model', viewOf);
    // The guide tools last, from this list's view of the others.
    const guides = this.guideEntries(key, viewOf, 'handed');
    const entries = [...handed, ...guides].map((entry) =>
      this.wrapEntry(entry),
    );
    if (key !== undefined) this.sessions.set(entries, key);
    return entries;
  }

  /**
   * A path's provider view (spec §1): the tools it serves the model
   * (`model`) and a run's map (`script`, empty where no script runs are
   * served; only the script-eligible ones), each as listed on `kind`, and
   * the exporter's access decision and owner's bounds.
   */
  private providerViewOf(
    model: readonly HandlerEntry[],
    script: readonly HandlerEntry[],
    path: 'handed' | 'registered',
  ): ProviderView {
    const environment = statedEnvironment(this.systemType);
    const variant = statedSystemKind(this.systemType);
    const asViewTool = (entry: HandlerEntry): ViewTool => {
      const definition = entry.toolDefinition;
      const listed = listedTool(definition, environment);
      // A registered tool is listed with the variant's schema; a handed-out
      // entry is dispatched against `schemaOn` on the stated kind
      // (`wrapEntry`): the view shows what the call is checked against.
      const schema =
        path === 'registered' && listed.listed
          ? listed.inputSchema
          : schemaOn(definition, variant);
      return listed.listed
        ? viewToolOf(
            definition.name,
            listed.description,
            schema,
            listed.search,
            listed.outputSchema,
          )
        : viewToolOf(definition.name, definition.description, schema, {});
    };
    const modelTools = model.map(asViewTool);
    const scriptTools = script
      .filter((entry) => scriptEligible(entry))
      .map(asViewTool);
    // The run bounds only where the final surface starts a run.
    const owner = [...modelTools, ...scriptTools].some((tool) =>
      servesScriptRun(tool.name, (action) => offersValue(tool, action)),
    )
      ? this.scriptRuns?.config.owner
      : undefined;
    return providerViewOf({
      // The exporter builds core groups only.
      setKind: 'core',
      registered: { model: modelTools, script: scriptTools },
      may: this.accessDecision.may,
      ceiling: this.accessDecision.ceiling,
      sessionKeys: owner?.parallelCalls,
      nestingDepth: owner?.scriptNestingDepth,
      // The kind this exporter states (`systemType`); none stated, none.
      systemKind: variant,
      codeRuns: statedCodeRuns(this.systemType),
      rfc: rfcViewOf(this.connectionType, owner?.rfcModules),
      // The workaround scripts' gate (`--allow-workaround`).
      workaround: this.allowWorkaround,
      // What a run's snapshot is given (`mcp.temporaryObjects`).
      temporaryObjects: temporaryObjectsServed(
        this.allowWorkaround,
        this.systemType,
      ),
    });
  }

  /**
   * Ends the long session a `registerOnServer(server)` or a
   * `getHandlerEntries()` call began (`of`: that server, or the array that
   * call answered): its key retired — every run call of it refused
   * `state_unavailable` from here on —, its executing script runs stopped
   * (`stopped_by: 'session_closed'`), then every record of it dropped
   * (spec §2.4). A server's own close ends its session the same way. A
   * second call, or one for a session this exporter did not begin, does
   * nothing. Never rejects.
   */
  endSession(of: McpServer | readonly HandlerEntry[]): Promise<void> {
    const key = this.sessions.get(of);
    const scriptRuns = this.scriptRuns;
    if (key === undefined || scriptRuns === undefined) return Promise.resolve();
    this.sessions.delete(of);
    const retired = scriptRuns.keys.retire(key);
    if (retired === undefined) return Promise.resolve();
    return retired.end(() =>
      scriptRuns.config.owner.cutSession(key, 'session_closed'),
    );
  }

  /** What the providers serve from the start of each path, selected once. */
  private readonly startSelections = {
    handed: new StartSelections(),
    registered: new StartSelections(),
  };

  /** The long session each registration or entry list began, by what began it. */
  private readonly sessions = new WeakMap<object, SessionKey>();

  /**
   * The SAP user of each connection this exporter's script runs start on or
   * open, resolved once per connection (`ConnectionUsers`).
   */
  private readonly connectionUsers = new ConnectionUsers();

  /**
   * What `registerOnServer(server)` registered resource tools on, by
   * server: its session's key and its provider view — the latest
   * registration's.
   */
  private readonly registrations = new WeakMap<
    McpServer,
    { readonly key: SessionKey | undefined; readonly viewOf: ViewOf }
  >();

  /**
   * The instructions of a server this exporter's tools are registered on
   * (spec §5): `instructionsFor` the core family — the exporter builds core
   * groups only — and its `resourceProviders`. An embedder passes them as
   * `instructions` to its own `McpServer`'s constructor.
   */
  instructions(): string {
    return instructionsFor('core', this.resourceProviders);
  }

  /**
   * Registers the native `resources/list` and `resources/read` on `server`
   * (spec §5), after `registerOnServer(server)` and before the server
   * connects: each where its tool is in that registration's model view,
   * answered as `ListResources` and `ReadResource` answer them there —
   * on `stdio` the store's resources of the server's session (its key kept
   * here, never handed out) and the providers' entries; on `http` the
   * providers' entries alone. Nothing where `registerOnServer`
   * registered no resource tool on `server`.
   */
  registerNativeResources(
    server: McpServer,
    transport: NativeResourcesTransport,
  ): void {
    const registration = this.registrations.get(server);
    const resources = this.resources;
    if (registration === undefined || resources === undefined) return;
    const { key, viewOf } = registration;
    registerNativeResources(
      server,
      () => {
        const signal = currentRequestSignal() ?? new AbortController().signal;
        return transport === 'stdio'
          ? this.resourcePort(resources, key, signal, viewOf)
          : resourceTools({
              mode: 'providers-only',
              key: undefined,
              signal,
              ...(this.resourceProviders.length === 0
                ? {}
                : { providers: this.resourceProviders, view: viewOf() }),
            });
      },
      viewOf(),
      transport,
    );
  }

  /**
   * The entries `getHandlerEntries()` hands out in `view`, before the
   * wrapping: the model's are handed out, the script's are the script runs'
   * map on that path (spec §4.0); the run tools' port bound to `key`, and
   * the resource tools' port bound to the same key.
   */
  private handedOut(
    key: SessionKey | undefined,
    view: Caller,
    viewOf: ViewOf,
  ): HandlerEntry[] {
    const entries = this.libraryEntries(view);
    entries.push(...this.resourceEntries(key, view, viewOf));
    const scriptRuns = this.scriptRuns;
    if (scriptRuns !== undefined) {
      const map: RunMap = () =>
        this.scriptRunMap(
          this.handedOut(key, 'script', viewOf),
          scriptRuns.readOnly,
        );
      // The script-run tools in `view`: a run's map holds the script
      // view's, so a script starts its sub-runs only where that view keeps
      // them.
      const runGroups =
        view === 'model' ? this.scriptRunGroups : this.scriptRunScriptGroups;
      for (const group of runGroups) {
        for (const entry of group.getHandlers()) {
          entries.push(
            this.withScriptRunPort(entry, scriptRuns, map, key, viewOf),
          );
        }
      }
    }
    return entries;
  }

  /**
   * The resource tools of a path in `view` (none without a store), each
   * call given the store through the live-key port bound to `key` — the long
   * session the path began, a run's own calls included —, with the
   * request's signal in scope, else one that never aborts (spec §4).
   */
  private resourceEntries(
    key: SessionKey | undefined,
    view: Caller,
    viewOf: ViewOf,
  ): HandlerEntry[] {
    const resources = this.resources;
    if (resources === undefined) return [];
    return resources.entries[view].map((entry) => {
      const original = entry.call;
      return {
        ...entry,
        call: (context, args) =>
          original(
            {
              ...context,
              resources: this.resourcePort(
                resources,
                key,
                currentRequestSignal() ?? new AbortController().signal,
                viewOf,
              ),
            },
            args,
          ),
      };
    });
  }

  /**
   * FindGuide, ReadGuide and FindTool of a path (owner, 2026-12-13), from
   * the providers' guide pages and tool cards in the path's view of its
   * other tools (`viewOf`, built here), through the model's access filter;
   * each call reads through the path's resource port. None without
   * resources or where no provider offers guidance.
   */
  private guideEntries(
    key: SessionKey | undefined,
    viewOf: ViewOf,
    path: 'handed' | 'registered',
  ): HandlerEntry[] {
    const resources = this.resources;
    if (resources === undefined || this.resourceProviders.length === 0) {
      return [];
    }
    const view = viewOf();
    // Selected once for every list and every server of this exporter.
    const group = this.startSelections[path].guides.take(
      {
        registry: this,
        providers: this.resourceProviders,
        view,
        stateHandle: false,
        profiles: NO_PROFILES,
      },
      () =>
        guideToolsGroup(
          { connection: noConnection, logger: this.logger },
          {
            pages: this.resourceProviders.flatMap(
              (provider) => provider.guidePages?.(view) ?? [],
            ),
            cards: this.resourceProviders.flatMap(
              (provider) => provider.toolCards?.(view) ?? [],
            ),
            scripts: this.resourceProviders.flatMap(
              (provider) => provider.scriptInterfaces?.(view) ?? [],
            ),
            view,
            own: {
              guides: resources.backing?.kinds.includes('guide') === true,
              scripts: resources.backing?.kinds.includes('script') === true,
            },
          },
        ),
    );
    if (group === undefined) return [];
    return this.filterImplicitGroups([group])
      .flatMap((each) => each.getHandlers())
      .map((entry) => {
        const original = entry.call;
        return {
          ...entry,
          // A resource tool's way: no connection, the path's port.
          scriptResource: true,
          call: (context, args) =>
            original(
              {
                ...context,
                resources: this.resourcePort(
                  resources,
                  key,
                  currentRequestSignal() ?? new AbortController().signal,
                  viewOf,
                ),
              },
              args,
            ),
        };
      });
  }

  /**
   * The resource port of a call under `key` (`resourceTools`): the store
   * through the live-key port and the providers, asked with the path's
   * view; the providers alone without a store (`providers-only`).
   */
  private resourcePort(
    resources: ExporterResources,
    key: SessionKey | undefined,
    signal: AbortSignal,
    viewOf: ViewOf,
  ): ResourceTools {
    const providers =
      this.resourceProviders.length === 0
        ? {}
        : { providers: this.resourceProviders, view: viewOf() };
    const backing = resources.backing;
    return backing === undefined
      ? resourceTools({ mode: 'providers-only', key, signal, ...providers })
      : resourceTools({
          store: backing.store,
          kinds: backing.kinds,
          keys: backing.keys,
          profileRules: backing.profileRules,
          key,
          signal,
          ...providers,
        });
  }

  /**
   * The library's tools in `view` as the exporter hands them out, without
   * the script-run tools: a listed long tool without `background`.
   */
  private libraryEntries(view: Caller): HandlerEntry[] {
    const entries: HandlerEntry[] = [];
    const groups =
      view === 'model' ? this.handlerGroups : this.scriptHandlerGroups;
    for (const group of groups) {
      for (const entry of group.getHandlers()) {
        // The exporter keeps no background runs: a listed long tool is
        // handed out without `background`, as the run tools are.
        entries.push(
          isLongTool(entry.toolDefinition.name)
            ? {
                ...entry,
                toolDefinition: longToolInTheCall(entry.toolDefinition),
              }
            : entry,
        );
      }
    }
    return entries;
  }

  /**
   * RunScript's scope on a path (spec §3): `reads` when every library tool
   * of the path's map is read-only and the strategy has no embedder tools.
   */
  private scriptRunScope(
    library: readonly HandlerEntry[],
    { embedderTools, readOnly }: ExporterScriptRuns,
  ): ScriptRunScope {
    return embedderTools === undefined &&
      library.every((entry) => readOnly.has(entry.toolDefinition.name))
      ? 'reads'
      : 'all';
  }

  /**
   * A script-run tool whose call works on the exporter's owner through a
   * port built for that call, from the call's connection (spec §4.1, §6.1).
   * A script's own call of it comes with its run's ports
   * (`scriptRunBatch.inScript`, the run's context): those are kept as they
   * are — its sub-runs start from the parent run's source, with the strategy
   * and session that run captured —, and no port of a model's call is built.
   */
  private withScriptRunPort(
    entry: HandlerEntry,
    scriptRuns: ExporterScriptRuns,
    map: RunMap,
    key: SessionKey | undefined,
    viewOf: ViewOf,
  ): HandlerEntry {
    const original = entry.call;
    return {
      ...entry,
      call: (context, args) =>
        original(
          context.scriptRunBatch?.inScript === true
            ? context
            : {
                ...context,
                ...this.scriptRunPort(scriptRuns, context, map, key, viewOf),
              },
          args,
        ),
    };
  }

  /**
   * The ports of one call of a script-run tool — `RunScript`'s and
   * `RunScripts`', over one source (spec §4.1, §4.4, §6): the
   * caller and owner key read on the call's connection — no stated
   * principal —; a start refused before anything is reserved when the run
   * could open no connection of its own (neither a connection the library
   * built nor `freshConnection`), when the caller cannot be named, or when
   * the strategy's embedder tools cannot be taken. The starting call's
   * signal is the request's in scope, else one that never aborts.
   */
  private scriptRunPort(
    { config, embedderTools, keys }: ExporterScriptRuns,
    context: HandlerContext,
    map: RunMap,
    key: SessionKey | undefined,
    viewOf: ViewOf,
  ): {
    readonly scriptRuns: ScriptRunTools;
    readonly scriptRunBatch: ScriptRunBatchTools;
  } {
    const connection = context.connection;
    const logger = context.logger;
    const signal = currentRequestSignal() ?? new AbortController().signal;
    const resources = this.resources;
    return scriptRunPorts({
      // A saved script by URI where the path serves ReadResource, read as
      // the server reads it: a `script` resource only.
      ...(resources?.readsScripts === true
        ? {
            readScript: async (uri: string) => {
              const record = await this.resourcePort(
                resources,
                key,
                signal,
                viewOf,
              ).read(uri);
              if (record.kind !== 'script') {
                throw new ServerRefusal('resource_kind_mismatch');
              }
              return record.text;
            },
          }
        : {}),
      owner: config.owner,
      // No instance close latches the exporter: a run's session ends by
      // `endSession` (or its server's close), which cuts its runs by key.
      instance: this,
      // The runs of the session this registration or entry list began: a
      // read, a list and a stop resolve nothing and send nothing.
      runs: sessionScriptRuns({ store: config.owner.store, keys, key }),
      source: async () => {
        if (
          siblingRecordOf(connection) === undefined &&
          config.freshConnection === undefined
        ) {
          return {
            refused: 'fresh_connection_unavailable',
            words: NO_RUN_CONNECTION_SOURCE_WORDS,
          } as const;
        }
        throwIfRequestAborted(signal);
        const resolved = await raceRequestSignal(
          exporterCaller(connection, this.connectionUsers),
          signal,
        );
        if ('refused' in resolved) return resolved;
        const entries = map();
        // The strategy read once, at the start: its `admit` with its
        // receiver, beside the embedder tools taken at construction.
        const strategy = config.tools;
        const scripted = await captureScriptTools(
          { admit: strategy.admit.bind(strategy), embedderTools },
          resolved,
          entries,
          signal,
        );
        if ('refused' in scripted) return scripted;
        return {
          scripted,
          context: exporterRunContext({
            entries,
            wrap: (entry) => this.wrapEntry(entry),
            scripted,
            users: this.connectionUsers,
            runConnections: {
              from: connection,
              factory: config.freshConnection,
            },
            exporter: {
              logger,
              strategies: this.strategies(),
              systemType: this.systemType,
            },
            temporaryObjects: temporaryObjectsServed(
              this.allowWorkaround,
              this.systemType,
            ),
            temporaryLinks: temporaryLinksServed(
              this.allowWorkaround,
              this.systemType,
            ),
            writes: this.scriptWrites,
            // What `mcp.capabilities()` answers: the map of the system the
            // starting connection reaches (the caller's), as its calls see it.
            capabilities: this.adtHeaderPairs.capabilities(resolved.system),
            // The run's answer is placed in the store the resource tools
            // reach, under the session this run is started in.
            ...(resources !== undefined
              ? {
                  answerResources: (placing: AbortSignal) =>
                    this.resourcePort(resources, key, placing, viewOf),
                }
              : {}),
            // A sub-run's saved script, where the script view reads
            // resources: under the session this run is started in.
            ...(resources !== undefined &&
            resources.entries.script.some(
              (entry) => entry.toolDefinition.name === READ_RESOURCE,
            )
              ? {
                  readScript: async (uri: string, reading: AbortSignal) => {
                    const record = await this.resourcePort(
                      resources,
                      key,
                      reading,
                      viewOf,
                    ).read(uri);
                    if (record.kind !== 'script') {
                      throw new ServerRefusal('resource_kind_mismatch');
                    }
                    return record.text;
                  },
                }
              : {}),
          }),
        };
      },
    });
  }

  /** A run's map (spec §4.0): `entries`, by name. */
  private scriptRunMap(
    entries: readonly HandlerEntry[],
    readOnly: ReadonlySet<string>,
  ): ReadonlyMap<string, RunEntry> {
    return new Map(
      entries.map((entry) => [
        entry.toolDefinition.name,
        {
          entry,
          // A resource tool changes no SAP object, as on the server.
          readOnly: declaredReadOnly(
            entry,
            entry.toolDefinition.name,
            readOnly,
          ),
        },
      ]),
    );
  }

  /**
   * Every handed-out handler runs on the system kind this exporter states
   * (`systemType`), stated on the call's connection before it runs — or
   * none, when it states none: `SAP_SYSTEM_TYPE` is not read for that
   * connection (`stateSystemKind`); a connection `createAbapConnection`
   * built keeps the kind it was built for. It runs in the call-transport
   * scope with its own call's `transport_request` (`callTransport.ts`, the
   * failure renderer's transport hint), and with the system lookup when a
   * resolver is given.
   */
  private wrapEntry(entry: HandlerEntry): HandlerEntry {
    const original = entry.call;
    const access = this.access;
    // An abapGit call is checked by its admission (`admittedAbapGitCall`),
    // its package check among its steps — as on the server.
    const abapGitTool = isAbapGitTool(entry.toolDefinition.name);
    const checked =
      access === undefined || abapGitTool
        ? undefined
        : checkedArgumentsOf(entry.toolDefinition, access.readOnly);
    return {
      ...entry,
      call: (context, args) => {
        // The request this call runs for: its signal, none in scope for a
        // model's direct call (a signal that never aborts).
        const requestSignal =
          currentRequestSignal() ?? new AbortController().signal;
        // An abapGit call's raw refusals first, on the arguments as they
        // came — before the schema, as the server's seam runs them (spec
        // §4.4); its admission runs them again.
        if (abapGitTool) {
          const raw = rawAbapGitRefusal(
            { tool: entry.toolDefinition.name, args },
            this.abapGitRestrictions,
            this.abapGitRawContext(),
          );
          if (raw !== undefined) return Promise.resolve(return_error(raw));
        }
        // The tool's schema first — the one check of a call, the SDK's parse
        // on the other paths: a refused call reaches no scope, no resolver,
        // no access check and no handler. Read on the kind this exporter
        // states, else the one the connection was built for.
        // One kind: the exporter's. A tool stated per variant is checked on
        // it; stating none, the tool has no kind — `system_type_required`,
        // before anything else. A connection recorded or declared for
        // another kind is refused `system_type_conflict` (`inStatedScope`).
        const kind = statedSystemKind(this.systemType);
        if (entry.toolDefinition.variants !== undefined && kind === undefined) {
          return Promise.reject(new ServerRefusal('system_type_required'));
        }
        const refused = argumentsRefusalOf(entry.toolDefinition, args, kind);
        if (refused !== undefined) return Promise.reject(refused);
        return inStatedScope(
          { ...this.stated(), connection: context?.connection },
          args,
          async () => {
            // The access checks (spec §3.2, path 5): before the handler,
            // on the connection the embedder gave.
            const accessCall =
              checked === undefined
                ? undefined
                : accessCallOf(entry.toolDefinition.name, checked, args);
            if (access !== undefined && accessCall !== undefined) {
              const verdict = await access.checks.check(
                accessCall,
                lazyPackageReader(
                  async () => context.connection,
                  this.logger,
                  requestSignal,
                ),
              );
              if (!verdict.allowed) return return_error(refusalOf(verdict));
            }
            // What the call needs of the system, as the server's `runCall`
            // reads it: a need the system's map reads not served is
            // refused here, before the handler, and the call is not sent.
            // An abapGit call's need is its admission's availability step,
            // which reads the same map.
            const capabilities = await this.capabilitiesOf(context.connection);
            const notServed = abapGitTool
              ? undefined
              : capabilityRefusal(
                  entry.toolDefinition.name,
                  args,
                  capabilities,
                );
            if (notServed !== undefined) return return_error(notServed);
            // The last step before the handler: a stop during the
            // resolution or an access check never invokes it.
            throwIfRequestAborted(requestSignal);
            // The optional tables the access checks let this call read
            // (`OPTIONAL_TABLES`): asked as a fixed table is, when the tool asks, never refusing.
            const readable = readableTablesField(
              entry.toolDefinition.name,
              access?.checks,
              () =>
                lazyPackageReader(
                  async () => context.connection,
                  this.logger,
                  requestSignal,
                ),
            );
            return original(
              { ...this.withStrategies(context), capabilities, ...readable },
              args,
            );
          },
        );
      },
    };
  }

  /**
   * One abapGit call on the exporter's own paths: admitted as the server
   * admits it (`admitAbapGitCall`, spec §4.3–§4.5, §5.1) on the call's
   * connection — the raw steps again, availability by the system's
   * capability map (the host's owner's, `adtHeaderPairs`, by
   * `exporterSystemKey`; no discovery read), the R1
   * pre-read, the package check through `accessChecks`, the run-log
   * pairing, the endpoint binding with `abapGitEndpoints` — then the
   * handler, given the admission as `abapGitAdmission` (one the caller's
   * context carried is replaced). A refusal is the call's answer, in the
   * words the server answers it; the handler does not run.
   */
  private async admittedAbapGitCall(
    entry: HandlerEntry,
    context: HandlerContext,
    args: ToolArgs,
  ): ReturnType<HandlerEntry['call']> {
    const signal = currentRequestSignal() ?? new AbortController().signal;
    const logger = context.logger;
    const verdict = await admitAbapGitCall(
      { tool: entry.toolDefinition.name, args },
      this.abapGitRestrictions,
      {
        ...this.abapGitRawContext(),
        connection: async () => context.connection,
        served: async (connection) =>
          abapGitServedIn(await this.capabilitiesOf(connection)),
        endpoints: () => endpointsOfCall(this.abapGitEndpoints),
        accessChecks: this.access?.checks,
        packageReader: () =>
          lazyPackageReader(async () => context.connection, logger, signal),
        logger,
      },
    );
    if ('refused' in verdict) return return_error(verdict.refused);
    // A stop during the admission never invokes the handler.
    throwIfRequestAborted(signal);
    return entry.call({ ...context, abapGitAdmission: verdict.admitted }, args);
  }

  /** The kind the abapGit admission reads: the exporter's `systemType`. */
  private abapGitRawKind(): 'onprem' | 'cloud' | undefined {
    const environment = statedEnvironment(this.systemType);
    return environment === 'cloud'
      ? 'cloud'
      : environment === 'onprem'
        ? 'onprem'
        : undefined;
  }

  /** What the abapGit admission's raw steps read of the exporter. */
  private abapGitRawContext(): RawAdmissionContext {
    return {
      kind: this.abapGitRawKind(),
      deniedAction: deniedActionIn(this.abapGitSchemas),
    };
  }

  /**
   * The capability map of the system `connection` reaches: the host's
   * owner's, by `exporterSystemKey`; every capability `unknown` where no key
   * can be named or no discovery was adopted. It sends nothing.
   */
  private async capabilitiesOf(
    connection: IAbapConnection | undefined,
  ): Promise<CapabilityMap> {
    const system =
      connection === undefined
        ? undefined
        : await exporterSystemKey(connection);
    return system === undefined
      ? UNKNOWN_CAPABILITIES
      : this.adtHeaderPairs.capabilities(system);
  }

  /**
   * `context` with this exporter's `SearchSource` strategies — the field of
   * each is the option when given and absent when not, whatever the
   * embedder's context held: a context is no way to pass a strategy — and
   * with the exporter's `logger` when one was given (the embedder's
   * context logger otherwise).
   */
  private withStrategies(context: HandlerContext): HandlerContext {
    const {
      sapAnswerStrategy: _sap,
      lineMatchStrategy: _lines,
      codeAnalyzer: _analyzer,
      partsPerEnvelope: _bound,
      requestsInFlight: _inFlight,
      sqlLineBreak: _lineBreak,
      ...rest
    } = context;
    return {
      ...rest,
      ...(this.statedLogger !== undefined && { logger: this.statedLogger }),
      ...this.strategies(),
    };
  }

  /** This exporter's `SearchSource` strategies and envelope bound: a field per option given. */
  private strategies(): Pick<
    HandlerContext,
    | 'sapAnswerStrategy'
    | 'lineMatchStrategy'
    | 'codeAnalyzer'
    | 'partsPerEnvelope'
    | 'requestsInFlight'
    | 'sqlLineBreak'
  > {
    return {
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
      ...(this.sapAnswerStrategy !== undefined && {
        sapAnswerStrategy: this.sapAnswerStrategy,
      }),
      ...(this.lineMatchStrategy !== undefined && {
        lineMatchStrategy: this.lineMatchStrategy,
      }),
    };
  }

  /**
   * What this exporter states for every call: its `systemType`, and the
   * system-context resolver and rules when it has them.
   */
  private stated(): Pick<
    HandlerContext,
    'systemType' | 'systemContextResolver' | 'systemContextRules'
  > {
    return {
      ...(this.systemType !== undefined && { systemType: this.systemType }),
      ...(this.systemContextResolver !== null && {
        systemContextResolver: this.systemContextResolver,
      }),
      ...(this.systemContextRules !== null && {
        systemContextRules: this.systemContextRules,
      }),
    };
  }

  /**
   * Registers this exporter's tools on an embedder's `McpServer`, each call
   * on the connection `connectionProvider` returns for it.
   *
   * The listing is a plain registration's (`createRegistry().registerAllTools`)
   * for the stated `systemType`: that variant's tools, descriptions, schemas
   * and search members; none stated, the definitions as they are. Each call
   * — but a resource tool's (below), which works on no connection and asks
   * the provider nothing — awaits the provider, then runs the entry's call on what it returned, on
   * the stated kind (none stated: refused `system_type_required` before
   * anything is sent; `SAP_SYSTEM_TYPE` is not read), and with the
   * `systemContextResolver` / `systemContextRules` when given, as
   * `getHandlerEntries()` applies them.
   *
   * A provider that throws or rejects is the call's answer and the handler
   * does not run: a credential failure (a chain failure, a `401`) as it came,
   * anything else `connection_provider_failed` in fixed words. Nothing waits
   * on a clock and nothing is retried. The connection is the provider's: each
   * call uses what it returns, and a lock held across calls needs the
   * provider to return the same connection.
   *
   * With `scriptRuns`, it then registers `RunScript`, `StopScript` and
   * `GetScriptRun` (`registerScriptTools`), and with `owner.resources` the
   * four resource tools before them; a name the server already has makes it
   * throw, the resource and script tools of that step removed, the other
   * tools registered. The server is one long
   * session (spec §1.1): the runs started through it are that session's,
   * by a key minted here — no other server, no entry list and no SAP user
   * sees them —, and the session ends when the server closes (its protocol's
   * `onclose`, chained after one set before; an `onclose` set later replaces
   * the hook) or at `endSession(server)`: its executing runs stopped, its
   * records dropped.
   *
   * It registers no prompt. The prompts of the common ABAP work are an
   * opt-in: `registerAbapPrompts(server, registry)`
   * (`@mcp-abap-adt/lib/prompts`), given the registry `createRegistry()`
   * returns, registers the prompts of these tools on the same server.
   */
  registerOnServer(
    server: McpServer,
    connectionProvider: ConnectionProvider,
  ): void {
    const callContext: CallContext = async () => {
      let connection: IAbapConnection;
      try {
        connection = await connectionProvider();
      } catch (error) {
        if (isCredentialFailure(error)) throw error;
        throw new ServerRefusal('connection_provider_failed');
      }
      return {
        connection,
        logger: this.logger,
        ...this.stated(),
        ...this.strategies(),
        // The system's map (the host's owner): the groups refuse a call
        // whose need it reads not served (`registerToolOnServer`), and the
        // handler reads it.
        capabilities: await this.capabilitiesOf(connection),
      };
    };
    new CompositeHandlersRegistry(this.handlerGroups).registerAllToolsOnCall(
      server,
      callContext,
      {
        structuredContent: this.structuredContent,
        readOnlyHint: this.readOnlyHint,
      },
    );
    if (this.scriptRuns !== undefined || this.resources !== undefined) {
      this.registerSessionTools(server, callContext, this.plainListed());
    }
  }

  /**
   * The tools a plain registration of the exporter's groups lists
   * (`registerAllToolsOnCall`) on its kind: no background-run or script-run
   * tool, a long tool answered in the call, a name once.
   */
  private plainListed(): HandlerEntry[] {
    const kind = statedEnvironment(this.systemType);
    const names = new Set<string>();
    const listed: HandlerEntry[] = [];
    for (const entry of this.libraryEntries('model')) {
      const name = entry.toolDefinition.name;
      if (isBackgroundRunTool(name) || isScriptRunTool(name)) continue;
      if (names.has(name)) continue;
      if (!listedTool(entry.toolDefinition, kind).listed) continue;
      names.add(name);
      listed.push(entry);
    }
    return listed;
  }

  /**
   * The script-run tools and the resource tools on an embedder's
   * `McpServer` (spec §4.2), after the other tools and not through
   * `BaseHandlerGroup.registerOneTool` (which skips them). The run's map is
   * recorded here: the tools the registration listed on the exporter's
   * kind (`listedTool`), and the three; RunScript's scope is read from it.
   * Each call runs in the SDK's request signal (`extra.signal`), asks the
   * provider for its connection, and runs the entry wrapped as
   * `getHandlerEntries()` wraps it; a run's own calls never ask the
   * provider. With a resource store (`owner.resources`) or resource
   * providers the resource tools are registered here too, in the run's
   * map, bound to this server's session; their calls ask no provider. The
   * providers are asked with this registration's view: `plain` and the
   * tools registered here, and the run's map. A name the server already
   * has removes the tools registered here and throws; the other tools
   * stay.
   */
  private registerSessionTools(
    server: McpServer,
    callContext: CallContext,
    plain: readonly HandlerEntry[],
  ): void {
    const kind = statedEnvironment(this.systemType);
    const scriptRuns = this.scriptRuns;
    // This server is one long session (spec §1.1): its runs live under a
    // key of their own until the server closes or `endSession(server)`.
    // Registered again on the same server: the same session, no new key.
    const existing = this.sessions.get(server);
    const sessionKey = existing ?? scriptRuns?.keys.begin();
    let recorded: ReadonlyMap<string, RunEntry> = new Map();
    const map: RunMap = () => recorded;
    let registeredHere: readonly HandlerEntry[] = [];
    const viewOf = lazyView(() =>
      this.providerViewOf(
        [...plain, ...registeredHere],
        [...recorded.values()].map((run) => run.entry),
        'registered',
      ),
    );
    let scripts: HandlerEntry[] = [];
    if (scriptRuns !== undefined) {
      // The run's map and RunScript's scope read the script view.
      const library = this.libraryEntries('script').filter(
        (entry) => listedTool(entry.toolDefinition, kind).listed,
      );
      const scope = this.scriptRunScope(library, scriptRuns);
      const runTools = (view: Caller) =>
        scriptRuns
          .groupsOf(scope, view)
          .flatMap((group) => group.getHandlers())
          .map((entry) =>
            this.withScriptRunPort(entry, scriptRuns, map, sessionKey, viewOf),
          );
      // The model's are registered; the script view's are the run's map's.
      scripts = runTools('model');
      // The resource tools, bound to this server's session: the script
      // view's in the run's map, the model view's registered beside the
      // script tools.
      recorded = this.scriptRunMap(
        [
          ...library,
          ...this.resourceEntries(sessionKey, 'script', viewOf),
          ...runTools('script'),
        ],
        scriptRuns.readOnly,
      );
    }
    const resources = this.resourceEntries(sessionKey, 'model', viewOf);
    const registered: RegisteredTool[] = [];
    const served: HandlerEntry[] = [];
    for (const entry of [...resources, ...scripts]) {
      const listed = listedTool(entry.toolDefinition, kind);
      if (!listed.listed) continue;
      const wrapped = this.wrapEntry(entry);
      // A resource tool works on no connection (`connectionless`): the
      // provider is not asked, and its call runs as the entry runs it.
      const answer: (args: ToolArgs) => ReturnType<HandlerEntry['call']> =
        entry.scriptResource === true
          ? (args) =>
              entry.call(
                { connection: noConnection, logger: this.logger },
                args,
              )
          : async (args) => wrapped.call(await callContext(), args);
      try {
        registered.push(
          registerStructuredTool(
            server,
            entry.toolDefinition.name,
            {
              description: listed.description,
              inputSchema: listed.inputSchema,
              outputSchema: listed.outputSchema,
              ...listed.search,
              annotations: readOnlyHintAnnotations(
                entry.toolDefinition,
                this.readOnlyHint,
              ),
            },
            this.structuredContent,
            (args: ToolArgs, extra) =>
              runWithRequestSignal(extra.signal, async () => {
                try {
                  return plainToolAnswer({ result: await answer(args) });
                } catch (thrown) {
                  return plainToolAnswer({ thrown });
                }
              }),
          ),
        );
        served.push(entry);
      } catch {
        for (const tool of registered) tool.remove();
        // No script tool registered: a session begun here holds nothing.
        if (existing === undefined && sessionKey !== undefined) {
          scriptRuns?.keys.retire(sessionKey)?.end(() => Promise.resolve());
        }
        throw new Error(SCRIPT_TOOL_NAME_TAKEN_WORDS);
      }
    }
    registeredHere = served;
    // The guide tools last, from this registration's view of the others.
    for (const entry of this.guideEntries(sessionKey, viewOf, 'registered')) {
      const listed = listedTool(entry.toolDefinition, kind);
      if (!listed.listed) continue;
      try {
        registered.push(
          registerStructuredTool(
            server,
            entry.toolDefinition.name,
            {
              description: listed.description,
              inputSchema: listed.inputSchema,
              outputSchema: listed.outputSchema,
              ...listed.search,
              annotations: readOnlyHintAnnotations(
                entry.toolDefinition,
                this.readOnlyHint,
              ),
            },
            this.structuredContent,
            (args: ToolArgs, extra) =>
              runWithRequestSignal(extra.signal, async () => {
                try {
                  return plainToolAnswer({
                    result: await entry.call(
                      { connection: noConnection, logger: this.logger },
                      args,
                    ),
                  });
                } catch (thrown) {
                  return plainToolAnswer({ thrown });
                }
              }),
          ),
        );
      } catch {
        for (const tool of registered) tool.remove();
        throw new Error(SCRIPT_TOOL_NAME_TAKEN_WORDS);
      }
    }
    if (resources.length > 0) {
      this.registrations.set(server, { key: sessionKey, viewOf });
    }
    if (existing !== undefined || sessionKey === undefined) return;
    this.sessions.set(server, sessionKey);
    // The server's close ends its session; an `onclose` set before is
    // chained (its throw does not skip the end), one set later replaces this
    // hook (then `endSession(server)`).
    const previousOnClose = server.server.onclose;
    server.server.onclose = () => {
      try {
        previousOnClose?.();
      } finally {
        void this.endSession(server);
      }
    };
  }

  /**
   * Get list of tool names
   */
  getToolNames(): string[] {
    return this.getHandlerEntries().map((e) => e.toolDefinition.name);
  }

  /**
   * Create handlers registry for use with a BaseMcpServer.
   * Its tools run in the contexts that server builds: its `systemType`,
   * resolver, rules, logger and `SearchSource` strategies
   * (`sapAnswerStrategy`, `lineMatchStrategy`) are that server's options,
   * and this exporter's do not apply.
   *
   * Handed to a server, it gets that server's prompts, built from the tools
   * the server lists (its `prompts` option turns them off). Registered
   * plainly (`registerAllTools`), it registers no prompt:
   * `registerAbapPrompts(mcpServer, registry)` (`@mcp-abap-adt/lib/prompts`)
   * is the opt-in, and takes this registry as it is returned.
   */
  createRegistry(): CompositeHandlersRegistry {
    const scriptRuns = this.scriptRuns;
    if (scriptRuns === undefined) {
      return new ExportedRegistry(
        this.registryGroups,
        this.handlerGroups,
        undefined,
        this.filterImplicitGroups,
        this.registryScriptView([]),
        this.readOnlyHint,
        this.accessDecision,
      );
    }
    // RunScript's scope decided from the tools a script may call before a
    // server lists them (spec §3): a server's listing only removes tools.
    const library = this.scriptRegistryGroups.flatMap((group) =>
      group.getHandlers(),
    );
    const strategy = scriptRuns.config.tools;
    const scope = this.scriptRunScope(library, scriptRuns);
    const scriptRunGroups = scriptRuns.groupsOf(scope, 'model');
    return new ExportedRegistry(
      [...this.registryGroups, ...scriptRunGroups],
      this.handlerGroups,
      {
        owner: scriptRuns.config.owner,
        tools: {
          // Read at each run's start (spec §2.3), as on the other paths:
          // the strategy's `admit` as it is then, with its receiver.
          get admit() {
            return strategy.admit.bind(strategy);
          },
          // As taken at construction: RunScript's scope reads their
          // presence; each run's start asks their `list`.
          embedderTools: scriptRuns.embedderTools,
        },
      },
      this.filterImplicitGroups,
      this.registryScriptView(scriptRuns.groupsOf(scope, 'script')),
      this.readOnlyHint,
      this.accessDecision,
    );
  }

  /**
   * The script view a server given `createRegistry()` builds its runs' map
   * from: the script view's groups beside `scriptRunGroups` (the script
   * view's script-run tools, which a run's map holds as on the other
   * paths), and the policy on the server's own groups. None without a
   * script view: the server builds one map.
   */
  private registryScriptView(
    scriptRunGroups: readonly BaseHandlerGroup[],
  ): ScriptView<IHandlerGroup> | undefined {
    if (!this.scriptView) return undefined;
    return {
      groups: [...this.scriptRegistryGroups, ...scriptRunGroups],
      filterImplicitGroups: this.filterImplicitScriptGroups,
      forScripts: this.filterImplicitScriptGroups,
    };
  }
}

/** `build`'s view, built on the first call and kept. */
function lazyView(build: () => ProviderView): ViewOf {
  let built: ProviderView | undefined;
  return () => {
    built ??= build();
    return built;
  };
}

/**
 * Create default handler exporter with all handler groups.
 */
export function createDefaultHandlerExporter(
  logger?: Logger,
  systemType?: SapEnvironment,
): HandlerExporter {
  return new HandlerExporter({
    logger,
    ...(systemType !== undefined && { systemType }),
  });
}

import { AsyncLocalStorage } from 'node:async_hooks';
import type { SapConfig } from '@mcp-abap-adt/connection';
import type { IAdtError, SqlLineBreak } from '@mcp-abap-adt/interfaces-adt';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { IAuthProvider } from '@mcp-abap-adt/interfaces-auth';
import type { Logger } from '@mcp-abap-adt/logger';
import { completable } from '@modelcontextprotocol/sdk/server/completable.js';
import {
  McpServer,
  type RegisteredPrompt,
  type RegisteredTool,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { mergeCapabilities } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type {
  CallToolResult,
  GetPromptResult,
  Implementation,
  Prompt,
  RequestId,
  ServerCapabilities,
} from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import type { HandlerContext } from '../handlers/interfaces.js';
import {
  type AbapGitCall,
  type AbapGitRestrictionSignal,
  NO_ABAPGIT_RESTRICTIONS,
  type RawAdmissionContext,
} from '../lib/abapGit/admission.js';
import type { ApprovedEndpoint } from '../lib/abapGit/approvedEndpoints.js';
import { abapGitServedIn } from '../lib/abapGit/availability.js';
import { deniedActionIn } from '../lib/abapGit/deniedAction.js';
import {
  type CallEndpoints,
  endpointsOfCall,
} from '../lib/abapGit/endpointSources.js';
import {
  installToolRequestSeam,
  type ToolRequestAnswer,
} from '../lib/abapGit/toolRequestSeam.js';
import { isAbapGitTool } from '../lib/abapGit/tools.js';
import type { IAccessChecks } from '../lib/access/accessChecks.js';
import { checkedArgumentsOf } from '../lib/access/checkedArguments.js';
import {
  CHOOSE_PROFILE,
  CHOOSE_PROFILE_FAILED_WORDS,
  COMPACT_SWITCH_NAMES,
  CORE_SWITCH_NAMES,
  chooseProfileDescription,
  chooseProfileText,
  offersSwitch,
  type ProfileInForce,
  profileRefusedWords,
  SWITCH_INTERNAL_ERROR_WORDS,
  type SwitchedProfile,
  type SwitchNames,
  type SwitchRoutes,
  switchFailedWords,
  switchNeedsLongSessionWords,
  switchNotUndoneWords,
  switchRunningWords,
  type ToolProfileSwitch,
  USE_PROFILE,
  USE_PROFILE_NAME_WORDS,
  unknownProfileWords,
  useProfileAnswer,
  useProfileDescription,
  useProfileNotes,
} from '../lib/access/profileSwitch.js';
import type { ToolAccess } from '../lib/access/toolAccess.js';
import {
  isLatched,
  registerActiveTool,
  shutdownRefusalAnswer,
} from '../lib/activeTools.js';
import {
  AdtHeaderPairs,
  type AdtHeaderPort,
} from '../lib/adtHeaders/AdtHeaderPairs.js';
import { readSystemDiscovery } from '../lib/adtHeaders/systemDiscovery.js';
import {
  adtSystemKey,
  withoutTrailingSlashes,
} from '../lib/adtHeaders/systemKey.js';
import { answerRead, type FailureAnswer } from '../lib/auth/answerFailure.js';
import { CurrentCredential } from '../lib/auth/currentCredential.js';
import type { DestinationSystemContext } from '../lib/auth/destinationSystemContext.js';
import {
  failureOf,
  type ReadFailure,
  readGuarded,
} from '../lib/auth/failures.js';
import {
  batchNotServedWords,
  RESOURCE_STORE_UNAVAILABLE_WORDS,
  ServerRefusal,
  serverRefusalOf,
} from '../lib/auth/serverRefusal.js';
import { answerBackgroundStarted } from '../lib/backgroundRuns/answers.js';
import type {
  BackgroundRunAnswer,
  IBackgroundRuns,
} from '../lib/backgroundRuns/contract.js';
import { BackgroundRunOwner } from '../lib/backgroundRuns/owner.js';
import { backgroundRunTools } from '../lib/backgroundRuns/port.js';
import {
  type BackgroundRunKind,
  startBackgroundRun,
} from '../lib/backgroundRuns/run.js';
import { sessionBackgroundRuns } from '../lib/backgroundRuns/sessionRuns.js';
import {
  BACKGROUND_INVALID_WORDS,
  backgroundObjectOf,
  isBackgroundRunTool,
  isBackgroundTool,
  longToolInTheCall,
  readBackground,
  readObjectOf,
  runToolsOf,
} from '../lib/backgroundRuns/tools.js';
import {
  type BatchAvailability,
  createBatchAvailability,
} from '../lib/batch/availability.js';
import { isEnvelopeTool, runsBesideBatch } from '../lib/batch/batchTools.js';
import { batchEntries, whenHolds } from '../lib/batch/eligibility.js';
import {
  envelopedDescription,
  envelopeSurfaceOf,
} from '../lib/batch/envelopeSurface.js';
import type { InstanceBatch } from '../lib/batch/InstanceBatch.js';
import type { InstanceEnvelopes } from '../lib/batch/InstanceEnvelopes.js';
import { partsPerEnvelopeOf } from '../lib/batch/phases.js';
import {
  envelopeSentence,
  OUTSIDE_BATCH_SENTENCE,
} from '../lib/batch/sentence.js';
import {
  type CapabilityMap,
  UNKNOWN_CAPABILITIES,
} from '../lib/capabilities/capabilityMap.js';
import { HANDLER_HELP } from '../lib/compact/helpGroup.js';
import {
  compactGuideToolsGroup,
  compactScriptFinder,
  type HelpSwitch,
  withHelpSwitch,
} from '../lib/compact/helpTools.js';
import { COMPACT_STATE_HANDLE_WORDS } from '../lib/compact/ownFields.js';
import {
  HANDLER_RESOURCE,
  servesResourceAction,
} from '../lib/compact/resourceGroup.js';
import { resourceHandlersGroupOf } from '../lib/compact/resourceTools.js';
import {
  CompactScriptHandlersGroup,
  JoinedScriptGroup,
  servedScriptActions,
  withScriptFind,
} from '../lib/compact/scriptRuns/group.js';
import {
  BACKGROUND_RUN_ACTIONS,
  HANDLER_SCRIPT,
  SCRIPT_ACTIONS,
  SCRIPT_FIND_ACTION,
  SCRIPT_RUN_ACTIONS,
  type ScriptAction,
} from '../lib/compact/scriptRuns/handleHandlerScript.js';
import {
  namedByHintList,
  readOnlyHintAnnotations,
  readOnlyHintOption,
  type ToolAnnotationsOption,
  type ToolPattern,
} from '../lib/config/readOnlyHint.js';
import {
  admitOnKind,
  createAbapConnection,
  systemKindOf,
} from '../lib/connectionFactory.js';
import { requestsInFlightOf } from '../lib/connectionKind.js';
import { heldCredential } from '../lib/credentialSources.js';
import {
  createDebuggerInstance,
  type DebuggerInstance,
} from '../lib/debugger/DebuggerInstance.js';
import type { BreakpointConflict } from '../lib/debugger/ids.js';
import { recordableInDebugBatch } from '../lib/debugger/ownConnectionTools.js';
import {
  partsOfDescription,
  sessionKeyHeld,
  stateHandleAnswered,
  toolDescription,
  withParallelCallsNote,
  withScriptRunsParallelNote,
} from '../lib/description';
import type { LibraryScriptInterface } from '../lib/description/librarySection.js';
import { BackgroundRunHandlersGroup } from '../lib/handlers/groups/BackgroundRunHandlersGroup.js';
import {
  ScriptRunHandlersGroup,
  type ScriptRunScope,
} from '../lib/handlers/groups/ScriptRunHandlersGroup.js';
import {
  type HandlerEntry,
  type IHandlerGroup,
  type IHandlersRegistry,
  type SapEnvironment,
  schemaOn,
  type ToolArgs,
  type ToolDefinition,
} from '../lib/handlers/interfaces.js';
import { noConnection } from '../lib/handlers/noConnection.js';
import { CompositeHandlersRegistry } from '../lib/handlers/registry/CompositeHandlersRegistry.js';
import { noConnectionContext } from '../lib/handlers/registry/expositionRegistry.js';
import { closeInstance } from '../lib/instanceClose.js';
import { instructionsFor, serverDescriptionFor } from '../lib/instructions.js';
import {
  type ClaimedSession,
  type LeftoverSessions,
  type SessionIdentity,
  sessionIdentity,
} from '../lib/leftoverSessions/LeftoverSessions.js';
import {
  type LeftoverSessionTools,
  type LogoffOutcome,
  sapAnswerOf,
} from '../lib/leftoverSessions/port.js';
import {
  type ListedTool,
  listedTool,
  searchMeta,
  statedEnvironment,
} from '../lib/listedTool.js';
import {
  isLongRead,
  isLongTool,
  readLongBackground,
} from '../lib/longTools.js';
import {
  closeOwnedConnections,
  endConnection,
  isEnded,
  logoffCompleted,
  own,
  refuseIfClosed,
  refuseWhenClosed,
  runAsOwner,
} from '../lib/ownedConnections.js';
import {
  freshConnectionAvailable,
  inheritFreshConnectionFactory,
  openFreshConnection,
} from '../lib/packageSessions.js';
import { promptKitOf } from '../lib/prompts/kit.js';
import { installPromptRequestSeam } from '../lib/prompts/promptRequestSeam.js';
import { abapPrompts } from '../lib/prompts/prompts.js';
import { promptText } from '../lib/prompts/promptText.js';
import { promptRefusal, requiredWords } from '../lib/prompts/refusals.js';
import { registerPrompts } from '../lib/prompts/register.js';
import { promptKindOf, promptSourceOf } from '../lib/prompts/source.js';
import type {
  AbapPrompt,
  ListedPromptTool,
  PromptSource,
} from '../lib/prompts/types.js';
import type { ProtocolEra, ServerDiscovery } from '../lib/protocol/modern.js';
import { getRequestContext } from '../lib/requestContext.js';
import {
  currentRequestSignal,
  raceRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../lib/requestSignal.js';
import {
  parametersOf,
  parametersOnce,
  type ResolvedSystemContext,
  type SystemCall,
  type SystemContextResolver,
  type SystemContextRules,
  type SystemLookup,
  statedCallOf,
  statedResponsibleOf,
  withDestinationSystemContext,
  withKnownSystemContext,
} from '../lib/requestSystemResolution.js';
import {
  answersThroughPort,
  LIST_RESOURCES,
  READ_RESOURCE,
} from '../lib/resources/group.js';
import { FIND_TOOL, guideToolsGroup } from '../lib/resources/guideTools.js';
import {
  offeredResourceKinds,
  offeredResourceScopes,
  type ResourceScopeInfo,
} from '../lib/resources/index.js';
import {
  type NativeResourcesTransport,
  registerNativeResources,
} from '../lib/resources/native.js';
import type { ProfileRules } from '../lib/resources/ownProfiles.js';
import {
  faultyPromptWords,
  type PlacedPrompt,
  storedPrompts,
} from '../lib/resources/ownPrompts.js';
import type { OwnPromptsHost } from '../lib/resources/ownPromptsHost.js';
import { type ResourceTools, resourceTools } from '../lib/resources/port.js';
import {
  type InstructionScope,
  NO_PROFILES,
  type ProvidedPrompt,
  profileReached,
  type ResourceProvider,
  type ServedProfiles,
  statedProfile,
} from '../lib/resources/providers.js';
import {
  offersValue,
  type ProviderSetKind,
  type ProviderView,
  providerViewOf,
  redescribed,
  rfcViewOf,
  type ViewTool,
  viewToolOf,
} from '../lib/resources/providerView.js';
import {
  SelectedLibrary,
  type StartFacts,
  StartSelections,
} from '../lib/resources/startSelections.js';
import { schemaFields } from '../lib/schemaFields.js';
import {
  detachedContext,
  type ScriptRunSnapshot,
} from '../lib/scriptRuns/dispatcher.js';
import { scriptEligible } from '../lib/scriptRuns/eligibility.js';
import {
  captureScriptTools,
  declaredReadOnly,
  type MappedTool,
} from '../lib/scriptRuns/front.js';
import {
  ConnectionUsers,
  resolveScriptCaller,
  type ScriptCallerSource,
  type ScriptOwnerRefusal,
} from '../lib/scriptRuns/identity.js';
import type { ScriptRunOwner } from '../lib/scriptRuns/owner.js';
import { scriptRunPorts } from '../lib/scriptRuns/port.js';
import { rfcConnectionTypeOf } from '../lib/scriptRuns/rfc.js';
import {
  FRESH_CONNECTION_NOT_NEW_WORDS,
  ScriptStartFailure,
} from '../lib/scriptRuns/run.js';
import type {
  IScriptTools,
  ScriptCaller,
} from '../lib/scriptRuns/scriptTools.js';
import { sessionScriptRuns } from '../lib/scriptRuns/sessionRuns.js';
import type {
  RunContextBuilder,
  ScriptedRun,
} from '../lib/scriptRuns/start.js';
import {
  temporaryLinksServed,
  temporaryObjectsServed,
} from '../lib/scriptRuns/temporaryObjects.js';
import {
  isScriptRunTool,
  servesScriptRun,
  servesScriptRuns,
  startsScriptRuns,
} from '../lib/scriptRuns/tools.js';
import type { LineMatchStrategy } from '../lib/search-source/lineMatch.js';
import type { SapAnswerStrategy } from '../lib/search-source/readFailure.js';
import {
  DEFAULT_SESSION_KEEP_ALIVE_MINUTES,
  requestMark,
  sendSessionKeepAlive,
  sessionKeepAliveMsOf,
  withRequestMark,
} from '../lib/sessionKeepAlive.js';
import {
  InstanceReadBuffer,
  type ReadBufferScope,
} from '../lib/sourceParts/readBuffer.js';
import type { CodeAnalyzerFactory } from '../lib/sourceParts/types.js';
import { HeldLocks } from '../lib/state/heldLocks.js';
import {
  InstanceState,
  STATE_UNAVAILABLE_WORDS,
  type StateLogger,
  stateLoggerOf,
} from '../lib/state/InstanceState.js';
import type { StateIdleBound } from '../lib/state/idleBound.js';
import type { LongSession, LongSessionPort } from '../lib/state/longSession.js';
import {
  LiveSessionKeys,
  type RetiredSession,
  type SessionKey,
} from '../lib/state/sessionKeys.js';
import { callCreatesState } from '../lib/state/stateCreation.js';
import {
  STATE_HANDLE_ARGUMENT_WORDS,
  withStateHandle,
} from '../lib/state/stateHandleArgument.js';
import { compactDispatches } from '../lib/structuredAnswers/compact';
import { registerStructuredTool } from '../lib/structuredAnswers/registration';
import {
  BackgroundStartedArm,
  BatchRecordedArm,
  EnvelopeRecordedArm,
  withAcknowledgments,
} from '../lib/structuredAnswers/schemas';
import {
  getStatedSystemContext,
  type IAdtSystemContext,
  systemContextFromConfiguration,
} from '../lib/systemContext.js';
import {
  type AbapSystemKind,
  statedCodeRuns,
  statedSystemKind,
} from '../lib/systemKind.js';
import { child } from '../lib/thrownValue.js';
import { plainToolAnswer, type ToolResultLike } from '../lib/toolResult.js';
import { defaultProfileRules, readOnlyToolNames } from '../lib/toolSet.js';
import { return_error } from '../lib/utils.js';
import { inToolCall, outsideCalls } from '../lib/wireTrace.js';
import {
  type CallAnswer,
  type CallSite,
  callHandler,
  executeValidated,
  rawRefusal,
  type SiteTool,
} from './admission/admitAndExecute.js';
import { RecordedCalls } from './admission/recordedCalls.js';
import type {
  ConnectionContext,
  ResolvedConnection,
} from './ConnectionContext.js';
import { sessionStoresOf } from './sessionStores.js';

/**
 * How a stdio instance's connection was born at its start
 * (`bornAtStart`): a logon (`logged_on`), or the one leftover session of
 * its destination taken up — picked up (`picked_up`), or, SAP answering it
 * ended, a new session with the normal logon (`new`) — under that
 * session's `handle`.
 */
export type StartedConnection =
  | { session: 'logged_on' }
  | { session: 'picked_up' | 'new'; handle: string };

/**
 * A connection being built, shared by every call that asks for it while it
 * is. A connect that completes after every caller left is still
 * the instance's: kept, used by the next call.
 */
interface BuiltConnection {
  /**
   * The credential the connection presents: the latest one a call put in
   * force (`CurrentCredential.take`).
   */
  credential: CurrentCredential;
  connection: Promise<IAbapConnection>;
  /** The connection once its connect completed. */
  ready?: IAbapConnection;
  /**
   * Calls handed this entry's connection and not yet done with it — counted
   * in the same turn it is handed out, before any await, so a replacement
   * never ends it under a call that received it.
   */
  users: number;
  /** Replaced: it ends with its logoff once no call works on it. */
  retired: boolean;
}

/**
 * The instances whose main flow the current async context holds: a call that
 * entered its instance's flow runs inside it, so a send on the instance's
 * connection made from within (an identity lookup) runs directly instead of
 * queueing behind itself. The value is the connection the holding call works
 * on; `null` when the holder took its turn without a connection (a tool its
 * own registry registered on an instance with no connection source), so a
 * send made from within takes the instance's connection itself, inside that
 * turn.
 */
const heldFlows = new AsyncLocalStorage<
  ReadonlyMap<object, IAbapConnection | null>
>();

/**
 * Whether `registry` is a composite one, typed by its default group type:
 * `instanceof` alone would type its groups `any`.
 */
function isCompositeRegistry(
  registry: IHandlersRegistry,
): registry is CompositeHandlersRegistry {
  return registry instanceof CompositeHandlersRegistry;
}

/**
 * The prompt `declareSwitchCapabilities` registers and removes at once:
 * never listed, never answered.
 */
const SWITCH_COMPLETIONS_PROMPT = 'use-profile-completions';

/** The prompt registered and removed at once so the `prompts` capability is declared (`declareOwnPrompts`). */
const OWN_PROMPTS_CAPABILITY = 'own-prompts-capability';

/** What a view's groups decide for each of its tools (`siteToolOf`). */
interface SiteFlags {
  /** The view serves the read envelopes' tools (the core sets). */
  readonly servesEnvelopes: boolean;
  /** Every tool name of the view: whether a long tool's runs can be read. */
  readonly served: ReadonlySet<string>;
  /**
   * The view is the model's: its long tools answered in the call are
   * recorded (`longToolsInTheCall`), which the model's calls read. The
   * script's view decides its own definitions alone.
   */
  readonly model: boolean;
  /** Compact's `HandlerScript` keeps `find`: the entry the launcher joined it into. */
  readonly finds?: true;
}

/** A core tool beside the read envelopes: the keys its schema declares, and whether its reads are recorded. */
interface Enveloping {
  readonly declared: Set<string>;
  readonly admitted: boolean;
}

/** Every tool name of `groups`. */
function servedNames(groups: readonly IHandlerGroup[]): Set<string> {
  return new Set(
    groups.flatMap((group) =>
      group
        .getHandlers()
        .map((entry: HandlerEntry) => entry.toolDefinition.name),
    ),
  );
}

/** Whether `groups` serve the pair that opens a read envelope and sends it: without one of them nothing recorded is ever answered. */
function servesEnvelopesIn(groups: readonly IHandlerGroup[]): boolean {
  const served = servedNames(groups);
  return served.has('CreateReadEnvelope') && served.has('ExecuteReadEnvelope');
}

/** Whether `groups` serve the communication batch with both actions that begin it and send it. */
function servesBatchIn(groups: readonly IHandlerGroup[]): boolean {
  return groups.some((group) =>
    group.getHandlers().some((entry: HandlerEntry) => {
      if (entry.communicationBatch !== true) return false;
      const actions = schemaFields(
        schemaOn(entry.toolDefinition, undefined),
      ).values('action');
      return actions.includes('begin') && actions.includes('end');
    }),
  );
}

/** An abapGit tool's schema on `environment`: what a denied compact action is read from. */
function abapGitSchemaOf(
  definition: ToolDefinition,
  environment: SapEnvironment | undefined,
): ReturnType<typeof schemaOn> {
  return schemaOn(
    definition,
    environment === 'cloud'
      ? 'cloud'
      : environment === 'onprem'
        ? 'onprem'
        : undefined,
  );
}

/**
 * Base MCP Server class that extends SDK McpServer
 * Manages connection context and provides connection injection for handlers
 */
/**
 * Which script-run tools a host adds beside a registry that carries none:
 * the full or the compact names, and the scope (`reads`: the run tagged
 * `[read-only]`).
 */
export interface ScriptRunToolsStatement {
  readonly tools: 'full' | 'compact';
  readonly scope: ScriptRunScope;
}

export abstract class BaseMcpServer extends McpServer {
  /**
   * Logger used for handler context
   */
  protected readonly logger: Logger;

  /**
   * Connection context: the instance's one source — set once for
   * stdio, per request for Streamable HTTP (also on a pooled instance), at
   * construction for an embedder's injected connection.
   */
  protected connectionContext: ConnectionContext | null = null;

  /**
   * The connection built from the source, kept until SAP ended its session.
   * It presents the credential the source answered last: stdio's provider
   * (the same one for the process's life), each
   * Streamable HTTP request's headers (`CurrentCredential`).
   */
  private built: BuiltConnection | undefined;

  /** What each built connection's source stated about who creates objects. */
  private readonly systemContexts = new WeakMap<
    IAbapConnection,
    DestinationSystemContext | undefined
  >();

  /**
   * The instance's one SAP system type, fixed at construction: its
   * `systemType` option, else `SAP_SYSTEM_TYPE` as it was then. The kind of
   * every connection it builds and hands a tool, the variant it lists its
   * tools for and checks and dispatches their calls on. Absent: no kind —
   * every call that takes a connection is refused `system_type_required`.
   */
  protected readonly systemType?: SapEnvironment | undefined;
  /** The connection type the host states (`connectionType` option); absent, none. */
  private readonly statedConnectionType: 'http' | 'rfc' | undefined;
  /** What the instance's `systemContext` option states, as a destination would. */
  private readonly instanceSystemContext: DestinationSystemContext | undefined;
  /** The access-check strategy the host gave; `undefined`: none. */
  private readonly accessChecks: IAccessChecks | undefined;
  /** The tools the `-ro` twins serve, read once when a strategy is given. */
  private readonly readOnlyTools: ReadonlySet<string> | undefined;

  /**
   * Asks a connection's system for its information, when its parameters are
   * made; `null` (the default): nothing is looked up. See
   * src/lib/requestSystemResolution.ts.
   */
  protected readonly systemContextResolver: SystemContextResolver | null;

  /**
   * The rules that make a connection's parameters (the responsible, the
   * master system) from its lookup — a host's
   * (`@mcp-abap-adt/responsible-rules`); `null` (the default): none — the
   * information is applied, no information leaves the configured values.
   */
  protected readonly systemContextRules: SystemContextRules | null;

  /** What this instance holds between tool calls, and its handle (MCP SEP-2567). */
  readonly state: InstanceState;

  private debuggerInstance?: DebuggerInstance;

  /**
   * The debugger a call of this instance took (`debuggerFor()`, the base's
   * or an embedder's override): what a session close reads for its
   * `debug_session`.
   */
  private takenDebugger?: DebuggerInstance;

  /** Every tool call of this instance still running, tracked from its entry. */
  private readonly inFlight = new Set<Promise<void>>();

  /** The session keep-alive's interval in milliseconds; `0`: off. */
  private readonly keepAliveMs: number;

  /** The session keep-alive's pending tick; `undefined`: none armed. */
  private keepAliveTimer: ReturnType<typeof setTimeout> | undefined;

  /** The close stopped the keep-alive: no tick arms it again. */
  private keepAliveStopped = false;

  /** A tick is running: its end arms the next one, nothing else does. */
  private keepAliveTicking = false;

  /** Aborted by the close: a pending ping is waited for no longer. */
  private readonly keepAliveClose = new AbortController();

  /** The held connection and its request mark, as the previous tick saw them. */
  private keepAliveSeen: { connection: object; mark: number } | undefined;

  /** The built entry of each connection handed out: what a release counts down. */
  private readonly entries = new WeakMap<IAbapConnection, BuiltConnection>();

  /**
   * The process's runtime files of the SAP sessions it holds — their owner,
   * given by the host (`leftoverSessions` option); absent, this instance
   * keeps none and its leftover-session tools answer "not available here".
   */
  protected readonly leftoverSessions: LeftoverSessions | undefined;

  /**
   * stdio with `--deferred-logon --restore-session` (#353): the instance's
   * first birth, made by a tool call, takes up the destination's one
   * leftover session, as `bornAtStart` does at a start. False: a call's
   * birth is a logon.
   */
  private readonly restoreAtFirstBirth: boolean;

  /** A birth succeeded: from then on a new connection is a logon. */
  private bornOnce = false;

  /**
   * The tools this instance registered from a handler group, as its call
   * site holds them (spec §6.1 step 1): every call of one is admitted and
   * executed by `admitAndExecute` (the model's through `executeValidated`,
   * behind the seam and the SDK's validation). The abapGit tools among them are always
   * listed, served only where the system the call reaches serves abapGit
   * (spec §4.5).
   */
  private readonly siteTools = new Map<string, SiteTool>();

  /** The instance's call site, built on its first use (`callSite`). */
  private instanceSite: CallSite | undefined;

  /**
   * The approved git endpoints the host configured (stdio: the
   * destination's endpoints file, spec §5.2); none by default. A request
   * that states its own (`x-abapgit-*` headers) uses those instead.
   */
  private readonly abapGitEndpoints: readonly ApprovedEndpoint[];

  /** Which access restrictions the host configured, for the abapGit admission. */
  private readonly abapGitRestrictions: AbapGitRestrictionSignal;

  /** Each registered abapGit tool's schema on the instance's kind: what a denied compact action is read from. */
  private readonly abapGitSchemas = new Map<
    string,
    ReturnType<typeof schemaOn>
  >();

  /**
   * The script's map, where a script view is given (a script-only list or
   * a model ceiling, script-only spec §6): what a run's snapshot copies.
   * Absent: a script calls what the model calls (`siteTools`).
   */
  private scriptSiteTools: Map<string, SiteTool> | undefined;

  /** The script's abapGit schemas, beside `scriptSiteTools`: what a run's raw admission reads. */
  private scriptAbapGitSchemas:
    | Map<string, ReturnType<typeof schemaOn>>
    | undefined;

  /**
   * Where background runs and their answers are kept — the host's strategy
   * (`backgroundRuns` option); absent, `background: true` and the
   * background-run tools answer "not available here".
   */
  protected readonly backgroundRuns: IBackgroundRuns | undefined;

  /** `SearchSource`'s SAP-answer strategy, from the options; absent, none set. */
  private readonly searchSapAnswers: SapAnswerStrategy | undefined;
  /** `SearchSource`'s line-match strategy, from the options; absent, none set. */
  private readonly searchLineMatch: LineMatchStrategy | undefined;
  /** The source-parts reads' analyzer (`codeAnalyzer` option); absent: the shipped one. */
  private readonly sourcePartsAnalyzer: CodeAnalyzerFactory | undefined;
  /** The consumer's bound on the parts of one envelope, from the options; absent, none. */
  private readonly envelopeBound: number | undefined;
  private readonly inFlightBound: number | undefined;
  private readonly statementLineBreak: SqlLineBreak | undefined;

  /**
   * The running runs, by `run_handle`: each one's control over its one
   * execution connection (`backgroundRunOwner` option, else this
   * instance's own). Never a module's.
   */
  protected readonly runOwner: BackgroundRunOwner;

  /** The process's script runs (`scriptRunOwner` option); absent: none. */
  protected readonly scriptRunOwner: ScriptRunOwner | undefined;
  /**
   * The scopes the owner's resource store offers, read once at
   * construction (`offeredResourceScopes`): what WriteResource shows.
   */
  private readonly resourceScopes: readonly ResourceScopeInfo[];

  /** The host's resource providers (`resourceProviders`); none by default. */
  private readonly resourceProviders: readonly ResourceProvider[];
  /**
   * What the providers serve from a start, selected once (`startSelections`):
   * the server's, or this instance's own — from a profile switch on always
   * its own, made at the switch for the view it makes.
   */
  private selections: StartSelections;
  /** The registry given to `registerHandlers`, or the profile a switch registered: whose tools the view holds. */
  private registeredFrom: object = this;
  /** The instance's one family (`toolSetKind`), resolved at construction. */
  private readonly setKind: ProviderSetKind;
  /** How the native resources are served (`nativeResources`); `false`: none. */
  private readonly nativeResourcesMode: NativeResourcesTransport | false;

  /**
   * Each registered tool as a provider sees it (`ViewTool`), beside
   * `siteTools` and `scriptSiteTools`: the model's, and the script map's
   * where a script view is given.
   */
  private readonly modelViewTools = new Map<string, ViewTool>();
  private scriptViewTools: Map<string, ViewTool> | undefined;

  /** The registry's access predicate and ceiling, read at registration. */
  private registeredAccess: {
    readonly may: ToolAccess['may'] | undefined;
    readonly ceiling: boolean;
  } = { may: undefined, ceiling: false };

  /** The names a registry of its own registered (`registerAllTools`). */
  private readonly registryToolNames = new Set<string>();

  /** The provider view, built on its first use after a registration (`providerView`). */
  private builtProviderView: ProviderView | undefined;

  /**
   * The run tools registered for the model through the call site (`RunScript`,
   * `RunScripts` and their compact forms), by name: their descriptions get
   * the library section once the view is built (`describeLibraryScripts`).
   */
  private readonly runToolsRegistered = new Map<string, RegisteredTool>();
  /** The scripts the providers serve in the view now, where the model has a run tool (`describeLibraryScripts`). */
  private servedScripts: readonly LibraryScriptInterface[] = [];
  /** The library the run tools are described with, where one is served (`describeLibraryScripts`). */
  private servedLibrary: SelectedLibrary | undefined;

  /** Every tool registered for the model through the call site, by name: what `UseProfile` enables and disables. */
  private readonly modelToolsRegistered = new Map<string, RegisteredTool>();
  /** What tools/list shows of each model tool registered through the call site: what a switch compares. */
  private readonly modelListings = new Map<
    string,
    {
      readonly description: string;
      readonly inputSchema: z.ZodObject;
      readonly outputSchema: z.ZodObject | undefined;
      readonly search: Extract<ListedTool, { listed: true }>['search'];
    }
  >();
  /** `UseProfile`'s switch; absent: none served. */
  private readonly profileSwitch: ToolProfileSwitch | undefined;
  /** What an own profile is judged by when it is written. */
  private readonly profileRules: ProfileRules;
  /** The own prompts offered beside the server's (`ownPrompts` option). */
  private readonly ownPrompts: OwnPromptsHost | undefined;
  /** What another instance's change of an own prompt tells here; one function, so the host knows its maker. */
  private readonly ownPromptsChanged = (): void => {
    this.announceListChange('prompts');
  };
  /** Ends this instance's following of the own prompts' changes (`followOwnPrompts`). */
  private unfollowOwnPrompts: (() => void) | undefined;
  /** Whether `UseProfile` is registered (`serveProfileSwitch`). */
  private profileSwitchServed = false;
  /** The profile a switch serves now; `undefined`: none named (no start profile, no switch yet). */
  private currentProfile: ProfileInForce | undefined;
  /** The profile the host states it serves (`instructionScope`): the one in use where there is no switch. */
  private readonly startProfile: string | undefined;
  /** A switch runs, from its read of the store to its answer (`useProfile`). */
  private switchRunning = false;
  /**
   * What the model's registration serves now, as a switch registers it
   * (`registerModelProfile`): the start's (`registerHandlers`), then each
   * profile a switch completed. A switch that fails registers it again.
   */
  private servedRecipe: SwitchedProfile | undefined;
  /** `UseProfile` and `choose-profile` as the SDK holds them: registered again after each switch, so they stay last. */
  private switchEntries:
    | {
        /** Core's `UseProfile`; compact serves the switch in `HandlerHelp` (`use_profile`). */
        readonly tool: RegisteredTool | undefined;
        readonly prompt: RegisteredPrompt | undefined;
      }
    | undefined;
  /** The model's access decision and ceiling under the profile switched to; `undefined`: the start's. */
  private switchedAccess: Pick<SwitchedProfile, 'may' | 'ceiling'> | undefined;
  /** While a switch registers the lists again: the SDK's per-change `list_changed` held, one sent at its end. */
  private listsQuiet = false;
  /** Who is told of each list a switch changed (`onListChanged`). */
  private readonly listChangeListeners = new Set<
    (list: 'tools' | 'prompts') => void
  >();

  /** The script-run tools the host stated (`scriptRunTools`). */
  private readonly scriptRunTools: ScriptRunToolsStatement | undefined;
  /** The strategy a script's calls meet (`scriptRunStrategy`); absent: 26.2.0's runs. */
  private readonly scriptRunStrategy: IScriptTools | undefined;
  /** Whether the workaround scripts are served and a script run may create temporary objects (`allowWorkaround`). */
  private readonly allowWorkaround: boolean;
  /** What `mcp.writes` tells a script run (`scriptWrites`). */
  private readonly scriptWrites: boolean;

  /**
   * The listed long tools this instance lists without `background`: it
   * holds no strategy, or serves no tool that reads their runs. They answer
   * in the call.
   */
  private readonly longToolsInTheCall = new Set<string>();

  /**
   * The owner of this instance's batch state (`batch` option), given by the
   * host, one per instance; attached to the state. Absent: the batch tools
   * answer `batch_mode_unavailable`.
   */
  protected readonly batch: InstanceBatch | undefined;
  /**
   * The owner of this instance's read envelopes (`envelopes` option), given
   * by the host, one per instance; attached to the state. Absent: the
   * envelope tools answer `envelopes_unavailable`.
   */
  protected readonly envelopes: InstanceEnvelopes | undefined;
  /** The recording into this instance's open batch and envelopes. */
  private readonly recordedCalls: RecordedCalls;
  /**
   * Whether the groups registered last serve the communication batch
   * (an entry marked `communicationBatch`): a set without it has no batch
   * mode, and no description names one.
   */
  private servesCommunicationBatch = false;

  /** The locks this instance holds between requests (`heldLocks` option, else its own). */
  protected readonly heldLocks: HeldLocks;

  /** The instance's long session (`longSession` option). */
  protected readonly longSession: LongSession | undefined;

  /**
   * The instance's read buffer (`readBuffer` option, else its own with the
   * default bound; `false`: none). Not state: it keeps no instance alive,
   * and ends with the instance.
   */
  protected readonly readBuffer: InstanceReadBuffer | undefined;

  /**
   * The scope every call of the instance reads through: its own buffer's one
   * scope, or the long session's scope the host gave (`readBufferScope`).
   */
  private readonly readBufferScope: ReadBufferScope | undefined;

  /** Whether the buffer serves only an instance holding state (`readBufferOnlyWhileHolding` option). */
  private readonly readBufferOnlyWhileHolding: boolean;

  /** What the session tools reach of it (`longSessionPortOf`). */
  private readonly longSessionPort: LongSessionPort | undefined;

  /**
   * The registry of live session keys and the port to the stores
   * (`liveSessionKeys` option, else this instance's own).
   */
  protected readonly liveSessionKeys: LiveSessionKeys;

  /** The key of the long session this instance serves while it lasts; none outside one. */
  private currentSessionKey: SessionKey | undefined;

  /**
   * Whether the request this instance serves now carried a `state_handle`
   * (Streamable HTTP: the argument or the `x-mcp-state-handle` header), set
   * by the host per request (`useRequestHandle`). The host serves one
   * request at a time per instance.
   */
  private requestCarriesHandle = false;

  /** The protocol era of the request served now (`setRequestEra`). */
  private era: ProtocolEra = 'legacy';

  /** The identity the instance was constructed with (`discovery()`). */
  private readonly serverInfo: Implementation;

  /** The instructions `initialize` carries, none when empty (`discovery()`). */
  private readonly instructions: string | undefined;

  /** The capabilities the SDK registered, as merged by it (`discovery()`). */
  private registeredCapabilities: ServerCapabilities = {};

  /** The ends of the long sessions that ended without the instance close (the idle bound), every one. */
  private sessionEnding: Promise<void> | undefined;

  /** Whether every tool declares `state_handle` (`stateHandleArgument` option). */
  private readonly stateHandleArgument: boolean;
  /** What that `state_handle` says: the family's own words. */
  private readonly stateHandleWords: string;

  /**
   * Whether a client's cancellation reaches a call of the tools that run
   * several scripts (`RunScripts`, `HandlerScript` `run`): where the
   * transport's close ends the session (stdio, an embedder's
   * connected transport), the SDK aborts a request's signal only for the
   * client's `notifications/cancelled`. Where the host connects a
   * transport per request (`transportCloseEndsSession: false`, Streamable
   * HTTP) only inside a long session (`cancelInLongSession`): there the
   * instance and its SAP connections outlive the request, and the
   * transport's close is the close of the call's own response.
   */
  private readonly clientCancelReachesCall: boolean;

  /**
   * The waiting script-run calls of a long session on a host that connects a
   * transport per request, by their request id: the cancel route
   * (`cancelRequest`) aborts the one it names. An entry lives while its call
   * runs.
   */
  private readonly longSessionCancels = new Map<RequestId, AbortController>();

  /**
   * The `tools/call` requests the host admitted to this instance's long
   * session and whose POST has not ended (`callAdmitted`), by request id,
   * with how many are filed under each: the request ids of a session's MCP
   * connections may repeat.
   */
  private readonly admittedCalls = new Map<RequestId, number>();

  /**
   * The cancels that came for an admitted call not yet running
   * (`cancelRequest`): consumed when a waiting script-run call of that id
   * starts, which then ends at once, nothing run; dropped when the last
   * admitted call of that id ends and when the long session ends. At most
   * one per admitted id: bounded by the session's admitted calls. No timer.
   */
  private readonly pendingCancels = new Set<RequestId>();

  /** Whether the prompts are registered (`prompts` option). */
  private readonly promptsServed: boolean;

  /** Whether the operation prompts are registered (`toolPrompts` option). */
  private readonly toolPromptsServed: boolean;

  /** The providers' prompts listed, by name (`providerPrompts` option); `undefined`: all. */
  private providerPromptNames: ReadonlySet<string> | undefined;

  /**
   * What the prompts read of this instance's listing, set by
   * `registerHandlers`: the tools it listed on its kind. `undefined` before,
   * for a registry registering its own tools, with `prompts: false`, and on
   * `legacy`.
   */
  protected promptSource: PromptSource | undefined;

  /** The prompts `registerHandlers` registered, in their order. */
  protected listedPrompts: readonly AbapPrompt[] = [];

  /** Every tool the registrations so far listed: what the prompts are built from. */
  private readonly promptTools: ListedPromptTool[] = [];

  /** The SDK's handles of {@link listedPrompts}, removed when a registration rebuilds them. */
  private registeredPrompts: readonly RegisteredPrompt[] = [];

  /**
   * The prompts the providers offer in this instance's view
   * (`ResourceProvider.prompts`), registered after the operation prompts;
   * none before the view exists or where no provider offers one.
   */
  protected providedPrompts: readonly ProvidedPrompt[] = [];

  /** The SDK's handles of {@link providedPrompts}, removed when they are registered again. */
  private registeredProvidedPrompts: readonly RegisteredPrompt[] = [];

  /**
   * The corrected request header pairs of the systems this instance talks
   * to (`adtHeaderPairs` option), keyed by system: the host's, shared by its
   * instances; this instance's own when the host gave none.
   */
  protected readonly adtHeaderPairs: AdtHeaderPairs;

  private readonly structuredContent: boolean;

  /** The configured read-only-hint list; absent, each definition's mark. */
  private readonly readOnlyHint: readonly ToolPattern[] | undefined;

  constructor(options: {
    structuredContent?: boolean | undefined;
    /**
     * The tools' MCP annotations: `readOnlyHint` lists the tools registered
     * with `readOnlyHint: true` (tool names, `Prefix*`, `*`; `[]` none).
     * Absent: the tools tagged `[read-only]`, without those whose calls
     * stand in an order (`ORDERED_TOOLS`). A value pattern makes the
     * constructor throw.
     */
    toolAnnotations?: ToolAnnotationsOption | undefined;
    name: string;
    version?: string | undefined;
    logger?: Logger | undefined;
    systemType?: SapEnvironment | undefined;
    /**
     * `false`: the instance's kind is `systemType` alone — the kind its
     * server fixed at its own construction (`StreamableHttpServer` hands
     * each instance its own), `SAP_SYSTEM_TYPE` not read.
     * Absent: an embedder's instance, `SAP_SYSTEM_TYPE` at construction
     * its fallback.
     */
    systemTypeFromEnvironment?: false | undefined;
    /**
     * The system context this instance states (an embedder's
     * `systemContext`): entered for its calls where neither the request nor
     * the connection's destination states the key. Per instance, never the
     * process's.
     */
    systemContext?: Partial<IAdtSystemContext> | undefined;
    /** Asks a connection's system for its information; default none. */
    systemContextResolver?: SystemContextResolver | null | undefined;
    /** The rules that make a connection's parameters; default none. */
    systemContextRules?: SystemContextRules | null | undefined;
    /**
     * The idle bound on held state, in minutes: at least 30, default 30.
     * `NO_IDLE_BOUND`: none — held state never ends on the server's clock
     * (stdio states it: the client governs the server's life).
     */
    stateIdleMinutes?: StateIdleBound | undefined;
    /**
     * Where the state's lifecycle lines go (the bound's end of a state, a
     * failed cleanup, a failing observer). Default: the `logger` passed
     * explicitly, else stderr, always on — never a transport logger a host
     * defaulted to silence (such a host passes this option itself).
     */
    stateLogger?: StateLogger | undefined;
    /**
     * The host's index of state handles in use (a pool): a handle it answers
     * `true` for is drawn again, so no two instances of the host share one.
     */
    isStateHandleTaken?: ((handle: string) => boolean) | undefined;
    /**
     * The owner of the process's runtime session files, created by the host
     * and shared by its instances: each owned HTTP connection holding a
     * session keeps a file there until its logoff completed (written, and its
     * `flushGoodbye()` settled), and the
     * leftover-session tools read it. Absent: no file, and those tools
     * answer "not available here".
     */
    leftoverSessions?: LeftoverSessions | undefined;
    /**
     * Where background runs and their answers are kept: the host's strategy,
     * shared by its instances (the launchers' `InMemoryBackgroundRuns` of
     * `@mcp-abap-adt/background-runs-memory`, an
     * embedder's own). Absent: a code run's `background: true` and the
     * background-run tools are refused, and a listed long tool answers its
     * result in the call.
     */
    backgroundRuns?: IBackgroundRuns | undefined;
    /**
     * `SearchSource`'s SAP-answer strategy (DO22): what a SAP answer to a
     * failed read leads to (`'skip' | 'end' | 'throw'`), asked once per SAP
     * answer with its place. Only SAP answers reach it: a credential refusal
     * ends the call, a failed batch envelope and anything that is no SAP
     * answer are thrown, before any strategy. Absent: the shipped one,
     * `skipSapAnswers`.
     */
    sapAnswerStrategy?: SapAnswerStrategy | undefined;
    /**
     * `SearchSource`'s line-match strategy (DO24): which lines of a source are
     * hits. Absent: the shipped one, `substringLineMatch`.
     */
    lineMatchStrategy?: LineMatchStrategy | undefined;
    /**
     * The analyzer the source-parts reads call (`GetSourcePart`, the outline
     * views): `codeAnalyzer(client, connection)` builds it per call over the
     * members `client` builds. Absent: the shipped one, `shippedCodeAnalyzer`
     * (`AdtCodeAnalyzer`).
     */
    codeAnalyzer?: CodeAnalyzerFactory | undefined;
    /**
     * The consumer's bound on the parts (requests) one ADT batch envelope of a call
     * carries (`--batch-parts-per-envelope`): a positive whole number, else
     * the constructor throws. Absent: the default, 100 parts
     * (`DEFAULT_PARTS_PER_ENVELOPE`: large envelopes load the system) — at
     * a phase, a batch end and `ExecuteReadEnvelope` alike.
     */
    partsPerEnvelope?: number | undefined;
    /**
     * The consumer's bound on the requests a call keeps in flight at once
     * where it reads several objects one request each
     * (`--requests-in-flight`): a positive whole number, else the
     * constructor throws. Absent: one at a time.
     */
    requestsInFlight?: number | undefined;
    /**
     * How the data tools send every line break of an SQL statement
     * (`--sql-line-break`): the consumer's, for the destination. Absent:
     * nothing is passed, and adt-clients sends CRLF.
     */
    sqlLineBreak?: SqlLineBreak | undefined;
    /**
     * The owner of the running background runs (their controls, by
     * `run_handle`): handed by a host that serves one client through several
     * instances (Streamable HTTP's per-request instances), so `DiscardBackgroundRun` reaching any of them cancels a
     * running read. Absent: the instance holds its own.
     */
    backgroundRunOwner?: BackgroundRunOwner | undefined;
    /**
     * The owner of the process's script runs (`ScriptRunOwner`), created by
     * the host beside its store and runner and shared by its instances. The
     * instance's session-ending close stops the runs it started
     * (`cutScriptRuns`). Absent: this instance starts none.
     */
    scriptRunOwner?: ScriptRunOwner | undefined;
    /**
     * The connection type of the destination the instance serves, as the
     * host states it (`http` or `rfc`): a library script that needs RFC
     * (`@rfc`) is listed only on `rfc`, and only with its modules on the
     * owner's allow list (`ScriptRunOwner.rfcModules`). Read where the
     * connection context does not tell (`rfcConnectionTypeOf`): a built
     * source stating no `connectionType`. An injected connection decides by
     * its factory record, as its runs do; none stated, such a script is not
     * listed.
     */
    connectionType?: 'http' | 'rfc' | undefined;
    /**
     * Not read since 26.5.1: a script run belongs to the long session that
     * started it (its session key), never to a principal or a SAP user.
     *
     * @deprecated Runs are kept per long session; give each user of yours
     * its own instance (its own session).
     */
    scriptRunPrincipal?: string | undefined;
    /**
     * Which script-run tools the host adds beside a registry that carries
     * none (an embedder's own): the full names (`RunScript`, `StopScript`,
     * `GetScriptRun`) or the compact ones, `scope` `reads` tagging the run
     * `[read-only]` as in the `-ro` sets. Absent: none is added — the
     * shipped sets carry their own.
     */
    scriptRunTools?: ScriptRunToolsStatement | undefined;
    /**
     * The strategy a script's calls meet (spec §4.3) — an exporter's
     * registry's (`scriptRunConfiguration()`), handed with its owner as
     * `scriptRunOwner`, fixed before `registerHandlers` runs. Given, every
     * call of a run meets the embedder's tools, the session's tools as a map
     * (an unknown name `not a tool of this channel`), the exclusions and
     * the strategy's `admit` before the server executes it; and no
     * script-run tool is added beside the registry (`scriptRunTools` is not
     * read): the registry's own decide, a denied one stays denied. Absent:
     * runs as in 26.2.0, no strategy asked. Read only beside
     * `scriptRunOwner`: without an owner the instance starts no run, and
     * the strategy is ignored.
     */
    scriptRunStrategy?: IScriptTools | undefined;
    /**
     * Whether the library's workaround scripts are served
     * (`--allow-workaround`, the group `workaround`: without it none is
     * listed, found, run or offered as a prompt) and a script run may
     * create temporary objects: a class in the local package under the
     * server's prefix, and change, activate, run and delete only the
     * classes that run created; what it leaves is deleted by its cleanup.
     * Never on ABAP Cloud, which has no local package. It reaches script runs
     * alone: the model's calls stay as the set gives them. On a set `ro` the
     * class writing tools reach a script only where the registry carries
     * them (`registryOf` with `served.temporaryObjects`). Default `false`.
     */
    allowWorkaround?: boolean | undefined;
    /**
     * What `mcp.writes` tells every script run of this instance: whether
     * the set it serves writes (the launchers: `--set rw`). It tells, and
     * bounds nothing: a script that writes reads it and refuses its own
     * writing actions where it is `false`. Default `false`.
     */
    scriptWrites?: boolean | undefined;
    /**
     * Read-only resources served beside the store (spec §1): each
     * provider's entries are listed by `ListResources` after the store's,
     * a URI under its prefix is read from it, and none is written or
     * discarded. Each is asked with this instance's `ProviderView`, built
     * once its tools are registered. Without a store
     * (`scriptRunOwner.resources`), `ListResources` and `ReadResource` are
     * served for the providers alone. Absent or empty: none.
     */
    resourceProviders?: readonly ResourceProvider[] | undefined;
    /**
     * What the providers serve from a start — the run tools' library
     * section, the prompts, the guide tools —, selected once for every
     * instance of one server: a host that makes an instance per request
     * creates one `StartSelections` and hands it to each. Absent: this
     * instance selects for itself.
     */
    startSelections?: StartSelections | undefined;
    /**
     * The family of the tool set this instance serves — the core names
     * (`RunScript`) or the compact ones (`HandlerScript` `run`). Resolved once,
     * here: what the `instructions` name (spec §5; sent at initialize and
     * fixed at construction, before any tool is registered) and the
     * family of the providers' view. A host that holds the registry before
     * constructing the instance passes its family
     * (`toolSetKindOf(registry)`). Absent: compact when the stated
     * script-run tools are (`scriptRunTools`), else core.
     */
    toolSetKind?: ProviderSetKind | undefined;
    /**
     * Whether and how this instance serves the native `resources/list` and
     * `resources/read` (spec §5), each only where its own tool of that
     * name is in the model's view. Absent or `http`: the providers'
     * entries alone — a native request names no session (over Streamable
     * HTTP a session is named only by its `state_handle`). `stdio`: an
     * explicit opt-in for a host whose instance is one session (stdio's
     * launcher): the store's resources that session reaches too, as
     * `ListResources` and `ReadResource` answer them. `false`: none.
     */
    nativeResources?: NativeResourcesTransport | false | undefined;
    /**
     * The owner of this instance's batch state, created by the host for this
     * instance alone (never shared between instances): the open batch and
     * the last batch's answers, held state under the idle bound. Absent:
     * the batch tools answer `batch_mode_unavailable`.
     */
    batch?: InstanceBatch | undefined;
    /**
     * The owner of this instance's read envelopes (spec §3), created by the
     * host for this instance alone (never shared between instances): held
     * state while an envelope is open. Absent: the envelope tools, and every
     * read given an `envelope_handle`, answer `envelopes_unavailable`.
     */
    envelopes?: InstanceEnvelopes | undefined;
    /**
     * The locks this instance holds between requests, created by the host
     * for this instance alone (every transport: the Streamable HTTP pool's
     * instances, stdio's one): held state, ended by
     * the UNLOCK. A write, a delete or an unlock under a `lock_handle` is
     * sent only under a handle kept here. Absent: the instance makes its
     * own, as it is constructed.
     */
    heldLocks?: HeldLocks | undefined;
    /**
     * The long session of this instance, created by a host whose instances
     * last one request each (Streamable HTTP) for this instance alone: held
     * state while open, so the host keeps the instance and its SAP
     * connection for the calls that carry its handle. Absent: the session
     * tools answer `long_session_unavailable` (stdio: the instance keeps
     * its session).
     */
    longSession?: LongSession | undefined;
    /**
     * The registry of live session keys (spec §2.3), created by the host
     * beside its stores and shared by its instances: the one port every
     * store of caller-visible state is reached through, and the end of a
     * long session's store state. The instance's long session gets its key
     * there when it begins — at construction when the instance is its long
     * session (stdio: no `longSession`), at the long session's open
     * otherwise — and retires it when the session ends: the instance close,
     * or the long session's end by the idle bound. Absent: the instance
     * makes its own over the stores it is given (`sessionStoresOf`: the
     * script-run owner's resource and run stores, the background-run
     * store). A registry given here must hold every store the instance is
     * given.
     */
    liveSessionKeys?: LiveSessionKeys | undefined;
    /**
     * `false`: the instance serves no long session of its own (the
     * Streamable HTTP routing server, which only routes to its pooled
     * instances): no key is minted at its start. Absent: an instance
     * without `longSession` is its long session (stdio, an
     * embedder's), its key minted at construction.
     */
    beginsLongSession?: false | undefined;
    /**
     * The read buffer of this instance (ARCHITECTURE.md "Transport Servers"), created by the host for
     * this instance alone: one buffer per instance, never passed to another
     * instance — its entries are this instance's (not checked at run time,
     * as `heldLocks`). The answers the source-parts reads keep, used only when SAP answers
     * `304` to the conditional request standing for one. Not state: it
     * keeps no instance alive. Absent: the instance makes its own, unbounded; `false`: none, every read is whole.
     */
    readBuffer?: InstanceReadBuffer | false | undefined;
    /**
     * A read buffer scope the host holds for a long session
     * (`buffer.scope(<session key>)`), read through as given in place of an
     * instance's own buffer: every instance the host hands the same scope
     * reads the same kept texts, whatever connection each call carries. Set
     * by the host that keeps the scope; with it,
     * `readBuffer` is not read.
     */
    readBufferScope?: ReadBufferScope | undefined;
    /**
     * Whether a call reads through the read buffer only while the instance
     * already holds state at the call's start (default `false`: every call
     * of an instance with a buffer reads through it). Stated by a host whose
     * instance lasts one request unless it holds state (Streamable HTTP's
     * pool): a one-request call could never use what it keeps, so it reads
     * whole and sends no class metadata request; a call on a kept instance
     * (a long session, a handle-routed one) reads through the buffer.
     */
    readBufferOnlyWhileHolding?: boolean | undefined;
    /**
     * The corrected request header pairs of the systems the process talks
     * to, created by the host and shared by its instances: a pair SAP
     * answered `406`/`415` to, corrected, is sent from then on to that
     * system for that operation. Absent: this instance keeps its own.
     */
    adtHeaderPairs?: AdtHeaderPairs | undefined;
    /**
     * Whether the transport's close is the end of this instance's session
     * (default `true`): stdio's transport, an embedder's
     * connected transport — its close is then the instance's close
     * (`closeInstance`): the instance latched, the logoff sent at once to
     * every connection it owns, every live call interrupted, its state let
     * go. `false`
     * for a host that connects a transport per request (Streamable HTTP):
     * the client's disconnect closes that request's transport and ends no
     * call — an admitted call (waiting for its connection, its system
     * lookup, its turn in the main flow, or running) goes on to its end,
     * but a waiting script run's call inside a long session, which the
     * close of its response or `cancelRequest` stops. Its other calls are
     * interrupted only by the instance's close (`closeInstance`) or the
     * process shutdown.
     */
    transportCloseEndsSession?: boolean | undefined;
    /**
     * Whether every tool's input schema declares an optional string
     * `state_handle` (`withStateHandle`; a tool declaring its own keeps it):
     * stated by a host that routes a call to the instance holding its state
     * by that argument (Streamable HTTP's pool), so a client that sets no
     * header can send it. Default `false`: stdio registers the
     * schemas as the tools declare them.
     */
    stateHandleArgument?: boolean | undefined;
    /**
     * Whether the prompts are registered (default `true`): the prompts of the
     * common ABAP work, built from the tools this instance lists on its kind.
     * `false`: none is, and no `prompts` capability is declared.
     */
    prompts?: boolean | undefined;
    /**
     * Whether the operation prompts are registered (default `false`; owner,
     * 2026-12-16): the nine prompts that each start one tool's work
     * (`create`, `get`, `update`, `delete`, `activate`, `check`,
     * `unit_test`, `where_used`, `transport`). Off, only the providers'
     * prompts (the guides' catalog: the prompts that run a script or are
     * tailored to a use case) are listed, and `prompts/get` answers an
     * operation prompt as any unknown prompt. Our binaries' `--tool-prompts`.
     * Read only when `prompts` is not `false`.
     */
    toolPrompts?: boolean | undefined;
    /**
     * Which of the providers' prompts are listed, by name: under a tool
     * profile, its page's (named tool profiles §6; our binaries'
     * `--profile`). Absent: every prompt a provider offers. The operation
     * prompts follow `toolPrompts` either way.
     */
    providerPrompts?: ReadonlySet<string> | undefined;
    /**
     * `UseProfile`: the profiles the model may switch its tools to, within
     * the launch bound (`ToolProfileSwitch`). Absent: no `UseProfile`.
     */
    profileSwitch?: ToolProfileSwitch | undefined;
    /**
     * What a tool profile written as a resource is judged by
     * (`profileRulesOf`): the family's tools and the names already taken.
     * Absent: the tools of the instance's family (`toolSetKind`), and the
     * names the shipped profiles and prompts have.
     */
    profileRules?: ProfileRules | undefined;
    /**
     * The own prompts kept as resources, listed and got after the server's:
     * the store they are read from at each request and who is told of a
     * change, one host for every instance of a server. Read only when
     * `prompts` is not `false`. Absent: none is offered.
     */
    ownPrompts?: OwnPromptsHost | undefined;
    /**
     * What the instructions may point to, fixed at construction (owner,
     * 2026-12-16: never a route or a tool for something switched off):
     * whether the model is served a script run, and the tool profile of the
     * start. Absent: a run is named where the instance has an owner of
     * script runs (`scriptRunOwner`), no profile.
     */
    instructionScope?: InstructionScope | undefined;
    /**
     * The first birth a tool call makes takes up the destination's one
     * leftover session (stdio's `--deferred-logon --restore-session`).
     * Default `false`: such a birth is a logon.
     */
    restoreAtFirstBirth?: boolean | undefined;
    /**
     * The access checks (spec §3.2): decided once per call, after the SDK
     * parsed the arguments and before the call takes its connection. Absent:
     * no call is checked, and no `AccessCall` is built.
     */
    accessChecks?: IAccessChecks | undefined;
    /**
     * The session keep-alive's interval, in milliseconds
     * (`--session-keep-alive-minutes` × 60 000 in the launchers): one
     * background timer ticks this often, and a tick that finds no request
     * on the connection this instance built and holds since the previous
     * tick sends one stateful `GET` of the ADT discovery on it, in its own
     * session and its own main-flow turn, so SAP does not end the idle
     * session. `0`: off. Default: 10 minutes. A whole
     * number from 0 to 2^31-1; anything else is refused. An injected
     * connection is the host's and is never pinged.
     */
    sessionKeepAliveMs?: number | undefined;
    /**
     * The approved git endpoints the host configured, checked
     * (`parseApprovedEndpoints`): stdio's endpoints file beside the
     * destination's `.env`. Absent: none — a request may still state its
     * own in its `x-abapgit-*` headers (Streamable HTTP).
     */
    abapGitEndpoints?: readonly ApprovedEndpoint[] | undefined;
    /**
     * Which access restrictions the host's configuration holds
     * (`restrictedStart`): while an allowed-packages or allowed-requests
     * entry is configured, link and pull are refused (spec §4.3). Absent:
     * none.
     */
    abapGitRestrictions?: AbapGitRestrictionSignal | undefined;
  }) {
    // The one family of the instance: its instructions and its providers'
    // view name it.
    const setKind: ProviderSetKind =
      options.toolSetKind ??
      (options.scriptRunTools?.tools === 'compact' ? 'compact' : 'core');
    const serverInfo: Implementation = {
      name: options.name,
      version: options.version ?? '1.0.0',
      // What the server is and where its guidance starts (spec §5).
      description: serverDescriptionFor(options.resourceProviders ?? []),
    };
    // Fixed at construction (the SDK's `ServerOptions`): the family and
    // the providers the host gives (spec §5).
    const instructions = instructionsFor(
      setKind,
      options.resourceProviders ?? [],
      {
        ...(options.instructionScope ?? {
          scriptRuns: options.scriptRunOwner !== undefined,
        }),
        profileSwitch:
          options.profileSwitch !== undefined &&
          offersSwitch(options.profileSwitch),
      },
    );
    super(serverInfo, { instructions });
    this.serverInfo = serverInfo;
    // `initialize` carries the instructions only when they are not empty.
    this.instructions = instructions === '' ? undefined : instructions;
    // The capabilities as the SDK registers them, recorded through its
    // public `registerCapabilities` (tools, prompts, resources), so
    // `discovery()` states what `initialize` answers without reading the
    // SDK's privates. Recorded after the SDK took them: one it refused
    // (after connect) is not recorded.
    const sdkServer = this.server;
    const register = sdkServer.registerCapabilities.bind(sdkServer);
    sdkServer.registerCapabilities = (capabilities: ServerCapabilities) => {
      register(capabilities);
      this.registeredCapabilities = mergeCapabilities(
        this.registeredCapabilities,
        capabilities,
      );
    };
    this.setKind = setKind;
    this.structuredContent = options.structuredContent === true;
    this.readOnlyHint = readOnlyHintOption(options.toolAnnotations);
    const keepAliveMs =
      options.sessionKeepAliveMs === undefined
        ? DEFAULT_SESSION_KEEP_ALIVE_MINUTES * 60_000
        : sessionKeepAliveMsOf(
            options.sessionKeepAliveMs,
            'sessionKeepAliveMs',
          );
    // The session keep-alive: the owner's named exception to "no timers in
    // production" (2026-11-18). One timer per instance, unref'd so it never
    // keeps the process alive, armed once the instance's connection is
    // born, re-armed after each tick settled while that connection lives,
    // stopped by the instance's close.
    this.keepAliveMs = keepAliveMs;
    this.logger = options.logger ?? getDefaultLogger();
    this.accessChecks = options.accessChecks;
    this.readOnlyTools =
      options.accessChecks === undefined ? undefined : readOnlyToolNames();
    this.leftoverSessions = options.leftoverSessions;
    this.restoreAtFirstBirth = options.restoreAtFirstBirth === true;
    this.backgroundRuns = options.backgroundRuns;
    this.searchSapAnswers = options.sapAnswerStrategy;
    this.searchLineMatch = options.lineMatchStrategy;
    this.sourcePartsAnalyzer = options.codeAnalyzer;
    this.envelopeBound =
      options.partsPerEnvelope === undefined
        ? undefined
        : partsPerEnvelopeOf(options.partsPerEnvelope, 'partsPerEnvelope');
    this.inFlightBound =
      options.requestsInFlight === undefined
        ? undefined
        : requestsInFlightOf(options.requestsInFlight, 'requestsInFlight');
    this.statementLineBreak = options.sqlLineBreak;
    this.runOwner = options.backgroundRunOwner ?? new BackgroundRunOwner();
    this.scriptRunOwner = options.scriptRunOwner;
    // The store's scopes, an embedder's values: checked once, here — a
    // malformed set refuses the construction in fixed words.
    const resourceStore = options.scriptRunOwner?.resources;
    this.resourceScopes =
      resourceStore === undefined ? [] : offeredResourceScopes(resourceStore);
    this.resourceProviders = [...(options.resourceProviders ?? [])];
    this.selections = options.startSelections ?? new StartSelections();
    this.nativeResourcesMode = options.nativeResources ?? 'http';
    this.scriptRunTools = options.scriptRunTools;
    this.scriptRunStrategy = options.scriptRunStrategy;
    this.allowWorkaround = options.allowWorkaround === true;
    this.scriptWrites = options.scriptWrites === true;
    this.state = new InstanceState({
      idleMinutes: options.stateIdleMinutes,
      ...(options.isStateHandleTaken !== undefined && {
        isTaken: options.isStateHandleTaken,
      }),
      logger: stateLoggerOf(options),
      // The idle bound's stop is a terminal disposal of what the state
      // owns: its connections are closed whatever the undo answered.
      onIdleStop: () => this.idleStopped(),
    });
    this.batch = options.batch;
    if (this.batch !== undefined) this.state.attach(this.batch);
    this.envelopes = options.envelopes;
    if (this.envelopes !== undefined) this.state.attach(this.envelopes);
    this.heldLocks = options.heldLocks ?? new HeldLocks();
    this.state.attach(this.heldLocks);
    this.recordedCalls = new RecordedCalls({
      batch: () => this.batch,
      envelopes: () => this.envelopes,
      heldLocks: () => this.heldLocks,
      sessionKey: () => this.callSessionKey(),
      searchStrategies: () => this.searchStrategies(),
      inHeldFlow: (holds, connection, fn) =>
        this.inHeldFlow(holds, connection, fn),
      statedContextOf: (connection) => this.statedContextOf(connection),
      refusalAnswer: (error) => this.refusalAnswer(error),
      structured: (tool) =>
        this.siteTools.get(tool)?.outputSchema !== undefined,
    });
    this.longSession = options.longSession;
    if (this.longSession !== undefined) this.state.attach(this.longSession);
    // Its own registry ends the session state of the stores it knows: the
    // script-run owner's resource and run stores, the background-run store.
    this.liveSessionKeys =
      options.liveSessionKeys ??
      new LiveSessionKeys({
        logger: stateLoggerOf(options),
        stores: sessionStoresOf({
          scriptRunOwner: options.scriptRunOwner,
          backgroundRuns: options.backgroundRuns,
        }),
      });
    if (this.longSession === undefined) {
      // The instance is its long session (stdio's process, an embedder's
      // instance): the key is minted at its start.
      if (options.beginsLongSession !== false) {
        this.currentSessionKey = this.liveSessionKeys.begin();
      }
    } else {
      // A long session opened on the instance ends when it is let go (the
      // idle bound, the pool's disposal); a handle redraw changes nothing.
      const session = this.longSession;
      session.observe(() => {
        if (!session.isOpen()) this.endSessionOnItsOwn();
      });
    }
    this.longSessionPort = this.longSessionPortOf(this.longSession);
    if (options.readBufferScope !== undefined) {
      // The host's scope (a long session's), read through as given.
      this.readBuffer = undefined;
      this.readBufferScope = options.readBufferScope;
    } else {
      this.readBuffer =
        options.readBuffer === false
          ? undefined
          : (options.readBuffer ?? new InstanceReadBuffer());
      // One scope per instance: the scope's key is the instance itself.
      this.readBufferScope = this.readBuffer?.scope(this);
    }
    this.readBufferOnlyWhileHolding =
      options.readBufferOnlyWhileHolding === true;
    this.stateHandleArgument = options.stateHandleArgument === true;
    this.stateHandleWords =
      setKind === 'compact'
        ? COMPACT_STATE_HANDLE_WORDS
        : STATE_HANDLE_ARGUMENT_WORDS;
    this.clientCancelReachesCall = options.transportCloseEndsSession !== false;
    this.promptsServed = options.prompts !== false;
    this.toolPromptsServed = options.toolPrompts === true;
    this.providerPromptNames = options.providerPrompts;
    this.profileSwitch = options.profileSwitch;
    // Without a switch the profile is the one the host states it serves.
    this.startProfile = options.instructionScope?.profile?.name;
    this.currentProfile = options.profileSwitch?.initial;
    this.profileRules = options.profileRules ?? defaultProfileRules(setKind);
    this.ownPrompts =
      options.prompts === false ? undefined : options.ownPrompts;
    if (this.ownPrompts !== undefined) {
      installPromptRequestSeam(this.server, {
        listed: () => this.listedOwnPrompts(),
        got: (name, args, registered) =>
          this.ownPromptGot(name, args, registered),
        has: async (name) => {
          const kept = await this.keptOwnPrompts();
          return (
            'prompts' in kept &&
            kept.prompts.some((each) => each.prompt.name === name)
          );
        },
      });
    }
    this.adtHeaderPairs = options.adtHeaderPairs ?? new AdtHeaderPairs();
    // One kind per server, fixed here: the stated `systemType`, else
    // `SAP_SYSTEM_TYPE` as it is now (an embedder's fallback). Nothing
    // reads the environment for it later.
    this.systemType =
      options.systemType ??
      (options.systemTypeFromEnvironment === false
        ? undefined
        : statedEnvironment(process.env.SAP_SYSTEM_TYPE));
    this.statedConnectionType = options.connectionType;
    this.instanceSystemContext = destinationContextOf(options.systemContext);
    this.systemContextResolver = options.systemContextResolver ?? null;
    this.systemContextRules = options.systemContextRules ?? null;
    this.abapGitEndpoints = options.abapGitEndpoints ?? [];
    this.abapGitRestrictions =
      options.abapGitRestrictions ?? NO_ABAPGIT_RESTRICTIONS;
    // The abapGit tools are always listed: `tools/list` is the SDK's own,
    // and whether the system serves abapGit is decided at call time (spec
    // §4.5, admission's availability step).
    installToolRequestSeam(this.server, {
      // The abapGit admission's raw steps on the request as it came, before
      // the SDK validates it (spec §4.4): a denied action, an undeclared
      // `background`, the import refusal, a blank package.
      // The same step the call site's admission runs (`rawRefusal`, spec
      // §6.1 step 2), on a tool of its set.
      refusedCall: (tool, args) => rawRefusal(this.callSite(), tool, args),
    });
    // The session's end: the transport closed (the SDK calls the protocol's
    // `onclose` once per transport). It is the instance's close
    // (`closeInstance`), in that tick: the instance latched, every connection
    // it owns sent its logoff, every live call interrupted, its state let go.
    // A client's cancel aborts nothing (`trackCall`). The close is one per
    // instance: a launcher's or a transport's close joins it, nothing runs
    // twice. A host with a transport per request (http) states that its
    // transport's close is no session's end: nothing is wired, and a dropped
    // request ends no call.
    if (options.transportCloseEndsSession !== false) {
      const previousOnClose = this.server.onclose;
      this.server.onclose = () => {
        previousOnClose?.();
        this.stopFollowingOwnPrompts();
        void closeInstance(this);
      };
    }
  }

  /**
   * The instance's debugger: created on first use inside a call's scope, so
   * stated ids are read there; attached to the state.
   */
  protected debuggerFor(): DebuggerInstance {
    if (!this.debuggerInstance) {
      const created = createDebuggerInstance(undefined, this.debuggerOptions());
      this.state.attach(created);
      this.debuggerInstance = created;
    }
    return this.debuggerInstance;
  }

  /**
   * What the host states for its debuggers: the breakpoint-conflict policy
   * where the request scope states none. The instance's debugger
   * (`debuggerFor()`) and each script run's own are made with it — an
   * embedder states its policy here, so a script's debugging follows it as
   * the model's does. A run reads only this (and its own request scope):
   * never what the instance's debugger resolved for a request before.
   */
  protected debuggerOptions(): { breakpointConflict?: BreakpointConflict } {
    return {};
  }

  /** The context's `debugger`: `debuggerFor()`, kept for a session close to read. */
  private takeDebugger(): DebuggerInstance {
    const taken = this.debuggerFor();
    this.takenDebugger = taken;
    return taken;
  }

  get stateHandle(): string {
    return this.state.handle;
  }

  /**
   * The session tools' port: open and close of the long session; close
   * asks for the instance's close and answers what the instance holds — its
   * locks, a batch (open, or its answers kept), a debug session.
   */
  private longSessionPortOf(
    session: LongSession | undefined,
  ): LongSessionPort | undefined {
    if (session === undefined) return undefined;
    return {
      open: () => {
        if (session.isOpen()) return;
        // The long session begins: its key, live from now on.
        this.currentSessionKey ??= this.liveSessionKeys.begin();
        session.open();
      },
      isOpen: () => session.isOpen(),
      heldLocks: () => ({
        own: this.heldLocks.held(),
        runs: this.scriptRunOwner?.heldLocksOf(this) ?? [],
      }),
      close: () => {
        const holding = {
          locks: this.heldLocks.count(),
          batch: this.batch?.holdsState() === true,
          envelopes: this.envelopes?.size() ?? 0,
          debug_session: this.takenDebugger?.holdsState() === true,
        };
        session.askClose();
        return holding;
      },
    };
  }

  /**
   * The session key a call's state is stored under: the long session's,
   * when the call is inside it; `undefined` for a Streamable HTTP call
   * without a `state_handle` (spec §1.2), which reaches only what no session
   * owns.
   */
  private callSessionKey(): SessionKey | undefined {
    return this.callInLongSession() ? this.currentSessionKey : undefined;
  }

  /**
   * The key of the long session this instance serves (spec §1.1): the host's
   * and the stores', never answered to a caller. `undefined` outside a long
   * session (a Streamable HTTP instance before its `SessionOpen`, after its
   * end).
   */
  get sessionKey(): SessionKey | undefined {
    return this.currentSessionKey;
  }

  /**
   * The long session ends (the instance close, `closeInstance`): its key
   * retired in this tick, so every ordinary store operation under it is
   * refused from here on; answers the retired session, whose cleanup the
   * caller runs once the session's runs are stopped. `undefined` when no
   * long session is live.
   */
  retireSessionKey(): RetiredSession | undefined {
    const key = this.currentSessionKey;
    if (key === undefined) return undefined;
    this.currentSessionKey = undefined;
    // A cancel kept for a call not yet running ends with the session.
    this.pendingCancels.clear();
    return this.liveSessionKeys.retire(key);
  }

  /**
   * A long session ended without the instance close (the idle bound, the
   * pool's disposal): its key retired, its runs stopped, then its store
   * state ended (spec §2.4). The terminal close awaits it.
   */
  private endSessionOnItsOwn(): void {
    const retired = this.retireSessionKey();
    if (retired === undefined) return;
    const ended = retired.end(() =>
      Promise.all([
        this.cutBackgroundRuns().catch(() => undefined),
        this.cutScriptRuns().catch(() => undefined),
      ]),
    );
    // A reopened instance may end several long sessions: the terminal
    // close waits for every one of them, not only the last.
    const earlier = this.sessionEnding;
    this.sessionEnding =
      earlier === undefined
        ? ended
        : Promise.all([earlier, ended]).then(() => undefined);
  }

  /** Whether the instance's close was asked (a session tool's close): its host closes it after the call. */
  closeAsked(): boolean {
    return this.longSession?.closeAsked() === true;
  }

  holdsState(): boolean {
    return this.state.holdsState();
  }

  /**
   * The state undo: undoes what the instance holds; callable again — each
   * call retries what the state could not undo (the pool's retry and
   * `shutdownState()` rely on it). It closes no connection: that is the
   * terminal close (`terminalClose()`), which every terminal disposal runs
   * after it, whatever it answered.
   */
  dispose(): Promise<void> {
    return this.state.dispose();
  }

  /**
   * **The terminal close**: `disconnect()` — the logoff — of
   * every connection this instance owns (the one it built, held state's own,
   * package lock sessions, fresh connections still open), each once; a
   * failure logged in fixed words. An injected connection is the consumer's
   * and is never closed. Run by every terminal disposal after the state undo,
   * never conditional on it.
   */
  terminalClose(): Promise<void> {
    this.stopKeepAlive();
    const closed = closeOwnedConnections(this);
    const ending = this.sessionEnding;
    // A long session that ended on its own: its store state ends too.
    return ending === undefined
      ? closed
      : Promise.all([closed, ending]).then(() => undefined);
  }

  /** Where the transport is the session, its client is told of the own prompts' changes from here on. */
  override async connect(transport: Transport): Promise<void> {
    if (this.clientCancelReachesCall) this.followOwnPrompts();
    await super.connect(transport);
  }

  /** The MCP server's close: the keep-alive stops with it. */
  override async close(): Promise<void> {
    this.stopKeepAlive();
    this.stopFollowingOwnPrompts();
    await super.close();
  }

  private stopKeepAlive(): void {
    this.keepAliveStopped = true;
    this.keepAliveClose.abort();
    if (this.keepAliveTimer !== undefined) clearTimeout(this.keepAliveTimer);
    this.keepAliveTimer = undefined;
  }

  /**
   * Arms the next tick, one interval from now — when the instance's
   * connection is born, and at the end of each tick, after its ping settled,
   * while a live connection is held — so ticks never overlap. Never after
   * the close, never with an interval of `0`, never a second one.
   */
  private armKeepAlive(): void {
    if (this.keepAliveStopped || this.keepAliveMs === 0) return;
    // One tick chain: none beside a pending timer or a running tick.
    if (this.keepAliveTimer !== undefined || this.keepAliveTicking) return;
    this.keepAliveTimer = setTimeout(() => {
      this.keepAliveTimer = undefined;
      // A tick is no call's, though a call's logon armed it (`wireTrace.ts`).
      void outsideCalls(() => this.keepAliveTick());
    }, this.keepAliveMs);
    this.keepAliveTimer.unref(); // never keeps the process alive
  }

  /**
   * A tick of the keep-alive: the connection this instance built and holds,
   * when it is live — connected, not spent, not ended, not replaced, the
   * instance not closed, so a request needs no logon — and its request mark
   * unchanged since the previous tick, gets one ping. Nothing else: no
   * connection is built or connected here, and an injected one is the
   * host's.
   */
  private async keepAliveTick(): Promise<void> {
    this.keepAliveTicking = true;
    try {
      const connection = this.liveBuilt();
      const mark =
        connection === undefined ? undefined : requestMark(connection);
      if (connection === undefined || mark === undefined) {
        // Nothing live to keep: not armed again until the next birth.
        this.keepAliveSeen = undefined;
        return;
      }
      const seen = this.keepAliveSeen;
      if (seen?.connection === connection && seen.mark === mark) {
        await this.pingInTurn(connection, mark);
      }
      // After the ping settled, so the ping itself is not read as a request.
      this.keepAliveSeen = {
        connection,
        mark: requestMark(connection) ?? mark,
      };
    } catch {
      // The close aborted the wait: nothing more to do.
    } finally {
      this.keepAliveTicking = false;
      if (this.liveBuilt() !== undefined) this.armKeepAlive();
    }
  }

  /**
   * The ping, in its own turn of the main flow — the serialisation tool
   * calls use — so it never runs beside a call; sent only if, once the turn
   * came, the connection is still the live one and no request went out
   * while it waited (its mark unchanged). It is a stateful request:
   * it goes into the connection's own stateful session (HTTP: the stateful
   * session header and its context; RFC: the persistent conversation),
   * which is the session SAP would otherwise end — a stateless request gets
   * a session of its own each time and keeps nothing alive. The
   * connection's session mode is put back as it was. The close aborts the
   * wait for the turn and for the answer; no deadline of the server's own.
   */
  private async pingInTurn(
    connection: IAbapConnection,
    mark: number,
  ): Promise<void> {
    const signal = this.keepAliveClose.signal;
    const leave = await this.enterMainFlow(signal);
    try {
      if (this.liveBuilt() !== connection) return;
      // A request went out while the ping waited for its turn: not idle.
      if (requestMark(connection) !== mark) return;
      const mode = connection.getSessionMode?.() ?? 'stateless';
      try {
        // Inside the try: a setter that throws still has the mode put back.
        connection.setSessionType('stateful');
        // Never rejects: a failure is its debug line.
        await raceRequestSignal(
          sendSessionKeepAlive(connection, this.logger),
          signal,
        );
      } finally {
        connection.setSessionType(mode);
      }
    } finally {
      leave();
    }
  }

  /** The held connection this instance built, while it is live; else `undefined`. */
  private liveBuilt(): IAbapConnection | undefined {
    if (this.connectionContext?.kind !== 'built') return undefined;
    if (isLatched(this)) return undefined;
    const entry = this.built;
    if (entry === undefined || entry.retired) return undefined;
    const ready = entry.ready;
    if (ready === undefined || isSpent(ready)) return undefined;
    try {
      return ready.isConnected?.() === true ? ready : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * After the idle bound's stop, whatever its undo answered: the connections
   * held state owns are closed with a logoff. The instance itself lives on
   * (an embedder's that states a bound: stdio states none, and Streamable
   * HTTP's pool ends its instance at the bound): its own connection is
   * kept — unless the stop let go of locks held in it, whose handles are
   * gone: then it is logged off too, and the logoff releases those locks in
   * SAP; the next call logs on afresh. A package lock's own session goes
   * the same way. A host whose instance ends with its state (the pool)
   * closes all of them.
   */
  protected idleStopped(): Promise<void> {
    const dropped = this.heldLocks.takeDropped();
    if (dropped.has('main') && this.built !== undefined) {
      this.retire(this.built);
    }
    return closeOwnedConnections(
      this,
      dropped.has('own') ? ['state', 'lock'] : ['state'],
    );
  }

  /**
   * The state let go after this instance's connections were logged off (the
   * instance close, `closeInstance`): the idle bound never arms again, and
   * nothing is undone — the logoff ended in SAP what the state held.
   */
  letGoOfState(): void {
    this.state.letGo();
  }

  /**
   * The instance close's drop of the open batch (`closeInstance`, beside
   * the logoffs): nothing recorded is sent, the batch's signal aborts so
   * every recorded handler settles, the batch connection and the answers
   * are let go. The close lets go of the state without `dispose()`, so the
   * batch is dropped here.
   */
  dropBatch(): void {
    this.batch?.drop();
    // The open envelopes go with it: nothing recorded is sent, and every
    // recorded call's wait ends.
    void this.envelopes?.dispose();
  }

  /** Dispose, settle, once more, settle — what a host awaits before letting the instance go; answers what is left. */
  shutdownState(): Promise<string[]> {
    return this.state.shutdown();
  }

  /** Resolves when every tool call of this instance has settled — a host releases the instance only then. */
  async idle(): Promise<void> {
    while (this.inFlight.size) await Promise.allSettled([...this.inFlight]);
  }

  /**
   * Sets the instance's source: a `ConnectionSource` to build from
   * (core: the destination; http: the request's headers), or an
   * injected connection used as given. Nothing is read or sent here; the
   * process configuration joins the process context (the fallback after the
   * request's headers and the source's own statement).
   */
  protected setConnectionContext(context: ConnectionContext): void {
    systemContextFromConfiguration();
    const before = this.connectionType();
    this.connectionContext = context;
    // The listing follows the connection type: a context of another one
    // builds the view again.
    if (this.connectionType() !== before) this.builtProviderView = undefined;
  }

  /**
   * The transport the instance's runs get RFC by, as its listing reads it:
   * the run's own test (`rfcConnectionTypeOf`) — a built source's statement,
   * else the host's; an injected connection by its factory record.
   */
  private connectionType(): 'http' | 'rfc' | undefined {
    return rfcConnectionTypeOf(
      this.connectionContext,
      this.statedConnectionType,
    );
  }

  /**
   * What `server/discover` states of this instance (the 2026-07-28 era,
   * spec §2): its identity and instructions as given at construction, and
   * the capabilities the SDK registered for its tools, prompts and
   * resources — what the legacy `initialize` answers.
   */
  discovery(): ServerDiscovery {
    return {
      serverInfo: this.serverInfo,
      instructions: this.instructions,
      capabilities: this.registeredCapabilities,
    };
  }

  /**
   * The protocol era of the request this instance serves now, set by the
   * host: on stdio the era the connection's first request pinned, on
   * Streamable HTTP the POST's. Default `'legacy'`.
   */
  setRequestEra(era: ProtocolEra): void {
    this.era = era;
  }

  /** The era of the request served now (`setRequestEra`). */
  protected requestEra(): ProtocolEra {
    return this.era;
  }

  /**
   * Whether the request this instance serves now carried a `state_handle`
   * (spec §1.2): set by a host whose instances last one request each
   * (Streamable HTTP) before the request is dispatched. Read only where
   * calls are admitted by the long session (`admitsByLongSession`).
   */
  protected setRequestHandle(carried: boolean): void {
    this.requestCarriesHandle = carried;
  }

  /**
   * Whether this instance serves an open long session now: its key is live
   * (spec §1.1). A Streamable HTTP host routes a handle only to an instance
   * that does.
   */
  inLongSession(): boolean {
    return this.currentSessionKey !== undefined;
  }

  /**
   * Whether calls are admitted by the long session (spec §1.2): only on a
   * host whose instances last one request each and route by the
   * `state_handle` (`stateHandleArgument`, Streamable HTTP), and that gives
   * the instance its long session. Everywhere else — stdio, an
   * embedder's own transport — the instance is inside its long session.
   */
  private admitsByLongSession(): boolean {
    return this.stateHandleArgument && this.longSession !== undefined;
  }

  /**
   * Whether a call's own cancellation (`cancelRequest`, the close of its
   * response) reaches it on a host that connects a transport per request:
   * only inside a long session, where the instance outlives the request.
   */
  private cancelInLongSession(): boolean {
    return this.admitsByLongSession() && this.callInLongSession();
  }

  /**
   * `run` given a signal that aborts with the request's (`extra.signal`: the
   * SDK aborts it when the transport of the call's own POST closes — the
   * response closed while the call runs) and with the cancel route's
   * (`cancelRequest` of this request id). Filed only while it runs.
   */
  private async withLongSessionCancel<T>(
    extra: { readonly signal: AbortSignal; readonly requestId: RequestId },
    run: (cancel: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    this.longSessionCancels.set(extra.requestId, controller);
    try {
      return await run(AbortSignal.any([extra.signal, controller.signal]));
    } finally {
      if (this.longSessionCancels.get(extra.requestId) === controller) {
        this.longSessionCancels.delete(extra.requestId);
      }
    }
  }

  /**
   * A client's `notifications/cancelled` for this instance's long session,
   * delivered by the host outside the call's turn: aborts the waiting
   * script-run call of `requestId`, and nothing else; one admitted and not
   * running yet (`callAdmitted`) is kept for its start, which then ends at
   * once with nothing run. An id no admitted call of this instance carries
   * changes nothing. The call answers as its stopped run ended; the session
   * goes on. The id alone names the call: two MCP connections of the
   * session that use the same id are not told apart.
   */
  cancelRequest(requestId: RequestId): void {
    const running = this.longSessionCancels.get(requestId);
    if (running !== undefined) {
      running.abort();
      return;
    }
    // Admitted and not running yet — queued behind another call of the
    // session, or between its admission and its handler: remembered for
    // its start.
    if (this.admittedCalls.has(requestId)) this.pendingCancels.add(requestId);
  }

  /**
   * The host admitted a `tools/call` of `requestId` to this instance's long
   * session: filed until the answer that the host calls when the call's
   * POST ended, served or not, so a cancel that comes before the call runs
   * reaches its start (`cancelRequest`). The answer drops the id's pending
   * cancel with the last call filed under it; calling it again changes
   * nothing.
   */
  callAdmitted(requestId: RequestId): () => void {
    this.admittedCalls.set(
      requestId,
      (this.admittedCalls.get(requestId) ?? 0) + 1,
    );
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      const left = (this.admittedCalls.get(requestId) ?? 1) - 1;
      if (left > 0) {
        this.admittedCalls.set(requestId, left);
        return;
      }
      this.admittedCalls.delete(requestId);
      this.pendingCancels.delete(requestId);
    };
  }

  /**
   * Whether a call runs inside a long session: where calls are not admitted
   * by it (`admitsByLongSession`) always; on Streamable HTTP when the
   * request carried a handle and the instance's long session is open.
   */
  private callInLongSession(): boolean {
    if (!this.admitsByLongSession()) return true;
    return this.requestCarriesHandle && this.inLongSession();
  }

  /**
   * The long session's admission (spec §1.2), Streamable HTTP's only: a
   * call whose handle reached an instance with no open long session (an
   * instance the idle bound ended, kept for a retry) gets the unavailable
   * answer the pool gives an unknown handle, never run as a call without
   * one; a call without a handle that creates state (`callCreatesState`)
   * is refused `long_session_required`. Nothing is sent either way.
   */
  private sessionAdmission(
    entry: HandlerEntry,
    args: ToolArgs,
  ): CallAnswer | undefined {
    if (!this.admitsByLongSession()) return undefined;
    if (this.requestCarriesHandle) {
      return this.inLongSession()
        ? undefined
        : {
            content: [{ type: 'text', text: STATE_UNAVAILABLE_WORDS }],
            isError: true,
          };
    }
    return callCreatesState(entry, args)
      ? this.refusalAnswer(new ServerRefusal('long_session_required'))
      : undefined;
  }

  /**
   * Gets current connection context
   */
  protected getConnectionContext(): ConnectionContext | null {
    return this.connectionContext;
  }

  /**
   * What a thrown value is, as the client's answer: lib's
   * `failureOf`. A server that knows more failures (core: the destination
   * layer's) reads those first, then this. Override `failureReader`, not
   * this: a script run reads its failures with `failureReader()`.
   */
  protected readFailure(thrown: unknown): ReadFailure | undefined {
    return this.failureReader()(thrown);
  }

  /**
   * The failure reader as a function bound to the values it reads, not to
   * this instance (`readFailure` calls it): a script run keeps the one its
   * start took (spec §5.3, nothing of the instance afterwards). A server
   * that knows more failures overrides this.
   */
  protected failureReader(): (thrown: unknown) => ReadFailure | undefined {
    return failureOf;
  }

  /**
   * A handler's failure on the instance's connection (a call in the main
   * flow), read before the handler renders it (`answerFailure`): the
   * instance's own answer, or `undefined` for the failure as it came. The
   * base reads none; stdio's `--deferred-logon` answers a request that
   * reached no answer as `no_connection` (#353).
   */
  protected readAdtFailure(_failed: IAdtError): ReadFailure | undefined {
    return undefined;
  }

  /** The tail of the instance's main flow (`enterMainFlow`). */
  private mainFlow: Promise<void> = Promise.resolve();

  /**
   * The connection a tool call works on. Injected: the connection as given —
   * no `resolve`, no `connect()`, no wrap. Built: the source resolves the
   * settings and the credential with the request's `signal` (its own waits
   * race it), and the connection is built and connected once and kept: it
   * is replaced only when SAP ended its session (`isSpent`: a timeout, a
   * logoff, an administrator). The credential the source answers is put in
   * force on the held connection (`CurrentCredential.take`) — http: the
   * request's; a changed credential (a renewed token, a new basic pair) is
   * the same user, and its next sends carry it in the same SAP session, its
   * locks kept; a credential that is not right is SAP's to answer, and its
   * refusal reaches the caller as it came. On stdio the source answers the
   * same provider for the process's life: a renewed token (refresh, or a
   * new login when the refresh fails) lives inside that provider. The
   * credential renews itself (a 401 reaches its `rejected()`), so nothing is
   * looked up here for refreshing.
   *
   * The connect is shared by every call that asks while it runs, and each
   * caller awaits it to its end whatever its signal says: it is a send on
   * the instance's connection, so a call whose session ended still waits for
   * it, and the instance's close comes after (no logoff under it). A login
   * inside it ends with the session (its party is the call's signal). A
   * success is the instance's connection, kept and used by the next call; it
   * is closed only by the instance's terminal close.
   *
   * Every connection it returns is a use the caller must end with exactly
   * one `connectionReleased(connection)`.
   */
  protected async getConnection(signal: AbortSignal): Promise<IAbapConnection> {
    const context = this.connectionContext;
    if (!context) {
      throw new Error(
        'Connection context not set. Call setConnectionContext() first.',
      );
    }
    // The one kind first: every call, a registry's own callback and the
    // debugger's sends alike take their connection here — no kind, or a
    // host's connection of another kind, is refused before anything is
    // resolved, built or used.
    const refused = this.kindRefusal();
    if (refused !== undefined) throw refused;
    if (context.kind === 'injected') {
      // The host's connection, as given: its parameters are made before the
      // first tool on it runs (`systemBeforeTool`).
      throwIfRequestAborted(signal);
      return context.connection;
    }

    throwIfRequestAborted(signal);
    const resolved = await context.source.resolve(signal);
    let held = this.built;
    if (!held || (held.ready !== undefined && isSpent(held.ready))) {
      // None yet, or a session SAP already ended: the connection is
      // replaced, and the replaced one ends with its logoff — once no call
      // works on it any more. Its locks ended with the session.
      // The parameters are the destination's — the credential and the
      // target system they were made for — not the session's: a
      // replacement for the same ones has them at birth (`buildConnection`)
      // and asks nothing.
      if (held) this.retire(held);
      // The first birth, when it is to take up the destination's leftover
      // session (`restoreAtFirstBirth`), chooses as a start does; any
      // other is a logon.
      held =
        this.restoreAtFirstBirth && !this.bornOnce
          ? this.birthEntry(resolved).entry
          : this.buildConnection(resolved, (born) => this.logOn(born));
    } else {
      // The held connection takes the source's credential (http: the
      // request's): the next sends carry it, in the same SAP session.
      held.credential.take(resolved.credential);
    }
    // This call is the entry's user from now on — counted before the await,
    // so a replacement in between cannot end the connection under it.
    held.users += 1;
    let connection: IAbapConnection;
    try {
      // Awaited whatever the signal says: the connect is a send on the
      // instance's connection. The instance close and the process shutdown
      // do not wait for it: they log the connection off at once, under it.
      // A login inside it ends with the session: its party is the call's
      // signal.
      connection = await held.connection;
    } catch (error) {
      this.release(held);
      throw error;
    }
    this.bornOnce = true;
    this.entries.set(connection, held);
    this.systemContexts.set(connection, resolved.systemContext);
    return connection;
  }

  /**
   * The approved git endpoints of the call in progress (spec §5.2): the
   * request's own `x-abapgit-*` headers when it states them, else the
   * host's configured ones.
   */
  protected abapGitEndpointsOfCall(): CallEndpoints {
    return endpointsOfCall(this.abapGitEndpoints);
  }

  /** What the abapGit admission's raw steps read of the instance. */
  private rawAdmissionContext(): RawAdmissionContext {
    const environment = statedEnvironment(this.statedSystemType());
    return {
      kind:
        environment === 'cloud'
          ? 'cloud'
          : environment === 'onprem'
            ? 'onprem'
            : undefined,
      deniedAction: (call) => this.deniedAbapGitAction(call),
    };
  }

  /**
   * A compact abapGit call's denied action: the tool's registered schema
   * (narrowed by the denied actions) refusing its `action`, in the words a
   * narrowed call answers; `undefined` otherwise.
   */
  private deniedAbapGitAction(call: AbapGitCall): string | undefined {
    return deniedActionIn(this.abapGitSchemas)(call);
  }

  /** Whether the system `connection` reaches may be sent an abapGit call, by its system key (`abapGitServedBy`). */
  private async abapGitServedOn(connection: IAbapConnection): Promise<boolean> {
    return this.abapGitServedBy(await this.systemKeyOf(connection));
  }

  /**
   * Whether the system named `system` may be sent an abapGit call: its
   * capability map's answer (the owner's, built from the discovery its
   * logon read; `abapGitServedIn`) — refused only where the map reads
   * `abapgit/repos` not served. No discovery is read for it.
   */
  private abapGitServedBy(system: string | undefined): Promise<boolean> {
    return Promise.resolve(
      abapGitServedIn(
        system === undefined
          ? UNKNOWN_CAPABILITIES
          : this.adtHeaderPairs.capabilities(system),
      ),
    );
  }

  /**
   * The key of the system `connection` reaches: a built one's destination
   * target (`adtSystemKey`); an injected one's `["http", <URL>, ""]` when it
   * answers a URL, else the `system` its host states; `undefined` when none
   * can be named.
   */
  private async systemKeyOf(
    connection: IAbapConnection,
  ): Promise<string | undefined> {
    const built = this.destinationOf.get(connection);
    if (built !== undefined) return built.target;
    const context = this.connectionContext;
    if (context?.kind !== 'injected') return undefined;
    let url: string | undefined;
    try {
      url = await connection.getBaseUrl();
    } catch {
      return context.system;
    }
    return url === undefined
      ? context.system
      : JSON.stringify(['http', withoutTrailingSlashes(url.trim()), '']);
  }

  /**
   * The instance's main flow: the calls that work on its connection, one
   * after another. Resolves with the call's `leave` once every call queued
   * before it has left; no timeout on the wait. A client's cancel aborts
   * nothing (`trackCall`): the call keeps its place. A call whose session
   * ended while it waits (its signal aborted) leaves the queue at once — its
   * place passes on, and it ends without reaching its tool. The process
   * shutdown (stdio's client close included) interrupts every call — the
   * queued ones leave without sending — and logs the connector off at once,
   * under the running call (`logOffAtOnce`); a transport's close ends the
   * session, so its queued calls leave too.
   */
  private enterMainFlow(signal: AbortSignal): Promise<() => void> {
    const before = this.mainFlow;
    let leave: () => void = () => {};
    const mine = new Promise<void>((resolve) => {
      leave = resolve;
    });
    this.mainFlow = before.then(() => mine);
    return raceRequestSignal(before, signal).then(
      () => leave,
      (error: unknown) => {
        leave();
        throw error;
      },
    );
  }

  /**
   * Each connection's parameters, as kept (`knowParameters`): what the
   * rules made, or the information. A connection without an entry has none
   * made yet (or none kept), and its next call makes them.
   */
  private readonly systems = new WeakMap<object, KnownParameters>();

  /**
   * The record of each destination: the resolved credential object, then
   * the target system (`targetOf`). The same credential on the same system
   * has the same parameters, whichever session made them: a new session of
   * them is never asked again. Its batch availability is kept beside them,
   * learned once per destination (`BatchAvailability`).
   */
  private readonly destinationSystems = new WeakMap<
    IAuthProvider,
    Map<string, DestinationRecord>
  >();

  /** The destination each built connection was born for (`buildConnection`). */
  private readonly destinationOf = new WeakMap<object, Destination>();

  /** The information a connection was born with (a leftover's file). */
  private readonly bornSystems = new WeakMap<object, KnownSystemContext>();

  /** A destination's parameters, when already known. */
  private destinationSystem(
    credential: IAuthProvider,
    target: string,
  ): KnownParameters | undefined {
    return this.destinationSystems.get(credential)?.get(target)?.known;
  }

  /** A destination's record, made on first use. */
  private destinationRecord(destination: Destination): DestinationRecord {
    let targets = this.destinationSystems.get(destination.credential);
    if (targets === undefined) {
      targets = new Map<string, DestinationRecord>();
      this.destinationSystems.set(destination.credential, targets);
    }
    let record = targets.get(destination.target);
    if (record === undefined) {
      record = { batchAvailability: createBatchAvailability() };
      targets.set(destination.target, record);
    }
    return record;
  }

  /**
   * The batch availability of the destination `connection` was born for
   * (`buildConnection`); `undefined` for a connection with no destination
   * (a host's injected one).
   */
  /**
   * The `SearchSource` strategies and the envelope bound this server was
   * given, for every context it builds: a field per one given, none for one
   * absent (the handler's default — for the bound, none — then answers).
   */
  private searchStrategies(): Pick<
    HandlerContext,
    | 'sapAnswerStrategy'
    | 'lineMatchStrategy'
    | 'codeAnalyzer'
    | 'partsPerEnvelope'
    | 'requestsInFlight'
    | 'sqlLineBreak'
  > {
    return {
      ...(this.sourcePartsAnalyzer !== undefined && {
        codeAnalyzer: this.sourcePartsAnalyzer,
      }),
      ...(this.envelopeBound !== undefined && {
        partsPerEnvelope: this.envelopeBound,
      }),
      ...(this.inFlightBound !== undefined && {
        requestsInFlight: this.inFlightBound,
      }),
      ...(this.statementLineBreak !== undefined && {
        sqlLineBreak: this.statementLineBreak,
      }),
      ...(this.searchSapAnswers !== undefined && {
        sapAnswerStrategy: this.searchSapAnswers,
      }),
      ...(this.searchLineMatch !== undefined && {
        lineMatchStrategy: this.searchLineMatch,
      }),
    };
  }

  /**
   * The read buffer for a context of the instance's own call: the
   * instance's buffer under one scope, the instance's own
   * (`readBufferScope`) — the host decides who reaches an instance (a kept
   * Streamable HTTP instance is reached by its handle, the stdio process
   * serves its own calls), or the scope the host gave
   * (`readBufferScope`: an embedder's long session, shared by its instances).
   * None when the instance has no scope (no buffer of its own and none
   * given), and none for a
   * call of an instance that holds no state when the host stated
   * `readBufferOnlyWhileHolding` (Streamable HTTP: a one-request call reads
   * whole). A recorded call's context (batch mode, an envelope) is built
   * without it (`withoutReadBuffer`).
   */
  private readBufferContext(): Pick<HandlerContext, 'readBuffer'> {
    if (this.readBufferScope === undefined) return {};
    if (this.readBufferOnlyWhileHolding && !this.holdsState()) return {};
    return { readBuffer: this.readBufferScope };
  }

  private batchAvailabilityOf(
    connection: object,
  ): BatchAvailability | undefined {
    const destination = this.destinationOf.get(connection);
    return destination === undefined
      ? undefined
      : this.destinationRecord(destination).batchAvailability;
  }

  /**
   * At a connection's logon, the system's discovery, once per system
   * (`readSystemDiscovery`). What it decides (`discoveredPairs.ts`) is
   * adopted for the system, so every tool sends it and none reads the
   * discovery during a call. A discovery already adopted for the system is
   * not read again. Whether it serves abapGit is read from its capability
   * map (`abapGitServedBy`), so an abapGit call reads no discovery of its own.
   * One that cannot be read, or answers no collection, keeps today's
   * defaults: a log line says so, and the next logon reads again. It never
   * fails the logon.
   */
  private async discoverAtLogon(
    connection: IAbapConnection,
    system: string,
  ): Promise<void> {
    if (this.adtHeaderPairs.discovered(system)) return;
    const discovery = await readSystemDiscovery(connection, this.logger);
    if (discovery === undefined) {
      try {
        this.logger?.warn?.(
          'The system discovery could not be read at logon: the default ADT header pairs stay for this system.',
        );
      } catch {
        // A logger that throws fails no logon.
      }
      return;
    }
    this.adtHeaderPairs.adopt(system, discovery);
  }

  /**
   * The header pairs of the system `connection` talks to: its destination's
   * target system (credentials aside), else the connection itself (a
   * host's injected one).
   */
  private adtHeadersOf(connection: object): AdtHeaderPort {
    const destination = this.destinationOf.get(connection);
    return destination === undefined
      ? this.adtHeaderPairs.forConnection(connection)
      : this.adtHeaderPairs.forSystem(destination.target);
  }

  /**
   * The capability map of the system `connection` reaches, by its system
   * key (`systemKeyOf`): built once per system with the header pairs, from
   * the one discovery its logon read (`discoverAtLogon`), and shared by
   * every destination to that system. Every capability `unknown` where no
   * key or no discovery is known. It sends nothing.
   */
  private async capabilitiesOf(
    connection: IAbapConnection,
  ): Promise<CapabilityMap> {
    const system = await this.systemKeyOf(connection);
    return system === undefined
      ? UNKNOWN_CAPABILITIES
      : this.adtHeaderPairs.capabilities(system);
  }

  /**
   * Keeps `known` as `connection`'s parameters — and its destination's
   * (credential and target system), so a new session of the same ones needs
   * nothing made — and, when they came with the information, that in its
   * runtime file when the instance keeps one (a resume then needs no
   * lookup).
   */
  private knowParameters(connection: object, known: KnownParameters): void {
    this.systems.set(connection, known);
    const destination = this.destinationOf.get(connection);
    if (destination !== undefined) {
      this.destinationRecord(destination).known = known;
    }
    if (known.information !== undefined) {
      this.leftoverSessions?.describeSystem(connection, known.information);
    }
  }

  /**
   * What `connection` states for its parameters, as the call that makes
   * them sees it: a built connection's destination — its stated
   * responsible (the request's headers, its own `SAP_RESPONSIBLE`, the
   * process's), its login (its settings' `SAP_USERNAME`, else its source's
   * `x-sap-login`), its master system —; a host's connection's
   * (`statedCallOf`). The kind is the connection's (`systemKindOf`). Both
   * read inside what the connection's calls enter as stated
   * (`statedContextOf`), the instance's `systemContext` included: an
   * injected connection's rules see it as a built one's do.
   */
  private statedCall(connection: IAbapConnection): SystemCall {
    const warn = (message: string) => this.logger?.warn?.(message);
    const destination = this.destinationOf.get(connection);
    if (destination === undefined) {
      return withDestinationSystemContext(
        this.statedContextOf(connection),
        () => ({ ...statedCallOf(connection, this.systemType), warn }),
      );
    }
    return withDestinationSystemContext(
      this.statedContextOf(connection),
      () => ({
        kind: systemKindOf(connection, process.env, this.systemType),
        responsible: statedResponsibleOf(destination.responsible),
        login: destination.user,
        masterSystem: getStatedSystemContext().masterSystem,
        warn,
      }),
    );
  }

  /**
   * `connection`'s parameters from `lookup` (made by the rules, else the
   * information); kept when they are (`knowParameters`). A refusal of the
   * rules is thrown, and nothing is kept.
   */
  private parametersFrom(
    connection: IAbapConnection,
    lookup: SystemLookup,
  ): ResolvedSystemContext {
    const made = parametersOf(lookup, this.systemContextRules, () =>
      this.statedCall(connection),
    );
    if (made.kept) {
      this.knowParameters(connection, {
        parameters: made.parameters,
        information: lookup.system ?? undefined,
      });
    }
    return made.parameters;
  }

  /**
   * `connection`'s parameters, made when none are known: its system asked
   * (the resolver), then the rules (`parametersOnce`; concurrent askers
   * share one request). Kept when they are (`knowParameters`), so a later
   * call sends nothing. A credential failure is the call's as it came, and
   * a refusal of the rules the call's; nothing is kept. `undefined`: nothing
   * to make (no resolver).
   */
  private async requireSystem(
    connection: IAbapConnection,
  ): Promise<ResolvedSystemContext | undefined> {
    const resolver = this.systemContextResolver;
    if (resolver === null) return undefined;
    const known = this.systems.get(connection);
    if (known !== undefined) return known.parameters;
    // Awaited whatever the signal says: the lookup is a send on the
    // instance's connection, and the call — its turn in the main flow, its
    // tracking — lasts until it settled, so nothing overlaps it and no
    // logoff comes under it when the session ends.
    const made = await parametersOnce(
      resolver,
      connection,
      this.systemContextRules,
      () => this.statedCall(connection),
    );
    if (made.kept) {
      this.knowParameters(connection, {
        parameters: made.parameters,
        information: made.lookup.system ?? undefined,
      });
    }
    return made.parameters;
  }

  /**
   * Before a tool runs on `connection`: its parameters — known with the
   * connection (made at its birth), else made now (a host's connection, or
   * none kept) — never after the tool, so no tool runs twice. A call that
   * holds the main flow makes them there; one outside it (a background run,
   * a long read, a debugger tool) takes a turn in the flow for the lookup
   * alone, so nothing is sent on the instance's connection outside it.
   * Answers the connection the tool runs on and its parameters
   * (`requireSystem`).
   */
  private async systemBeforeTool(
    connection: IAbapConnection,
    holdsFlow: boolean,
    signal: AbortSignal,
    taken: (connection: IAbapConnection | undefined) => void,
  ): Promise<{
    connection: IAbapConnection;
    system: ResolvedSystemContext | undefined;
  }> {
    if (this.systemContextResolver === null) {
      return { connection, system: undefined };
    }
    // Known: nothing is sent, so no turn in the flow is needed.
    if (holdsFlow || this.systems.get(connection) !== undefined) {
      return { connection, system: await this.requireSystem(connection) };
    }
    const leave = await this.enterMainFlow(signal);
    try {
      // Its turn came: the connection taken before the wait may be one whose
      // session SAP lost meanwhile. Given back and taken again, inside the
      // flow, before asking — as a queued call does.
      let current = connection;
      if (this.isStaleBuilt(current)) {
        taken(undefined);
        this.connectionReleased(current);
        current = await this.getConnection(signal);
        taken(current);
      }
      return {
        connection: current,
        system: await this.requireSystem(current),
      };
    } finally {
      leave();
    }
  }

  /**
   * Whether `connection`, taken before its call waited in the main flow, is
   * no longer usable once the call's turn came: one this instance built (not
   * a host's) whose session SAP already lost — the next `getConnection`
   * replaces it. Nothing else replaces the instance's connection: a
   * changed credential is put in force on it (`getConnection`).
   */
  private isStaleBuilt(connection: IAbapConnection): boolean {
    if (this.connectionContext?.kind !== 'built') return false;
    if (!this.entries.has(connection)) return false;
    return isSpent(connection);
  }

  /**
   * Runs `fn` with this instance's flow marked held — on `connection`, the
   * connection the holding call works on — when `holds`.
   */
  private inHeldFlow<T>(
    holds: boolean,
    connection: IAbapConnection | undefined,
    fn: () => T,
  ): T {
    if (!holds || connection === undefined) return fn();
    const held = new Map(heldFlows.getStore() ?? []);
    held.set(this, connection);
    return heldFlows.run(held, fn);
  }

  /**
   * A send on the instance's connection made outside a tool's own run — an
   * identity lookup (`systeminformation`) of the background-run tools, or of
   * the debugger. `send` is handed the
   * connection to send on, and captures none of its own: inside a call that
   * holds the flow it runs directly, on the connection that call holds;
   * outside, it takes its turn in the main flow and then takes the
   * instance's connection (`getConnection`, inside the flow — so a session
   * the call ahead lost is replaced first), given back when it is done.
   */
  protected async onMainConnection<T>(
    signal: AbortSignal,
    send: (connection: IAbapConnection) => Promise<T>,
  ): Promise<T> {
    const held = heldFlows.getStore()?.get(this);
    // Held without a connection: the turn is this call's already.
    if (held === null) return this.sendInTurn(signal, send);
    if (held !== undefined) return send(held);
    // Its turn: no timeout; a wait whose session ended leaves at once.
    const leave = await this.enterMainFlow(signal);
    try {
      return await this.sendInTurn(signal, send);
    } finally {
      leave();
    }
  }

  /**
   * Inside a turn of the main flow: `send` on the instance's connection,
   * taken now (`getConnection`) and given back when it is done.
   */
  private async sendInTurn<T>(
    signal: AbortSignal,
    send: (connection: IAbapConnection) => Promise<T>,
  ): Promise<T> {
    const connection = await this.getConnection(signal);
    try {
      return await this.inHeldFlow(true, connection, () => send(connection));
    } finally {
      this.connectionReleased(connection);
    }
  }

  /**
   * Runs `fn` with this instance's flow marked held without a connection:
   * a send made from within (`onMainConnection`) takes the instance's
   * connection inside this turn instead of queueing behind it.
   */
  private inHeldTurn<T>(fn: () => T): T {
    const held = new Map(heldFlows.getStore() ?? []);
    held.set(this, null);
    return heldFlows.run(held, fn);
  }

  /**
   * A call is done with the connection `getConnection` handed it: a
   * replaced one with no call left ends with its logoff. Called **exactly
   * once per `getConnection`** that returned a connection: the tool wrapper
   * does; a subclass that calls `getConnection` itself does too. A missing
   * release keeps a replaced connection open until the terminal close; a
   * second one would end it under another call.
   */
  protected connectionReleased(connection: IAbapConnection): void {
    const entry = this.entries.get(connection);
    if (entry !== undefined) this.release(entry);
  }

  private release(entry: BuiltConnection): void {
    if (entry.users > 0) entry.users -= 1;
    if (entry.users === 0 && entry.retired && entry.ready !== undefined) {
      void endConnection(entry.ready);
    }
  }

  /** A built connection replaced: ended now, or when its last call ends. */
  private retire(entry: BuiltConnection): void {
    if (this.built === entry) this.built = undefined;
    entry.retired = true;
    // The locks the instance held in that session end with it.
    if (entry.ready !== undefined) this.heldLocks.mainSessionEnded();
    entry.connection.then(
      (connection) => {
        if (entry.users === 0) void endConnection(connection);
      },
      () => undefined, // a failed connect was ended where it failed
    );
  }

  /**
   * The instance's connection is born: `birth` makes it — a logon
   * (`logOn`), or a leftover session taken up at a stdio start
   * (`resumedSession`) — and it is kept as `built` for `credential`, with
   * its parameters made together with it: the file's information (the
   * rules read it, nothing is sent); else its destination's when already
   * known for the same credential and target system — a replacement after
   * a lost session, a new logon after a gone leftover —; else its system
   * asked and the rules applied (`requireSystem`). A credential failure or
   * a refusal of the rules fails the birth: nothing is kept, the
   * connection ends (`failed`: its logoff, by default) and the next call
   * makes a new one. Set as `built` in the turn it is called, so every call
   * that asks for a connection meanwhile waits for this one.
   */
  private buildConnection(
    resolved: ResolvedConnection,
    birth: (born: ResolvedConnection) => Promise<IAbapConnection>,
    failed: (connection: IAbapConnection) => Promise<void> = (connection) =>
      endConnection(connection),
    kept: (connection: IAbapConnection) => void = () => {},
  ): BuiltConnection {
    const credential = resolved.credential;
    const destination: Destination = {
      credential: credential.provider,
      target: targetOf(resolved.settings),
      user: resolved.settings.username ?? resolved.systemContext?.login,
      responsible: resolved.systemContext?.responsible,
    };
    // The connection presents the credential in force: this one, until a
    // call puts another in force (`getConnection`).
    const current = new CurrentCredential(credential);
    const connecting = (async () => {
      const connection = await birth({
        ...resolved,
        credential: heldCredential(current),
      });
      this.destinationOf.set(connection, destination);
      this.systemContexts.set(connection, resolved.systemContext);
      try {
        const born = this.bornSystems.get(connection);
        const known = this.destinationSystem(
          destination.credential,
          destination.target,
        );
        if (born !== undefined) {
          // The birth knew it (a leftover's file): read by the rules.
          this.parametersFrom(connection, { system: born });
        } else if (known !== undefined) {
          this.knowParameters(connection, known);
        } else {
          await this.requireSystem(connection);
        }
        await this.discoverAtLogon(connection, destination.target);
      } catch (error) {
        await failed(connection);
        throw error;
      }
      // Born whole, its parameters made: the instance's from here on.
      kept(connection);
      return connection;
    })();
    const entry: BuiltConnection = {
      credential: current,
      connection: connecting,
      users: 0,
      retired: false,
    };
    // Ready once connected: set before anyone who waits for the connection
    // is answered (the first reaction registered on it).
    connecting.then(
      (connection) => {
        entry.ready = connection;
        // Born: the keep-alive ticks from now on (one timer per instance).
        this.armKeepAlive();
      },
      () => undefined,
    );
    this.built = entry;
    // A completed connect stays the instance's whoever still waits for it
    //; a failed one is not kept: the next call connects again.
    entry.connection.catch(() => {
      if (this.built === entry) this.built = undefined;
    });
    return entry;
  }

  /**
   * A logon: the connection built from `resolved` and connected; once
   * connected, its session is kept in a runtime file when the instance keeps
   * them (`sessionOf`).
   */
  private async logOn(resolved: ResolvedConnection): Promise<IAbapConnection> {
    const connection = await this.connectedLogon(resolved);
    const identity = this.sessionOf(resolved);
    if (identity !== undefined) {
      this.leftoverSessions?.track(connection, 'built', identity);
    }
    return connection;
  }

  /**
   * What `connection`'s calls enter as stated: its destination's own
   * context, and the instance's `systemContext` for the keys it lacks.
   */
  private statedContextOf(
    connection: IAbapConnection,
  ): DestinationSystemContext | undefined {
    const destination = this.systemContexts.get(connection);
    if (this.instanceSystemContext === undefined) return destination;
    return { ...this.instanceSystemContext, ...destination };
  }

  /**
   * The system type this instance states: the one fixed at construction
   * ({@link systemType}). The one place the listing, the calls and the
   * connections it builds read it.
   */
  private statedSystemType(): string | undefined {
    return this.systemType;
  }

  /**
   * Why a call on this instance cannot run, before its connection is taken
   * (`undefined`: it can): no kind — `system_type_required`; a connection
   * the host injected whose recorded kind (the factory's record) or
   * declared kind (`declareSystemKind`) is not the instance's —
   * `system_type_conflict`. Nothing is re-read per call: the instance's
   * kind is the one kind of its listing, its checks and its dispatch.
   */
  private kindRefusal(): ServerRefusal | undefined {
    // No source of connections (stdio's inspection-only mode): the call is
    // the instance's own to refuse (`getConnection`).
    if (this.connectionContext === null) return undefined;
    const kind = statedSystemKind(this.systemType);
    if (kind === undefined) return new ServerRefusal('system_type_required');
    const context = this.connectionContext;
    return context?.kind === 'injected'
      ? admitOnKind(context.connection, kind)
      : undefined;
  }

  /**
   * The kind of a connection this instance builds ({@link statedSystemType});
   * refused `system_type_required` when none is stated, before anything is
   * built or sent.
   */
  private builtKind(): AbapSystemKind {
    const kind = statedSystemKind(this.statedSystemType());
    if (kind === undefined) throw new ServerRefusal('system_type_required');
    return kind;
  }

  /** A connection built from `resolved`, owned as `built`, and connected with its logon. */
  private async connectedLogon(
    resolved: ResolvedConnection,
  ): Promise<IAbapConnection> {
    // A closed instance logs on nowhere: nothing is built or sent.
    refuseIfClosed(this);
    // Built for the instance's kind, with its logger; its requests marked
    // for the keep-alive (`withRequestMark`).
    const connection = withRequestMark(
      createAbapConnection(
        resolved.settings,
        resolved.credential,
        this.logger,
        undefined,
        undefined,
        this.builtKind(),
      ),
    );
    // The instance's own from here on: it ends with a logoff.
    own(connection, { owner: this, role: 'built' });
    // Establish session (CSRF token + cookies) before first request.
    // RFC needs this for the stateful session; HTTP needs it because some
    // SAP systems reject the very first request (403) when no session
    // cookie is present.
    try {
      await connection.connect();
    } catch (error) {
      // A failed connect is not kept, and still ends with its one
      // `disconnect()` (connection 16 logs off a session it received).
      await endConnection(connection);
      // A connect the instance's close cut short: the close's refusal.
      refuseWhenClosed(connection);
      throw error;
    }
    // Closed while it connected: its close swept it; it is not handed out.
    refuseWhenClosed(connection);
    return connection;
  }

  /**
   * A leftover session taken up at a stdio start (`bornAtStart`): the
   * connection built from `resolved` on the
   * session's cookies (connection 17's `session`) — `connect()` logs on
   * nowhere and asks SAP, without the credential, whether the session lives.
   * Alive: picked up. SAP answering it is gone (`sessionGone`): that
   * instance is spent and logged nothing on — connection's "a new session is
   * a new instance" — so a new one is built with the normal logon, with the
   * process's settings and credential, and starts a new session;
   * `outcome.session` says which. Either way the file becomes this
   * process's under the same handle (`adopt`, rewritten with the
   * connection's cookies) only once the birth is whole, its parameters made
   * (`birthEntry`); a birth that fails after this gives the file back. The system
   * information the file carries is the connection's (same destination, same
   * system): nothing is looked up. Any other failure — the old session's
   * answer or the new logon's — is the start's, as SAP gave it, and gives
   * the file back as a leftover. So does a close (the process shutdown, the
   * instance's) that latched while either connected: the connection is not
   * adopted, and the start is refused (`refuseWhenClosed`).
   */
  private async resumedSession(
    resolved: ResolvedConnection,
    owner: LeftoverSessions,
    claimed: ClaimedSession,
    identity: SessionIdentity,
    outcome: { session?: 'picked_up' | 'new' },
  ): Promise<IAbapConnection> {
    let connection: IAbapConnection;
    try {
      connection = withRequestMark(
        createAbapConnection(
          resolved.settings,
          resolved.credential,
          this.logger,
          undefined,
          claimed.cookies,
          this.builtKind(),
        ),
      );
    } catch (error) {
      owner.release(claimed);
      throw error;
    }
    // The instance's own from here on, like any built connection. A
    // closed owner refuses it: the claimed file is given back as a leftover.
    try {
      own(connection, { owner: this, role: 'built' });
    } catch (error) {
      owner.release(claimed);
      throw error;
    }
    try {
      await connection.connect();
    } catch (error) {
      // Spent either way; connection logs nothing off for a session it
      // did not take.
      await endConnection(connection);
      const sap = sapAnswerOf(error);
      if (sap === undefined || !sessionGone(sap.status)) {
        owner.release(claimed);
        throw error;
      }
      let fresh: IAbapConnection;
      try {
        fresh = await this.connectedLogon(resolved);
        // Closed since the logon settled: its close swept it; not adopted.
        refuseWhenClosed(fresh);
      } catch (logonError) {
        owner.release(claimed);
        throw logonError;
      }
      if (claimed.system !== undefined)
        this.bornSystems.set(fresh, claimed.system);
      outcome.session = 'new';
      return fresh;
    }
    // Closed while it connected (the process shutdown, the instance's
    // close): its close swept it. Not adopted, not handed out; the claimed
    // file is given back as a leftover.
    try {
      refuseWhenClosed(connection);
    } catch (error) {
      owner.release(claimed);
      throw error;
    }
    if (claimed.system !== undefined)
      this.bornSystems.set(connection, claimed.system);
    outcome.session = 'picked_up';
    return connection;
  }

  /**
   * stdio: the instance's connection born at the process's start, before
   * its transport opens. The one leftover session of the destination
   * (`claimTheOne`: a dead process's, role `built`) is taken up
   * (`resumedSession`); none, or more than one — none picked, they stay for
   * the list and the logoff — is a normal logon. Its parameters
   * are made with it (`buildConnection`): from the file's information when
   * it carries it, else its system asked — the rules (a host's) read it
   * once, here. Any failure is thrown for the start to end the
   * process with; a logon made for it is logged off first, a picked-up
   * session is left as it is (its file is a leftover again once the process
   * ended). A tool call after the start runs on this connection: the
   * source answers the same credential for the process's life.
   */
  protected async bornAtStart(signal: AbortSignal): Promise<StartedConnection> {
    const context = this.connectionContext;
    if (context?.kind !== 'built') {
      throw new Error(
        'Connection context not set. Call setConnectionContext() first.',
      );
    }
    // The one kind, as at every connection handed out (`getConnection`):
    // none is refused before the source is resolved or anything is built.
    const refused = this.kindRefusal();
    if (refused !== undefined) throw refused;
    throwIfRequestAborted(signal);
    const resolved = await context.source.resolve(signal);
    const { entry, claimed, outcome } = this.birthEntry(resolved);
    // Its parameters are made with it (`buildConnection`): a refusal of the
    // rules ends the start.
    const connection = await entry.connection;
    try {
      // Closed meanwhile (during the birth): the start is refused —
      // the launcher never opens the transport — and the close's sweep has
      // the connection's logoff.
      refuseWhenClosed(connection);
    } catch (error) {
      if (this.built === entry) this.built = undefined;
      if (outcome.session !== 'picked_up') await endConnection(connection);
      throw error;
    }
    this.bornOnce = true;
    return claimed === undefined
      ? { session: 'logged_on' }
      : { session: outcome.session ?? 'picked_up', handle: claimed.handle };
  }

  /**
   * A birth that may take up a leftover session — a stdio start's, or the
   * first one a call makes with `restoreAtFirstBirth`: the destination's one
   * leftover session (`claimTheOne`: a dead process's, role `built`) is
   * taken up (`resumedSession`); none, or more than one, is a logon. A
   * failed take-up gives the claimed file back (`resumedSession`), so the
   * next birth claims it again. Answers the entry, the claim and its
   * outcome.
   */
  private birthEntry(resolved: ResolvedConnection): {
    entry: BuiltConnection;
    claimed: ClaimedSession | undefined;
    outcome: { session?: 'picked_up' | 'new' };
  } {
    const owner = this.leftoverSessions;
    const identity = this.sessionOf(resolved);
    const claimed =
      owner !== undefined && identity !== undefined
        ? owner.claimTheOne(identity)
        : undefined;
    const outcome: { session?: 'picked_up' | 'new' } = {};
    const entry =
      claimed !== undefined && owner !== undefined && identity !== undefined
        ? this.buildConnection(
            resolved,
            (born) =>
              this.resumedSession(born, owner, claimed, identity, outcome),
            // A birth that failed after the take-up (its parameters). The
            // session taken up is left as it is and its file given back — a
            // leftover again at once, for the next birth and the leftover
            // tools, whether or not the process goes on (#353: a deferred
            // server does). A fresh session (the old one was gone) is this
            // process's under the handle until its logoff completed, which
            // deletes the record, as before.
            async (connection) => {
              if (outcome.session === 'picked_up') {
                owner.release(claimed);
                return;
              }
              owner.adopt(claimed, connection, identity);
              await endConnection(connection);
            },
            // Born whole: the file is this process's under the same handle,
            // written with the information its parameters were made from.
            (connection) => {
              owner.adopt(claimed, connection, identity);
              const known = this.systems.get(connection)?.information;
              if (known !== undefined) owner.describeSystem(connection, known);
            },
          )
        : this.buildConnection(resolved, (born) => this.logOn(born));
    return { entry, claimed, outcome };
  }

  /**
   * Registers handlers from registry
   * Wraps handlers to inject connection as first parameter
   *
   * Handler signature: (connection: IAbapConnection, args: any) => Promise<any>
   * Registered as: (args: any) => handler(getConnection(), args)
   *
   * This ensures connection is injected but NOT exposed in MCP tool signature
   */
  protected registerHandlers(handlersRegistry: IHandlersRegistry): void {
    this.registeredFrom = handlersRegistry;
    // Get handler groups from registry
    if (isCompositeRegistry(handlersRegistry)) {
      const registered = handlersRegistry.getHandlerGroups();
      const inferred = this.withRunTools(registered).slice(registered.length);
      inferred.push(...this.resourceGroups());
      this.registeredAccess = {
        may: handlersRegistry.accessMay(),
        ceiling: handlersRegistry.hasModelCeiling(),
      };
      this.builtProviderView = undefined;
      const groups = [
        ...registered,
        ...(handlersRegistry.filterImplicitGroups?.(inferred) ?? inferred),
      ];
      // A script view (a script-only list or a model ceiling): what a
      // script may call, the inferred groups filtered by its own policy
      // (script-only spec §6). Absent: the model's map serves both.
      const scriptRegistered = handlersRegistry.getScriptHandlerGroups();
      const scriptGroups =
        scriptRegistered === undefined
          ? undefined
          : [
              ...scriptRegistered,
              ...(handlersRegistry.filterImplicitScriptGroups?.(inferred) ??
                inferred),
            ];
      this.registerSiteGroups(groups, scriptGroups, true);
      const filterImplicit = (implicit: IHandlerGroup[]) =>
        handlersRegistry.filterImplicitGroups?.(implicit) ?? implicit;
      this.describeLibraryScripts();
      this.joinScriptFind(filterImplicit);
      this.listProvidedPrompts();
      this.registerGuideTools(
        filterImplicit,
        scriptGroups !== undefined,
        new Set(),
      );
      // The start as a switch registers it: what a failed switch restores.
      this.servedRecipe = {
        groups: registered,
        filterImplicit,
        may: undefined,
        ceiling: handlersRegistry.hasModelCeiling(),
        prompts: this.providerPromptNames,
      };
      this.serveProfileSwitch();
    } else {
      // A registry that registers its own tools: no connection is injected,
      // but every tool it registers goes through the same call tracking —
      // its request signal, the registry of live calls, the request signal
      // scope, the abort check, and its turn in the main flow — as the tools above.
      handlersRegistry.registerAllTools(this.trackingRegistrations(), {
        structuredContent: this.structuredContent,
        readOnlyHint: this.readOnlyHint,
      });
      // The resource tools beside it, where the instance has resource
      // providers (spec §1): through the call site, as a handler group's —
      // the providers read what the registry registered and these.
      // A name the registry already registered stays the registry's: its
      // own tool serves it, and the server adds only the others.
      if (this.resourceProviders.length > 0) {
        this.builtProviderView = undefined;
        this.registerSiteGroups(
          this.resourceGroups(),
          undefined,
          false,
          this.registryToolNames,
        );
        this.registerGuideTools(
          (guideGroups) => guideGroups,
          false,
          this.registryToolNames,
        );
      }
    }
    this.serveNativeResources();
    this.declareOwnPrompts();
  }

  /**
   * The scripts `FindScript` lists, and the section naming it on the model's
   * run tools (`RunScript`, `RunScripts`,
   * compact `HandlerScript` `run`, `HandlerScript` `run`), once the other tools
   * are registered and the view can be built: the scripts the providers
   * serve in that view (`scriptInterfaces`), generated from their typed
   * headers (`librarySection`) — the tool list is what a model always
   * reads. None where no provider serves a script in this view. The
   * registered description and the view's tool are both updated, before
   * the guide tools read the view. A registry that registers its own tools
   * keeps its run tools' descriptions as it registered them.
   */
  private describeLibraryScripts(): void {
    this.servedScripts = [];
    this.servedLibrary = undefined;
    if (this.resourceProviders.length === 0) return;
    if (this.runToolsRegistered.size === 0) return;
    const facts = this.startFacts();
    const library = this.selections.library.take(
      facts,
      () =>
        new SelectedLibrary(
          this.resourceProviders.flatMap(
            (provider) => provider.scriptInterfaces?.(facts.view) ?? [],
          ),
          this.setKind === 'compact',
        ),
    );
    this.servedScripts = library.scripts;
    this.servedLibrary = library;
    for (const [name, registered] of this.runToolsRegistered) {
      const listed = this.modelViewTools.get(name);
      if (listed === undefined) continue;
      const description = library.describe(listed.description);
      if (description === listed.description) continue;
      registered.update({ description });
      // The view's tool as registered now: its schemas still read lazily.
      const tool = redescribed(listed, description);
      this.modelViewTools.set(name, tool);
      if (this.scriptViewTools?.get(name) === listed) {
        this.scriptViewTools.set(name, tool);
      }
      this.builtProviderView = undefined;
    }
  }

  /**
   * FindGuide, ReadGuide and FindTool (owner, 2026-12-13), registered last,
   * once every other tool is and the view is built: each schema lists what
   * the providers serve in that view (their `guidePages` and `toolCards`).
   * Through the model's access filter (`filter`: allow, deny, a model
   * ceiling); never in a script's own view, where one is kept
   * (`scriptView`). None where no provider offers guidance.
   */
  private registerGuideTools(
    filter: (groups: IHandlerGroup[]) => IHandlerGroup[],
    scriptView: boolean,
    taken: ReadonlySet<string>,
  ): void {
    const group = this.guideGroup();
    const help = this.helpSwitch();
    if (group === undefined && help === undefined) return;
    this.builtProviderView = undefined;
    const filtered = group === undefined ? [] : filter([group]);
    this.registerSiteGroups(
      // Compact's switch is HandlerHelp's use_profile, beside every
      // profile as core's UseProfile is: no allow list takes it.
      help === undefined ? filtered : withHelpSwitch(filtered, help),
      scriptView ? [] : undefined,
      false,
      taken,
      true,
    );
  }

  /**
   * Compact's `HandlerScript` with `find` (FindScript's place, spec §7),
   * once the view is built and the scripts are known: where FindScript
   * would be served — a provider, the model's run, a script to find —
   * the registered `HandlerScript` gets `find` through the model's access
   * filter (`filter`, as FindScript went through it), its registration
   * updated in place: its listing, its site tool and the view's tool. A
   * script never calls `find` (`scriptExcludedAction`), so the script's
   * map keeps its tool. Nothing where the filter leaves `find` out.
   */
  private joinScriptFind(
    filter: (groups: IHandlerGroup[]) => IHandlerGroup[],
  ): void {
    if (this.setKind !== 'compact' || this.resourceProviders.length === 0) {
      return;
    }
    const registered = this.modelToolsRegistered.get(HANDLER_SCRIPT);
    const site = this.siteTools.get(HANDLER_SCRIPT);
    if (registered === undefined || site === undefined) return;
    // The providers' scripts as `describeLibraryScripts` selected them: no
    // guide page or card is asked for here.
    const finder = compactScriptFinder({
      scripts: this.servedScripts,
      view: this.providerView(),
      own: this.ownKept(),
    });
    if (finder === undefined) return;
    const joined = filter([
      new JoinedScriptGroup(
        noConnectionContext(),
        withScriptFind(site.entry, finder),
      ),
    ])
      .flatMap((group) => group.getHandlers())
      .find((entry) => entry.toolDefinition.name === HANDLER_SCRIPT);
    if (joined === undefined) return;
    const tool = this.siteToolOf(
      joined,
      statedEnvironment(this.statedSystemType()),
      {
        servesEnvelopes: false,
        served: new Set(this.siteTools.keys()),
        model: true,
        finds: true,
      },
    );
    if (tool === undefined) return;
    // With the library section the run tool carries (`describeLibraryScripts`).
    const listedOnly = this.modelDescriptionOf(tool);
    const description = this.servedLibrary?.describe(listedOnly) ?? listedOnly;
    const inputSchema = tool.site.inputSchema;
    const viewTool = viewToolOf(
      HANDLER_SCRIPT,
      description,
      inputSchema,
      tool.listed.search,
      tool.listed.outputSchema,
    );
    if (!offersValue(viewTool, SCRIPT_FIND_ACTION)) return;
    // The script's map keeps its tool: a script never calls find, and
    // its own view (where one is kept) was decided at the start.
    this.siteTools.set(HANDLER_SCRIPT, tool.site);
    this.modelViewTools.set(HANDLER_SCRIPT, viewTool);
    const listed = this.modelListings.get(HANDLER_SCRIPT);
    // The schema object itself, as `registerTool` took it: `update`'s
    // `paramsSchema` takes a raw shape and would rebuild it without its
    // own rules. `find` is a read: it never takes a hint away.
    registered.inputSchema = inputSchema;
    const annotations = readOnlyHintAnnotations(
      joined.toolDefinition,
      this.readOnlyHint,
    );
    registered.update({
      description,
      ...(annotations === undefined ? {} : { annotations }),
    });
    if (listed !== undefined) {
      this.modelListings.set(HANDLER_SCRIPT, {
        ...listed,
        description,
        inputSchema,
      });
    }
    this.builtProviderView = undefined;
  }

  /** The names the switch's words give its tools: compact's HandlerHelp actions, or core's. */
  private switchNames(): SwitchNames {
    return this.setKind === 'compact'
      ? COMPACT_SWITCH_NAMES
      : CORE_SWITCH_NAMES;
  }

  /**
   * Compact's switch as `HandlerHelp` serves it (`use_profile`); its guide
   * actions are the selected guide group's. `undefined` on core, and where
   * no switch is served (none given, or it offers no profile).
   */
  private helpSwitch(): HelpSwitch | undefined {
    if (this.setKind !== 'compact') return undefined;
    const profiles = this.profileSwitch;
    if (profiles === undefined || !offersSwitch(profiles)) return undefined;
    return {
      // Routed by its state_handle on Streamable HTTP: the instance
      // reached is the long session's.
      call: async (name, signal) => {
        const answer = await this.useProfileCall(name, undefined, signal);
        return {
          content: answer.content.flatMap((item) =>
            item.type === 'text' ? [{ type: 'text', text: item.text }] : [],
          ),
          ...(answer.isError === true ? { isError: true } : {}),
        };
      },
      words: {
        notes: useProfileNotes(
          profiles.fixed,
          this.promptsServed,
          this.stateHandleArgument,
          profiles.takesStored,
        ),
      },
    };
  }

  /** What a selection for the view now is made from. */
  private startFacts(): StartFacts {
    return {
      registry: this.registeredFrom,
      providers: this.resourceProviders,
      view: this.providerView(),
      stateHandle: this.stateHandleArgument,
      profiles: {
        inUse: this.profileInUse(),
        switchable: this.profileSwitch?.fixed ?? [],
        serves: this.profileSwitch?.serves ?? NO_PROFILES.serves,
      },
    };
  }

  /** What the providers offer the guide tools in the provider view now. */
  private guideFacts() {
    const { providers, view } = this.startFacts();
    return {
      pages: providers.flatMap((each) => each.guidePages?.(view) ?? []),
      cards: providers.flatMap((each) => each.toolCards?.(view) ?? []),
      scripts: this.servedScripts,
      view,
      own: this.ownKept(),
    };
  }

  /** Whether the store keeps the user's own guides and scripts for the caller. */
  private ownKept(): { readonly guides: boolean; readonly scripts: boolean } {
    const keeps = (kind: 'guide' | 'script'): boolean =>
      this.scriptRunOwner?.resources !== undefined &&
      offeredResourceKinds(this.resourceScopes).includes(kind);
    return { guides: keeps('guide'), scripts: keeps('script') };
  }

  /**
   * The guide tools' group in the provider view now; `undefined` where no
   * provider offers guidance. Compact's are `HandlerHelp` (its guide
   * actions; `use_profile` is added after the filter) and FindScript.
   */
  private guideGroup(): IHandlerGroup | undefined {
    if (this.resourceProviders.length === 0) return undefined;
    const facts = this.startFacts();
    return this.selections.guides.take(facts, () =>
      this.setKind === 'compact'
        ? compactGuideToolsGroup(
            noConnectionContext(),
            this.guideFacts(),
            undefined,
          )
        : guideToolsGroup(noConnectionContext(), this.guideFacts()),
    );
  }

  /**
   * `UseProfile`, once every other tool is registered: the script's map,
   * where it was the model's, copied first, so it stays what the launch gave
   * whatever a switch registers for the model; then `UseProfile` and the
   * `choose-profile` prompt, through the SDK alone, so no script reaches
   * them. Before the transport opens, so nothing is announced. Nothing where
   * the switch offers no profile.
   */
  private serveProfileSwitch(): void {
    const profiles = this.profileSwitch;
    if (profiles === undefined) return;
    if (!offersSwitch(profiles)) return;
    if (this.scriptSiteTools === undefined) {
      this.scriptSiteTools = new Map(this.siteTools);
      this.scriptAbapGitSchemas = new Map(this.abapGitSchemas);
      this.scriptViewTools = new Map(this.modelViewTools);
    }
    this.profileSwitchServed = true;
    this.declareSwitchCapabilities(profiles);
    this.registerSwitchEntries(profiles);
  }

  /**
   * The capabilities a switch needs, declared before the transport opens:
   * the SDK declares one when its first handler is registered and refuses
   * any declaration once connected ("Cannot register capabilities after
   * connecting to transport"), so a switch registering what the start did
   * not would fail half way. `tools` and `prompts` come with `UseProfile`
   * and `choose-profile`; `completions` the SDK declares with the first
   * prompt holding a completable argument (every closed argument of the
   * prompts, `completion.ts`), which a narrow start may not list. Where a
   * switch may list such a prompt — the operation prompts are served, or a
   * profile lists prompts — one is registered here and removed at
   * once: the SDK keeps its `completion/complete` handler, which answers
   * every prompt listed later. Nothing where a switch lists no prompt.
   */
  private declareSwitchCapabilities(profiles: ToolProfileSwitch): void {
    if (!this.promptsServed) return;
    if (!this.toolPromptsServed && !profiles.listsPrompts) return;
    this.registerPrompt(
      SWITCH_COMPLETIONS_PROMPT,
      { argsSchema: { value: completable(z.string(), () => []) } },
      () => ({ messages: [] }),
    ).remove();
  }

  /**
   * `UseProfile` and the `choose-profile` prompt, through the SDK alone, so
   * no script reaches them; those registered before removed first, so a
   * switch, which registers the model's tools and prompts again, keeps them
   * after the model's, as the start lists them.
   */
  private registerSwitchEntries(profiles: ToolProfileSwitch): void {
    const before = this.switchEntries;
    this.switchEntries = undefined;
    before?.tool?.remove();
    before?.prompt?.remove();
    const names = this.switchNames();
    const description = useProfileDescription(
      profiles.fixed,
      this.promptsServed,
      this.stateHandleArgument,
      profiles.takesStored,
    );
    // No closed list: a stored profile is taken as soon as it is saved.
    const name = z.string().describe(USE_PROFILE_NAME_WORDS);
    // Streamable HTTP: the pool routes the call by its `state_handle`,
    // which the model can send only where the schema declares it.
    // Compact serves the switch in HandlerHelp (use_profile), a site tool.
    const tool =
      this.setKind === 'compact'
        ? undefined
        : this.stateHandleArgument
          ? this.registerTool(
              USE_PROFILE,
              {
                description,
                inputSchema: {
                  name,
                  state_handle: z
                    .string()
                    .optional()
                    .describe(this.stateHandleWords),
                },
              },
              // The call's JSON-RPC id names its wire lines (`wireTrace.ts`).
              (args, { signal, requestId }) =>
                inToolCall(requestId, () =>
                  this.useProfileCall(args.name, args.state_handle, signal),
                ),
            )
          : this.registerTool(
              USE_PROFILE,
              { description, inputSchema: { name } },
              (args, { signal, requestId }) =>
                inToolCall(requestId, () =>
                  this.useProfileCall(args.name, undefined, signal),
                ),
            );
    // The prompt paired with it: listed only where UseProfile is.
    const prompt = this.promptsServed
      ? this.registerPrompt(
          CHOOSE_PROFILE,
          { description: chooseProfileDescription(names) },
          async () => {
            const key = this.callSessionKey();
            const offered = await this.askSwitch(key, () =>
              profiles.offered(key),
            );
            if (offered === undefined) {
              throw new Error(CHOOSE_PROFILE_FAILED_WORDS);
            }
            this.requireLive(key);
            return {
              messages: [
                {
                  role: 'user' as const,
                  content: {
                    type: 'text' as const,
                    text: chooseProfileText(
                      offered,
                      profiles.initial?.name,
                      this.switchRoutes(),
                    ),
                  },
                },
              ],
            };
          },
        )
      : undefined;
    this.switchEntries = { tool, prompt };
  }

  /**
   * `UseProfile { name }` as the model calls it. On Streamable HTTP the
   * switch is the long session's: a call outside one is answered that it
   * needs one; a call whose handle names no open long session of this
   * instance — none, ended, or another one's than the instance's — is not
   * available, as every handle is.
   */
  private async useProfileCall(
    name: string,
    handle: string | undefined,
    signal: AbortSignal,
  ): Promise<CallToolResult> {
    const refused = (text: string): CallToolResult => ({
      content: [{ type: 'text', text }],
      isError: true,
    });
    if (this.admitsByLongSession()) {
      if (!this.requestCarriesHandle) {
        return refused(
          switchNeedsLongSessionWords(
            this.siteTools.has('SessionOpen')
              ? 'SessionOpen'
              : this.siteTools.has('HandlerSession')
                ? 'HandlerSession'
                : undefined,
            this.switchNames(),
          ),
        );
      }
      if (
        !this.inLongSession() ||
        (handle !== undefined && handle !== this.stateHandle)
      ) {
        return refused(STATE_UNAVAILABLE_WORDS);
      }
    }
    let outcome: Awaited<ReturnType<typeof this.useProfile>>;
    try {
      outcome = await this.useProfile(name, signal);
    } catch (error) {
      const refusal = serverRefusalOf(error);
      if (refusal !== undefined) return refused(refusal.words);
      // Any other error is stated nowhere: the SDK would hand its text on.
      this.logger.error('UseProfile: the switch failed: internal error');
      return refused(SWITCH_INTERNAL_ERROR_WORDS);
    }
    if ('refusal' in outcome) return refused(outcome.refusal);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            useProfileAnswer(
              outcome,
              outcome.tools,
              this.switchRoutes(),
              outcome.announced,
            ),
          ),
        },
      ],
    };
  }

  /**
   * The switch to the profile `name`: the model's tools registered again
   * exactly as a start with that profile registers them
   * (`registerModelProfile`); then one `tools/list_changed` where the tool
   * list changed and one `prompts/list_changed` where the prompts did, or
   * where the profile left is a stored one, whose own prompts may go. A
   * switch to the profile served now changes nothing, unless it is a stored
   * one whose list changed since. All or nothing: where
   * any of it throws, what was served before is registered again, nothing
   * is announced, and the answer is a `refusal`, as it is for a name the
   * switch does not take. Else it answers the profile and the model's tools
   * now, by name. Where serving the lists before
   * fails too, the refusal says so and the next switch registers again. An
   * announcement that fails undoes nothing: the rest are made, and the
   * answer says so (`announced`). A
   * store that cannot be read, a session that ended meanwhile and a
   * cancelled `signal` reject, nothing changed.
   *
   * One switch of an instance runs at a time: another called meanwhile is
   * refused at once, nothing read or registered, and the running one goes
   * on as if alone.
   */
  async useProfile(
    name: string,
    signal?: AbortSignal,
  ): Promise<
    | {
        readonly name: string;
        readonly purpose?: string | undefined;
        readonly tools: readonly string[];
        /** Whether everyone who follows the lists was told of their change. */
        readonly announced: boolean;
      }
    | { readonly refusal: string }
  > {
    if (this.switchRunning) {
      return { refusal: switchRunningWords(this.switchNames()) };
    }
    this.switchRunning = true;
    try {
      return await this.switchProfile(name, signal);
    } finally {
      this.switchRunning = false;
    }
  }

  /** The one switch that runs (`useProfile`). */
  private async switchProfile(
    name: string,
    signal: AbortSignal | undefined,
  ): ReturnType<typeof this.useProfile> {
    const profiles = this.profileSwitch;
    if (profiles === undefined) {
      return { refusal: unknownProfileWords(name, []) };
    }
    const key = this.callSessionKey();
    const asked = this.askSwitch(
      key,
      async () =>
        (await profiles.target(key, name)) ?? {
          names: (await profiles.offered(key)).map((each) => each.name),
        },
    );
    // A cancelled switch does not wait for the store: the next may run.
    const target = await (signal === undefined
      ? asked
      : raceRequestSignal(asked, signal));
    if (target === undefined) return { refusal: switchFailedWords(name) };
    // Checked in the turn that registers: no session ends between the two.
    this.requireLive(key);
    if (signal !== undefined) throwIfRequestAborted(signal);
    if ('names' in target) {
      return { refusal: unknownProfileWords(name, target.names) };
    }
    if ('refusal' in target) {
      return { refusal: profileRefusedWords(target.refusal) };
    }
    const { profile, purpose, shows } = target;
    let announced = true;
    // From here to the end in one turn: no other call meets half a switch.
    if (
      name !== this.currentProfile?.name ||
      shows !== this.currentProfile.shows
    ) {
      const toolsBefore = this.modelListing();
      const promptsBefore = this.promptListing();
      const served = this.servedRecipe;
      const inForce = this.currentProfile;
      let refusal: string | undefined;
      this.listsQuiet = true;
      try {
        try {
          this.registerModelProfile(profile, { name, shows }, profiles);
        } catch {
          // What the failed registration held of a tool it did not get
          // to register, forgotten; then what was served before,
          // registered again: it was registered once, so it registers
          // again.
          this.forgetUnregisteredModelTools();
          try {
            if (served !== undefined) {
              this.registerModelProfile(served, inForce, profiles);
            }
            refusal = switchFailedWords(name);
            this.logger.warn(
              `UseProfile: the switch to "${name}" failed; the lists served before are served again`,
            );
          } catch {
            // Served is what the two left: no profile is in force, so the
            // next switch registers whatever it names.
            this.forgetUnregisteredModelTools();
            this.currentProfile = undefined;
            refusal = switchNotUndoneWords(name);
            this.logger.error(
              `UseProfile: the switch to "${name}" failed, and so did serving the lists before it again`,
            );
          }
        }
      } finally {
        this.listsQuiet = false;
      }
      if (refusal === undefined) this.servedRecipe = profile;
      if (this.modelListing() !== toolsBefore) {
        announced = this.announceListChange('tools');
      }
      if (
        this.promptListing() !== promptsBefore ||
        this.ownPromptsMayFollow(inForce, profiles)
      ) {
        announced = this.announceListChange('prompts') && announced;
      }
      if (refusal !== undefined) return { refusal };
    }
    return {
      name,
      purpose,
      // Compact's switch is HandlerHelp's, among the model's tools.
      tools:
        this.setKind === 'compact'
          ? [...this.modelToolsRegistered.keys()]
          : [...this.modelToolsRegistered.keys(), USE_PROFILE],
      announced,
    };
  }

  /**
   * Tells the client and every listener (`onListChanged`) that `list`
   * changed; answers whether each was told. One that throws keeps no other
   * from being told, and its error is stated nowhere.
   */
  private announceListChange(list: 'tools' | 'prompts'): boolean {
    let told = true;
    for (const tell of [
      () =>
        list === 'tools'
          ? this.sendToolListChanged()
          : this.sendPromptListChanged(),
      ...[...this.listChangeListeners].map((listener) => () => listener(list)),
    ]) {
      try {
        tell();
      } catch {
        told = false;
        this.logger.error(
          `the change of the ${list} list could not be announced: internal error`,
        );
      }
    }
    return told;
  }

  /**
   * Asks the switch under the session key `key`, through the live-key port
   * as every store operation: it rejects with the server's own refusals
   * (`state_unavailable`, `resource_store_unavailable`). `undefined` where
   * anything else failed: an internal error, whose text is stated nowhere.
   */
  private async askSwitch<T>(
    key: SessionKey | undefined,
    ask: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await (key === undefined
        ? ask()
        : this.liveSessionKeys.operate(key, ask));
    } catch (error) {
      if (serverRefusalOf(error) !== undefined) throw error;
      this.logger.error(
        'UseProfile: the profiles could not be asked: internal error',
      );
      return undefined;
    }
  }

  /** Refused `state_unavailable` where the session of `key` ended. */
  private requireLive(key: SessionKey | undefined): void {
    if (key !== undefined && !this.liveSessionKeys.isLive(key)) {
      throw new ServerRefusal('state_unavailable');
    }
  }

  /**
   * The model's entries of a tool the SDK does not hold: what a
   * registration that threw part way through a tool (`registerSiteGroups`
   * records the site, the view and the long-tool mark before the SDK
   * registers it) left behind, which no removal reaches.
   */
  private forgetUnregisteredModelTools(): void {
    const names = new Set([
      ...this.siteTools.keys(),
      ...this.modelViewTools.keys(),
      ...this.abapGitSchemas.keys(),
      ...this.longToolsInTheCall,
    ]);
    for (const name of names) {
      if (this.modelToolsRegistered.has(name)) continue;
      this.siteTools.delete(name);
      this.modelViewTools.delete(name);
      this.abapGitSchemas.delete(name);
      this.longToolsInTheCall.delete(name);
    }
  }

  /**
   * Every model tool registered through the call site removed, and
   * `profile`'s registered for the model as a start with it registers
   * them (`registerHandlers`), `inForce` the profile in use from then on: its groups and the groups the server adds
   * beside them under its filter, the library section, its
   * prompts, the guide tools from the view now; then `UseProfile` and
   * `choose-profile` again, after them. The script's map is not touched
   * (`[]`: no script view of its own here).
   */
  private registerModelProfile(
    profile: SwitchedProfile,
    inForce: ProfileInForce | undefined,
    profiles: ToolProfileSwitch,
  ): void {
    for (const [name, registered] of this.modelToolsRegistered) {
      registered.remove();
      this.siteTools.delete(name);
      this.modelViewTools.delete(name);
      this.abapGitSchemas.delete(name);
      this.longToolsInTheCall.delete(name);
      this.runToolsRegistered.delete(name);
    }
    this.modelToolsRegistered.clear();
    this.modelListings.clear();
    this.promptTools.length = 0;
    // Before its prompts are listed: they name the profile in use.
    this.currentProfile = inForce;
    this.switchedAccess = { may: profile.may, ceiling: profile.ceiling };
    // The view is this instance's own from here on, and so is what it serves.
    this.selections = new StartSelections();
    this.registeredFrom = profile;
    this.builtProviderView = undefined;
    const registered = [...profile.groups];
    const inferred = this.withRunTools(registered).slice(registered.length);
    inferred.push(...this.resourceGroups());
    this.registerSiteGroups(
      [...registered, ...profile.filterImplicit(inferred)],
      [],
      true,
    );
    this.describeLibraryScripts();
    this.joinScriptFind((groups) => profile.filterImplicit(groups));
    this.providerPromptNames = profile.prompts;
    this.listProvidedPrompts();
    this.registerGuideTools(
      (groups) => profile.filterImplicit(groups),
      true,
      new Set(),
    );
    this.registerSwitchEntries(profiles);
  }

  /** Whether the model's tool `name` as registered starts a script run (compact's HandlerScript where it serves `run`). */
  private servesRun(name: string): boolean {
    const tool = this.modelViewTools.get(name);
    return (
      tool !== undefined &&
      servesScriptRun(name, (action) => offersValue(tool, action))
    );
  }

  /** Whether the model's HandlerHelp serves find_tool now. */
  private servesHelpFindTool(): boolean {
    const tool = this.modelViewTools.get(HANDLER_HELP);
    return tool !== undefined && offersValue(tool, 'find_tool');
  }

  /** The routes the switch's words may name: the model's run tool and FindTool, where served now. */
  private switchRoutes(): SwitchRoutes {
    const names = [...this.modelToolsRegistered.keys()];
    return {
      // The one-script run tool where served, else one that runs several.
      runTool:
        names.find((name) => this.servesRun(name) && !startsScriptRuns(name)) ??
        names.find((name) => this.servesRun(name)),
      findTool:
        this.setKind === 'compact'
          ? this.servesHelpFindTool()
          : names.includes(FIND_TOOL),
      // Streamable HTTP: the long session's switch, the client's list kept.
      longSession: this.stateHandleArgument,
      ...(this.setKind === 'compact' ? { names: COMPACT_SWITCH_NAMES } : {}),
    };
  }

  /** What tools/list shows of the model's site tools, as one string: what a switch compares. */
  private modelListing(): string {
    return JSON.stringify(
      [...this.modelListings].map(([name, listed]) => [
        name,
        listed.description,
        toJsonSchemaCompat(listed.inputSchema),
        listed.outputSchema === undefined
          ? null
          : toJsonSchemaCompat(listed.outputSchema),
        listed.search ?? null,
      ]),
    );
  }

  /** What prompts/list shows of the operation and provider prompts, as one string. */
  private promptListing(): string {
    return JSON.stringify(
      [...this.listedPrompts, ...this.providedPrompts].map((prompt) => [
        prompt.name,
        prompt.description,
        Object.keys(prompt.argsSchema),
      ]),
    );
  }

  /**
   * Whether own prompts may have left the list with the profile `left`: it is
   * a stored one, which a switch may take no more, and the profile in use is
   * another. The store is not asked: one that changed nothing is told of in
   * vain, which costs a client one more listing.
   */
  private ownPromptsMayFollow(
    left: { readonly name: string } | undefined,
    { fixed }: ToolProfileSwitch,
  ): boolean {
    return (
      this.ownPrompts !== undefined &&
      left !== undefined &&
      left.name !== this.currentProfile?.name &&
      !fixed.includes(left.name)
    );
  }

  /**
   * Tells `listener` of each list a profile switch changed (`tools`,
   * `prompts`), after the SDK's own notification: a host that delivers
   * them on a stream of its own (Streamable HTTP's listen). Answers the
   * unsubscribe.
   */
  onListChanged(listener: (list: 'tools' | 'prompts') => void): () => void {
    this.listChangeListeners.add(listener);
    this.followOwnPrompts();
    return () => {
      this.listChangeListeners.delete(listener);
      if (
        this.listChangeListeners.size === 0 &&
        !this.clientCancelReachesCall
      ) {
        this.stopFollowingOwnPrompts();
      }
    };
  }

  /** Whether this instance serves `UseProfile`, whose switch changes the lists. */
  servesProfileSwitch(): boolean {
    return this.profileSwitchServed;
  }

  /** Whether this instance offers own prompts, whose storing and discarding changes the prompt list. */
  servesOwnPrompts(): boolean {
    return this.ownPrompts !== undefined;
  }

  /**
   * Follows the changes other instances make to the prompts every session
   * reaches, while someone here can be told: from the connect where the
   * transport is the session, else from the first listener to the last, so
   * an instance made for one request is kept by nothing.
   */
  private followOwnPrompts(): void {
    this.unfollowOwnPrompts ??= this.ownPrompts?.follow(this.ownPromptsChanged);
  }

  private stopFollowingOwnPrompts(): void {
    this.unfollowOwnPrompts?.();
    this.unfollowOwnPrompts = undefined;
  }

  /**
   * The own prompts a request reaches: its session's and the ones no
   * session owns, read now; or, where the store cannot be read or the
   * session ended, the server's own words for it.
   */
  private async keptOwnPrompts(): Promise<
    Awaited<ReturnType<typeof storedPrompts>> | { readonly unavailable: string }
  > {
    const host = this.ownPrompts;
    if (host === undefined) return { prompts: [], faulty: [] };
    const key = this.callSessionKey();
    const ask = async () => {
      const { prompts, faulty } = await storedPrompts(
        host.store,
        key,
        this.profileRules,
      );
      const reached = await this.reachedProfiles(prompts, key);
      return {
        prompts: prompts.filter(
          ({ prompt: { profile } }) =>
            profile === undefined || profileReached(reached, profile),
        ),
        faulty,
      };
    };
    try {
      return await (key === undefined
        ? ask()
        : this.liveSessionKeys.operate(key, ask));
    } catch (error) {
      this.logger.error('the own prompts could not be read');
      return {
        unavailable:
          serverRefusalOf(error)?.words ?? RESOURCE_STORE_UNAVAILABLE_WORDS,
      };
    }
  }

  /** The tool profile in use, by name. */
  private profileInUse(): string | undefined {
    return this.profileSwitch === undefined
      ? this.startProfile
      : this.currentProfile?.name;
  }

  /**
   * The profiles the own `prompts` are listed by, as the server's are
   * (`profileReached`): the one in use and those a switch takes now. The
   * stored ones are asked for only where a prompt names one.
   */
  private async reachedProfiles(
    prompts: readonly PlacedPrompt[],
    key: SessionKey | undefined,
  ): Promise<Pick<ServedProfiles, 'inUse' | 'switchable'>> {
    const inUse = this.profileInUse();
    const profiles = this.profileSwitchServed ? this.profileSwitch : undefined;
    if (profiles === undefined) return { inUse, switchable: [] };
    const fixed = { inUse, switchable: profiles.fixed };
    return prompts.every(
      ({ prompt: { profile } }) =>
        profile === undefined || profileReached(fixed, profile),
    )
      ? fixed
      : {
          inUse,
          switchable: (await profiles.offered(key)).map(({ name }) => name),
        };
  }

  private async listedOwnPrompts(): Promise<readonly Prompt[]> {
    const kept = await this.keptOwnPrompts();
    return ('prompts' in kept ? kept.prompts : []).map(({ prompt }) => ({
      name: prompt.name,
      ...(prompt.description === undefined
        ? {}
        : { description: prompt.description }),
      ...(prompt.arguments.length === 0
        ? {}
        : { arguments: prompt.arguments.map((each) => ({ ...each })) }),
    }));
  }

  /**
   * `prompts/get` of a `name` the SDK does not list: one of a prompt of the
   * server's through `registered`, an own one by its text, what it names and
   * the values given. One whose frontmatter is at fault is refused with its
   * faults.
   */
  private async ownPromptGot(
    name: string,
    args: Readonly<Record<string, string>>,
    registered: () => Promise<ToolRequestAnswer>,
  ): Promise<GetPromptResult | ToolRequestAnswer> {
    if (this.profileRules.prompts.takenBy(name) !== undefined) {
      return registered();
    }
    const kept = await this.keptOwnPrompts();
    if ('unavailable' in kept) throw promptRefusal(kept.unavailable);
    const prompt = kept.prompts.find(
      (each) => each.prompt.name === name,
    )?.prompt;
    if (prompt === undefined) {
      const faulty = kept.faulty.find((each) => each.name === name);
      if (faulty === undefined) return registered();
      throw promptRefusal(faultyPromptWords(faulty));
    }
    const given = prompt.arguments.flatMap(({ name: argument, required }) => {
      const value = Object.hasOwn(args, argument) ? args[argument] : undefined;
      if (value !== undefined && value.trim() !== '') {
        return [{ name: argument, value }];
      }
      if (required) throw promptRefusal(requiredWords(name, argument));
      return [];
    });
    return {
      ...(prompt.description === undefined
        ? {}
        : { description: prompt.description }),
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: promptText({
              goal: prompt.goal,
              arguments: given,
              profile:
                prompt.profile === undefined
                  ? undefined
                  : statedProfile(
                      { inUse: this.profileInUse() },
                      prompt.profile,
                    ),
              guides: prompt.guides,
              ...(this.setKind === 'compact'
                ? { switcher: COMPACT_SWITCH_NAMES.call }
                : {}),
            }),
          },
        },
      ],
    };
  }

  /**
   * The `prompts` capability where own prompts are offered, declared before
   * the transport opens as a switch's are (`declareSwitchCapabilities`):
   * the first may be stored when this server lists none of its own.
   */
  private declareOwnPrompts(): void {
    if (this.ownPrompts === undefined) return;
    this.registerPrompt(OWN_PROMPTS_CAPABILITY, {}, () => ({
      messages: [],
    })).remove();
  }

  /** The SDK's `tools/list_changed`, held while a switch registers the lists again (`useProfile`). */
  override sendToolListChanged(): void {
    if (this.listsQuiet) return;
    super.sendToolListChanged();
  }

  /** The SDK's `prompts/list_changed`, held while a switch registers the lists again (`useProfile`). */
  override sendPromptListChanged(): void {
    if (this.listsQuiet) return;
    super.sendPromptListChanged();
  }

  /**
   * The native `resources/list` and `resources/read` (spec §5), once the
   * tools are registered and the view can be built: each where its tool is
   * in the model's view, through the port the tools use — on stdio bound
   * to the instance's session, over HTTP the providers alone
   * (`nativeResources`). None where the instance serves no resources: a
   * custom registry's own resource tools stay its own.
   */
  private serveNativeResources(): void {
    const mode = this.nativeResourcesMode;
    if (mode === false || !this.servesResources()) return;
    const view = this.providerView();
    // A native method is served only where the model's tool of that name
    // is the server's own — a `ResourceHandlersGroup` tool answering
    // through the port the native methods use —, each decided alone. A
    // tool of that name a registry serves itself (a handler group of its
    // own, or `registerAllTools`) answers as the registry decides, so its
    // native method is not served.
    const modelTools = new Map(view.modelTools);
    for (const name of [LIST_RESOURCES, READ_RESOURCE, HANDLER_RESOURCE]) {
      const site = this.siteTools.get(name);
      if (site === undefined || !answersThroughPort(site.entry)) {
        modelTools.delete(name);
      }
    }
    registerNativeResources(
      this,
      () => this.nativeResourcePort(mode),
      { ...view, modelTools },
      mode,
    );
  }

  /**
   * The port of one native request, in its signal: the tools' port on
   * stdio; over HTTP the providers alone, no session key
   * (`providers-only`).
   */
  private nativeResourcePort(mode: NativeResourcesTransport): ResourceTools {
    const signal = currentRequestSignal() ?? new AbortController().signal;
    if (mode === 'stdio') {
      return this.resourcePortOf(this.callSessionKey(), signal);
    }
    return resourceTools({
      mode: 'providers-only',
      key: undefined,
      signal,
      ...(this.resourceProviders.length === 0
        ? {}
        : { providers: this.resourceProviders, view: this.providerView() }),
    });
  }

  /**
   * A tool a registry registered on its own (`registerAllTools`), recorded
   * as the providers see it — its name, description, input schema and
   * search texts, read from the SDK's answer (`RegisteredTool`, a value the
   * compiler sees untyped here) —, and that answer passed on unchanged.
   * Only the model calls it: no script reaches a tool with no entry.
   */
  private recordedRegistryTool(
    name: RegistrationArg,
    registered: unknown,
  ): unknown {
    if (
      typeof name !== 'string' ||
      typeof registered !== 'object' ||
      registered === null
    ) {
      return registered;
    }
    const description: unknown = Reflect.get(registered, 'description');
    const schema: unknown = Reflect.get(registered, 'inputSchema');
    this.modelViewTools.set(
      name,
      viewToolOf(
        name,
        typeof description === 'string' ? description : '',
        // A zod 4 schema (classic or mini, as the SDK makes one from a
        // raw shape); anything else is listed by the SDK as it can.
        schema instanceof z.core.$ZodType ? schema : undefined,
        searchMeta(name),
      ),
    );
    this.builtProviderView = undefined;
    return registered;
  }

  /**
   * The resource tools this instance serves beside its registry: all of
   * them over a store, `ListResources` and `ReadResource` for the
   * providers alone; none without either.
   */
  private resourceGroups(): IHandlerGroup[] {
    // Compact's are HandlerResource's actions, core's its four tools.
    if (this.scriptRunOwner?.resources !== undefined) {
      return [
        resourceHandlersGroupOf(
          this.setKind,
          noConnectionContext(),
          this.resourceScopes,
        ),
      ];
    }
    if (this.resourceProviders.length > 0) {
      // No store: the providers alone, read and listed (spec §1).
      return [
        resourceHandlersGroupOf(
          this.setKind,
          noConnectionContext(),
          [],
          'providers-only',
        ),
      ];
    }
    return [];
  }

  /**
   * Registers `groups` for the model through the call site, and builds the
   * script's map from `scriptGroups` where a script view is given (absent:
   * the model's map serves both); the listed prompts with them when
   * `prompts`.
   */
  private registerSiteGroups(
    groups: readonly IHandlerGroup[],
    scriptGroups: readonly IHandlerGroup[] | undefined,
    prompts: boolean,
    /** Names already registered (by a registry of its own): not registered again. */
    taken: ReadonlySet<string> = new Set(),
    /**
     * A registration beside an earlier one (the guide tools): the batch
     * state the earlier one decided stays.
     */
    beside = false,
  ): void {
    if (scriptGroups !== undefined && this.scriptSiteTools === undefined) {
      // The tools an earlier registration without a script view gave
      // both callers.
      this.scriptSiteTools = new Map(this.siteTools);
      this.scriptAbapGitSchemas = new Map(this.abapGitSchemas);
      this.scriptViewTools = new Map(this.modelViewTools);
    }
    // Where the instance has a batch owner and its set serves the
    // communication batch, begun and sent, a recordable call is answered by
    // its number; no description says which calls record (HandlerBatch does).
    if (!beside) {
      this.servesCommunicationBatch = servesBatchIn(groups);
    }
    const sentenced = this.batch !== undefined && this.servesCommunicationBatch;
    // A set that opens and sends read envelopes (the core sets): its reads
    // are recorded by `envelope_handle` (spec §5).
    const servesEnvelopes = servesEnvelopesIn(groups);
    // A listed long tool offers `background` only where its run can be
    // read: this instance holds a strategy and serves the tool that reads
    // its runs. Elsewhere it is listed without the parameter and answers
    // in the call.
    // The background-run tools are listed only where a strategy keeps the
    // runs: without one, none is listed, whichever registry brought them.
    const served = servedNames(groups);

    // Every tool listed, as listed: what the prompts are built from.
    const promptTools: ListedPromptTool[] = [];
    for (const group of groups) {
      const handlers = group.getHandlers();
      for (const entry of handlers) {
        const environment = statedEnvironment(this.statedSystemType());
        const name = entry.toolDefinition.name;
        if (taken.has(name)) continue;
        const siteFlags: SiteFlags = {
          servesEnvelopes,
          served,
          model: true,
        };
        const tool = this.siteToolOf(entry, environment, siteFlags);
        if (tool === undefined) continue;
        const { listed, definition, withHandle, enveloping } = tool;
        const inputSchema = tool.site.inputSchema;
        // The prompts read the tool's own schema: an envelope's
        // `envelope_handle` and looseness are the dispatch's.
        promptTools.push({ definition, inputSchema: withHandle });

        // The tool as the call site holds it: every call of it — the
        // model's, through the registered callback below, and a script
        // run's — admitted and executed by one function (spec §6.1).
        const toolName = entry.toolDefinition.name;
        this.siteTools.set(toolName, tool.site);
        // No script view here: a script calls what the model calls. With
        // one, the script's map is built from the script view alone
        // (below) — the script-run tools included: a script starts its
        // sub-runs only where its own view keeps them, whatever the
        // model's view (or a set's model ceiling) holds.
        if (scriptGroups === undefined) {
          this.scriptSiteTools?.set(toolName, tool.site);
        }
        const description = this.modelDescriptionOf(tool);
        // The tool as a provider sees it: as registered, below.
        const viewTool = viewToolOf(
          toolName,
          description,
          inputSchema,
          listed.search,
          listed.outputSchema,
        );
        this.modelViewTools.set(toolName, viewTool);
        if (scriptGroups === undefined) {
          this.scriptViewTools?.set(toolName, viewTool);
        }
        // The seam and the SDK's validation ran steps 2 and 3 in front
        // of it, against this schema (`executeValidated`). The request's
        // signal joins the call's only for the tools that start script
        // runs, when the call waits for them — a cancelled call stops
        // the scripts it waits for; a `wait: false` start is never
        // joined —, and only where it is the client's cancellation
        // (`clientCancelReachesCall`): every other call runs to its end.
        const startsRun = servesScriptRun(toolName, (action) =>
          offersValue(viewTool, action),
        );
        const joinsCancel = this.clientCancelReachesCall && startsRun;
        const joinsLongSessionCancel = startsRun;
        const wrappedHandler = (
          args: ToolArgs,
          extra: {
            readonly signal: AbortSignal;
            readonly requestId: RequestId;
          },
        ) => {
          // A `wait: false` start waits for no run: nothing of its
          // call's cancellation reaches the start. Compact's HandlerScript
          // runs several programs and has `wait` too.
          const waits =
            args.wait !== false ||
            (startsScriptRuns(toolName) && toolName !== HANDLER_SCRIPT);
          if (joinsCancel && waits) {
            return executeValidated(
              this.callSite(),
              toolName,
              args,
              extra.signal,
            );
          }
          if (
            !joinsLongSessionCancel ||
            !waits ||
            !this.cancelInLongSession()
          ) {
            return executeValidated(this.callSite(), toolName, args, undefined);
          }
          // Cancelled before it started (`cancelRequest` while it was
          // queued): it ends at once — no run, nothing sent to SAP.
          if (this.pendingCancels.delete(extra.requestId)) {
            return Promise.resolve(cancelledBeforeStartAnswer());
          }
          return this.withLongSessionCancel(extra, (cancel) =>
            executeValidated(this.callSite(), toolName, args, cancel),
          );
        };
        if (isAbapGitTool(entry.toolDefinition.name)) {
          const schema = abapGitSchemaOf(definition, environment);
          this.abapGitSchemas.set(entry.toolDefinition.name, schema);
          if (scriptGroups === undefined) {
            this.scriptAbapGitSchemas?.set(entry.toolDefinition.name, schema);
          }
        }
        // Register wrapped handler via SDK registerTool, with the
        // description the declared variant serves beside its schema.
        // Note: connection is NOT part of MCP tool signature
        // Core's tools/list carries no output schema (owner, 2026-12-29:
        // about 40 % of the analysis listing's bytes): its structured
        // answers are sent as before, unlisted, and the site tool keeps
        // its schema (`siteTools`), which decides what is structured.
        let outputSchema =
          this.setKind === 'compact' ? listed.outputSchema : undefined;
        if (this.structuredContent && outputSchema !== undefined) {
          const arms = [];
          const dispatches = compactDispatches(name, outputSchema);
          if (
            this.backgroundRuns !== undefined &&
            (isBackgroundTool(name) ||
              (isLongTool(name) &&
                !this.longToolsInTheCall.has(name) &&
                (dispatches === undefined ||
                  dispatches.some((args) => isLongRead(name, args)))))
          )
            arms.push(BackgroundStartedArm);
          if (enveloping?.admitted && this.envelopes !== undefined)
            arms.push(EnvelopeRecordedArm);
          if (
            (sentenced &&
              batchEntries().some(
                (entry) =>
                  entry.tool === name &&
                  entry.set === 'compact' &&
                  (dispatches === undefined ||
                    dispatches.some((args) =>
                      whenHolds(
                        name,
                        entry.when?.filter((rule) =>
                          name === 'HandlerSearch'
                            ? rule.argument === 'action'
                            : rule.argument === 'part' ||
                              rule.argument === 'object_type',
                        ),
                        args,
                      ),
                    )),
              )) ||
            (this.batch !== undefined &&
              (served.has('DebugBatchBegin') || served.has('HandlerDebug')) &&
              (recordableInDebugBatch(name, undefined, 'abap') ||
                recordableInDebugBatch(name, undefined, 'amdp')))
          )
            arms.push(BatchRecordedArm);
          outputSchema = withAcknowledgments(outputSchema, arms);
        }
        const registered = registerStructuredTool(
          this,
          entry.toolDefinition.name,
          {
            description,
            inputSchema,
            outputSchema,
            ...listed.search,
            annotations: readOnlyHintAnnotations(
              entry.toolDefinition,
              this.readOnlyHint,
            ),
          },
          this.structuredContent,
          wrappedHandler,
        );
        this.modelToolsRegistered.set(toolName, registered);
        // What tools/list shows of it: what a profile switch compares.
        this.modelListings.set(toolName, {
          description,
          inputSchema,
          outputSchema,
          search: listed.search,
        });
        if (this.servesRun(toolName)) {
          this.runToolsRegistered.set(toolName, registered);
        }
      }
    }
    if (prompts) this.registerListedPrompts(promptTools);
    if (scriptGroups !== undefined) {
      // The script's map: the same site tools, registered with nothing —
      // tools/list, the prompts and a direct call see the model's alone.
      const flags = {
        servesEnvelopes: servesEnvelopesIn(scriptGroups),
        served: servedNames(scriptGroups),
        model: false,
      };
      for (const group of scriptGroups) {
        for (const entry of group.getHandlers()) {
          const environment = statedEnvironment(this.statedSystemType());
          const tool = this.siteToolOf(entry, environment, flags);
          if (tool === undefined) continue;
          const name = entry.toolDefinition.name;
          this.scriptSiteTools?.set(name, tool.site);
          this.scriptViewTools?.set(
            name,
            viewToolOf(
              name,
              this.modelDescriptionOf(tool),
              tool.site.inputSchema,
              tool.listed.search,
              tool.listed.outputSchema,
            ),
          );
          if (isAbapGitTool(name)) {
            this.scriptAbapGitSchemas?.set(
              name,
              abapGitSchemaOf(tool.definition, environment),
            );
          }
        }
      }
    }
  }

  /**
   * The description a view lists `tool` with, the model's and the script's: the
   * variant's, with its envelope sentence where it stands beside the read
   * envelopes. No tool carries a batch sentence: which calls record is
   * HandlerBatch's to say, once, and a call that cannot record is refused
   * `batch_not_recordable`.
   */
  private modelDescriptionOf(
    tool: NonNullable<ReturnType<BaseMcpServer['siteToolOf']>>,
  ): string {
    const name = tool.site.entry.toolDefinition.name;
    const served = tool.listed.description;
    return tool.enveloping === undefined
      ? served
      : envelopeSurfaceOf({
          name,
          description: served,
          inputSchema: tool.withHandle,
        }).description;
  }

  /**
   * `entry` as a call site holds it on `environment`, under one view's
   * `flags` (script-only spec §6): `undefined` when this instance does not
   * serve it (no background-run strategy, no owner of script runs, the
   * variant's table or `available_in`); else what it is listed with, its
   * site tool, its definition, its schema with the `state_handle`
   * declaration and how it stands beside the read envelopes. The model's
   * registration and the script's map both build theirs here.
   */
  private siteToolOf(
    given: HandlerEntry,
    environment: SapEnvironment | undefined,
    flags: SiteFlags,
  ):
    | {
        readonly listed: Extract<ListedTool, { listed: true }>;
        readonly site: SiteTool;
        readonly definition: ToolDefinition;
        readonly withHandle: ReturnType<typeof withStateHandle>;
        readonly enveloping: Enveloping | undefined;
      }
    | undefined {
    // The tool as the declared variant lists it (`listedTool`, the
    // rule a plain registration of the groups applies too): not at
    // all when the variant's ADT type table lists no operation it
    // needs, or its `available_in` leaves the environment out; else
    // with the variant's description, schema and search members. The
    // kind is never guessed: with none stated (stdio's inspection-only
    // mode, which has no system; an embedder's own transport host that
    // states none) nothing is filtered — every tool of the set is
    // listed as it is, and a call that would reach a system is refused
    // `system_type_required` before anything is sent.
    // Compact's HandlerScript serves the actions of the owners there are.
    const entry = servedScriptActions(given, {
      scriptRuns: this.scriptRunOwner !== undefined,
      backgroundRuns: this.backgroundRuns !== undefined,
      finds: flags.finds === true,
    });
    if (entry === undefined) return undefined;
    const name = entry.toolDefinition.name;
    // HandlerScript is decided above, by its actions: whatever it keeps
    // has its owner.
    const byName = name !== HANDLER_SCRIPT;
    if (
      byName &&
      this.backgroundRuns === undefined &&
      isBackgroundRunTool(name)
    ) {
      return undefined;
    }
    // The script-run tools likewise, only where the host gave an
    // owner of script runs.
    if (byName && this.scriptRunOwner === undefined && isScriptRunTool(name)) {
      return undefined;
    }
    const inThisView =
      isLongTool(name) &&
      (this.backgroundRuns === undefined ||
        !flags.served.has(runToolsOf(name).get));
    // Only the model's registration records it: the record is what the
    // model's calls read (`longReadInBackground`).
    if (flags.model && inThisView) this.longToolsInTheCall.add(name);
    const inTheCall = flags.model
      ? this.longToolsInTheCall.has(name)
      : inThisView;
    const longDefinition = inTheCall
      ? longToolInTheCall(entry.toolDefinition)
      : entry.toolDefinition;
    // The program's tool calls in flight at once: this server's
    // owner's bound, stated where the run is started; and where several
    // scripts run in one call, its bound of the call's scripts at once.
    const actions = schemaFields(entry.toolDefinition.inputSchema).values(
      'action',
    );
    const offers = (action: string) => actions.includes(action);
    const withCalls =
      this.scriptRunOwner !== undefined && servesScriptRun(name, offers)
        ? withParallelCallsNote(
            longDefinition,
            this.scriptRunOwner.parallelCalls,
          )
        : longDefinition;
    const definition =
      this.scriptRunOwner !== undefined && servesScriptRuns(name, offers)
        ? withScriptRunsParallelNote(
            withCalls,
            this.scriptRunOwner.scriptRunsParallel,
          )
        : withCalls;
    const listed = listedTool(definition, environment);
    if (!listed.listed) {
      this.logger.debug(
        listed.reason === 'not-served'
          ? `[BaseMcpServer] Skipping tool ${entry.toolDefinition.name}: the ADT type table of ${environment} does not serve it`
          : `[BaseMcpServer] Skipping tool ${entry.toolDefinition.name}: available_in=${JSON.stringify(entry.toolDefinition.available_in)}, currentEnv=${environment}, source=${this.systemType ? 'option' : 'env'}, SAP_SYSTEM_TYPE=${process.env.SAP_SYSTEM_TYPE || '(not set)'}`,
      );
      return undefined;
    }
    // What the access checks read of this tool's calls, computed once
    // here; nothing when the host gave no strategy.
    const checked =
      this.readOnlyTools === undefined
        ? undefined
        : checkedArgumentsOf(entry.toolDefinition, this.readOnlyTools);
    // The host's `state_handle` declaration, where it states one and
    // the tool declares none of its own: the argument routes the call
    // (the pool) and reaches no handler — the handler gets the
    // arguments it got before.
    // `declared`: the declaration was added — a schema that declares
    // its own, or one it cannot extend, is registered as it is and
    // its arguments reach the handler as they came.
    const withHandle = this.stateHandleArgument
      ? withStateHandle(listed.inputSchema, this.stateHandleWords)
      : listed.inputSchema;
    const declared = withHandle !== listed.inputSchema;
    // The core sets' tools beside the read envelopes (spec §5.2): an
    // admitted read declares `envelope_handle`; every other tool but
    // the envelope tools' own is loose, so a stray `envelope_handle`
    // reaches the dispatch and is refused, never dropped unseen.
    const enveloping =
      flags.servesEnvelopes && !isEnvelopeTool(entry.toolDefinition.name)
        ? {
            declared: new Set(Object.keys(withHandle.shape)),
            admitted: envelopeSentence(entry.toolDefinition.name) !== undefined,
          }
        : undefined;
    const inputSchema =
      enveloping === undefined
        ? withHandle
        : envelopeSurfaceOf({
            name: entry.toolDefinition.name,
            description: listed.description,
            inputSchema: withHandle,
          }).inputSchema;
    return {
      listed,
      site: {
        entry,
        ...(listed.outputSchema === undefined
          ? {}
          : { outputSchema: listed.outputSchema }),
        inputSchema,
        checked,
        stateHandleDeclared: declared,
        envelopeDeclared: enveloping?.declared,
      },
      definition,
      withHandle,
      enveloping,
    };
  }

  /**
   * The providers' prompts (`ResourceProvider.prompts`), once the tools are
   * registered and the view can be built: each provider is handed the kit
   * of the view (`promptKitOf`), and what it offers is registered after the
   * operation prompts. Nothing with `prompts: false` or where no provider
   * offers a prompt — a server without the guides lists the operation
   * prompts alone (`toolPrompts`), else none. The view reads `legacy` as on premise, so a provider's
   * prompt is listed there where its requirements are served.
   */
  private listProvidedPrompts(): void {
    if (!this.promptsServed) return;
    const offering = this.resourceProviders.filter(
      (provider) => provider.prompts !== undefined,
    );
    if (offering.length === 0) return;
    const facts = this.startFacts();
    const listed = this.providerPromptNames;
    this.providedPrompts = this.selections.prompts
      .take(facts, () => {
        const kit = promptKitOf(facts.view, facts.stateHandle, facts.profiles);
        return offering.flatMap((provider) => provider.prompts?.(kit) ?? []);
      })
      // Under a profile, its prompts alone.
      .filter((prompt) => listed === undefined || listed.has(prompt.name));
    this.registerProvidedPromptsAgain();
  }

  /** Removes the providers' prompts registered before and registers {@link providedPrompts}, after the operation prompts. */
  private registerProvidedPromptsAgain(): void {
    const before = this.registeredProvidedPrompts;
    // Cleared before anything is registered: a handle is removed once —
    // the SDK's removal deletes by name, whoever holds it now.
    this.registeredProvidedPrompts = [];
    for (const registered of before) registered.remove();
    this.registeredProvidedPrompts = registerPrompts(
      this,
      this.providedPrompts,
    );
  }

  /**
   * Registers the prompts built from every tool this instance listed on its
   * kind, `tools` (this registration's) joining those of the registrations
   * before: the prompts an earlier registration registered are removed and
   * the set is registered again, so each name is registered once. Nothing
   * with `prompts: false`, without `toolPrompts`, or on `legacy`, where
   * none is listed. Before any `connect`, as the tools are.
   */
  private registerListedPrompts(tools: readonly ListedPromptTool[]): void {
    if (!this.promptsServed || !this.toolPromptsServed) return;
    const stated = promptKindOf(statedEnvironment(this.statedSystemType()));
    if (stated === undefined) return;
    this.promptTools.push(...tools);
    const before = this.registeredPrompts;
    this.registeredPrompts = [];
    for (const registered of before) registered.remove();
    this.promptSource = promptSourceOf(
      stated.kind,
      this.stateHandleArgument,
      this.promptTools,
    );
    this.listedPrompts = abapPrompts(this.promptSource);
    this.registeredPrompts = registerPrompts(this, this.listedPrompts);
    // The providers' prompts stay after the operation prompts.
    if (this.providedPrompts.length > 0) this.registerProvidedPromptsAgain();
  }

  /**
   * The registry's groups, and beside them what the instance's owners serve
   * that the registry does not carry. On an instance that holds a
   * background-run strategy: the tools that read, list and end the runs of
   * every listed long tool (the owner, D24) — the full ones beside a full
   * long tool, compact's `HandlerScript` background actions beside a compact
   * one. On an instance given an owner of script runs whose registry carries
   * none: the script-run tools the host stated (`scriptRunTools`), in the
   * stated scope — nothing is inferred from the registry's names; with a
   * strategy (`scriptRunStrategy`) nothing is added. Compact's two decisions
   * make one `HandlerScript`, with the actions of both. Each is judged on the
   * registry alone; a group already present (narrowed, even to no tools) is
   * not added again.
   */
  private withRunTools(groups: IHandlerGroup[]): IHandlerGroup[] {
    const names = new Set(
      groups.flatMap((group) =>
        group
          .getHandlers()
          .map((entry: HandlerEntry) => entry.toolDefinition.name),
      ),
    );
    const added: IHandlerGroup[] = [];
    const compact: ScriptAction[] = [];
    if (this.backgroundRuns !== undefined) {
      const readers = new Set(
        [...names].filter(isLongTool).map((name) => runToolsOf(name).get),
      );
      if (readers.has('GetBackgroundRun') && !names.has('GetBackgroundRun')) {
        added.push(new BackgroundRunHandlersGroup(noConnectionContext()));
      }
      if (readers.has(HANDLER_SCRIPT) && !names.has(HANDLER_SCRIPT)) {
        compact.push(...BACKGROUND_RUN_ACTIONS);
      }
    }
    const stated = this.scriptRunTools;
    const carried = [...names].some((name) => isScriptRunTool(name));
    const scripts =
      this.scriptRunOwner !== undefined &&
      this.scriptRunStrategy === undefined &&
      stated !== undefined &&
      !carried
        ? stated
        : undefined;
    if (scripts?.tools === 'full') {
      added.push(
        new ScriptRunHandlersGroup(noConnectionContext(), scripts.scope),
      );
    }
    if (scripts?.tools === 'compact') compact.push(...SCRIPT_RUN_ACTIONS);
    if (compact.length > 0) {
      added.push(
        new CompactScriptHandlersGroup(
          noConnectionContext(),
          scripts?.scope ?? 'all',
          SCRIPT_ACTIONS.filter((action) => compact.includes(action)),
        ),
      );
    }
    const present = new Set(groups.map((group) => group.getName()));
    return [
      ...groups,
      ...added.filter((group) => !present.has(group.getName())),
    ];
  }

  /** A failure answered as a tool's: through the failure reader, else `return_error`. */
  private refusalAnswer(error: unknown): {
    content: { type: 'text'; text: string }[];
    isError: true;
  } {
    const read = readGuarded((t) => this.readFailure(t), error);
    if (read !== undefined) {
      return answerRead(read);
    }
    return return_error(error);
  }

  /**
   * A tool that works on no connection of the instance (`connectionless`):
   * the call's context has none, and the leftover-session port when the host
   * gave an owner. Answered like any tool: its failure through the failure
   * reader, else `return_error`.
   */
  private async runConnectionless(
    call: HandlerEntry['call'],
    args: ToolArgs,
    signal: AbortSignal,
  ): Promise<CallAnswer> {
    try {
      // The store through the live-key port, bound to the call's session
      // key, and the providers: no SAP connection, no SAP user (spec §4).
      const resources = this.resourcePort(this.callSessionKey(), signal);
      const context: HandlerContext = {
        // No connection of the instance: its every member refuses in words.
        connection: noConnection,
        logger: this.logger,
        state: this.state,
        stateHandleDeclared: this.stateHandleArgument,
        debugger: () => this.takeDebugger(),
        ...(this.batch !== undefined ? { batch: this.batch } : {}),
        ...this.recordedCalls.envelopeContext(),
        ...this.searchStrategies(),
        heldLocks: this.heldLocks,
        ...this.readBufferContext(),
        ...(resources === undefined ? {} : { resources }),
        ...(this.longSessionPort !== undefined
          ? { longSession: this.longSessionPort }
          : {}),
        ...(this.systemType !== undefined
          ? { systemType: this.systemType }
          : {}),
        ...(this.leftoverSessions !== undefined
          ? {
              sessionFiles: this.leftoverSessions,
              leftoverSessions: this.leftoverPort(signal),
            }
          : {}),
        // The run stores bound to the call's session key through the
        // live-key port: no SAP user resolved, nothing sent (spec §2.2).
        ...(this.backgroundRuns !== undefined
          ? {
              backgroundRuns: backgroundRunTools(
                sessionBackgroundRuns({
                  store: this.backgroundRuns,
                  keys: this.liveSessionKeys,
                  key: this.callSessionKey(),
                }),
                this.runOwner,
              ),
            }
          : {}),
        ...(this.scriptRunOwner !== undefined
          ? scriptRunPorts({
              owner: this.scriptRunOwner,
              instance: this,
              runs: sessionScriptRuns({
                store: this.scriptRunOwner.store,
                keys: this.liveSessionKeys,
                key: this.callSessionKey(),
              }),
              source: () => this.scriptRunStart(signal),
              // A stored script is read where either view keeps the
              // resource read (script-only spec §5.5).
              ...(resources !== undefined &&
              (siteReadsResources(this.siteTools) ||
                (this.scriptSiteTools !== undefined &&
                  siteReadsResources(this.scriptSiteTools)))
                ? {
                    readScript: async (uri: string) => {
                      const record = await resources.read(uri);
                      if (record.kind !== 'script') {
                        throw new ServerRefusal('resource_kind_mismatch');
                      }
                      return record.text;
                    },
                  }
                : {}),
            })
          : {}),
      };
      const result = await runWithRequestSignal(signal, () => {
        throwIfRequestAborted(signal);
        return callHandler(call, context, args);
      });
      return plainToolAnswer({ result });
    } catch (error) {
      const read = readGuarded((t) => this.readFailure(t), error);
      if (read !== undefined) {
        return answerRead(read);
      }
      return return_error(error);
    }
  }

  /** Whether this instance serves resources: a store, or resource providers. */
  private servesResources(): boolean {
    return (
      this.scriptRunOwner?.resources !== undefined ||
      this.resourceProviders.length > 0
    );
  }

  /**
   * The resource port of a call under `key` (`resourceTools`): the store
   * through the live-key port and the providers, asked with this instance's
   * view; the providers alone without a store (`providers-only`).
   * `undefined` when the instance serves neither.
   */
  private resourcePort(
    key: SessionKey | undefined,
    signal: AbortSignal,
  ): ResourceTools | undefined {
    return this.servesResources()
      ? this.resourcePortOf(key, signal)
      : undefined;
  }

  /** `resourcePort` where the instance serves resources. */
  private resourcePortOf(
    key: SessionKey | undefined,
    signal: AbortSignal,
  ): ResourceTools {
    const store = this.scriptRunOwner?.resources;
    const providers =
      this.resourceProviders.length === 0
        ? {}
        : { providers: this.resourceProviders, view: this.providerView() };
    return store === undefined
      ? resourceTools({ mode: 'providers-only', key, signal, ...providers })
      : resourceTools({
          store,
          kinds: offeredResourceKinds(this.resourceScopes),
          keys: this.liveSessionKeys,
          profileRules: this.profileRules,
          promptsChanged: (shared) => {
            if (this.ownPrompts === undefined) return;
            this.announceListChange('prompts');
            if (shared) this.ownPrompts.changed(this.ownPromptsChanged);
          },
          key,
          signal,
          ...providers,
        });
  }

  /**
   * What a resource provider sees of this instance (spec §1): the tools it
   * registered for the model and for scripts — a script's only where the
   * instance serves script runs, and only those a script may call
   * (`scriptEligible`) —, the registry's access predicate and ceiling, and
   * the owner's bounds. Built on its first use after a registration.
   */
  protected providerView(): ProviderView {
    if (this.builtProviderView !== undefined) return this.builtProviderView;
    const owner = this.scriptRunOwner;
    const scriptSites = this.scriptSiteTools ?? this.siteTools;
    const scriptViews = this.scriptViewTools ?? this.modelViewTools;
    const script: ViewTool[] = [];
    if (owner !== undefined) {
      for (const [name, site] of scriptSites) {
        const tool = scriptViews.get(name);
        if (tool !== undefined && scriptEligible(site.entry)) {
          const description = scriptDescription(tool.description);
          script.push(
            description === tool.description
              ? tool
              : redescribed(tool, description),
          );
        }
      }
    }
    const access = this.registeredAccess;
    // After a profile switch the model's decision is the profile's; a
    // script's stays the start's.
    const switched = this.switchedAccess;
    const switchedMay = switched?.may;
    const may: ToolAccess['may'] | undefined =
      switchedMay === undefined
        ? access.may
        : (caller, tool, value) =>
            caller === 'model'
              ? switchedMay(caller, tool, value)
              : (access.may?.(caller, tool, value) ?? true);
    // The run bounds only where the final surface starts a run, for the
    // model or for a script.
    const runs =
      owner !== undefined &&
      ([...this.modelViewTools.keys()].some((name) => this.servesRun(name)) ||
        script.some((tool) =>
          servesScriptRun(tool.name, (action) => offersValue(tool, action)),
        ))
        ? owner
        : undefined;
    const view = providerViewOf({
      // The family resolved at construction, as the instructions name it.
      setKind: this.setKind,
      registered: {
        model: [...this.modelViewTools.values()],
        script,
      },
      may: may === undefined ? () => true : may,
      ceiling: switched?.ceiling ?? access.ceiling,
      sessionKeys: runs?.parallelCalls,
      nestingDepth: runs?.scriptNestingDepth,
      // The kind this instance states; none stated, none.
      systemKind: statedSystemKind(this.statedSystemType()),
      codeRuns: statedCodeRuns(this.statedSystemType()),
      rfc: rfcViewOf(this.connectionType(), owner?.rfcModules),
      // The workaround scripts' gate (`--allow-workaround`).
      workaround: this.allowWorkaround,
      // What a run's snapshot is given (`mcp.temporaryObjects`).
      temporaryObjects: temporaryObjectsServed(
        this.allowWorkaround,
        this.systemType,
      ),
    });
    this.builtProviderView = view;
    return view;
  }

  /**
   * Whether a run tool's call asks for a background run: `background: true`.
   * Refused in fixed words when the value is not a boolean, and when the
   * host gave no strategy (`background_runs_unavailable`) — as a
   * fresh-connection operation is without `freshConnection`, before any
   * connection.
   */
  private backgroundRequested(args: ToolArgs): boolean {
    const background = readBackground(args);
    if (background === null) throw new Error(BACKGROUND_INVALID_WORDS);
    if (background && this.backgroundRuns === undefined) {
      throw new ServerRefusal('background_runs_unavailable');
    }
    return background;
  }

  /**
   * Whether a listed long read runs in the background: its `background`,
   * `false` by default; refused in fixed words when it is not a boolean. In
   * the call when the host gave no strategy, and while a batch is open (the
   * read is recorded; `background: true` there is refused by `recordCall`).
   */
  private longReadInBackground(tool: string, args: ToolArgs): boolean {
    const background = readLongBackground(args);
    if (background === null) throw new Error(BACKGROUND_INVALID_WORDS);
    if (this.backgroundRuns === undefined) return false;
    if (this.longToolsInTheCall.has(tool)) return false;
    // Outside a long session (Streamable HTTP without a handle) the default
    // runs in the call; an explicit `true` there was refused before
    // (`long_session_required`), never converted.
    if (!this.callInLongSession()) return false;
    if (
      this.recordedCalls.batchOpenFor(tool, args) &&
      !this.recordedCalls.inDebuggerBatch(tool)
    )
      return false;
    return background;
  }

  /**
   * Starts a background run (lib's `startBackgroundRun`) — of a run tool, or
   * of a listed long read, under the call's session key: the run's one connection
   * opened from the call's, the handler run on it without the call waiting,
   * its answer — as this wrapper would answer it, an error included —
   * handed to the strategy. Answers the handle at once; the shutdown
   * refusal once the shutdown or this instance's close began.
   */
  private async startBackground(
    tool: string,
    kind: BackgroundRunKind,
    call: HandlerEntry['call'],
    context: HandlerContext,
    args: ToolArgs,
  ): Promise<ToolResultLike> {
    const strategy = this.backgroundRuns;
    if (strategy === undefined) {
      throw new ServerRefusal('background_runs_unavailable');
    }
    // No connection of its own to be had: the refusal for a missing fresh connection, before the caller
    // is asked of the system or anything is kept.
    if (!freshConnectionAvailable(context.connection)) {
      throw new ServerRefusal('fresh_connection_unavailable');
    }
    // The run is the starting session's: its store bound to the call's
    // key, captured here; refused `state_unavailable` once it ended.
    const started = await startBackgroundRun({
      strategy: sessionBackgroundRuns({
        store: strategy,
        keys: this.liveSessionKeys,
        key: this.callSessionKey(),
      }),
      tool,
      kind,
      object:
        kind === 'read' ? readObjectOf(args) : backgroundObjectOf(tool, args),
      instance: this,
      connection: context.connection,
      logger: this.logger,
      track: (own) => this.trackRun(own),
      register: (handle, control) => this.runOwner.register(handle, control),
      run: (own) =>
        this.backgroundAnswer(call, { ...context, connection: own }, args),
    });
    if (started === undefined) return shutdownRefusalAnswer();
    const acknowledgment = answerBackgroundStarted(started);
    if (this.siteTools.get(tool)?.outputSchema !== undefined)
      return acknowledgment;
    // An unmigrated tool's acknowledgment has no output contract yet.
    const { structuredContent: _structured, ...legacy } = acknowledgment;
    return legacy;
  }

  /**
   * The connections of the background runs this instance started, while
   * they run: the instance close cuts them (`cutBackgroundRuns`). Per
   * instance — another instance's runs are not here.
   */
  private readonly startedRuns = new Set<object>();

  /**
   * The SAP user of each connection this instance's script runs start on or
   * open — its own and the runs' —, resolved once per connection and kept
   * beside it (`ConnectionUsers`): a run's start and its owner check read it
   * here, never asking SAP per run.
   */
  private readonly connectionUsers = new ConnectionUsers();

  /**
   * Tracks a run's own connection; answers its untracking. Refused once
   * this instance is closed: a run that connected after the close's sweep
   * would never be cut.
   */
  private trackRun(connection: object): () => void {
    refuseIfClosed(this);
    this.startedRuns.add(connection);
    return () => {
      this.startedRuns.delete(connection);
    };
  }

  /**
   * The instance close (`closeInstance`): every background run this
   * instance started gets its logoff at once, which cuts it — as the
   * process's end does. Each run then ends in its strategy by its own end
   * (the run tool's answer once its request settled).
   */
  cutBackgroundRuns(): Promise<void> {
    const runs = [...this.startedRuns].map((connection) =>
      endConnection(connection),
    );
    return Promise.all(runs).then(() => undefined);
  }

  /**
   * The end of the instance's long session — its close (`closeInstance`),
   * the idle bound or the shutdown ending an HTTP long session
   * (`endSessionOnItsOwn`): every script run this instance started is
   * stopped (`stopped_by: 'session_closed'`) — its child killed and its
   * connections latched in this tick; resolves once each run's cleanup
   * completed. An HTTP instance with no long session never calls it.
   */
  cutScriptRuns(): Promise<void> {
    return (
      this.scriptRunOwner?.cutBy(this, 'session_closed') ?? Promise.resolve()
    );
  }

  /**
   * The connection identity of a run's start (spec §2.2, §5): the system,
   * the client and the SAP user the starting session's connection
   * authenticates as — `sapUserOf`: over RFC the password logon's user SAP
   * accepted, over HTTP SAP's `systeminformation` on a built connection and on an
   * injected one alike. No owner: the run is the session's by its key.
   * It is what the strategy is told and what the run's own connection is
   * compared with (`script_owner_mismatch`).
   */
  private async scriptCallerOn(
    connection: IAbapConnection,
    context: ConnectionContext,
    signal: AbortSignal,
  ): Promise<ScriptCaller | { readonly refused: ScriptOwnerRefusal }> {
    let source: ScriptCallerSource;
    if (context.kind === 'injected') {
      source = {
        system: await this.systemKeyOf(connection),
        client: '',
        user: () => this.connectionUsers.of(connection),
      };
    } else {
      const resolved = await this.resolveCaller(signal);
      source = {
        system: targetOf(resolved.settings),
        client: resolved.settings.client ?? '',
        user: () => this.connectionUsers.of(connection),
      };
    }
    return resolveScriptCaller(source);
  }

  /**
   * What a script run takes of this instance at the call that starts it
   * (spec §5): the starting connection's identity — or why it cannot be
   * established, nothing reserved — and the run's snapshot, read on the
   * connection the call holds (`onMainConnection`). The run's own resource
   * calls are bound to the call's session key, captured here.
   */
  protected async scriptRunSource(signal: AbortSignal): Promise<
    | { readonly refused: ScriptOwnerRefusal }
    | {
        readonly caller: ScriptCaller;
        readonly snapshot: ScriptRunSnapshot;
      }
  > {
    const context = this.connectionContext;
    if (context === null) return { refused: 'script_runs_unavailable' };
    const logger = this.logger;
    const requestContext = getRequestContext();
    const endpoints = this.abapGitEndpointsOfCall();
    return this.onMainConnection(signal, async (connection) => {
      const caller = await this.scriptCallerOn(connection, context, signal);
      if ('refused' in caller) return caller;
      const systemKey = await this.systemKeyOf(connection);
      const system =
        this.systems.get(connection)?.parameters ??
        (await this.requireSystem(connection));
      // SAP's own id of the system, from the lookup made for the
      // connection's parameters: no request of its own.
      const systemId = this.systems.get(connection)?.information?.masterSystem;
      // The run's own resource calls go under the key of the session that
      // started it, through the live-key port: refused once that session
      // ended (spec §2.4). The providers beside the store.
      const key = this.callSessionKey();
      const servesResources = this.servesResources();
      const tools = new Map(this.scriptSiteTools ?? this.siteTools);
      // The host's breakpoint-conflict policy is the run's debugger's too.
      // What the host states (`debuggerOptions()`), never what the
      // instance's debugger resolved for an earlier request of the model's.
      const debuggerPolicy = this.debuggerOptions().breakpointConflict;
      const snapshot: ScriptRunSnapshot = {
        tools,
        // The run's RFC conversation opens on the starting connection's
        // destination: the record the listing read (`rfcConnectionTypeOf`),
        // whatever connection the host's fresh-connection factory makes.
        rfcConnection: connection,
        ...(debuggerPolicy !== undefined
          ? { debuggerBreakpointConflict: debuggerPolicy }
          : {}),
        readOnlyTools: this.readOnlyTools ?? readOnlyToolNames(),
        ...(servesResources
          ? {
              resources: (signal: AbortSignal) =>
                this.resourcePortOf(key, signal),
            }
          : {}),
        logger,
        systemType: this.systemType,
        accessChecks: this.accessChecks,
        abapGit: {
          restrictions: this.abapGitRestrictions,
          rawContext: {
            ...this.rawAdmissionContext(),
            deniedAction: deniedActionIn(
              new Map(this.scriptAbapGitSchemas ?? this.abapGitSchemas),
            ),
          },
          endpoints,
          servedOn: () => this.abapGitServedBy(systemKey),
        },
        searchStrategies: this.searchStrategies(),
        system,
        ...(systemId === undefined || systemId === '' ? {} : { systemId }),
        statedContext: this.statedContextOf(connection),
        requestContext,
        adtHeaders: this.adtHeadersOf(connection),
        capabilities:
          systemKey === undefined
            ? UNKNOWN_CAPABILITIES
            : this.adtHeaderPairs.capabilities(systemKey),
        batchAvailability: this.batchAvailabilityOf(connection),
        ...(this.batch === undefined
          ? {}
          : { batch: { keepRawParts: this.batch.keepRawParts } }),
        ...(this.envelopes === undefined
          ? {}
          : {
              envelopes: {
                keepRawParts: this.envelopes.keepRawParts,
                openEnvelopes: this.envelopes.openEnvelopes,
              },
            }),
        readFailure: this.failureReader(),
        openConnection: async (born) => {
          // Each session's a new object of its own: the host's
          // `freshConnection` returning the starting connection, or one
          // already owned, is refused, the object left untouched.
          const own = await openFreshConnection(
            connection,
            logger,
            born,
            () => new ScriptStartFailure(FRESH_CONNECTION_NOT_NEW_WORDS),
          );
          // The run's connection opens fresh ones as the instance's does.
          inheritFreshConnectionFactory(connection, own);
          return own;
        },
        expectedUser: caller.user,
        sapUserOf: (own) => this.connectionUsers.of(own),
        temporaryObjects: temporaryObjectsServed(
          this.allowWorkaround,
          this.systemType,
        ),
        temporaryLinks: temporaryLinksServed(
          this.allowWorkaround,
          this.systemType,
        ),
        writes: this.scriptWrites,
      };
      return { caller, snapshot };
    });
  }

  /**
   * What a run's start takes (the port's `source`): `scriptRunSource`'s
   * snapshot as it is without a strategy (26.2.0). With one
   * (`scriptRunStrategy`, spec §4.3), the run's context is built from the
   * same snapshot with the shared front before the server's execution, and
   * the strategy is captured here (`captureScriptTools`: the embedder's
   * tools listed once with the call's `signal`, a name of the session's
   * tools refusing the start) for the caller (spec §6.1): the system and
   * client of the starting connection and the SAP user it authenticates as.
   */
  private async scriptRunStart(signal: AbortSignal): Promise<
    | { readonly refused: ScriptOwnerRefusal }
    | { readonly snapshot: ScriptRunSnapshot }
    | {
        readonly context: RunContextBuilder;
        readonly scripted: ScriptedRun;
      }
  > {
    const source = await this.scriptRunSource(signal);
    if ('refused' in source) return source;
    const { caller, snapshot } = source;
    const strategy = this.scriptRunStrategy;
    if (strategy === undefined) return { snapshot };
    const map = new Map<string, MappedTool>();
    for (const [name, tool] of snapshot.tools) {
      map.set(name, {
        entry: tool.entry,
        readOnly: declaredReadOnly(tool.entry, name, snapshot.readOnlyTools),
      });
    }
    const scripted = await captureScriptTools(strategy, caller, map, signal);
    if ('refused' in scripted) return scripted;
    return {
      scripted,
      context: (run, parallelCalls, nested) =>
        detachedContext(snapshot, run, parallelCalls, { scripted, map }, nested)
          .context,
    };
  }

  /**
   * The run tool on the run's own connection, answered as this wrapper
   * answers a tool: its content, `isError` when it failed; a throw read by
   * the failure reader, else `return_error`. Its own request scope: the
   * call that started it ends long before, and nothing of it reaches here.
   */
  private async backgroundAnswer(
    call: HandlerEntry['call'],
    context: HandlerContext,
    args: ToolArgs,
  ): Promise<BackgroundRunAnswer> {
    try {
      const result = await runWithRequestSignal(
        new AbortController().signal,
        () => callHandler(call, context, args),
      );
      return plainToolAnswer({ result });
    } catch (error) {
      const read = readGuarded((t) => this.readFailure(t), error);
      if (read !== undefined) {
        return answerRead(read);
      }
      return return_error(error);
    }
  }

  /**
   * Who calls, for the leftover-session tools: the request's settings and
   * credential, resolved from the instance's source. An instance whose
   * connection the host gave has none to resolve: not available here. A
   * server that refuses before any connection (core's inspection-only mode)
   * overrides this.
   */
  protected async resolveCaller(
    signal: AbortSignal,
  ): Promise<ResolvedConnection> {
    const context = this.connectionContext;
    if (context?.kind !== 'built') {
      throw new ServerRefusal('leftover_sessions_unavailable');
    }
    throwIfRequestAborted(signal);
    return context.source.resolve(signal);
  }

  /**
   * What a session opened from `resolved` is kept as, when the instance
   * keeps runtime files — the host gave an owner and the instance serves a
   * destination (`ConnectionContext.destination`): the destination's name,
   * where its settings point, and the user they state (none for a token
   * credential). Read from the destination alone: nothing is asked of SAP.
   * None over RFC.
   */
  private sessionOf(resolved: ResolvedConnection): SessionIdentity | undefined {
    if (this.leftoverSessions === undefined) return undefined;
    const context = this.connectionContext;
    if (context?.kind !== 'built' || context.destination === undefined) {
      return undefined;
    }
    return sessionIdentity(
      context.destination,
      resolved.settings,
      resolved.systemContext?.login,
      statedSystemKind(this.statedSystemType()),
    );
  }

  /**
   * The owner, the caller's resolution and identity — the destination the
   * instance serves, where its settings point (`sessionOf`): nothing is
   * asked of SAP and no connection is built. Refused without an owner, and
   * on an instance that serves no destination.
   */
  private async leftoverCaller(signal: AbortSignal): Promise<{
    owner: LeftoverSessions;
    resolved: ResolvedConnection;
    identity: SessionIdentity | undefined;
  }> {
    const owner = this.leftoverSessions;
    if (owner === undefined) {
      throw new ServerRefusal('leftover_sessions_unavailable');
    }
    const resolved = await this.resolveCaller(signal);
    const context = this.connectionContext;
    if (context?.kind !== 'built' || context.destination === undefined) {
      throw new ServerRefusal('leftover_sessions_unavailable');
    }
    return { owner, resolved, identity: this.sessionOf(resolved) };
  }

  /** The leftover-session tools' port for one call. */
  private leftoverPort(signal: AbortSignal): LeftoverSessionTools {
    return {
      list: async () => {
        const { owner, identity } = await this.leftoverCaller(signal);
        // Over RFC no session is kept, and none is the caller's.
        return identity === undefined ? [] : owner.list(identity);
      },
      logoff: (handle) => this.logoffLeftover(handle, signal),
    };
  }

  /** The caller's leftover session `handle`, claimed; refused the same way whatever the reason. */
  private claimLeftover(
    owner: LeftoverSessions,
    identity: SessionIdentity | undefined,
    handle: string,
  ): ClaimedSession {
    const claimed =
      identity === undefined ? undefined : owner.claim(handle, identity);
    if (claimed === undefined) {
      throw new ServerRefusal('leftover_session_not_available');
    }
    return claimed;
  }

  /**
   * Logoff (any role): the platform's ICF logoff with the session's cookies
   * and no credential, then the file deleted — only once the logoff
   * completed: written, and the connection's `flushGoodbye()` settled
   * (`logoffCompleted`, no timer). connection 17.1 sends it from an instance
   * built on the session and disconnected without `connect()`: the logoff
   * and nothing else — no CSRF fetch before it, the credential's `prepare()`
   * never called. Its answer is not read, so whether the session still
   * lived is SAP's to know. A logoff not written, or not completed, gives
   * the file back as a leftover. It touches neither the instance's
   * connection nor its main flow.
   */
  private async logoffLeftover(
    handle: string,
    signal: AbortSignal,
  ): Promise<LogoffOutcome> {
    const { owner, resolved, identity } = await this.leftoverCaller(signal);
    const claimed = this.claimLeftover(owner, identity, handle);
    let settled = false;
    try {
      // A closed instance sends nothing, a logoff included.
      refuseIfClosed(this);
      const connection = createAbapConnection(
        resolved.settings,
        resolved.credential,
        this.logger,
        undefined,
        claimed.cookies,
        this.builtKind(),
      );
      // For this one operation: ended here, or by the instance's close.
      own(connection, { owner: this, role: 'fresh' });
      let failed = false;
      await endConnection(connection, () => {
        failed = true;
      });
      if (failed) throw new Error(LEFTOVER_LOGOFF_NOT_WRITTEN_WORDS);
      // The file goes only once the logoff completed, never on the write.
      if (!(await logoffCompleted(connection))) {
        throw new Error(LEFTOVER_LOGOFF_NOT_COMPLETED_WORDS);
      }
      owner.forget(claimed);
      settled = true;
      return { handle: claimed.handle, state: 'logged_off' };
    } finally {
      if (!settled) owner.release(claimed);
    }
  }

  /**
   * The instance's call site (spec §6.1): every dependency of a tool call's
   * admission and execution, taken from this instance — its tool set, its
   * registration of active calls (`trackCall`), its connection source and
   * main flow, its batch and envelopes, its access checks and abapGit
   * restrictions. Built once, on first use; each member reads the instance
   * when it is called, so an override of a protected member applies.
   */
  protected callSite(): CallSite {
    this.instanceSite ??= {
      tools: this.siteTools,
      track: <T>(
        name: string,
        run: (signal: AbortSignal) => Promise<T>,
        cancel?: AbortSignal,
      ) => this.trackCall(name, run, cancel),
      refusalAnswer: (error) => this.refusalAnswer(error),
      logger: this.logger,
      state: this.state,
      stateHandleDeclared: this.stateHandleArgument,
      heldLocks: this.heldLocks,
      systemType: this.systemType,
      accessChecks: this.accessChecks,
      abapGit: {
        restrictions: this.abapGitRestrictions,
        rawContext: () => this.rawAdmissionContext(),
        servedOn: (connection) => this.abapGitServedOn(connection),
        endpoints: () => this.abapGitEndpointsOfCall(),
      },
      ...this.recordedCalls.sites(),
      background: {
        requested: (args) => this.backgroundRequested(args),
        longReadInBackground: (tool, args) =>
          this.longReadInBackground(tool, args),
        longReadInCall: 'own',
        start: (tool, kind, call, context, args) =>
          this.startBackground(tool, kind, call, context, args),
      },
      sessionAdmission: (entry, args) => this.sessionAdmission(entry, args),
      runConnectionless: (call, args, signal) =>
        this.runConnectionless(call, args, signal),
      connections: {
        get: (signal) => this.getConnection(signal),
        enterMainFlow: (signal) => this.enterMainFlow(signal),
        isStale: (connection) => this.isStaleBuilt(connection),
        released: (connection) => this.connectionReleased(connection),
        systemBeforeTool: (connection, holdsFlow, signal, taken) =>
          this.systemBeforeTool(connection, holdsFlow, signal, taken),
        batchAvailabilityOf: (connection) =>
          this.batchAvailabilityOf(connection),
        adtHeadersOf: (connection) => this.adtHeadersOf(connection),
        capabilitiesOf: (connection) => this.capabilitiesOf(connection),
        onMainConnection: <T>(
          signal: AbortSignal,
          send: (connection: IAbapConnection) => Promise<T>,
        ) => this.onMainConnection(signal, send),
        inHeldFlow: <T>(
          holds: boolean,
          connection: IAbapConnection | undefined,
          fn: () => T,
        ) => this.inHeldFlow(holds, connection, fn),
        statedContextOf: (connection) => this.statedContextOf(connection),
        readAdtFailure: (failed) => this.readAdtFailure(failed),
      },
      handlerParts: {
        debugger: () => this.takeDebugger(),
        searchStrategies: () => this.searchStrategies(),
        readBuffer: () => this.readBufferContext(),
        longSession: this.longSessionPort,
        sessionFiles: this.leftoverSessions,
        resources: (signal: AbortSignal) =>
          this.resourcePort(this.callSessionKey(), signal),
      },
    };
    return this.instanceSite;
  }

  /**
   * One tool call, tracked from its entry — before the connection is
   * acquired — so idle() cannot miss a call still acquiring its connection.
   * The same entry and end are the user activity the state's idle bound
   * counts: it pauses while the call runs and counts from its end.
   *
   * Each call has a request signal of its own: aborted when the
   * session ends — the instance's transport closed (`closeInstance`), unless
   * the host connects a transport per request (`transportCloseEndsSession:
   * false`, http: a dropped request ends no call) — and
   * when the call ends whatever its outcome (the broker releases the
   * party it attached only then). A tool call cannot be cancelled: the
   * request's `extra.signal`, which the SDK also aborts for a client's
   * `notifications/cancelled`, is not read — the call runs to its end (the
   * SDK then sends no answer to a cancelled request). The one exception is
   * `cancel`, given only for the tools that start script runs (`RunScript`,
   * `RunScripts` and their compact forms) on a transport whose cancellation
   * is the client's (`clientCancelReachesCall`), or inside a long session
   * on a host with a transport per request (`cancelInLongSession`: the
   * request's signal, which the SDK aborts when the call's own response
   * closes, joined with `cancelRequest`'s): the call's signal then
   * aborts also when `cancel` aborts, and the scripts the call waits for
   * stop — a start with `wait: false` is given no `cancel`: neither its
   * start nor its run is touched. The registry of live
   * calls, where the call is registered here before anything else, keeps
   * its controller: the instance close (`closeInstance`) and the process
   * shutdown (`logOffAtOnce`) abort it — the call is interrupted, its
   * connections logged off at once. Once the process or this instance is latched, the
   * call is refused here — the shutdown refusal, before any connection or
   * handler.
   *
   * The call runs as this instance's (`runAsOwner`): a connection it opens is
   * this instance's, closed by its terminal close.
   */
  private trackCall<T>(
    name: string,
    run: (signal: AbortSignal) => Promise<T>,
    cancel?: AbortSignal,
  ): Promise<T | FailureAnswer> {
    const controller = new AbortController();
    const unregister = registerActiveTool(controller, {
      instance: this,
      name,
    });
    if (unregister === undefined) {
      return Promise.resolve(shutdownRefusalAnswer());
    }
    this.state.callStarted();
    const signal =
      cancel === undefined
        ? controller.signal
        : AbortSignal.any([controller.signal, cancel]);
    const call = runAsOwner(this, () => run(signal));
    const settled: Promise<void> = call
      .finally(() => {
        controller.abort();
        unregister();
        this.inFlight.delete(settled);
        this.state.callEnded();
      })
      .then(
        () => undefined,
        () => undefined, // the caller answers the failure; nothing rejects unhandled
      );
    this.inFlight.add(settled);
    return call;
  }

  /**
   * This server, as a registry that registers its own tools sees it: each
   * callback given to `registerTool` (or the older `tool`) is tracked like
   * the tools of a handler group — its request signal, the registry of live
   * calls, the request signal scope — and a call whose signal aborted before
   * the tool starts ends without reaching it.
   *
   * Such a callback can reach the instance's connection: the server it is
   * handed is this instance (every member bound, `getConnection` and
   * `onMainConnection` included), and a subclass's own registry may call its
   * protected members. So every call takes its turn in the main flow and
   * leaves it when the callback settled — whatever its name or its
   * arguments: no list exempts it (`worksOnOwnConnection` reads only a
   * handler group's tools, which are known). Inside the turn the instance's
   * connection is taken and its system information asked before the
   * callback runs, as before a handler group's tool (`systemBeforeTool`):
   * a failure is that call's answer, the
   * callback does not run, and the next call asks again. The callback runs
   * in the same system context scope, and a send through `onMainConnection`
   * runs at once on the connection its turn holds. An instance with no
   * connection source has nothing to reach and nothing to look up: the
   * callback runs in its turn alone.
   */
  private trackingRegistrations(): McpServer {
    const track =
      (
        name: string,
        callback: RegisteredToolCallback,
      ): RegisteredToolCallback =>
      (...callbackArgs) => {
        const tracked = () =>
          this.trackCall(name, async (signal) => {
            // The SDK passes `extra` last: `(args, extra)` or `(extra)`. The
            // callback sees the call's own signal there — the session's end —
            // never the SDK's, which a client's cancel aborts.
            const last = callbackArgs[callbackArgs.length - 1];
            const args =
              typeof last === 'object' && last !== null
                ? [...callbackArgs.slice(0, -1), { ...last, signal }]
                : callbackArgs;
            let leaveFlow: (() => void) | undefined;
            let inUse: IAbapConnection | undefined;
            try {
              throwIfRequestAborted(signal);
              // Every call takes its turn, whatever its name or arguments: a
              // callback can reach the instance's connection, and nothing in
              // its name proves it works on a connection of its own.
              leaveFlow = await this.enterMainFlow(signal);
              // A registry's own tool is not served while a batch is open: it
              // is no batch tool, and nothing proves it records.
              if (this.recordedCalls.batchOpenFor(name)) {
                throw new ServerRefusal(
                  'batch_not_recordable',
                  batchNotServedWords(name),
                );
              }
              const run = () =>
                runWithRequestSignal(signal, async () => {
                  // Its turn came after the session ended: it never runs.
                  throwIfRequestAborted(signal);
                  return callback(...args);
                });
              // No connection source: nothing of the instance's to reach, so
              // nothing to look up; a send from within takes its turn's
              // connection itself (and finds none).
              if (this.connectionContext === null) {
                return await this.inHeldTurn(run);
              }
              // Taken inside the turn, so no session the call ahead lost is
              // handed on. Its system information is asked before the callback
              // runs, as before a handler group's tool: a failure is this
              // call's answer, the callback does not run, and the next call
              // asks again.
              const connection = await this.getConnection(signal);
              inUse = connection;
              const { system } = await this.systemBeforeTool(
                connection,
                true,
                signal,
                (taken) => {
                  inUse = taken;
                },
              );
              return await this.inHeldFlow(true, connection, () =>
                withDestinationSystemContext(
                  this.statedContextOf(connection),
                  () => withKnownSystemContext(system, () => run()),
                ),
              );
            } catch (error) {
              const read = readGuarded((t) => this.readFailure(t), error);
              if (read !== undefined) return answerRead(read);
              throw error;
            } finally {
              if (inUse !== undefined) this.connectionReleased(inUse);
              leaveFlow?.();
            }
          });
        // Its wire lines name the call (`wireTrace.ts`), as a handler
        // group's tool's do: the SDK's `extra`, last, holds its JSON-RPC id
        // (untyped here, so read and checked).
        const rpc = child(callbackArgs[callbackArgs.length - 1], 'requestId');
        return typeof rpc === 'string' || typeof rpc === 'number'
          ? inToolCall(rpc, tracked)
          : tracked();
      };
    const wrapLast = (
      registerArgs: readonly RegistrationArg[],
    ): readonly RegistrationArg[] => {
      const last = registerArgs[registerArgs.length - 1];
      const name =
        typeof registerArgs[0] === 'string' ? registerArgs[0] : 'a tool';
      return typeof last === 'function'
        ? [
            ...registerArgs.slice(0, -1),
            track(name, (...callbackArgs: unknown[]): unknown =>
              Reflect.apply(last, undefined, callbackArgs),
            ),
          ]
        : registerArgs;
    };
    // A registry's own tool runs outside batch mode: where the instance has
    // a batch owner and serves the communication batch, its description says
    // so (spec §3) — the same rule as a handler group's tools the
    // eligibility table does not list.
    const described = (
      registerArgs: readonly RegistrationArg[],
    ): readonly RegistrationArg[] => {
      if (this.batch === undefined || !this.servesCommunicationBatch)
        return registerArgs;
      const name = registerArgs[0];
      if (typeof name !== 'string' || runsBesideBatch(name))
        return registerArgs;
      const sentence = OUTSIDE_BATCH_SENTENCE;
      const second = registerArgs[1];
      const appended = (description: string) =>
        description.trimEnd().length === 0
          ? sentence
          : `${description.trimEnd()} ${sentence}`;
      if (typeof second === 'string') {
        // `tool(name, description, …)`.
        return [name, appended(second), ...registerArgs.slice(2)];
      }
      if (typeof second === 'object') {
        // `registerTool(name, config, callback)`.
        const given = 'description' in second ? second.description : undefined;
        const description = typeof given === 'string' ? given : '';
        return [
          name,
          { ...second, description: appended(description) },
          ...registerArgs.slice(2),
        ];
      }
      return registerArgs;
    };
    return new Proxy(this, {
      get: (target, property) => {
        if (property === 'registerTool' || property === 'tool') {
          // Either form, as the SDK declares it: strings and objects in
          // (a name, a description, a config, a schema, annotations, the
          // callback), the registered tool out.
          const registrar: ToolRegistrar = { register: target[property] };
          const register = registrar.register;
          // Its search texts are attached whatever the batch owner, in
          // either form (`registerTool` or `tool`), once it is registered.
          const registerTracked: RegisteredToolCallback = (...registerArgs) => {
            // Read once: the SDK's forms take strings and objects (a config,
            // a schema, annotations, the callback); a call holding anything
            // else is passed on as it came.
            const registration = registrationOf(registerArgs);
            const registered =
              registration === undefined
                ? withSearchMeta(
                    registerArgs[0],
                    Reflect.apply(register, target, registerArgs),
                  )
                : this.recordedRegistryTool(
                    registration[0],
                    withSearchMeta(
                      registration[0],
                      withReadOnlyHint(
                        registration[0],
                        Reflect.apply(
                          register,
                          target,
                          wrapLast(described(registration)),
                        ),
                        this.readOnlyHint,
                      ),
                    ),
                  );
            // Taken only once the SDK registered it: a registration that
            // threw leaves the name to the server's own tool.
            const named = registerArgs[0];
            if (typeof named === 'string') this.registryToolNames.add(named);
            return registered;
          };
          return registerTracked;
        }
        const value: unknown = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }
}

/**
 * Whether SAP already ended `connection`'s session: ended here, or the
 * connection says it is no longer connected (connection 16: a lost session
 * spends the instance). Such a connection is replaced, never reused.
 */
function isSpent(connection: IAbapConnection): boolean {
  if (isEnded(connection)) return true;
  try {
    return connection.isConnected?.() === false;
  } catch {
    return false;
  }
}

/**
 * The fixed words of a waiting script-run call of a long session cancelled
 * before it started (a `notifications/cancelled` that came while its POST
 * queued): nothing was run.
 */
export const CANCELLED_BEFORE_START_WORDS =
  'the call was cancelled before it started: no script was run';

/** The answer of a waiting script-run call cancelled before it started. */
function cancelledBeforeStartAnswer(): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  return {
    content: [{ type: 'text', text: CANCELLED_BEFORE_START_WORDS }],
    isError: true,
  };
}

/** The fixed words of a leftover session's logoff that was not written. */
export const LEFTOVER_LOGOFF_NOT_WRITTEN_WORDS =
  'the logoff of the leftover session could not be written; its record is kept';

/** The fixed words of a leftover session's logoff that was written and did not complete. */
export const LEFTOVER_LOGOFF_NOT_COMPLETED_WORDS =
  'the logoff of the leftover session did not complete; its record is kept';

/**
 * Whether SAP's answer to the request in a resumed session says the session
 * is gone (connection 17, read by status from the error's `response`, never
 * its words): a `401`, or an answer that is not that session's (a `2xx`
 * naming another session, none, or no token). Any other status — a redirect
 * (not followed), a server failure — is the call's error as SAP gave it: the
 * session may still live.
 */
function sessionGone(status: number): boolean {
  return status === 401 || (status >= 200 && status < 300);
}

/** System information as a lookup gives it: an answer naming the user. */
type KnownSystemContext = Exclude<ResolvedSystemContext, null>;

/** A connection's parameters as kept, and the information they came with. */
interface KnownParameters {
  parameters: ResolvedSystemContext;
  information: KnownSystemContext | undefined;
}

/**
 * What the instance keeps per destination: its parameters once known, and
 * whether it has the communication batch.
 */
interface DestinationRecord {
  known?: KnownParameters;
  batchAvailability: BatchAvailability;
}

interface Destination {
  credential: IAuthProvider;
  target: string;
  /**
   * The user it states — its settings' `SAP_USERNAME`, else its source's
   * login (`x-sap-login`); what an on-premise system without
   * `systeminformation` needs. Not part of the key.
   */
  user: string | undefined;
  /** The destination's own `SAP_RESPONSIBLE`, taken before `user`. */
  responsible: string | undefined;
}

/** The target system settings point at, as a key (`adtSystemKey`). */
function targetOf(settings: SapConfig): string {
  return adtSystemKey(settings);
}

function getDefaultLogger(): Logger {
  return stderrLogger;
}

/**
 * Logger that writes all levels to stderr.
 * Safe for stdio mode — never writes to stdout (reserved for JSON-RPC protocol).
 */
const stderrLogger: Logger = {
  info: (msg: string) => process.stderr.write(`[INFO] ${msg}\n`),
  debug: (msg: string) => process.stderr.write(`[DEBUG] ${msg}\n`),
  warn: (msg: string) => process.stderr.write(`[WARN] ${msg}\n`),
  error: (msg: string) => process.stderr.write(`[ERROR] ${msg}\n`),
};

/**
 * An argument of a tool's registration, as the SDK's forms take them
 * (`registerTool(name, config, callback)`, `tool(name, …, callback)`): a
 * string, or an object — a config, a schema, annotations, the callback.
 */
type RegistrationArg = string | object;

/**
 * The SDK's `registerTool` and `tool`, as the registry's proxy calls them:
 * each takes strings and objects and answers the `RegisteredTool` it made.
 */
interface ToolRegistrar {
  register(
    this: McpServer,
    ...registerArgs: readonly RegistrationArg[]
  ): RegisteredTool;
}

/**
 * A tool callback a registry registered, as the MCP SDK calls it: what it is
 * handed — the SDK's arguments and `extra`, the call's own signal in it — goes
 * on to the callback the registry gave the SDK, and is read by nothing here.
 */
type RegisteredToolCallback = (...callbackArgs: unknown[]) => unknown;

/**
 * The registration's arguments read once at the registry's proxy, which the
 * compiler sees untyped: each a string or an object, else `undefined`.
 */
function registrationOf(
  args: readonly unknown[],
): RegistrationArg[] | undefined {
  const read: RegistrationArg[] = [];
  for (const arg of args) {
    if (typeof arg === 'string' || typeof arg === 'function') read.push(arg);
    else if (typeof arg === 'object' && arg !== null) read.push(arg);
    else return undefined;
  }
  return read;
}

/**
 * A registry's own registered tool, given the `_meta` its name has in the
 * search table (merged into what it carries); a tool the table does not name,
 * or a registration that answered no updatable tool, is left as it is.
 */
function withSearchMeta(name: unknown, registered: unknown): unknown {
  if (typeof name !== 'string') return registered;
  const search = searchMeta(name)._meta;
  if (
    search === undefined ||
    typeof registered !== 'object' ||
    registered === null ||
    !('update' in registered)
  ) {
    return registered;
  }
  const update = registered.update;
  if (typeof update !== 'function') return registered;
  const meta = '_meta' in registered ? registered._meta : undefined;
  update.call(registered, {
    _meta: {
      ...(typeof meta === 'object' && meta !== null && !Array.isArray(meta)
        ? meta
        : {}),
      ...search,
    },
  });
  return registered;
}

/**
 * A registry's own registered tool under the server's read-only-hint `list`
 * (`toolAnnotations.readOnlyHint`): a tool the list names gets
 * `readOnlyHint: true` merged into the annotations it carries, in either
 * registration form, once it is registered. No list (the default: each
 * definition's own mark, which a raw registration does not have), a tool
 * the list does not name, or a registration that answered no updatable tool
 * is left as the registry registered it.
 */
function withReadOnlyHint(
  name: RegistrationArg | undefined,
  registered: RegisteredTool,
  list: readonly ToolPattern[] | undefined,
): RegisteredTool {
  if (
    list === undefined ||
    typeof name !== 'string' ||
    !namedByHintList(name, list)
  ) {
    return registered;
  }
  registered.update({
    annotations: { ...registered.annotations, readOnlyHint: true },
  });
  return registered;
}

/** An embedder's `systemContext` as a destination's stated context: its values only. */
function destinationContextOf(
  context: Partial<IAdtSystemContext> | undefined,
): DestinationSystemContext | undefined {
  if (context === undefined) return undefined;
  const stated: DestinationSystemContext = {};
  if (context.responsible) stated.responsible = context.responsible;
  if (context.masterSystem) stated.masterSystem = context.masterSystem;
  if (context.masterLanguage) stated.masterLanguage = context.masterLanguage;
  return stated;
}

/**
 * `description` as a script reads it: a state the model's calls carry on by
 * a `state_handle` is, in a run, its session key's.
 */
export function scriptDescription(description: string): string {
  const parts = partsOfDescription(description);
  if (parts?.notes?.includes(stateHandleAnswered) !== true) return description;
  return toolDescription({
    ...parts,
    notes: parts.notes.map((note) =>
      note === stateHandleAnswered ? sessionKeyHeld : note,
    ),
  });
}

export { envelopedDescription };

/** Whether `tools` — a call site's — serve the resource read: core's `ReadResource`, compact's `HandlerResource` `read`. */
function siteReadsResources(tools: ReadonlyMap<string, SiteTool>): boolean {
  return servesResourceAction(tools, 'read', (tool) =>
    schemaFields(tool.entry.toolDefinition.inputSchema).values('action'),
  );
}

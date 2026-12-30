/**
 * The embeddable MCP server, for hosting ADT tools inside your own application.
 *
 * This is the Apache-2.0 half of the project. It carries no transport: a host
 * application supplies its own, which is what makes it embeddable. The
 * standalone server — stdio and streamable HTTP, the launcher and the CLI —
 * is the separate `@mcp-abap-adt/core` package and is AGPL-3.0-only.
 *
 * Keeping them apart is the point. A network service that linked the AGPL
 * server would take on its section 13 obligations; one that embeds this package
 * does not.
 */

import '../lib/instance.js';

/**
 * abapGit for an instance: the restrictions the host configured
 * (`abapGitRestrictions`), and the approved git endpoints with their
 * credentials (`abapGitEndpoints`), refused at creation with an
 * `ApprovedEndpointError` when one cannot be an endpoint.
 */
export type { AbapGitRestrictionSignal } from '../lib/abapGit/admission.js';
export {
  type ApprovedEndpointConfig,
  ApprovedEndpointError,
} from '../lib/abapGit/approvedEndpoints.js';
/** Who calls a tool: the model or a script. */
export { servesPairOn } from '../lib/access/narrowing.js';
export type { Caller } from '../lib/access/toolAccess.js';
export { type ActiveTool, activeTools } from '../lib/activeTools.js';
/**
 * The corrected request header pairs of the systems the process talks to
 * (`adtHeaderPairs`): a pair SAP answered `406`/`415` to, corrected, kept
 * per system and operation. A host shares one between its instances.
 */
export {
  AdtHeaderPairs,
  type AdtHeaderPort,
} from '../lib/adtHeaders/AdtHeaderPairs.js';
/**
 * Background runs of the code-running tools and the listed long reads: the strategy's contract
 * (`IBackgroundRuns`) — where runs and their answers are kept, by the key of
 * the long session that started them (spec §2.2). lib ships no implementation: a host hands its
 * instances its own, or `@mcp-abap-adt/background-runs-memory`'s
 * (`backgroundRuns`). Without one, a code run's `background: true` is
 * refused, and a listed long tool answers its result in the call.
 */
export type {
  BackgroundRunAnswer,
  BackgroundRunDiscarded,
  BackgroundRunListing,
  BackgroundRunRecord,
  BackgroundRunStart,
  BackgroundRunStarted,
  BackgroundRunState,
  IBackgroundRuns,
} from '../lib/backgroundRuns/index.js';
/**
 * The owner of the running background runs, by `run_handle`: a host that
 * serves one client through several instances hands each the same one
 * (`backgroundRunOwner`), so a discard reaching any of them cancels a
 * running read.
 */
export { BackgroundRunOwner } from '../lib/backgroundRuns/owner.js';
/**
 * The owner of an instance's batch state (batch mode: the open batch and the
 * last batch's answers): created by the host, one per instance, handed to it
 * (`batch`). Without one the batch tools answer `batch_mode_unavailable`.
 */
export {
  type BatchAnswer,
  type BatchKind,
  type BatchMode,
  InstanceBatch,
  type OpenBatch,
  type RawPart,
  type RecordedCall,
} from '../lib/batch/InstanceBatch.js';
export { InstanceEnvelopes } from '../lib/batch/InstanceEnvelopes.js';
export {
  CAPABILITY_NAMES,
  type Capability,
  type CapabilityMap,
  type CapabilityReading,
  isCapability,
} from '../lib/capabilities/capabilityMap.js';
/**
 * The credential a `ConnectionSource` answers (`ResolvedConnection`'s
 * `credential`): only the sources make one — a destination's provider as
 * the broker answered it (`credentialFromDestination`).
 */
export {
  credentialFromDestination,
  SourcedCredential,
} from '../lib/credentialSources.js';
/**
 * The scripts a provider serves to be run by their URI
 * (`ResourceProvider.scriptInterfaces`), which `FindScript` lists, and the
 * run tools' library section, which names it.
 */
export {
  type LibraryScriptInterface,
  type LibrarySection,
  librarySection,
  type ScriptWords,
  scriptWords,
} from '../lib/description/librarySection.js';
/**
 * Closing an embedder's own instance when its client closed: the latch of that instance, its connections logged off at once and
 * its calls interrupted in the same tick — no running tool awaited —, its
 * state let go, its MCP server closed. The shutdown machinery itself is the launchers'
 * (`@mcp-abap-adt/lib/state`).
 */
export { type ClosableInstance, closeInstance } from '../lib/instanceClose.js';
/**
 * The server's `instructions` and the native MCP resources (spec §5), for
 * an embedder with its own `McpServer`: `instructionsFor(setKind,
 * providers)` is the text passed as its `instructions`;
 * `registerNativeResources(server, port, view, transport)` adds
 * `resources/list` and `resources/read` over a port (`resourceTools`) —
 * `providers-only` on `http`. `BaseMcpServer` does both itself;
 * `HandlerExporter` has `instructions()` and `registerNativeResources(server,
 * transport)`.
 */
export { instructionsFor, serverDescriptionFor } from '../lib/instructions.js';
/**
 * The owner of the process's runtime session files (leftover sessions of a
 * killed process, listed, resumed or logged off by the user): created by the
 * host, handed to its instances (`leftoverSessions`). Without one an
 * instance keeps no file. core (stdio) creates one; http does not — one
 * such server holds the sessions of many users.
 */
export {
  LeftoverSessions,
  type LeftoverSessionsOptions,
  nodeProcessProbe,
  type ProcessProbe,
  type ProcessStamp,
  runtimeDirectory,
  sapAnswerOf,
} from '../lib/leftoverSessions/index.js';
export { promptKitOf } from '../lib/prompts/kit.js';
/**
 * What a provider's prompts (`ResourceProvider.prompts`) are built of: the
 * clients a launch is named for, a prompt's arguments and its instruction.
 */
export type { PromptClient } from '../lib/prompts/launch.js';
/** The text of a prompt, in XML sections: the shipped use cases' and a user's own are written by it. */
export { type PromptTextParts, promptText } from '../lib/prompts/promptText.js';
export type {
  PromptArgumentsSchema,
  PromptInstruction,
  PromptStep,
} from '../lib/prompts/types.js';
/**
 * The MCP protocol era 2026-07-28: its wire constants, the readers of a
 * request's `_meta`, and what an instance states for `server/discover`
 * (`BaseMcpServer.discovery()`). A host's shim answers that era from them;
 * it tells the instance the era of each request (`setRequestEra`).
 */
export {
  CLIENT_CAPABILITIES_META,
  claimedVersion,
  type ListenFilter,
  MODERN_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META,
  type ProtocolEra,
  type ProtocolOption,
  requestedListenFilter,
  SERVER_INFO_META,
  type ServerDiscovery,
} from '../lib/protocol/modern.js';
export {
  currentRequestSignal,
  RequestAbortedError,
  raceRequestSignal,
  runWithRequestSignal,
  throwIfRequestAborted,
} from '../lib/requestSignal.js';
/**
 * A user's own guides and tool profiles, kept as resources: the frontmatter
 * of a guide or a prompt read (`readFrontmatter`), a profile read
 * (`parseOwnProfile`), and the stored ones of a server's family judged
 * (`storedOwn`, by the `ProfileRules` of `profileRulesOf`,
 * `@mcp-abap-adt/lib/tool-set`).
 */
export {
  type Frontmatter,
  readFrontmatter,
} from '../lib/resources/frontmatter.js';
/** The tool that reads a resource, a provider's included, by its URI. */
export { READ_RESOURCE } from '../lib/resources/group.js';
/**
 * The guide tools (FindGuide, ReadGuide, FindTool): what a provider offers
 * as guidance pages (`guidePages`) and tool cards (`toolCards`); and
 * FindScript, the scripts it serves (`scriptInterfaces`).
 */
export {
  FIND_GUIDE,
  FIND_SCRIPT,
  FIND_TOOL,
  GUIDE_KINDS,
  GUIDE_TOOL_NAMES,
  type GuideKind,
  type GuidePage,
  READ_GUIDE,
  type ToolCard,
  type ToolTask,
} from '../lib/resources/guideTools.js';
/**
 * The resource store's contract (spec §2.2, §3), keyed by the long
 * session's key, and what a store checks and computes: the input domain,
 * the bound of one resource and the largest global record on disk. The
 * scopes a store offers (`ResourceScopeInfo`) are shown by WriteResource
 * and checked once when a server is built (`offeredResourceScopes`).
 */
export {
  DEFAULT_RESOURCE_MAX_MB,
  descriptionOf,
  type FindableScript,
  type FindableScripts,
  type IResourceStore,
  isAbsentOrPrintable,
  isPrintableResourceText,
  isResourceMaxMb,
  MIME_TYPE_MAX_LENGTH,
  mimeTypeOf,
  OPERATOR_SCRIPT_URI_PREFIX,
  offeredResourceScopes,
  PROVIDER_KINDS,
  type ProviderKind,
  RESOURCE_DESCRIPTION_WORDS,
  RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS,
  RESOURCE_KINDS,
  RESOURCE_MAX_MB_LIMIT,
  RESOURCE_SCOPES,
  RESOURCE_SCOPES_REFUSAL_WORDS,
  RESOURCE_URI_LENGTH,
  RESOURCE_URI_PREFIX,
  type ResourceInput,
  type ResourceKind,
  type ResourceRecord,
  type ResourceReference,
  type ResourceRefused,
  type ResourceScope,
  type ResourceScopeInfo,
  type ResourceTooLarge,
  recordMaxBytes,
  resourceContentBytes,
  resourceInputProblem,
  resourceMaxBytes,
  resourceMaxMbRefusal,
} from '../lib/resources/index.js';
export {
  type NativeResourcesTransport,
  RESOURCE_NOT_FOUND,
  registerNativeResources,
} from '../lib/resources/native.js';
export {
  GUIDE_FORMAT_WORDS,
  guideFaults,
} from '../lib/resources/ownGuides.js';
export {
  type FaultyProfile,
  faultyProfileWords,
  type OwnProfile,
  type PlacedProfile,
  PROFILE_FORMAT_WORDS,
  type ProfileRules,
  parseOwnProfile,
  storedOwn,
} from '../lib/resources/ownProfiles.js';
export {
  type FaultyPrompt,
  faultyPromptWords,
  type OwnPrompt,
  type PlacedPrompt,
  PROMPT_FORMAT_WORDS,
  type PromptRules,
  parseOwnPrompt,
  storedPrompts,
  type UseCaseArgument,
} from '../lib/resources/ownPrompts.js';
export {
  OwnPromptsHost,
  type OwnPromptsHostOptions,
} from '../lib/resources/ownPromptsHost.js';
export {
  type ListedResource,
  PROVIDER_SCOPE,
  type ReadResourceRecord,
  type ResourceTools,
  type ResourceToolsOptions,
  resourceTools,
} from '../lib/resources/port.js';
export {
  type InstructionProfile,
  type InstructionScope,
  matchesQuery,
  NO_PROFILES,
  type PromptKit,
  type ProvidedPrompt,
  type ProvidedResource,
  type ProviderEntry,
  profileReached,
  providedWhenRead,
  type ResourceProvider,
  type ServedAfterSwitch,
  type ServedProfiles,
  statedProfile,
} from '../lib/resources/providers.js';
/**
 * Resource providers (spec §1): read-only resources a server serves beside
 * its store under a URI prefix of their own (`resourceProviders` of
 * `BaseMcpServer` and `HandlerExporter`), each asked with the server's
 * `ProviderView` — the tools the model and a script may call, the
 * access decision and the stated system kind. `matchesQuery` is
 * `ListResources`' `query`; `uriRunnable` the host's conditions of a run by
 * `script_uri`; `offersValue` whether a tool's schema offers a dispatch value,
 * `offersValueOrPart` a dispatch value or a part;
 * `isReadTool` whether a tool is a read (its description's `[read-only]`).
 */
export {
  DISPATCH_FIELDS,
  isReadTool,
  offersValue,
  offersValueOrPart,
  type ProviderSetKind,
  type ProviderView,
  type ProviderViewInput,
  providerViewOf,
  type RfcView,
  rfcViewOf,
  runCallText,
  runScriptCallText,
  runToolOf,
  runWordsOf,
  type ToolFields,
  toolFields,
  type ViewTool,
} from '../lib/resources/providerView.js';
export {
  canRunScripts,
  runCallOf,
  startsRuns,
  uriRunnable,
} from '../lib/resources/scriptStart.js';
export { StartSelections } from '../lib/resources/startSelections.js';
/**
 * A script's typed header (`@script`, `@description`, `@input`,
 * `@output`): the one source of its interface, read by plain code
 * (`parseScriptHeader`), shown on one line (`scriptSignature`) and its
 * `@input` checked against a run's `args` before it starts.
 */
export {
  isPlainScriptName,
  membersText,
  memberTypeText,
  parseScriptHeader,
  type ScriptHeader,
  type ScriptHeaderProblems,
  type ScriptHeaderTag,
  type ScriptSchema,
  schemaProblems,
  scriptArgsProblems,
  scriptSignature,
} from '../lib/scriptHeader/index.js';
/**
 * Script runs of `RunScript`: the strategy's contract (`IScriptRuns`) — where
 * runs and their answers are kept, by the key of the long session that
 * started them (spec §2.2) — and the
 * runner's (`ScriptRunner`): how a run's child is launched and its messages
 * read. lib ships neither implementation: `@mcp-abap-adt/script-runs` ships
 * both. The host creates one `ScriptRunOwner` from them, hands it to every
 * instance it makes (`scriptRuns`) and kills its children at its shutdown
 * (`killAll()`). RunScripts' parts: a call's scope (`CallScope`, opened by
 * `ScriptRunOwner.openCall`), the session's store as a call's run reaches it
 * (`callScriptRuns`), the call's bound (`DEFAULT_SCRIPT_RUNS_PARALLEL`), the
 * nesting depth of script runs when the host gives none
 * (`DEFAULT_SCRIPT_NESTING_DEPTH`), and
 * the ports a custom `HandlerContext` carries (`ScriptRunTools`,
 * `ScriptRunBatchTools`).
 */
export type {
  Awaitable,
  CallRefusal,
  CallScope,
  CallStopListener,
  EmbedderScriptRunTools,
  EmbedderScriptTool,
  IEmbedderScriptTools,
  IScriptRuns,
  IScriptTools,
  RfcAnswer,
  RfcFailure,
  RfcOpener,
  RfcRefusalReason,
  RfcStatus,
  RunnerChild,
  RunnerChildMessage,
  RunnerParentMessage,
  ScriptCaller,
  ScriptRunAnswer,
  ScriptRunBatchTools,
  ScriptRunDiscarded,
  ScriptRunListing,
  ScriptRunner,
  ScriptRunOwnerOptions,
  ScriptRunReserved,
  ScriptRunState,
  ScriptRunStoppedBy,
  ScriptRunTools,
  ScriptToolAnswer,
  ScriptToolCall,
  ScriptToolVerdict,
  SessionScriptRuns,
} from '../lib/scriptRuns/index.js';
export {
  BASE64_MARK,
  callScriptRuns,
  DEFAULT_PARALLEL_CALLS,
  DEFAULT_SCRIPT_NESTING_DEPTH,
  DEFAULT_SCRIPT_RUNS_PARALLEL,
  declaredRfcModules,
  defaultScriptTools,
  isParallelCalls,
  isRfcModuleName,
  parallelCallsRefusal,
  rfcModuleRefusal,
  rfcOpenerOf,
  ScriptRunOwner,
  TEMPORARY_PACKAGE,
  TEMPORARY_PREFIX,
  type TemporaryObjectsStatus,
  temporaryLinksServed,
  temporaryObjectsServed,
  temporaryObjectsStatus,
  workaroundStartLine,
} from '../lib/scriptRuns/index.js';
/**
 * `SearchSource`'s strategies, the consumer's: passed as
 * `HandlerExporter`'s `sapAnswerStrategy` and `lineMatchStrategy` options; absent, the shipped ones answer.
 *
 * - The SAP-answer strategy (DO22): what a SAP answer to a failed read leads
 *   to, at its place. Only SAP answers reach it — a credential refusal ends
 *   the call, a failed batch envelope and anything that is no SAP answer are
 *   thrown, before any strategy. The shipped one, `skipSapAnswers`, skips
 *   every SAP answer.
 * - The line-match strategy (DO24): which lines of a source are hits. The
 *   shipped one, `substringLineMatch`, matches a case-insensitive substring.
 */
export type {
  LineMatchStrategy,
  ScanHit,
  ScanInput,
  ScanResult,
} from '../lib/search-source/lineMatch.js';
export { substringLineMatch } from '../lib/search-source/lineScanner.js';
export {
  type SapAnswerDecision,
  type SapAnswerPlace,
  type SapAnswerStrategy,
  skipSapAnswers,
} from '../lib/search-source/readFailure.js';
export { sessionKeepAliveMsOf } from '../lib/sessionKeepAlive.js';
/**
 * The source-parts reads' analyzer (`docs/architecture/SOURCE_PARTS.md`),
 * the consumer's: passed as the `codeAnalyzer` option of
 * `HandlerExporter`; absent, the shipped one,
 * `shippedCodeAnalyzer` (`@mcp-abap-adt/adt-code-analyzer`'s
 * `AdtCodeAnalyzer`), answers. A factory builds the analyzer of one call
 * over the members its `client` argument builds.
 */
export { shippedCodeAnalyzer } from '../lib/sourceParts/codeAnalyzer.js';
/** The outline element types lib names: what a text takes one from. */
export {
  ELEMENT_TYPES,
  type ElementType,
} from '../lib/sourceParts/elementTypes.js';
/**
 * The read buffer (ARCHITECTURE.md "Transport Servers"): an embedder keeps
 * one `InstanceReadBuffer` per long session and hands its scope
 * (`ReadBufferScope`, `buffer.scope(<ReadBufferScopeKey>)`) to every
 * server instance of the session as `readBuffer`; the binaries'
 * hosts give each instance its own, `readBufferMaker` their maker of it.
 */
export {
  InstanceReadBuffer,
  type ReadBufferScope,
  type ReadBufferScopeKey,
  type ReadBufferSettings,
  readBufferMaker,
} from '../lib/sourceParts/readBuffer.js';
export type {
  CodeAnalyzer,
  CodeAnalyzerFactory,
} from '../lib/sourceParts/types.js';
/**
 * The owners of an instance's locks (`heldLocks`) and of its long session
 * (`longSession`), created by the host for each instance alone. A host whose
 * instances last one request each and that routes by `state_handle` gives
 * every instance `new HeldLocks({ routedByStateHandle: true })` and
 * `new LongSession()` beside `stateHandleArgument: true`, as the `http`
 * transport does (ARCHITECTURE.md, "The long session").
 */
export { HeldLocks, type HeldLocksOptions } from '../lib/state/heldLocks.js';
/**
 * The idle bound an instance's held state takes (`stateIdleMinutes`): minutes,
 * or `NO_IDLE_BOUND` for none — for a host that keeps the instance as long as
 * a session of its own (ARCHITECTURE.md, "Held state").
 */
export {
  NO_IDLE_BOUND,
  type StateIdleBound,
} from '../lib/state/idleBound.js';
export { LongSession } from '../lib/state/longSession.js';
/**
 * The registry of live session keys an embedder creates beside the stores it
 * shares and hands to its instances (`liveSessionKeys`): each instance's long
 * session gets a key there, and its close ends that key's state in each store.
 */
export {
  LiveSessionKeys,
  type LiveSessionKeysOptions,
  type RetiredSession,
  type SessionKey,
  type SessionScopedStore,
} from '../lib/state/sessionKeys.js';
/** The kinds of system a server states. */
export type { AbapSystemKind } from '../lib/systemKind.js';
export * from './BaseMcpServer.js';
export * from './ConnectionContext.js';
export * from './IHttpApplication.js';
export * from './IServerConfig.js';
export * from './MockAbapConnection.js';
export { type SessionStoresOf, sessionStoresOf } from './sessionStores.js';

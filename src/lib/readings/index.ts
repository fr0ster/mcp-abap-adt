/**
 * The server's readings of ADT answers: the result and failure strategies the
 * lib hands to `@mcp-abap-adt/adt-clients`, and the pure readings beneath
 * them. Internal to `@mcp-abap-adt/lib` — in none of its `exports`, imported
 * by no other package of the repository (`static/readingsBoundary.test.ts`).
 *
 * Taken from `@mcp-abap-adt/adt-strategies` 0.30.7, whose readings now live
 * here; this index re-exports the names the server uses. A change in how the
 * server reads an answer is a commit here, never a release of another package.
 *
 * Every reading is tested against recorded answers (`__tests__/`, the
 * recordings under `__tests__/fixtures/`).
 */

export {
  analyseActivation,
  analyseCdsTestDoubles,
  analyseCheck,
  analyseCheckRun,
  analyseDebuggeeEnd,
  analyseDebuggerFreed,
  analyseDeletion,
  analyseException,
  analyseMessageClassMessage,
  analyseObjectProperties,
  analysePublication,
  analyseUnitTest,
  analyseUnitTestStart,
  analyseUnsupportedStatus,
  analyseValidation,
  type IAdtActivationFailure,
  type IAdtMessageFailure,
} from './refusals/analyse';
// The readings underneath them — pure functions over a document, for a caller
// composing their own strategy rather than taking one.
export {
  type AdtMessage,
  type AdtRefusal,
  type IAdtStillInactive,
  isIndeterminateWalkAnswer,
  listedObjects,
  readAdtRefusal,
  readDeletionRefusal,
  readExceptionRefusal,
  readExceptionSubType,
  readUnstatedActivation,
  stillInactiveAmong,
} from './refusals/read';
export {
  asItCame,
  rawOf,
} from './result';
// The facts reducer of abapGit's new forms: structure and facts only.
export type {
  IAbapGitExternalRepoFacts,
  IAbapGitModifiedObjectsFacts,
  IAbapGitObjectsFacts,
  IAbapGitRepoFacts,
  IAbapGitReposFacts,
  IAbapGitStagingFacts,
} from './results/abapGitFacts';
// A code read from an answer, looked up once against the ADT type tables.
export { answeredObject } from './results/answeredObject';
export {
  atcRunStatus,
  atcStartedRun,
  atcSystemCheckVariant,
  atcWaitingRun,
  atcWorklistId,
  type IAtcRunStatus,
  type IAtcStartedRun,
  type IAtcWaitingRun,
} from './results/atc';
export {
  type IStructureComponent,
  type IStructureElementInfo,
  readStructureElementInfo,
} from './results/elementInfo';
export {
  feedDescriptors,
  feedEntries,
  feedGatewayErrorDetail,
  feedGatewayErrors,
  feedSystemMessages,
  feedVariants,
  type IFeedDescriptor,
  type IFeedEntry,
  type IGatewayErrorEntry,
  type ISystemMessageEntry,
} from './results/feeds';
export {
  type DocuLink,
  docuPage,
  type IDocuPage,
} from './results/keywordDocumentation';
export { readNavigationTarget } from './results/navigation';
export {
  type IObjectOutline,
  type IOutlineElement,
  type IOutlineLink,
  type IOutlinePoint,
  readObjectOutline,
} from './results/outline';
export {
  cloudTableSettings,
  type ICloudTableSettingsAnswer,
  type ITableSettingsAnswer,
  tableSettings,
} from './results/tableSettings';
export {
  type ISelectionTextsDocument,
  type ITextHeadingsDocument,
  type ITextSymbolsDocument,
  selectionTexts,
  textHeadings,
  textSymbols,
} from './results/textElements';
export {
  type IAbapTraceAccessTime,
  type IAbapTraceDbAccess,
  type IAbapTraceDbAccesses,
  type IAbapTraceEntry,
  type IAbapTraceFeed,
  type IAbapTraceHitList,
  type IAbapTraceHitListEntry,
  type IAbapTraceStatement,
  type IAbapTraceStatements,
  type ITraceProgramRef,
  type ITraceTiming,
  profilerDbAccesses,
  profilerHitList,
  profilerStatements,
  profilerTraceEntries,
  profilerTraceFeed,
  traceSchedulingProfilerId,
  traceSchedulingRequests,
  traceSchedulingTypes,
} from './results/traces';
export {
  type ICreatedTransport,
  type ITransportIncompleteEntry,
  type ITransportItem,
  type ITransportObjectEntry,
  type ITransportObjectEntryList,
  type ITransportRequestItem,
  type ITransportTaskItem,
  type ITransportTree,
  readTransportItem,
  transportCreated,
  transportItem,
  transportObjectEntryList,
  transportTree,
} from './results/transport';
export { unitTestRunId } from './results/unitTest';
export {
  ACTIVATION_RUNS_COLLECTION,
  type IInactiveObject,
  type IInactiveObjectsResponse,
  type INamedItem,
  type IRepositoryIncompleteNode,
  type IRepositoryNodeChild,
  type IRepositoryNodeContents,
  type IRepositoryObjectNode,
  type ISearchResult,
  type IWhereUsedReference,
  readSearchHits,
  utilActivationRunId,
  utilDiscoveryAccepts,
  utilDiscoveryCollections,
  utilDiscoveryReading,
  utilDiscoveryTemplates,
  utilInactiveObjects,
  utilNamedItems,
  utilNodeContents,
  utilSearchHits,
  utilWhereUsedReferences,
} from './results/utils';
export {
  type IObjectVersion,
  objectVersions,
} from './results/versions';
// Where a message stands in its source (`AdtMessage.position`).
export type {
  AdtSourcePoint,
  AdtSourcePosition,
} from './sourcePosition';

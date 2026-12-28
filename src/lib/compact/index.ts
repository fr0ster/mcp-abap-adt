/**
 * The compact facade's shared kernel — data and dispatch, no tool and no handler.
 *
 * The compact TOOLS move into packages of their own
 * (`@mcp-abap-adt/compact-readonly-entries`, `@mcp-abap-adt/compact-modify`); these five
 * modules do not, because both packages need them and neither may depend on the
 * other: the object types, the CRUD matrix that says which type does what, the
 * input schemas, the projections of the type tables and their boundary, and `dispatchCompact` with the route types.
 *
 * Nothing here imports a handler, which is what makes it shareable at all — a
 * shared module that pulled a write route would hand one to the read-only package
 * and undo the capability split (`compactCapabilitySplit.test.ts`).
 */

import '../instance.js';

export * from '../adtProjections.js';
export {
  acceptedCodeOf,
  acceptedOf,
  mainTypeCodeOf,
  notAccepted,
  sharedMainType,
} from '../adtTypeCode.js';
export {
  assembledParts,
  longRunning,
  pairsPurpose,
  purpose,
  toolDescription,
} from '../description/index.js';
/** A compact tool's listing: each routed target's, selected by the argument that routes it. */
export {
  listingModes,
  routedListing,
  routedModes,
} from '../detail/toolListing.js';
export { HANDLER_GET_DRAFT_TYPES } from '../draft/draftTypes.js';
export type { ReadVersion } from '../handlers/readVersion.js';
export { isJsonObject, type JsonValue, jsonAt } from '../json.js';
export { jsonOf } from '../jsonText.js';
// The SAPscript text kinds, core's and compact's one mapping and rule.
export {
  type KindObjectNames,
  type KindObjectProblem,
  kindObjectProblem,
  kindObjectWords,
  kindReading,
  LONG_TEXT_KIND_NAMES,
  LONG_TEXT_KINDS,
  type LongTextKind,
  presetObject,
} from '../longTexts/kinds.js';
export { LONG_TOOL_ADVICE, withLongToolAdvice } from '../longTools.js';
export { spentBy } from '../sessionLoss.js';
export { refusalAnswer as sourcePartRefusalAnswer } from '../sourceParts/answers.js';
export { writableIncludeOf } from '../sourceParts/writableIncludes.js';
export {
  LOCK_NOT_HELD_HERE_WORDS,
  LOCK_NOT_HELD_WORDS,
  lockHeldHere,
  lockNotHeldWords,
} from '../state/heldLocks.js';
export { DETAIL_SHAPE } from '../strategies/detail.js';
export { LOCK_WENT_WITH_SESSION_WORDS } from '../strategies/withLock.js';
export { argMember, isArgList, isArgObject } from '../toolArgValue.js';
export { byVariant } from '../variantDefinition.js';
export { hintOfActions } from './actionFacts.js';
export { type ActivationCall, activationCallOf } from './activationCall.js';
export { handlerBatchDefinition } from './batch/handleHandlerBatch.js';
export * from './compactDescriptions.js';
export {
  COMPACT_CRUD_MATRIX,
  type CompactCrudOperation,
} from './compactMatrix.js';
export {
  COMPACT_OBJECT_TYPES,
  type CompactObjectType,
  isMessageClassType,
} from './compactObjectTypes.js';
export {
  type CompactHandler,
  type CompactRoute,
  type CompactRouterMap,
  dispatchCompact,
} from './compactRoutes.js';
export {
  COMPACT_MAIN_PROGRAMS,
  compactActivateSchema,
  compactActivateSchemaFor,
  compactActivateSchemaWithNamesFor,
  compactActivateSchemaWithoutNamesFor,
  compactCreateSchema,
  compactCreateSchemaFor,
  compactDeleteSchema,
  compactDeleteSchemaFor,
  compactDeletionCheckSchemaFor,
  compactFeedSchema,
  compactGetDataSchema,
  compactGetSchema,
  compactGetSchemaFor,
  compactGetSchemaWithNamesFor,
  compactGetSchemaWithoutNamesFor,
  compactLockSchema,
  compactLockSchemaFor,
  compactTransportSchema,
  compactUpdateSchema,
  compactUpdateSchemaFor,
  compactValidateSchema,
  compactValidateSchemaFor,
  DELETABLE_TYPES,
  DELETION_CHECK_TYPES,
  EMPTIED_INCLUDE_TYPES,
  ENHANCEMENT_HOST_OPTIONS,
  FEED_ACTIONS,
  FEED_CONTRACT,
  type FeedAction,
  type FeedArgs,
  handlerFeedDefinition,
  handlerGetDataDefinition,
  handlerGetDataWithoutSqlDefinition,
  handlerGetDataWithSqlDefinition,
  handlerTransportDefinition,
  LOCK_ACTIONS,
  TRANSPORT_ACTIONS,
  type TransportAction,
  UNLOCK_NEEDS_HANDLE_WORDS,
} from './compactSchemas.js';
export { FIELD_TEXTS, PURPOSE_TEXTS } from './fieldTexts.js';
export type { HeldLockAnswer, NotUnlockedAnswer } from './lockAnswers.js';
export {
  either,
  exampleCodes,
  type Left,
  leftOf,
  listed,
  textsOf,
  when,
} from './memberTexts.js';
export {
  messageMemberArguments,
  withoutMessageArguments,
} from './messageArguments.js';
export {
  asReadType,
  fullReadLeft,
  HANDLER_READ,
  HISTORY_PARTS,
  handlerReadDefinitionFor,
  handlerReadDescription,
  handlerReadDescriptionParts,
  handlerReadSchemaFor,
  isReadPart,
  READ_FIELD_TAKES,
  READ_PART_DEFAULTS,
  READ_PART_NEEDS,
  READ_PARTS,
  READ_TYPE_PARTS,
  READ_TYPES,
  type ReadLeft,
  type ReadPart,
  type ReadType,
  readDefaultPart,
  readFieldsFor,
  readPartsOf,
  readPartsOn,
  readTypesOf,
  readVersionOf,
  servesRead,
  type Takes as ReadFieldTakes,
  TRACE_PARTS,
  TRACE_VIEWS,
  versionKindOf,
} from './readGroup.js';
export {
  CLASS_INCLUDE_MEMBERS,
  type COMPACT_ACTION_LOG_MEMBERS,
  type COMPACT_CONTENTS_MEMBERS,
  type COMPACT_FIELDS_MEMBERS,
  COMPACT_FORM_FILE_MEMBERS,
  COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  type COMPACT_URL_MEMBERS,
  isEnhancementHost,
} from './readParts';
export {
  readArgumentsForAction,
  type VersionAction,
  versionHistoryDefinition,
} from './repositoryReads.js';
export {
  HANDLER_RUN,
  type HandlerRunArgs,
  handlerRunDefinitionFor,
  handlerRunToolDefinition,
  isRunAction,
  RUN_ACTIONS,
  RUN_CONTRACTS,
  type RunAction,
  type RunTarget,
  runContract,
  runTargetsOn,
} from './runGroup.js';
export {
  HANDLER_SEARCH,
  type HandlerSearchArgs,
  handlerSearchDefinition,
  handlerSearchDefinitionFor,
  handlerSearchParts,
  isFlatTree,
  isSearchAction,
  LONG_SEARCH_ACTIONS,
  SEARCH_ACTION_TOOLS,
  SEARCH_ACTIONS,
  SEARCH_CONTRACT,
  type SearchAction,
  type SearchTargetTool,
  searchArgumentsOf,
  searchTargetArgs,
  searchTargetOf,
} from './searchGroup.js';
export { handlerSessionDefinition } from './session/handleHandlerSession.js';
export {
  defaultReadPart,
  isSourceless,
  isSourcelessName,
  SOURCELESS,
} from './sourceless.js';
export {
  COMPACT_PARTIAL_ROWS,
  COMPACT_PARTIAL_TYPES,
  COMPACT_SOURCE_PART_ADT_TYPES,
  COMPACT_SOURCE_PART_CODES,
  COMPACT_UPDATE_PARTIAL,
  handlerGetPartialDefinitionFor,
  handlerUpdatePartialDefinitionFor,
  PARTIAL_LISTS,
  PARTIAL_READS,
  type PartialList,
  type PartialRead,
  partialOutlineViewOf,
  WHOLE_READS,
} from './sourceParts';
export {
  LEGACY_SUB_RESOURCE_WORDS,
  subResourceRefusal,
} from './subResources.js';
export {
  type AtcItemArg,
  atcRunObjects,
  HANDLER_TEST,
  type HandlerTestArgs,
  handlerTestDefinitionFor,
  handlerTestToolDefinition,
  SOURCE_CODE_TYPES,
  syntaxTypesOn,
  TEST_ACTIONS,
  TEST_CONTRACTS,
  TEST_READS,
  type TestAction,
} from './test/definitions.js';
export type { HandlerTransportArgs } from './transportGroup.js';
export {
  CLASS_INCLUDE_TYPES,
  MODULE_ALONE_WORDS,
  namesModuleWithGroup,
  type Placement,
  placementOf,
  type RouteArguments,
  type RoutedAction,
  routeArgumentsOf,
} from './write/arguments.js';
export {
  HANDLER_WRITE,
  type HandlerWriteArgs,
  handlerWriteDefinition,
  handlerWriteDefinitionFor,
  handlerWriteDefinitionOf,
  handlerWriteToolDefinition,
  handlerWriteToolDefinitionFor,
  isWriteAction,
  isWriteRead,
  keptWriteActions,
  WRITE_ACTIONS,
  WRITE_CHANGES,
  WRITE_PARTS,
  WRITE_READS,
  WRITE_TYPES,
  type WriteAction,
  type WriteEdit,
  type WriteObjectItem,
  type WriteScope,
  writeActionsOf,
  writeTypesOf,
  writeTypesOn,
} from './write/definitions.js';

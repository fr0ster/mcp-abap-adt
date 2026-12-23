/**
 * Tool descriptions by construction (plan step 10): a tag, a purpose
 * sentence and the shared notes — the function alone. See `toolDescription`.
 */

export {
  assembledParts,
  compactOf,
} from './compact';
export {
  activateTool,
  checkTool,
  createTool,
  deleteTool,
  type KindTool,
  updateTool,
  validateTool,
  type WriteTool,
} from './kinds';
export {
  argDescriptions,
  LIBRARY_SECTION_TEXT,
  type LibraryScriptInterface,
  type LibrarySection,
  librarySection,
  modeOf,
  type ScriptWords,
  scriptWords,
  withLibrarySection,
} from './librarySection';
export {
  atcRunInCall,
  batchable,
  classLocalIncludes,
  enhancementAnchors,
  enhancementHosts,
  enhancementMetadata,
  envelopable,
  leftoverLogoffMark,
  lockAnswersStateHandle,
  longRunning,
  type Note,
  outlineViews,
  programIncludes,
  resourceListingFrame,
  scriptCallableTools,
  scriptLargeAnswer,
  scriptLongRun,
  scriptParallelCalls,
  scriptRunsParallel,
  scriptSavedRun,
  scriptTaskNoRead,
  scriptTaskRoute,
  searchSourceCost,
  sessionKeyHeld,
  sourcePartTargets,
  sourcePartUpdate,
  stateHandleAnswered,
  underLock,
  unlockUnderLock,
} from './notes';
export {
  withParallelCallsNote,
  withScriptParallelCalls,
  withScriptRunsParallel,
  withScriptRunsParallelNote,
} from './parallelCalls';
export {
  type Purpose,
  pairsPurpose,
  purpose,
  withArticle,
} from './purpose';
export { type ReaderParts, readerParts } from './readers';
export {
  type SourceReader,
  sourceReader,
  versionHistoryReader,
  versionSourceReader,
} from './sourceReader';
export {
  type DescriptionParts,
  type DescriptionTag,
  partsOfDescription,
  toolDescription,
} from './toolDescription';

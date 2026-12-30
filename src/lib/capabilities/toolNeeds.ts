/**
 * What each tool needs of the system it is called on: one static table, tool
 * (and, for a dispatching tool, its action or object type) → the
 * capabilities its call sends to (`capabilityMap.ts`). A tool whose call
 * needs nothing the map reads states the empty list.
 *
 * The table is keyed by every served tool (`SERVED_TOOLS`): its type is a
 * mapped type over that union, so a served tool without a row does not
 * compile. A row names what the call's own request goes to, measured in
 * the client library it sends through — never a guess from a release:
 *
 * - a delete goes through the deletion framework (`deletion/delete`), but a
 *   metadata extension's, a type group's, an Adobe form's and a check variant's delete and the
 *   deletes that are an update (a local section, a test class, a message)
 *   do not;
 * - the run tools go to the class run and the program run;
 * - the SQL read and the table read both go to the free-style data preview
 *   (the table read sends `SELECT * FROM <table>` through it), and so does
 *   the long-text read (`STXH`, `STXL`) and the application-log read (`BALHDR`, `BALDAT`, `T100`);
 * - the ABAP debugger's tools to the debugger, the AMDP debugger's to its
 *   own collection, the memory snapshots and the profiler to theirs;
 * - an ATC run and its status to the ATC runs, the customizing, the list
 *   and the check variants to a collection of their own each;
 * - the abapGit tools to the abapGit repositories;
 * - a class's and an interface's own reads and writes to their
 *   collections.
 *
 * Activation and the unit-test runs have no row of their own: neither
 * needs one collection. A group activation takes its route from the map
 * (`strategies/activationEndpoint.ts`: `activation/runs` served, the run;
 * else the classic `POST /activation`); the unit-test runs choose theirs by
 * what the system answers.
 */

import type { COMPACT_DELETE_ROUTES } from '../adtProjections';
import type { CompactObjectType } from '../compact/compactObjectTypes';
import { CLASS_INCLUDE_TYPES } from '../compact/write/arguments';
import type { ToolArgs } from '../handlers/interfaces';
import type { Capability } from './capabilityMap';

/** What one call needs: every capability listed, all of them served or unknown. */
export type Needs = readonly Capability[];

/**
 * A tool's needs: the same for every call, or read from the call's
 * arguments as the SDK parsed them (a compact tool's object type, mode or
 * kind).
 */
export type ToolNeed = Needs | ((args: ToolArgs) => Needs);

const NOTHING: Needs = Object.freeze([]);
const ABAPGIT: Needs = Object.freeze(['abapgit/repos']);
const AMDP_DEBUGGER: Needs = Object.freeze(['amdp/debugger/main']);
const ATC: Needs = Object.freeze(['atc/runs']);
const ATC_CHECKVARIANTS: Needs = Object.freeze(['atc/checkvariants']);
const ATC_CUSTOMIZING: Needs = Object.freeze(['atc/customizing']);
const ATC_VARIANTS: Needs = Object.freeze(['atc/variants']);
const CLASSES: Needs = Object.freeze(['oo/classes']);
const CLASSRUN: Needs = Object.freeze(['oo/classrun']);
const DEBUGGER: Needs = Object.freeze(['debugger']);
const DELETION: Needs = Object.freeze(['deletion/delete']);
const DELETION_CHECK: Needs = Object.freeze(['deletion/check']);
const FREESTYLE: Needs = Object.freeze(['datapreview/freestyle']);
const INTERFACES: Needs = Object.freeze(['oo/interfaces']);
const PROFILER: Needs = Object.freeze(['runtime/traces/abaptraces']);
const PROGRAMRUN: Needs = Object.freeze(['programs/programrun']);
const SNAPSHOTS: Needs = Object.freeze(['runtime/memory/snapshots']);

/**
 * What a compact read or write of each object type needs: every compact
 * object type keyed (`CompactObjectType`), so a new one does not compile
 * without its row. A class and an interface go to their own collections;
 * every other type to none the map reads.
 */
const OBJECT_TYPE_NEEDS: { readonly [T in CompactObjectType]: Needs } = {
  PACKAGE: NOTHING,
  DOMAIN: NOTHING,
  DATA_ELEMENT: NOTHING,
  TRANSPORT: NOTHING,
  TABLE: NOTHING,
  STRUCTURE: NOTHING,
  TABLE_TYPE: NOTHING,
  DDL: NOTHING,
  SERVICE_DEFINITION: NOTHING,
  SERVICE_BINDING: NOTHING,
  CLASS: CLASSES,
  UNIT_TEST: NOTHING,
  CDS_UNIT_TEST: NOTHING,
  LOCAL_TEST_CLASS: NOTHING,
  LOCAL_TYPES: NOTHING,
  LOCAL_DEFINITIONS: NOTHING,
  LOCAL_MACROS: NOTHING,
  PROGRAM: NOTHING,
  INCLUDE: NOTHING,
  TYPE_GROUP: NOTHING,
  ADOBE_FORM: NOTHING,
  INTERFACE: INTERFACES,
  FUNCTION_GROUP: NOTHING,
  FUNCTION_MODULE: NOTHING,
  FUNCTION_INCLUDE: NOTHING,
  BEHAVIOR_DEFINITION: NOTHING,
  BEHAVIOR_IMPLEMENTATION: NOTHING,
  METADATA_EXTENSION: NOTHING,
  MESSAGE_CLASS: NOTHING,
  MESSAGE_CLASS_MESSAGE: NOTHING,
  RUNTIME_PROFILE: NOTHING,
  RUNTIME_DUMP: NOTHING,
  PROGRAM_TEXT_ELEMENTS: NOTHING,
  FUNCTION_GROUP_TEXT_ELEMENTS: NOTHING,
  CLASS_TEXT_ELEMENTS: NOTHING,
  TABLE_SETTINGS: NOTHING,
  ENHANCEMENT_IMPLEMENTATION: NOTHING,
  ENHANCEMENT_SPOT: NOTHING,
  // Read from STXH/STXL through the data preview, as GetLongText does.
  FORM: FREESTYLE,
  STYLE: FREESTYLE,
  STANDARD_TEXT: FREESTYLE,
  LONG_TEXT: FREESTYLE,
  // Read from BALHDR/BALDAT/T100 through the data preview, as GetApplicationLog does.
  APPLICATION_LOG: FREESTYLE,
  // Read from VARID/VARIT/VARI through the data preview, as GetProgramVariant does.
  PROGRAM_VARIANT: FREESTYLE,
  // As GetCheckVariant: a classic one is read without the collection.
  CHECK_VARIANT: NOTHING,
  // HandlerRead's transaction code and its two history-only kinds.
  TRANSACTION: NOTHING,
  TRANSFORMATION: NOTHING,
  ACCESS_CONTROL: NOTHING,
};

/**
 * What `HandlerWrite` delete needs per object type, keyed by its routes
 * (`COMPACT_DELETE_ROUTES`), so a new route does not compile without its
 * row: the deletion framework for every delete but a metadata extension's,
 * a type group's, an Adobe form's and a check variant's, none for those that are an update; a
 * class's and an interface's also their own collection, as `DeleteClass` and
 * `DeleteInterface` need.
 */
const DELETE_NEEDS: {
  readonly [T in keyof typeof COMPACT_DELETE_ROUTES]: Needs;
} = {
  PACKAGE: DELETION,
  DOMAIN: DELETION,
  DATA_ELEMENT: DELETION,
  TABLE: DELETION,
  STRUCTURE: DELETION,
  TABLE_TYPE: DELETION,
  DDL: DELETION,
  SERVICE_DEFINITION: DELETION,
  SERVICE_BINDING: DELETION,
  CLASS: [...CLASSES, ...DELETION],
  CDS_UNIT_TEST: DELETION,
  PROGRAM: DELETION,
  INCLUDE: DELETION,
  TYPE_GROUP: NOTHING,
  ADOBE_FORM: NOTHING,
  CHECK_VARIANT: NOTHING,
  INTERFACE: [...INTERFACES, ...DELETION],
  FUNCTION_GROUP: DELETION,
  FUNCTION_MODULE: DELETION,
  BEHAVIOR_DEFINITION: DELETION,
  BEHAVIOR_IMPLEMENTATION: DELETION,
  METADATA_EXTENSION: NOTHING,
  LOCAL_TEST_CLASS: NOTHING,
  LOCAL_TYPES: NOTHING,
  LOCAL_DEFINITIONS: NOTHING,
  LOCAL_MACROS: NOTHING,
  UNIT_TEST: NOTHING,
  MESSAGE_CLASS: DELETION,
  MESSAGE_CLASS_MESSAGE: NOTHING,
};

/** The tables by object type, for a lookup by the call's `object_type`. */
const BY_OBJECT_TYPE: ReadonlyMap<string, Needs> = new Map(
  Object.entries(OBJECT_TYPE_NEEDS),
);
const BY_DELETED_TYPE: ReadonlyMap<string, Needs> = new Map(
  Object.entries(DELETE_NEEDS),
);

/**
 * `object_type` as the SDK parsed it, looked up in `table`; a value no row
 * names (the schema refused it before) needs nothing.
 */
function rowOf(table: ReadonlyMap<string, Needs>, type: unknown): Needs {
  return typeof type === 'string' ? (table.get(type) ?? NOTHING) : NOTHING;
}

/** A compact read or write of one object type: its collection where the map reads one. */
function compactObject(args: ToolArgs): Needs {
  return rowOf(BY_OBJECT_TYPE, args.object_type);
}

/**
 * `HandlerRead`: a read of the object's own collection, as the compact read
 * needed; its outline, elements and history parts none, as the tools they
 * came from (the outline, elements and history reads of the former compact tools).
 */
function handlerRead(args: ToolArgs): Needs {
  const part = args.part;
  // A trace read (part or type) is the profiler's.
  if (args.object_type === 'RUNTIME_PROFILE') return PROFILER;
  return part === 'outline' ||
    part === 'elements' ||
    part === 'versions' ||
    part === 'version_source' ||
    part === 'version_diff'
    ? NOTHING
    : compactObject(args);
}

/** `HandlerTest`: a read of the ATC setup its collection, as the core tool it is; the rest nothing. */
function handlerTest(args: ToolArgs): Needs {
  switch (args.action) {
    case 'atc_customizing':
      return ATC_CUSTOMIZING;
    case 'atc_variants':
      return ATC_VARIANTS;
    case 'atc_checks':
      return ATC_CHECKVARIANTS;
    default:
      return NOTHING;
  }
}

/**
 * `HandlerWrite`, by its action: a create's or an update's object type
 * its collection, a delete its route's needs (a class's local include is
 * an update of it: `CLASS_INCLUDE_TYPES`), a deletion check the deletion
 * framework; the rest nothing.
 */
function handlerWrite(args: ToolArgs): Needs {
  switch (args.action) {
    case 'create':
    case 'update':
      return compactObject(args);
    case 'delete': {
      const include = Object.entries(CLASS_INCLUDE_TYPES).find(
        ([key]) => key === args.include,
      )?.[1];
      return rowOf(
        BY_DELETED_TYPE,
        args.object_type === 'CLASS' && include !== undefined
          ? include
          : args.object_type,
      );
    }
    case 'delete_check':
      return DELETION_CHECK;
    default:
      return NOTHING;
  }
}

/**
 * `HandlerGetData`: the free-style data preview, whether it runs the SQL
 * read or the table read (`handleGetTableContents` sends
 * `SELECT * FROM <table>` through `getSqlQuery`).
 */
function handlerGetData(_args: ToolArgs): Needs {
  return FREESTYLE;
}

/**
 * `HandlerRun`: `run` the class run or the program run, by its target;
 * `schedule` the profiler; the unit-test and ATC runs nothing (their tools
 * were served wherever ADT is).
 */
function handlerRun(args: ToolArgs): Needs {
  switch (args.action) {
    case 'run':
      return args.object_type === 'CLASS' ? CLASSRUN : PROGRAMRUN;
    case 'schedule':
      return PROFILER;
    default:
      return NOTHING;
  }
}

/** The compact debugger, `HandlerDebug`: the AMDP debugger for `kind: amdp`, else (its batch actions too) the ABAP debugger. */
function compactDebugger(args: ToolArgs): Needs {
  return args.kind === 'amdp' ? AMDP_DEBUGGER : DEBUGGER;
}

/**
 * Every tool a start of the server lists (`tools/list` of every binary, set
 * and system type): the keys `TOOL_NEEDS` must have. A tool added to a set
 * is added here, and the table then does not compile until it has its row;
 * `servedToolNeeds.test.ts` holds this list to what the starts serve.
 */
export const SERVED_TOOLS = [
  'ActivateAdobeForm',
  'ActivateBehaviorDefinition',
  'ActivateClass',
  'ActivateDataElement',
  'ActivateDdl',
  'ActivateDomain',
  'ActivateFunctionGroup',
  'ActivateFunctionModule',
  'ActivateInclude',
  'ActivateInterface',
  'ActivateMetadataExtension',
  'ActivateObjects',
  'ActivateProgram',
  'ActivateServiceBinding',
  'ActivateServiceDefinition',
  'ActivateStructure',
  'ActivateTable',
  'ActivateTableType',
  'ActivateTypeGroup',
  'AddTransportObject',
  'AmdpDebugCancel',
  'AmdpDebugGetTable',
  'AmdpDebugSetBreakpoints',
  'AmdpDebugStart',
  'AmdpDebugStep',
  'AmdpDebugStop',
  'AmdpDebugWait',
  'CheckAbapGitExternalRepo',
  'CheckAbapGitRepo',
  'CheckBehaviorDefinition',
  'CheckClass',
  'CheckDataElement',
  'CheckDdl',
  'CheckDomain',
  'CheckFunctionGroup',
  'CheckFunctionModule',
  'CheckInterface',
  'CheckMetadataExtension',
  'CheckPackage',
  'CheckProgram',
  'CheckStructure',
  'CheckTable',
  'CheckTableType',
  'CreateAdobeForm',
  'CreateBehaviorDefinition',
  'CreateBehaviorImplementation',
  'CreateCdsUnitTest',
  'CreateCheckVariant',
  'CreateClass',
  'CreateDataElement',
  'CreateDdl',
  'CreateDomain',
  'CreateFunctionGroup',
  'CreateFunctionGroupUnitTest',
  'CreateFunctionInclude',
  'CreateFunctionModule',
  'CreateInclude',
  'CreateInterface',
  'CreateMessageClass',
  'CreateMessageClassMessage',
  'CreateMetadataExtension',
  'CreatePackage',
  'CreateProgram',
  'CreateProgramUnitTest',
  'CreateReadEnvelope',
  'CreateServiceBinding',
  'CreateServiceDefinition',
  'CreateStructure',
  'CreateTable',
  'CreateTableType',
  'CreateTransport',
  'CreateTransportTask',
  'CreateTypeGroup',
  'CreateUnitTest',
  'DebugBatchAnswers',
  'DebugBatchBegin',
  'DebugBatchEnd',
  'DebugCreateMemorySnapshot',
  'DebugCreateWatchpoint',
  'DebugDeleteBreakpoint',
  'DebugDeleteWatchpoint',
  'DebugGetMemorySizes',
  'DebugGetStack',
  'DebugGetVariables',
  'DebugListBreakpoints',
  'DebugListWatchpoints',
  'DebugSetBreakpoints',
  'DebugSetSettings',
  'DebugSetStackPosition',
  'DebugSetVariable',
  'DebugStartListener',
  'DebugStep',
  'DebugStepToLine',
  'DebugStop',
  'DebugTakeOverListener',
  'DebugTerminate',
  'DebugWait',
  'DeleteAdobeForm',
  'DeleteBehaviorDefinition',
  'DeleteBehaviorImplementation',
  'DeleteCdsUnitTest',
  'DeleteCheckVariant',
  'DeleteClass',
  'DeleteDataElement',
  'DeleteDdl',
  'DeleteDomain',
  'DeleteFunctionGroup',
  'DeleteFunctionInclude',
  'DeleteFunctionModule',
  'DeleteInclude',
  'DeleteInterface',
  'DeleteLocalDefinitions',
  'DeleteLocalMacros',
  'DeleteLocalTestClass',
  'DeleteLocalTypes',
  'DeleteMessageClass',
  'DeleteMessageClassMessage',
  'DeleteMetadataExtension',
  'DeletePackage',
  'DeleteProgram',
  'DeleteServiceBinding',
  'DeleteServiceDefinition',
  'DeleteStructure',
  'DeleteTable',
  'DeleteTableType',
  'DeleteTypeGroup',
  'DeleteUnitTest',
  'DescribeByList',
  'DiscardBackgroundRun',
  'DiscardReadEnvelope',
  'DiscardResource',
  'ExecuteReadEnvelope',
  'FindGuide',
  'FindScript',
  'FindTool',
  'GetAbapGitErrorLog',
  'GetAbapGitFile',
  'GetAbapGitModifiedObjects',
  'GetAbapGitStaging',
  'GetAbapKeywordDocumentation',
  'GetAdobeForm',
  'GetAdtTypes',
  'GetATCChecks',
  'GetATCCustomizing',
  'GetATCFindings',
  'GetATCResult',
  'GetATCRunStatus',
  'GetBackgroundRun',
  'GetBehaviorDefinition',
  'GetBehaviorDefinitionVersionDiff',
  'GetBehaviorDefinitionVersions',
  'GetBehaviorDefinitionVersionSource',
  'GetBehaviorImplementation',
  'GetCdsUnitTest',
  'GetCdsUnitTestResult',
  'GetCdsUnitTestStatus',
  'GetCheckVariant',
  'GetClass',
  'GetClassDefinition',
  'GetClassVersionDiff',
  'GetClassVersions',
  'GetClassVersionSource',
  'GetDataElement',
  'GetDdicFields',
  'GetDdl',
  'GetDdlVersionDiff',
  'GetDdlVersions',
  'GetDdlVersionSource',
  'GetDomain',
  'GetEnhancementImpl',
  'GetEnhancements',
  'GetEnhancementSpot',
  'GetEventBody',
  'GetFormBody',
  'GetFunctionGroup',
  'GetFunctionInclude',
  'GetFunctionModule',
  'GetFunctionModuleBody',
  'GetFunctionModuleSignature',
  'GetFunctionModuleVersionDiff',
  'GetFunctionModuleVersions',
  'GetFunctionModuleVersionSource',
  'GetInactiveObjects',
  'GetInclude',
  'GetInterface',
  'GetInterfaceVersionDiff',
  'GetInterfaceVersions',
  'GetInterfaceVersionSource',
  'GetLocalDefinitions',
  'GetLocalMacros',
  'GetLocalTestClass',
  'GetLocalTypes',
  'GetLongText',
  'GetApplicationLog',
  'GetMainPrograms',
  'GetMessageClass',
  'GetMessageClassMessage',
  'GetMetadataExtension',
  'GetMetadataExtensionVersionDiff',
  'GetMetadataExtensionVersions',
  'GetMetadataExtensionVersionSource',
  'GetMethodBody',
  'GetMethodSignature',
  'GetObjectDraft',
  'GetObjectInfo',
  'GetObjectNodeFromCache',
  'GetObjectOutline',
  'GetObjectsByType',
  'GetObjectsList',
  'GetObjectStructure',
  'GetObjectVersionDiff',
  'GetObjectVersions',
  'GetObjectVersionSource',
  'GetPackage',
  'GetPackageContents',
  'GetPackageTree',
  'GetProgram',
  'GetProgramMain',
  'GetProgramVariant',
  'GetProgramVersionDiff',
  'GetProgramVersions',
  'GetProgramVersionSource',
  'GetScriptRun',
  'GetServiceBinding',
  'GetServiceBindingPreviewUrl',
  'GetServiceDefinition',
  'GetSourcePart',
  'GetSqlQuery',
  'GetStructure',
  'GetStructuresList',
  'GetStructureVersionDiff',
  'GetStructureVersions',
  'GetStructureVersionSource',
  'GetTable',
  'GetTableContents',
  'GetTableSettings',
  'GetTableType',
  'GetTableTypeVersions',
  'GetTableVersionDiff',
  'GetTableVersions',
  'GetTableVersionSource',
  'GetTextElements',
  'GetTransaction',
  'GetTransport',
  'GetTypeGroup',
  'GetTypeGroupVersionDiff',
  'GetTypeGroupVersions',
  'GetTypeGroupVersionSource',
  'GetTypeInfo',
  'GetUnitTestResult',
  'GetWhereUsed',
  'HandlerAbapGit',
  'HandlerBatch',
  'HandlerDebug',
  'HandlerFeed',
  'HandlerGetData',
  'HandlerHelp',
  'HandlerRead',
  'HandlerResource',
  'HandlerRun',
  'HandlerScript',
  'HandlerSearch',
  'HandlerSession',
  'HandlerTest',
  'HandlerTransport',
  'HandlerWrite',
  'LinkAbapGitRepo',
  'ListAbapGitRepos',
  'ListATCResults',
  'ListBackgroundRuns',
  'ListCheckVariants',
  'ListClassMethods',
  'ListFunctionGroupIncludes',
  'ListFunctionModules',
  'ListLeftoverSessions',
  'ListProgramEvents',
  'ListProgramForms',
  'ListReadEnvelopes',
  'ListResources',
  'ListServiceBindingTypes',
  'ListTransports',
  'LogoffLeftoverSession',
  'MemorySnapshotDelta',
  'MemorySnapshotGet',
  'MemorySnapshotList',
  'MoveTransportObjects',
  'PullAbapGitRepo',
  'PushAbapGitRepo',
  'ReadGuide',
  'ReadResource',
  'ReadTransportActionLog',
  'ReadTransportObjects',
  'RemoveTransportObject',
  'RunAbapUnit',
  'RunATC',
  'RunCdsUnitTest',
  'RunFunctionGroupUnitTest',
  'RunFunctionModuleUnitTest',
  'RunProgramUnitTest',
  'RunScript',
  'RunScripts',
  'RuntimeAnalyzeProfilerTrace',
  'RuntimeCreateProfilerTraceParameters',
  'RuntimeGetDumpById',
  'RuntimeGetGatewayErrorLog',
  'RuntimeGetProfilerTraceData',
  'RuntimeListFeeds',
  'RuntimeListProfilerTraceFiles',
  'RuntimeListSystemMessages',
  'RuntimeRunClass',
  'RuntimeRunProgram',
  'RunUnitTest',
  'SearchObject',
  'SearchSource',
  'SessionClose',
  'SessionOpen',
  'SortAndCompressTransportTask',
  'StopScript',
  'SwitchAbapGitBranch',
  'UnlinkAbapGitRepo',
  'UpdateAdobeForm',
  'UpdateBehaviorDefinition',
  'UpdateBehaviorImplementation',
  'UpdateCdsUnitTest',
  'UpdateCheckVariant',
  'UpdateClass',
  'UpdateDataElement',
  'UpdateDdl',
  'UpdateDomain',
  'UpdateFunctionGroup',
  'UpdateFunctionGroupUnitTest',
  'UpdateFunctionInclude',
  'UpdateFunctionModule',
  'UpdateInclude',
  'UpdateIncludeMetadata',
  'UpdateInterface',
  'UpdateLocalDefinitions',
  'UpdateLocalMacros',
  'UpdateLocalTestClass',
  'UpdateLocalTypes',
  'UpdateMessageClass',
  'UpdateMessageClassMessage',
  'UpdateMetadataExtension',
  'UpdatePackage',
  'UpdateProgram',
  'UpdateProgramUnitTest',
  'UpdateServiceBinding',
  'UpdateServiceDefinition',
  'UpdateSourcePart',
  'UpdateStructure',
  'UpdateTable',
  'UpdateTableSettings',
  'UpdateTableType',
  'UpdateTextElements',
  'UpdateTypeGroup',
  'UpdateUnitTest',
  'ValidateServiceBinding',
  'WriteResource',
  'WriteScript',
] as const;

/** A tool name a start of the server lists. */
export type ServedTool = (typeof SERVED_TOOLS)[number];

/** Every served tool, and what its calls need. */
export const TOOL_NEEDS: { readonly [T in ServedTool]: ToolNeed } = {
  ActivateAdobeForm: NOTHING,
  ActivateBehaviorDefinition: NOTHING,
  ActivateClass: CLASSES,
  ActivateDataElement: NOTHING,
  ActivateDdl: NOTHING,
  ActivateDomain: NOTHING,
  ActivateFunctionGroup: NOTHING,
  ActivateFunctionModule: NOTHING,
  ActivateInclude: NOTHING,
  ActivateInterface: INTERFACES,
  ActivateMetadataExtension: NOTHING,
  ActivateObjects: NOTHING,
  ActivateProgram: NOTHING,
  ActivateServiceBinding: NOTHING,
  ActivateServiceDefinition: NOTHING,
  ActivateStructure: NOTHING,
  ActivateTable: NOTHING,
  ActivateTableType: NOTHING,
  ActivateTypeGroup: NOTHING,
  AddTransportObject: NOTHING,
  AmdpDebugCancel: AMDP_DEBUGGER,
  AmdpDebugGetTable: AMDP_DEBUGGER,
  AmdpDebugSetBreakpoints: AMDP_DEBUGGER,
  AmdpDebugStart: AMDP_DEBUGGER,
  AmdpDebugStep: AMDP_DEBUGGER,
  AmdpDebugStop: AMDP_DEBUGGER,
  AmdpDebugWait: AMDP_DEBUGGER,
  CheckAbapGitExternalRepo: ABAPGIT,
  CheckAbapGitRepo: ABAPGIT,
  CheckBehaviorDefinition: NOTHING,
  CheckClass: CLASSES,
  CheckDataElement: NOTHING,
  CheckDdl: NOTHING,
  CheckDomain: NOTHING,
  CheckFunctionGroup: NOTHING,
  CheckFunctionModule: NOTHING,
  CheckInterface: INTERFACES,
  CheckMetadataExtension: NOTHING,
  CheckPackage: NOTHING,
  CheckProgram: NOTHING,
  CheckStructure: NOTHING,
  CheckTable: NOTHING,
  CheckTableType: NOTHING,
  CreateAdobeForm: NOTHING,
  CreateBehaviorDefinition: NOTHING,
  CreateBehaviorImplementation: NOTHING,
  CreateCdsUnitTest: NOTHING,
  CreateCheckVariant: NOTHING,
  CreateClass: CLASSES,
  CreateDataElement: NOTHING,
  CreateDdl: NOTHING,
  CreateDomain: NOTHING,
  CreateFunctionGroup: NOTHING,
  CreateFunctionGroupUnitTest: NOTHING,
  CreateFunctionInclude: NOTHING,
  CreateFunctionModule: NOTHING,
  CreateInclude: NOTHING,
  CreateInterface: INTERFACES,
  CreateMessageClass: NOTHING,
  CreateMessageClassMessage: NOTHING,
  CreateMetadataExtension: NOTHING,
  CreatePackage: NOTHING,
  CreateProgram: NOTHING,
  CreateProgramUnitTest: NOTHING,
  CreateReadEnvelope: NOTHING,
  CreateServiceBinding: NOTHING,
  CreateServiceDefinition: NOTHING,
  CreateStructure: NOTHING,
  CreateTable: NOTHING,
  CreateTableType: NOTHING,
  CreateTransport: NOTHING,
  CreateTransportTask: NOTHING,
  CreateTypeGroup: NOTHING,
  CreateUnitTest: NOTHING,
  DebugBatchAnswers: DEBUGGER,
  DebugBatchBegin: DEBUGGER,
  DebugBatchEnd: DEBUGGER,
  DebugCreateMemorySnapshot: [...DEBUGGER, ...SNAPSHOTS],
  DebugCreateWatchpoint: DEBUGGER,
  DebugDeleteBreakpoint: DEBUGGER,
  DebugDeleteWatchpoint: DEBUGGER,
  DebugGetMemorySizes: DEBUGGER,
  DebugGetStack: DEBUGGER,
  DebugGetVariables: DEBUGGER,
  DebugListBreakpoints: DEBUGGER,
  DebugListWatchpoints: DEBUGGER,
  DebugSetBreakpoints: DEBUGGER,
  DebugSetSettings: DEBUGGER,
  DebugSetStackPosition: DEBUGGER,
  DebugSetVariable: DEBUGGER,
  DebugStartListener: DEBUGGER,
  DebugStep: DEBUGGER,
  DebugStepToLine: DEBUGGER,
  DebugStop: DEBUGGER,
  DebugTakeOverListener: DEBUGGER,
  DebugTerminate: DEBUGGER,
  DebugWait: DEBUGGER,
  DeleteAdobeForm: NOTHING,
  DeleteBehaviorDefinition: DELETION,
  DeleteBehaviorImplementation: DELETION,
  DeleteCdsUnitTest: DELETION,
  DeleteCheckVariant: NOTHING,
  DeleteClass: [...CLASSES, ...DELETION],
  DeleteDataElement: DELETION,
  DeleteDdl: DELETION,
  DeleteDomain: DELETION,
  DeleteFunctionGroup: DELETION,
  DeleteFunctionInclude: DELETION,
  DeleteFunctionModule: DELETION,
  DeleteInclude: DELETION,
  DeleteInterface: [...INTERFACES, ...DELETION],
  DeleteLocalDefinitions: NOTHING,
  DeleteLocalMacros: NOTHING,
  DeleteLocalTestClass: NOTHING,
  DeleteLocalTypes: NOTHING,
  DeleteMessageClass: DELETION,
  DeleteMessageClassMessage: NOTHING,
  DeleteMetadataExtension: NOTHING,
  DeletePackage: DELETION,
  DeleteProgram: DELETION,
  DeleteServiceBinding: DELETION,
  DeleteServiceDefinition: DELETION,
  DeleteStructure: DELETION,
  DeleteTable: DELETION,
  DeleteTableType: DELETION,
  DeleteTypeGroup: NOTHING,
  DeleteUnitTest: NOTHING,
  DescribeByList: NOTHING,
  DiscardBackgroundRun: NOTHING,
  DiscardReadEnvelope: NOTHING,
  DiscardResource: NOTHING,
  ExecuteReadEnvelope: NOTHING,
  FindGuide: NOTHING,
  FindScript: NOTHING,
  FindTool: NOTHING,
  GetAbapGitErrorLog: ABAPGIT,
  GetAbapGitFile: ABAPGIT,
  GetAbapGitModifiedObjects: ABAPGIT,
  GetAbapGitStaging: ABAPGIT,
  GetAbapKeywordDocumentation: NOTHING,
  GetAdobeForm: NOTHING,
  GetAdtTypes: NOTHING,
  GetATCChecks: ATC_CHECKVARIANTS,
  GetATCCustomizing: ATC_CUSTOMIZING,
  GetATCFindings: NOTHING,
  GetATCResult: NOTHING,
  GetATCRunStatus: ATC,
  GetBackgroundRun: NOTHING,
  GetBehaviorDefinition: NOTHING,
  GetBehaviorDefinitionVersionDiff: NOTHING,
  GetBehaviorDefinitionVersions: NOTHING,
  GetBehaviorDefinitionVersionSource: NOTHING,
  GetBehaviorImplementation: NOTHING,
  GetCdsUnitTest: NOTHING,
  GetCdsUnitTestResult: NOTHING,
  GetCdsUnitTestStatus: NOTHING,
  // A system without the collection still has its classic variants, which
  // the read takes from their tables when ADT answers that nothing is there.
  GetCheckVariant: NOTHING,
  GetClass: CLASSES,
  GetClassDefinition: NOTHING,
  GetClassVersionDiff: NOTHING,
  GetClassVersions: NOTHING,
  GetClassVersionSource: NOTHING,
  GetDataElement: NOTHING,
  GetDdicFields: NOTHING,
  GetDdl: NOTHING,
  GetDdlVersionDiff: NOTHING,
  GetDdlVersions: NOTHING,
  GetDdlVersionSource: NOTHING,
  GetDomain: NOTHING,
  GetEnhancementImpl: NOTHING,
  GetEnhancements: NOTHING,
  GetEnhancementSpot: NOTHING,
  GetEventBody: NOTHING,
  GetFormBody: NOTHING,
  GetFunctionGroup: NOTHING,
  GetFunctionInclude: NOTHING,
  GetFunctionModule: NOTHING,
  GetFunctionModuleBody: NOTHING,
  GetFunctionModuleSignature: NOTHING,
  GetFunctionModuleVersionDiff: NOTHING,
  GetFunctionModuleVersions: NOTHING,
  GetFunctionModuleVersionSource: NOTHING,
  GetInactiveObjects: NOTHING,
  GetInclude: NOTHING,
  GetInterface: INTERFACES,
  GetInterfaceVersionDiff: NOTHING,
  GetInterfaceVersions: NOTHING,
  GetInterfaceVersionSource: NOTHING,
  GetLocalDefinitions: NOTHING,
  GetLocalMacros: NOTHING,
  GetLocalTestClass: NOTHING,
  GetLocalTypes: NOTHING,
  GetLongText: FREESTYLE,
  GetApplicationLog: FREESTYLE,
  GetMainPrograms: NOTHING,
  GetMessageClass: NOTHING,
  GetMessageClassMessage: NOTHING,
  GetMetadataExtension: NOTHING,
  GetMetadataExtensionVersionDiff: NOTHING,
  GetMetadataExtensionVersions: NOTHING,
  GetMetadataExtensionVersionSource: NOTHING,
  GetMethodBody: NOTHING,
  GetMethodSignature: NOTHING,
  GetObjectDraft: NOTHING,
  GetObjectInfo: NOTHING,
  GetObjectNodeFromCache: NOTHING,
  GetObjectOutline: NOTHING,
  GetObjectsByType: NOTHING,
  GetObjectsList: NOTHING,
  GetObjectStructure: NOTHING,
  GetObjectVersionDiff: NOTHING,
  GetObjectVersions: NOTHING,
  GetObjectVersionSource: NOTHING,
  GetPackage: NOTHING,
  GetPackageContents: NOTHING,
  GetPackageTree: NOTHING,
  GetProgram: NOTHING,
  GetProgramMain: NOTHING,
  GetProgramVariant: FREESTYLE,
  GetProgramVersionDiff: NOTHING,
  GetProgramVersions: NOTHING,
  GetProgramVersionSource: NOTHING,
  GetScriptRun: NOTHING,
  GetServiceBinding: NOTHING,
  GetServiceBindingPreviewUrl: NOTHING,
  GetServiceDefinition: NOTHING,
  GetSourcePart: NOTHING,
  GetSqlQuery: FREESTYLE,
  GetStructure: NOTHING,
  GetStructuresList: NOTHING,
  GetStructureVersionDiff: NOTHING,
  GetStructureVersions: NOTHING,
  GetStructureVersionSource: NOTHING,
  GetTable: NOTHING,
  GetTableContents: FREESTYLE,
  GetTableSettings: NOTHING,
  GetTableType: NOTHING,
  GetTableTypeVersions: NOTHING,
  GetTableVersionDiff: NOTHING,
  GetTableVersions: NOTHING,
  GetTableVersionSource: NOTHING,
  GetTextElements: NOTHING,
  GetTransaction: NOTHING,
  GetTransport: NOTHING,
  GetTypeGroup: NOTHING,
  GetTypeGroupVersionDiff: NOTHING,
  GetTypeGroupVersions: NOTHING,
  GetTypeGroupVersionSource: NOTHING,
  GetTypeInfo: NOTHING,
  GetUnitTestResult: NOTHING,
  GetWhereUsed: NOTHING,
  HandlerAbapGit: ABAPGIT,
  HandlerBatch: NOTHING,
  HandlerDebug: compactDebugger,
  HandlerFeed: NOTHING,
  HandlerGetData: handlerGetData,
  HandlerHelp: NOTHING,
  HandlerRead: handlerRead,
  HandlerResource: NOTHING,
  HandlerRun: handlerRun,
  HandlerScript: NOTHING,
  HandlerSearch: NOTHING,
  HandlerSession: NOTHING,
  HandlerTest: handlerTest,
  HandlerTransport: NOTHING,
  HandlerWrite: handlerWrite,
  LinkAbapGitRepo: ABAPGIT,
  ListAbapGitRepos: ABAPGIT,
  ListATCResults: NOTHING,
  ListBackgroundRuns: NOTHING,
  ListCheckVariants: ATC_VARIANTS,
  ListClassMethods: NOTHING,
  ListFunctionGroupIncludes: NOTHING,
  ListFunctionModules: NOTHING,
  ListLeftoverSessions: NOTHING,
  ListProgramEvents: NOTHING,
  ListProgramForms: NOTHING,
  ListReadEnvelopes: NOTHING,
  ListResources: NOTHING,
  ListServiceBindingTypes: NOTHING,
  ListTransports: NOTHING,
  LogoffLeftoverSession: NOTHING,
  MemorySnapshotDelta: SNAPSHOTS,
  MemorySnapshotGet: SNAPSHOTS,
  MemorySnapshotList: SNAPSHOTS,
  MoveTransportObjects: NOTHING,
  PullAbapGitRepo: ABAPGIT,
  PushAbapGitRepo: ABAPGIT,
  ReadGuide: NOTHING,
  ReadResource: NOTHING,
  ReadTransportActionLog: NOTHING,
  ReadTransportObjects: NOTHING,
  RemoveTransportObject: NOTHING,
  RunAbapUnit: NOTHING,
  RunATC: ATC,
  RunCdsUnitTest: NOTHING,
  RunFunctionGroupUnitTest: NOTHING,
  RunFunctionModuleUnitTest: NOTHING,
  RunProgramUnitTest: NOTHING,
  RunScript: NOTHING,
  RunScripts: NOTHING,
  RuntimeAnalyzeProfilerTrace: PROFILER,
  RuntimeCreateProfilerTraceParameters: PROFILER,
  RuntimeGetDumpById: NOTHING,
  RuntimeGetGatewayErrorLog: NOTHING,
  RuntimeGetProfilerTraceData: PROFILER,
  RuntimeListFeeds: NOTHING,
  RuntimeListProfilerTraceFiles: PROFILER,
  RuntimeListSystemMessages: NOTHING,
  RuntimeRunClass: CLASSRUN,
  RuntimeRunProgram: PROGRAMRUN,
  RunUnitTest: NOTHING,
  SearchObject: NOTHING,
  SearchSource: NOTHING,
  SessionClose: NOTHING,
  SessionOpen: NOTHING,
  SortAndCompressTransportTask: NOTHING,
  StopScript: NOTHING,
  SwitchAbapGitBranch: ABAPGIT,
  UnlinkAbapGitRepo: ABAPGIT,
  UpdateAdobeForm: NOTHING,
  UpdateBehaviorDefinition: NOTHING,
  UpdateBehaviorImplementation: NOTHING,
  UpdateCdsUnitTest: NOTHING,
  UpdateCheckVariant: NOTHING,
  UpdateClass: CLASSES,
  UpdateDataElement: NOTHING,
  UpdateDdl: NOTHING,
  UpdateDomain: NOTHING,
  UpdateFunctionGroup: NOTHING,
  UpdateFunctionGroupUnitTest: NOTHING,
  UpdateFunctionInclude: NOTHING,
  UpdateFunctionModule: NOTHING,
  UpdateInclude: NOTHING,
  UpdateIncludeMetadata: NOTHING,
  UpdateInterface: INTERFACES,
  UpdateLocalDefinitions: NOTHING,
  UpdateLocalMacros: NOTHING,
  UpdateLocalTestClass: NOTHING,
  UpdateLocalTypes: NOTHING,
  UpdateMessageClass: NOTHING,
  UpdateMessageClassMessage: NOTHING,
  UpdateMetadataExtension: NOTHING,
  UpdatePackage: NOTHING,
  UpdateProgram: NOTHING,
  UpdateProgramUnitTest: NOTHING,
  UpdateServiceBinding: NOTHING,
  UpdateServiceDefinition: NOTHING,
  UpdateSourcePart: NOTHING,
  UpdateStructure: NOTHING,
  UpdateTable: NOTHING,
  UpdateTableSettings: NOTHING,
  UpdateTableType: NOTHING,
  UpdateTextElements: NOTHING,
  UpdateTypeGroup: NOTHING,
  UpdateUnitTest: NOTHING,
  ValidateServiceBinding: NOTHING,
  WriteResource: NOTHING,
  WriteScript: NOTHING,
};

const SERVED: ReadonlySet<string> = new Set(SERVED_TOOLS);

/** Whether `tool` is a served tool: one with a row in the table. */
export function isServedTool(tool: string): tool is ServedTool {
  return SERVED.has(tool);
}

/**
 * What a call of `tool` with `args` needs; nothing for a tool with no row (a
 * host's own tool, registered through the SDK).
 */
export function needsOf(tool: string, args: ToolArgs): Needs {
  if (!isServedTool(tool)) return NOTHING;
  const need: ToolNeed = TOOL_NEEDS[tool];
  return typeof need === 'function' ? need(args) : need;
}

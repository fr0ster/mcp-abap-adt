/**
 * The definitions of the read tools the compact read routes serve, by tool
 * name: a compact route is the target tool's entry (`defineTool` of its
 * definition and its handler), so a routed call is parsed with the target's
 * own schema; and a compact read tool states the function of the full tool
 * it maps to in that tool's assembled parts. Read tools only: this module is
 * part of the read barrel.
 */

import type * as z from 'zod';
import { TOOL_DEFINITION as GetAdobeForm } from '../../handlers/adobe_form/readonly/handleGetAdobeForm.js';
import { TOOL_DEFINITION as GetATCChecks } from '../../handlers/atc/high/handleGetATCChecks.js';
import { TOOL_DEFINITION as GetATCCustomizing } from '../../handlers/atc/high/handleGetATCCustomizing.js';
import { TOOL_DEFINITION as GetATCFindings } from '../../handlers/atc/high/handleGetATCFindings.js';
import { TOOL_DEFINITION as GetATCResult } from '../../handlers/atc/high/handleGetATCResult.js';
import { TOOL_DEFINITION as GetATCRunStatus } from '../../handlers/atc/high/handleGetATCRunStatus.js';
import { TOOL_DEFINITION as GetCheckVariant } from '../../handlers/atc/high/handleGetCheckVariant.js';
import { TOOL_DEFINITION as ListATCResults } from '../../handlers/atc/high/handleListATCResults.js';
import { TOOL_DEFINITION as ListCheckVariants } from '../../handlers/atc/high/handleListCheckVariants.js';
import { TOOL_DEFINITION as RunATC } from '../../handlers/atc/high/handleRunATC.js';
import { TOOL_DEFINITION as GetBehaviorDefinition } from '../../handlers/behavior_definition/high/handleGetBehaviorDefinition.js';
import { TOOL_DEFINITION as GetBehaviorImplementation } from '../../handlers/behavior_implementation/high/handleGetBehaviorImplementation.js';
import { TOOL_DEFINITION as GetClass } from '../../handlers/class/high/handleGetClass.js';
import { TOOL_DEFINITION as GetLocalDefinitions } from '../../handlers/class/high/handleGetLocalDefinitions.js';
import { TOOL_DEFINITION as GetLocalMacros } from '../../handlers/class/high/handleGetLocalMacros.js';
import { TOOL_DEFINITION as GetLocalTestClass } from '../../handlers/class/high/handleGetLocalTestClass.js';
import { TOOL_DEFINITION as GetLocalTypes } from '../../handlers/class/high/handleGetLocalTypes.js';
import { TOOL_DEFINITION as GetObjectDraft } from '../../handlers/common/readonly/handleGetObjectDraft.js';
import { TOOL_DEFINITION as GetObjectVersionDiff } from '../../handlers/common/readonly/handleGetObjectVersionDiff.js';
import { TOOL_DEFINITION as GetObjectVersionSource } from '../../handlers/common/readonly/handleGetObjectVersionSource.js';
import { TOOL_DEFINITION as GetObjectVersions } from '../../handlers/common/readonly/handleGetObjectVersions.js';
import { TOOL_DEFINITION as GetDataElement } from '../../handlers/data_element/high/handleGetDataElement.js';
import { TOOL_DEFINITION as GetDdl } from '../../handlers/ddl/high/handleGetDdl.js';
import { TOOL_DEFINITION as GetDomain } from '../../handlers/domain/high/handleGetDomain.js';
import { TOOL_DEFINITION as GetEnhancementImpl } from '../../handlers/enhancement/readonly/handleGetEnhancementImpl.js';
import { TOOL_DEFINITION as GetEnhancementSpot } from '../../handlers/enhancement/readonly/handleGetEnhancementSpot.js';
import { TOOL_DEFINITION as GetFunctionGroup } from '../../handlers/function_group/high/handleGetFunctionGroup.js';
import { TOOL_DEFINITION as GetFunctionModule } from '../../handlers/function_module/high/handleGetFunctionModule.js';
import { TOOL_DEFINITION as GetInclude } from '../../handlers/include/readonly/handleGetInclude.js';
import { TOOL_DEFINITION as GetMainPrograms } from '../../handlers/include/readonly/handleGetMainPrograms.js';
import { TOOL_DEFINITION as GetInterface } from '../../handlers/interface/high/handleGetInterface.js';
import { TOOL_DEFINITION as GetMessageClass } from '../../handlers/message_class/high/handleGetMessageClass.js';
import { TOOL_DEFINITION as GetMessageClassMessage } from '../../handlers/message_class/high/handleGetMessageClassMessage.js';
import { TOOL_DEFINITION as GetMetadataExtension } from '../../handlers/metadata_extension/high/handleGetMetadataExtension.js';
import { TOOL_DEFINITION as GetPackage } from '../../handlers/package/high/handleGetPackage.js';
import { TOOL_DEFINITION as GetPackageContents } from '../../handlers/package/readonly/handleGetPackageContents.js';
import { TOOL_DEFINITION as GetProgram } from '../../handlers/program/high/handleGetProgram.js';
import { TOOL_DEFINITION as GetObjectsList } from '../../handlers/search/readonly/handleGetObjectsList.js';
import { TOOL_DEFINITION as SearchObject } from '../../handlers/search/readonly/handleSearchObject.js';
import { TOOL_DEFINITION as GetServiceBinding } from '../../handlers/service_binding/high/handleGetServiceBinding.js';
import { TOOL_DEFINITION as ListServiceBindingTypes } from '../../handlers/service_binding/high/handleListServiceBindingTypes.js';
import { TOOL_DEFINITION as ValidateServiceBinding } from '../../handlers/service_binding/high/handleValidateServiceBinding.js';
import { TOOL_DEFINITION as GetServiceDefinition } from '../../handlers/service_definition/high/handleGetServiceDefinition.js';
import { TOOL_DEFINITION as GetSourcePart } from '../../handlers/source/readonly/handleGetSourcePart.js';
import { TOOL_DEFINITION as GetStructure } from '../../handlers/structure/high/handleGetStructure.js';
import { TOOL_DEFINITION as GetDdicFields } from '../../handlers/structure/readonly/handleGetDdicFields.js';
import { TOOL_DEFINITION as GetStructuresList } from '../../handlers/structure/readonly/handleGetStructuresList.js';
import { TOOL_DEFINITION as GetPackageTree } from '../../handlers/system/high/handleGetPackageTree.js';
import { TOOL_DEFINITION as GetNodeStructureLow } from '../../handlers/system/low/handleGetNodeStructure.js';
import { TOOL_DEFINITION as GetVirtualFoldersLow } from '../../handlers/system/low/handleGetVirtualFolders.js';
import { TOOL_DEFINITION as DescribeByList } from '../../handlers/system/readonly/handleDescribeByList.js';
import { TOOL_DEFINITION as GetAbapKeywordDocumentation } from '../../handlers/system/readonly/handleGetAbapKeywordDocumentation.js';
import { TOOL_DEFINITION as GetAdtTypes } from '../../handlers/system/readonly/handleGetAllTypes.js';
import { TOOL_DEFINITION as GetApplicationLog } from '../../handlers/system/readonly/handleGetApplicationLog.js';
import { TOOL_DEFINITION as GetInactiveObjects } from '../../handlers/system/readonly/handleGetInactiveObjects.js';
import { TOOL_DEFINITION as GetLongText } from '../../handlers/system/readonly/handleGetLongText.js';
import { TOOL_DEFINITION as GetObjectOutline } from '../../handlers/system/readonly/handleGetObjectOutline.js';
import { TOOL_DEFINITION as GetObjectStructure } from '../../handlers/system/readonly/handleGetObjectStructure.js';
import { TOOL_DEFINITION as GetProgramVariant } from '../../handlers/system/readonly/handleGetProgramVariant.js';
import { TOOL_DEFINITION as GetServiceBindingPreviewUrl } from '../../handlers/system/readonly/handleGetServiceBindingPreviewUrl.js';
import { TOOL_DEFINITION as GetSqlQuery } from '../../handlers/system/readonly/handleGetSqlQuery.js';
import { TOOL_DEFINITION as GetTransaction } from '../../handlers/system/readonly/handleGetTransaction.js';
import { TOOL_DEFINITION as GetTypeInfo } from '../../handlers/system/readonly/handleGetTypeInfo.js';
import { TOOL_DEFINITION as GetWhereUsed } from '../../handlers/system/readonly/handleGetWhereUsed.js';
import { TOOL_DEFINITION as RuntimeAnalyzeProfilerTrace } from '../../handlers/system/readonly/handleRuntimeAnalyzeProfilerTrace.js';
import { TOOL_DEFINITION as RuntimeGetDumpById } from '../../handlers/system/readonly/handleRuntimeGetDumpById.js';
import { TOOL_DEFINITION as RuntimeGetProfilerTraceData } from '../../handlers/system/readonly/handleRuntimeGetProfilerTraceData.js';
import { TOOL_DEFINITION as RuntimeListFeeds } from '../../handlers/system/readonly/handleRuntimeListFeeds.js';
import { TOOL_DEFINITION as RuntimeListProfilerTraceFiles } from '../../handlers/system/readonly/handleRuntimeListProfilerTraceFiles.js';
import { TOOL_DEFINITION as SearchSource } from '../../handlers/system/readonly/handleSearchSource.js';
import { TOOL_DEFINITION as GetTable } from '../../handlers/table/high/handleGetTable.js';
import { TOOL_DEFINITION as GetTableContents } from '../../handlers/table/readonly/handleGetTableContents.js';
import { TOOL_DEFINITION as GetTableSettings } from '../../handlers/table/readonly/handleGetTableSettings.js';
import { TOOL_DEFINITION as GetTableType } from '../../handlers/table_type/high/handleGetTableType.js';
import { TOOL_DEFINITION as GetTextElements } from '../../handlers/text_elements/readonly/handleGetTextElements.js';
import { TOOL_DEFINITION as GetTransport } from '../../handlers/transport/readonly/handleGetTransport.js';
import { TOOL_DEFINITION as ListTransports } from '../../handlers/transport/readonly/handleListTransports.js';
import { TOOL_DEFINITION as ReadTransportActionLog } from '../../handlers/transport/readonly/handleReadTransportActionLog.js';
import { TOOL_DEFINITION as ReadTransportObjects } from '../../handlers/transport/readonly/handleReadTransportObjects.js';
import { TOOL_DEFINITION as GetTypeGroup } from '../../handlers/type_group/readonly/handleGetTypeGroup.js';
import { TOOL_DEFINITION as GetCdsUnitTestResult } from '../../handlers/unit_test/high/handleGetCdsUnitTestResult.js';
import { TOOL_DEFINITION as GetCdsUnitTestStatus } from '../../handlers/unit_test/high/handleGetCdsUnitTestStatus.js';
import { TOOL_DEFINITION as GetUnitTestResult } from '../../handlers/unit_test/high/handleGetUnitTestResult.js';
import { TOOL_DEFINITION as GetUnitTestStatus } from '../../handlers/unit_test/high/handleGetUnitTestStatus.js';
import type { ToolDefinition } from './interfaces.js';

/** Share a tool's input type without exporting its private listing row types. */
function readDefinition<S extends z.ZodObject>(definition: ToolDefinition<S>) {
  return definition;
}

export const READ_DEFINITIONS = {
  GetObjectVersions: readDefinition(GetObjectVersions),
  GetObjectVersionSource: readDefinition(GetObjectVersionSource),
  GetObjectVersionDiff: readDefinition(GetObjectVersionDiff),
  GetObjectsList: readDefinition(GetObjectsList),
  GetStructuresList: readDefinition(GetStructuresList),
  DescribeByList: readDefinition(DescribeByList),
  GetAdtTypes: readDefinition(GetAdtTypes),
  GetInactiveObjects: readDefinition(GetInactiveObjects),
  GetTransaction: readDefinition(GetTransaction),
  GetTypeInfo: readDefinition(GetTypeInfo),
  GetMessageClass,
  GetMessageClassMessage,
  GetAbapKeywordDocumentation,
  GetBehaviorDefinition,
  GetBehaviorImplementation,
  GetClass,
  GetLocalDefinitions,
  GetLocalMacros,
  GetLocalTestClass,
  GetLocalTypes,
  GetDataElement,
  GetDdl,
  GetDomain,
  GetEnhancementImpl,
  GetEnhancementSpot,
  GetFunctionGroup,
  GetFunctionModule,
  GetInclude,
  GetTypeGroup,
  GetAdobeForm,
  GetMainPrograms,
  GetObjectDraft,
  GetInterface,
  GetMetadataExtension,
  GetPackage,
  GetPackageContents,
  GetProgram,
  GetServiceBinding,
  GetServiceDefinition,
  GetStructure,
  GetNodeStructureLow,
  GetVirtualFoldersLow,
  GetObjectStructure,
  GetObjectOutline,
  GetSourcePart,
  GetServiceBindingPreviewUrl,
  GetTable,
  GetDdicFields,
  GetTableSettings,
  GetTableType,
  GetTextElements,
  ReadTransportActionLog,
  ReadTransportObjects,
  GetTransport,
  GetCdsUnitTestResult,
  GetUnitTestResult,
  SearchObject,
  GetWhereUsed,
  GetSqlQuery,
  GetTableContents,
  GetLongText,
  GetApplicationLog,
  GetProgramVariant,
  SearchSource,
  GetPackageTree,
  ListTransports,
  GetATCFindings,
  GetATCRunStatus,
  RunATC,
  ListATCResults,
  GetATCResult,
  GetATCCustomizing,
  ListCheckVariants,
  GetATCChecks,
  GetCheckVariant,
  GetUnitTestStatus,
  GetCdsUnitTestStatus,
  RuntimeListProfilerTraceFiles,
  RuntimeGetProfilerTraceData,
  RuntimeAnalyzeProfilerTrace,
  RuntimeListFeeds,
  RuntimeGetDumpById,
  ListServiceBindingTypes,
  ValidateServiceBinding,
} as const;

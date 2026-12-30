/**
 * The handlers that read — `lib`'s public half for a read-only facade.
 *
 * **Why two barrels instead of one.** `@mcp-abap-adt/compact-readonly-entries` routes to
 * these and must not be able to reach a write handler: capability is what a
 * package imports, not what its tool list happens to enumerate
 * (`compactCapabilitySplit.test.ts`). A single barrel of all 104 handlers the
 * compact facade needs would relink every write route into the read-only package
 * the moment it imported it, and the split would be decorative.
 *
 * The membership is measured, not curated: these are exactly the handlers reachable
 * from `CompactReadOnlyHandlersGroup`, and `handlerBarrels.test.ts` holds the two
 * barrels disjoint and their union equal to what the facade needs. Nothing here
 * changes an object, takes an enqueue, or executes ABAP.
 */

import '../instance.js';

export { handleGetAdobeForm } from '../../handlers/adobe_form/readonly/handleGetAdobeForm.js';
export { handleGetATCChecks } from '../../handlers/atc/high/handleGetATCChecks.js';
export { handleGetATCCustomizing } from '../../handlers/atc/high/handleGetATCCustomizing.js';
export { handleGetATCFindings } from '../../handlers/atc/high/handleGetATCFindings.js';
export { handleGetATCResult } from '../../handlers/atc/high/handleGetATCResult.js';
export { handleGetATCRunStatus } from '../../handlers/atc/high/handleGetATCRunStatus.js';
export { handleGetCheckVariant } from '../../handlers/atc/high/handleGetCheckVariant.js';
export { handleListATCResults } from '../../handlers/atc/high/handleListATCResults.js';
export { handleListCheckVariants } from '../../handlers/atc/high/handleListCheckVariants.js';
export { handleRunATC } from '../../handlers/atc/high/handleRunATC.js';
export { handleGetBehaviorDefinition } from '../../handlers/behavior_definition/high/handleGetBehaviorDefinition.js';
export { handleGetBehaviorImplementation } from '../../handlers/behavior_implementation/high/handleGetBehaviorImplementation.js';
export { handleGetClass } from '../../handlers/class/high/handleGetClass.js';
export { handleGetLocalDefinitions } from '../../handlers/class/high/handleGetLocalDefinitions.js';
export { handleGetLocalMacros } from '../../handlers/class/high/handleGetLocalMacros.js';
export { handleGetLocalTestClass } from '../../handlers/class/high/handleGetLocalTestClass.js';
export { handleGetLocalTypes } from '../../handlers/class/high/handleGetLocalTypes.js';
export {
  checkObject,
  handleCheckObject,
} from '../../handlers/common/low/handleCheckObject.js';
export { handleDeletionCheck } from '../../handlers/common/low/handleDeletionCheck.js';
export {
  handleValidateObject,
  validateObject,
} from '../../handlers/common/low/handleValidateObject.js';
// An activation run read by its id, for `HandlerRead` parts
// `activation_status` and `activation_results`.
export {
  handleGetActivationResults,
  handleGetActivationStatus,
} from '../../handlers/common/readonly/handleGetActivationRun.js';
export { handleGetObjectDraft } from '../../handlers/common/readonly/handleGetObjectDraft.js';
export { handleGetObjectVersionDiff } from '../../handlers/common/readonly/handleGetObjectVersionDiff.js';
export { handleGetObjectVersionSource } from '../../handlers/common/readonly/handleGetObjectVersionSource.js';
export { handleGetObjectVersions } from '../../handlers/common/readonly/handleGetObjectVersions.js';
export { handleGetDataElement } from '../../handlers/data_element/high/handleGetDataElement.js';
export { handleGetDdl } from '../../handlers/ddl/high/handleGetDdl.js';
export { handleGetDomain } from '../../handlers/domain/high/handleGetDomain.js';
export {
  handleGetEnhancementImpl,
  handleGetEnhancementMetadata,
  handleGetEnhancementSource,
} from '../../handlers/enhancement/readonly/handleGetEnhancementImpl.js';
export { handleGetEnhancementSpot } from '../../handlers/enhancement/readonly/handleGetEnhancementSpot.js';
export {
  handleGetEnhancementBindings,
  handleGetEnhancements,
} from '../../handlers/enhancement/readonly/handleGetEnhancements.js';
export { handleGetFunctionGroup } from '../../handlers/function_group/high/handleGetFunctionGroup.js';
export { handleGetFunctionModule } from '../../handlers/function_module/high/handleGetFunctionModule.js';
export { handleGetIncludePart } from '../../handlers/include/readonly/handleGetInclude.js';
export { handleGetMainPrograms } from '../../handlers/include/readonly/handleGetMainPrograms.js';
export { handleGetInterface } from '../../handlers/interface/high/handleGetInterface.js';
export { handleGetMessageClass } from '../../handlers/message_class/high/handleGetMessageClass.js';
export { handleGetMessageClassMessage } from '../../handlers/message_class/high/handleGetMessageClassMessage.js';
export { handleGetMetadataExtension } from '../../handlers/metadata_extension/high/handleGetMetadataExtension.js';
export { handleGetPackage } from '../../handlers/package/high/handleGetPackage.js';
export { handleGetPackageContents } from '../../handlers/package/readonly/handleGetPackageContents.js';
export { handleGetProgram } from '../../handlers/program/high/handleGetProgram.js';
export { handleGetObjectsList } from '../../handlers/search/readonly/handleGetObjectsList.js';
export { handleSearchObject } from '../../handlers/search/readonly/handleSearchObject.js';
export { handleGetServiceBinding } from '../../handlers/service_binding/high/handleGetServiceBinding.js';
export { handleListServiceBindingTypes } from '../../handlers/service_binding/high/handleListServiceBindingTypes.js';
export {
  handleValidateServiceBinding,
  PACKAGE_NAME_REQUIRED,
  SERVICE_BINDING_NAME_REQUIRED,
  SERVICE_DEFINITION_NAME_REQUIRED,
} from '../../handlers/service_binding/high/handleValidateServiceBinding.js';
export { handleGetServiceDefinition } from '../../handlers/service_definition/high/handleGetServiceDefinition.js';
export { handleGetClassDefinition } from '../../handlers/source/readonly/handleGetClassDefinition.js';
export { handleGetEventBody } from '../../handlers/source/readonly/handleGetEventBody.js';
export { handleGetFormBody } from '../../handlers/source/readonly/handleGetFormBody.js';
export { handleGetFunctionModuleBody } from '../../handlers/source/readonly/handleGetFunctionModuleBody.js';
export { handleGetFunctionModuleSignature } from '../../handlers/source/readonly/handleGetFunctionModuleSignature.js';
export { handleGetMethodBody } from '../../handlers/source/readonly/handleGetMethodBody.js';
export { handleGetMethodSignature } from '../../handlers/source/readonly/handleGetMethodSignature.js';
export { handleGetProgramMain } from '../../handlers/source/readonly/handleGetProgramMain.js';
export { handleGetSourcePart } from '../../handlers/source/readonly/handleGetSourcePart.js';
export { handleListClassMethods } from '../../handlers/source/readonly/handleListClassMethods.js';
export { handleListProgramEvents } from '../../handlers/source/readonly/handleListProgramEvents.js';
export { handleListProgramForms } from '../../handlers/source/readonly/handleListProgramForms.js';
export { handleGetStructure } from '../../handlers/structure/high/handleGetStructure.js';
export { handleGetDdicFields } from '../../handlers/structure/readonly/handleGetDdicFields.js';
export { handleGetStructuresList } from '../../handlers/structure/readonly/handleGetStructuresList.js';
export { handleGetPackageTree } from '../../handlers/system/high/handleGetPackageTree.js';
// The metadata readers and the preview-URL tool: `part` on the compact read
// routes to these, and a package that carries only read routes must be able to
// import them without reaching a write handler.
export {
  handleGetNodeStructure,
  handleGetNodeStructureOnce,
} from '../../handlers/system/low/handleGetNodeStructure.js';
export { handleGetVirtualFolders } from '../../handlers/system/low/handleGetVirtualFolders.js';
export { handleDescribeByList } from '../../handlers/system/readonly/handleDescribeByList.js';
export { handleGetAbapKeywordDocumentation } from '../../handlers/system/readonly/handleGetAbapKeywordDocumentation.js';
export { handleGetAdtTypes } from '../../handlers/system/readonly/handleGetAllTypes.js';
export { handleGetApplicationLog } from '../../handlers/system/readonly/handleGetApplicationLog.js';
export { handleGetInactiveObjects } from '../../handlers/system/readonly/handleGetInactiveObjects.js';
export { handleGetLongText } from '../../handlers/system/readonly/handleGetLongText.js';
export { handleGetObjectOutline } from '../../handlers/system/readonly/handleGetObjectOutline.js';
export { handleGetObjectStructure } from '../../handlers/system/readonly/handleGetObjectStructure.js';
export { handleGetProgramVariant } from '../../handlers/system/readonly/handleGetProgramVariant.js';
export { handleGetServiceBindingPreviewUrl } from '../../handlers/system/readonly/handleGetServiceBindingPreviewUrl.js';
export { handleGetSqlQuery } from '../../handlers/system/readonly/handleGetSqlQuery.js';
export { handleGetTransaction } from '../../handlers/system/readonly/handleGetTransaction.js';
export { handleGetTypeInfo } from '../../handlers/system/readonly/handleGetTypeInfo.js';
export { handleGetWhereUsed } from '../../handlers/system/readonly/handleGetWhereUsed.js';
export { handleRuntimeAnalyzeProfilerTrace } from '../../handlers/system/readonly/handleRuntimeAnalyzeProfilerTrace.js';
export { handleRuntimeGetDumpById } from '../../handlers/system/readonly/handleRuntimeGetDumpById.js';
export { handleRuntimeGetGatewayErrorLog } from '../../handlers/system/readonly/handleRuntimeGetGatewayErrorLog.js';
export { handleRuntimeGetProfilerTraceData } from '../../handlers/system/readonly/handleRuntimeGetProfilerTraceData.js';
export {
  FEED_LISTINGS,
  FEED_PAGE_PARTS,
  handleRuntimeListFeedPage,
  handleRuntimeListFeeds,
} from '../../handlers/system/readonly/handleRuntimeListFeeds.js';
export { handleRuntimeListProfilerTraceFiles } from '../../handlers/system/readonly/handleRuntimeListProfilerTraceFiles.js';
export { handleSearchSource } from '../../handlers/system/readonly/handleSearchSource.js';
export { handleGetTable } from '../../handlers/table/high/handleGetTable.js';
export { handleGetTableContents } from '../../handlers/table/readonly/handleGetTableContents.js';
export { handleGetTableSettings } from '../../handlers/table/readonly/handleGetTableSettings.js';
export { handleGetTableType } from '../../handlers/table_type/high/handleGetTableType.js';
export { handleGetTextElements } from '../../handlers/text_elements/readonly/handleGetTextElements.js';
export { handleGetTransport } from '../../handlers/transport/readonly/handleGetTransport.js';
export { handleListTransports } from '../../handlers/transport/readonly/handleListTransports.js';
export { handleReadTransportActionLog } from '../../handlers/transport/readonly/handleReadTransportActionLog.js';
export { handleReadTransportObjects } from '../../handlers/transport/readonly/handleReadTransportObjects.js';
export { handleGetTypeGroupPart } from '../../handlers/type_group/readonly/handleGetTypeGroup.js';
export { handleGetCdsUnitTest } from '../../handlers/unit_test/high/handleGetCdsUnitTest.js';
export {
  handleGetCdsUnitTestResult,
  handleGetCdsUnitTestResultOnce,
} from '../../handlers/unit_test/high/handleGetCdsUnitTestResult.js';
export { handleGetCdsUnitTestStatus } from '../../handlers/unit_test/high/handleGetCdsUnitTestStatus.js';
export { handleGetUnitTest } from '../../handlers/unit_test/high/handleGetUnitTest.js';
export {
  handleGetUnitTestResult,
  handleGetUnitTestResultOnce,
} from '../../handlers/unit_test/high/handleGetUnitTestResult.js';
export { handleGetUnitTestStatus } from '../../handlers/unit_test/high/handleGetUnitTestStatus.js';
// A unit-test run's result read once: what the compact reads state.
export { RESULT_ONCE_PARTS } from '../../handlers/unit_test/shared/resultOnce.js';
// The read tools' definitions, for the compact routes' entries.
export { READ_DEFINITIONS } from './readDefinitions.js';

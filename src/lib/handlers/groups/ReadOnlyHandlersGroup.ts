import {
  TOOL_DEFINITION as GetAdobeForm_Tool,
  handleGetAdobeForm,
} from '../../../handlers/adobe_form/readonly/handleGetAdobeForm';
import {
  TOOL_DEFINITION as CheckBehaviorDefinition_Tool,
  handleCheckBehaviorDefinition,
} from '../../../handlers/behavior_definition/high/handleCheckBehaviorDefinition';
import {
  TOOL_DEFINITION as GetBehaviorDefinition_Tool,
  handleGetBehaviorDefinition,
} from '../../../handlers/behavior_definition/high/handleGetBehaviorDefinition';
import {
  TOOL_DEFINITION as GetBehaviorImplementation_Tool,
  handleGetBehaviorImplementation,
} from '../../../handlers/behavior_implementation/high/handleGetBehaviorImplementation';
import {
  TOOL_DEFINITION as CheckClass_Tool,
  handleCheckClass,
} from '../../../handlers/class/high/handleCheckClass';
import {
  TOOL_DEFINITION as GetClass_Tool,
  handleGetClass,
} from '../../../handlers/class/high/handleGetClass';
import {
  TOOL_DEFINITION as GetLocalDefinitions_Tool,
  handleGetLocalDefinitions,
} from '../../../handlers/class/high/handleGetLocalDefinitions';
import {
  TOOL_DEFINITION as GetLocalMacros_Tool,
  handleGetLocalMacros,
} from '../../../handlers/class/high/handleGetLocalMacros';
import {
  TOOL_DEFINITION as GetLocalTestClass_Tool,
  handleGetLocalTestClass,
} from '../../../handlers/class/high/handleGetLocalTestClass';
import {
  TOOL_DEFINITION as GetLocalTypes_Tool,
  handleGetLocalTypes,
} from '../../../handlers/class/high/handleGetLocalTypes';
import { buildObjectVersionTools } from '../../../handlers/common/high/objectVersionTools';
import {
  TOOL_DEFINITION as GetObjectDraft_Tool,
  handleGetObjectDraft,
} from '../../../handlers/common/readonly/handleGetObjectDraft';
import {
  TOOL_DEFINITION as GetObjectVersionDiff_Tool,
  handleGetObjectVersionDiff,
} from '../../../handlers/common/readonly/handleGetObjectVersionDiff';
import {
  TOOL_DEFINITION as GetObjectVersionSource_Tool,
  handleGetObjectVersionSource,
} from '../../../handlers/common/readonly/handleGetObjectVersionSource';
import {
  TOOL_DEFINITION as GetObjectVersions_Tool,
  handleGetObjectVersions,
} from '../../../handlers/common/readonly/handleGetObjectVersions';
import {
  TOOL_DEFINITION as CheckDataElement_Tool,
  handleCheckDataElement,
} from '../../../handlers/data_element/high/handleCheckDataElement';
import {
  TOOL_DEFINITION as GetDataElement_Tool,
  handleGetDataElement,
} from '../../../handlers/data_element/high/handleGetDataElement';
import {
  TOOL_DEFINITION as CheckDdl_Tool,
  handleCheckDdl,
} from '../../../handlers/ddl/high/handleCheckDdl';
import {
  TOOL_DEFINITION as GetDdl_Tool,
  handleGetDdl,
} from '../../../handlers/ddl/high/handleGetDdl';
import {
  TOOL_DEFINITION as CheckMetadataExtension_Tool,
  handleCheckMetadataExtension,
} from '../../../handlers/ddlx/high/handleCheckMetadataExtension';
import {
  handleMemorySnapshotDelta,
  TOOL_DEFINITION as MemorySnapshotDelta_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotDelta';
import {
  handleMemorySnapshotGet,
  TOOL_DEFINITION as MemorySnapshotGet_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotGet';
import {
  handleMemorySnapshotList,
  TOOL_DEFINITION as MemorySnapshotList_Tool,
} from '../../../handlers/debugger/debug/handleMemorySnapshotList';
import {
  TOOL_DEFINITION as CheckDomain_Tool,
  handleCheckDomain,
} from '../../../handlers/domain/high/handleCheckDomain';
import {
  TOOL_DEFINITION as GetDomain_Tool,
  handleGetDomain,
} from '../../../handlers/domain/high/handleGetDomain';
import {
  TOOL_DEFINITION as GetEnhancementImpl_Tool,
  handleGetEnhancementImpl,
} from '../../../handlers/enhancement/readonly/handleGetEnhancementImpl';
import {
  TOOL_DEFINITION as GetEnhancementSpot_Tool,
  handleGetEnhancementSpot,
} from '../../../handlers/enhancement/readonly/handleGetEnhancementSpot';
import {
  TOOL_DEFINITION as GetEnhancements_Tool,
  handleGetEnhancements,
} from '../../../handlers/enhancement/readonly/handleGetEnhancements';
import {
  TOOL_DEFINITION as CheckFunctionGroup_Tool,
  handleCheckFunctionGroup,
} from '../../../handlers/function/high/handleCheckFunctionGroup';
import {
  TOOL_DEFINITION as CheckFunctionModule_Tool,
  handleCheckFunctionModule,
} from '../../../handlers/function/high/handleCheckFunctionModule';
import {
  TOOL_DEFINITION as GetFunctionGroup_Tool,
  handleGetFunctionGroup,
} from '../../../handlers/function_group/high/handleGetFunctionGroup';
import {
  TOOL_DEFINITION as GetFunctionInclude_Tool,
  handleGetFunctionInclude,
} from '../../../handlers/function_include/readonly/handleGetFunctionInclude';
import {
  handleListFunctionGroupIncludes,
  TOOL_DEFINITION as ListFunctionGroupIncludes_Tool,
} from '../../../handlers/function_include/readonly/handleListFunctionGroupIncludes';
import {
  handleListFunctionModules,
  TOOL_DEFINITION as ListFunctionModules_Tool,
} from '../../../handlers/function_include/readonly/handleListFunctionModules';
import {
  TOOL_DEFINITION as GetFunctionModule_Tool,
  handleGetFunctionModule,
} from '../../../handlers/function_module/high/handleGetFunctionModule';
import {
  TOOL_DEFINITION as GetInclude_Tool,
  handleGetInclude,
} from '../../../handlers/include/readonly/handleGetInclude';
import {
  TOOL_DEFINITION as GetMainPrograms_Tool,
  handleGetMainPrograms,
} from '../../../handlers/include/readonly/handleGetMainPrograms';
import {
  TOOL_DEFINITION as CheckInterface_Tool,
  handleCheckInterface,
} from '../../../handlers/interface/high/handleCheckInterface';
import {
  TOOL_DEFINITION as GetInterface_Tool,
  handleGetInterface,
} from '../../../handlers/interface/high/handleGetInterface';
import {
  TOOL_DEFINITION as GetMessageClass_Tool,
  handleGetMessageClass,
} from '../../../handlers/message_class/high/handleGetMessageClass';
import {
  TOOL_DEFINITION as GetMessageClassMessage_Tool,
  handleGetMessageClassMessage,
} from '../../../handlers/message_class/high/handleGetMessageClassMessage';
import {
  TOOL_DEFINITION as GetMetadataExtension_Tool,
  handleGetMetadataExtension,
} from '../../../handlers/metadata_extension/high/handleGetMetadataExtension';
import {
  TOOL_DEFINITION as CheckPackage_Tool,
  handleCheckPackage,
} from '../../../handlers/package/high/handleCheckPackage';
import {
  TOOL_DEFINITION as GetPackage_Tool,
  handleGetPackage,
} from '../../../handlers/package/high/handleGetPackage';
import {
  TOOL_DEFINITION as GetPackageContents_Tool,
  handleGetPackageContents,
} from '../../../handlers/package/readonly/handleGetPackageContents';
import {
  TOOL_DEFINITION as CheckProgram_Tool,
  handleCheckProgram,
} from '../../../handlers/program/high/handleCheckProgram';
import {
  TOOL_DEFINITION as GetProgram_Tool,
  handleGetProgram,
} from '../../../handlers/program/high/handleGetProgram';
import {
  TOOL_DEFINITION as GetServiceBinding_Tool,
  handleGetServiceBinding,
} from '../../../handlers/service_binding/high/handleGetServiceBinding';
import {
  handleListServiceBindingTypes,
  TOOL_DEFINITION as ListServiceBindingTypes_Tool,
} from '../../../handlers/service_binding/high/handleListServiceBindingTypes';
import {
  handleValidateServiceBinding,
  TOOL_DEFINITION as ValidateServiceBinding_Tool,
} from '../../../handlers/service_binding/high/handleValidateServiceBinding';
import {
  TOOL_DEFINITION as GetServiceDefinition_Tool,
  handleGetServiceDefinition,
} from '../../../handlers/service_definition/high/handleGetServiceDefinition';
import {
  TOOL_DEFINITION as CheckStructure_Tool,
  handleCheckStructure,
} from '../../../handlers/structure/high/handleCheckStructure';
import {
  TOOL_DEFINITION as GetStructure_Tool,
  handleGetStructure,
} from '../../../handlers/structure/high/handleGetStructure';
import {
  TOOL_DEFINITION as GetDdicFields_Tool,
  handleGetDdicFields,
} from '../../../handlers/structure/readonly/handleGetDdicFields';
import {
  TOOL_DEFINITION as GetStructuresList_Tool,
  handleGetStructuresList,
} from '../../../handlers/structure/readonly/handleGetStructuresList';
import {
  TOOL_DEFINITION as GetApplicationLog_Tool,
  handleGetApplicationLog,
} from '../../../handlers/system/readonly/handleGetApplicationLog';
import {
  TOOL_DEFINITION as GetLongText_Tool,
  handleGetLongText,
} from '../../../handlers/system/readonly/handleGetLongText';
import {
  TOOL_DEFINITION as GetProgramVariant_Tool,
  handleGetProgramVariant,
} from '../../../handlers/system/readonly/handleGetProgramVariant';
import {
  TOOL_DEFINITION as CheckTable_Tool,
  handleCheckTable,
} from '../../../handlers/table/high/handleCheckTable';
import {
  TOOL_DEFINITION as GetTable_Tool,
  handleGetTable,
} from '../../../handlers/table/high/handleGetTable';
import {
  TOOL_DEFINITION as GetTableSettings_Tool,
  handleGetTableSettings,
} from '../../../handlers/table/readonly/handleGetTableSettings';
import {
  TOOL_DEFINITION as CheckTableType_Tool,
  handleCheckTableType,
} from '../../../handlers/table_type/high/handleCheckTableType';
import {
  TOOL_DEFINITION as GetTableType_Tool,
  handleGetTableType,
} from '../../../handlers/table_type/high/handleGetTableType';
import {
  TOOL_DEFINITION as GetTextElements_Tool,
  handleGetTextElements,
} from '../../../handlers/text_elements/readonly/handleGetTextElements';
import {
  TOOL_DEFINITION as GetTransport_Tool,
  handleGetTransport,
} from '../../../handlers/transport/readonly/handleGetTransport';
import {
  handleListTransports,
  TOOL_DEFINITION as ListTransports_Tool,
} from '../../../handlers/transport/readonly/handleListTransports';
import {
  handleReadTransportActionLog,
  TOOL_DEFINITION as ReadTransportActionLog_Tool,
} from '../../../handlers/transport/readonly/handleReadTransportActionLog';
import {
  handleReadTransportObjects,
  TOOL_DEFINITION as ReadTransportObjects_Tool,
} from '../../../handlers/transport/readonly/handleReadTransportObjects';
import {
  TOOL_DEFINITION as GetTypeGroup_Tool,
  handleGetTypeGroup,
} from '../../../handlers/type_group/readonly/handleGetTypeGroup';
import {
  TOOL_DEFINITION as GetCdsUnitTest_Tool,
  handleGetCdsUnitTest,
} from '../../../handlers/unit_test/high/handleGetCdsUnitTest';
import {
  TOOL_DEFINITION as GetCdsUnitTestResult_Tool,
  handleGetCdsUnitTestResult,
} from '../../../handlers/unit_test/high/handleGetCdsUnitTestResult';
import {
  TOOL_DEFINITION as GetCdsUnitTestStatus_Tool,
  handleGetCdsUnitTestStatus,
} from '../../../handlers/unit_test/high/handleGetCdsUnitTestStatus';
import {
  TOOL_DEFINITION as GetUnitTestResult_Tool,
  handleGetUnitTestResult,
} from '../../../handlers/unit_test/high/handleGetUnitTestResult';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../interfaces.js';
import {
  type IReadOnlyDedupStrategy,
  NoDedupStrategy,
} from './strategies/index.js';

/**
 * Handler group for all readonly (read-only) handlers.
 * Contains handlers that only read data without modifying the ABAP system.
 *
 * Some tools are a COPY of a high-level or debug tool under the same name,
 * handler and schema (the object reads `Get<Type>`, the local includes of a
 * class, the per-type checks and version tools, the service binding types and
 * validation, GetUnitTestResult and the CDS unit test reads, the memory snapshot reads — purely reads, so
 * a read-only caller may use them too). Two tools cannot share one name on one server, so a readonly
 * entry whose exact name another exposed group contributes is always
 * withheld, whatever the strategy: a caller granted both groups gets the tool
 * once, from that other group (high). An injected strategy may withhold
 * further entries by its own rule.
 */
export class ReadOnlyHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ReadOnlyHandlers';
  private readonly overridingToolNames: ReadonlySet<string>;
  private readonly dedupStrategy: IReadOnlyDedupStrategy;

  constructor(
    context: HandlerContext,
    overridingToolNames: ReadonlySet<string> = new Set(),
    dedupStrategy: IReadOnlyDedupStrategy = new NoDedupStrategy(),
  ) {
    super(context);
    this.overridingToolNames = overridingToolNames;
    this.dedupStrategy = dedupStrategy;
  }

  /**
   * Gets all readonly handler entries, filtered by the dedup strategy.
   */
  getHandlers(): HandlerEntry[] {
    return this.getAllEntries().filter(
      (e) =>
        !this.overridingToolNames.has(e.toolDefinition.name) &&
        !this.dedupStrategy.shouldExclude(e, this.overridingToolNames),
    );
  }

  private getAllEntries(): HandlerEntry[] {
    return [
      // Existing readonly handlers. GetTableContents is a data tool:
      // DataHandlersGroup's, served only when asked for.
      defineTool(GetPackageContents_Tool, handleGetPackageContents),
      defineTool(GetInclude_Tool, handleGetInclude),
      defineTool(GetMainPrograms_Tool, handleGetMainPrograms),
      defineTool(GetTypeGroup_Tool, handleGetTypeGroup),
      defineTool(GetAdobeForm_Tool, handleGetAdobeForm),
      // SAPscript texts: no data tool, every text object (owner, 2026-12-24).
      defineTool(GetLongText_Tool, handleGetLongText),
      // Application logs: no data tool, support data (owner's rule for long texts, 2026-12-24).
      defineTool(GetApplicationLog_Tool, handleGetApplicationLog),
      defineTool(GetProgramVariant_Tool, handleGetProgramVariant),
      defineTool(GetEnhancements_Tool, handleGetEnhancements),
      defineTool(GetEnhancementSpot_Tool, handleGetEnhancementSpot),
      defineTool(GetEnhancementImpl_Tool, handleGetEnhancementImpl),
      defineTool(GetTransport_Tool, handleGetTransport),
      defineTool(ListTransports_Tool, handleListTransports),
      defineTool(ReadTransportObjects_Tool, handleReadTransportObjects),
      defineTool(ReadTransportActionLog_Tool, handleReadTransportActionLog),
      defineTool(GetStructuresList_Tool, handleGetStructuresList),
      defineTool(GetObjectVersions_Tool, handleGetObjectVersions),
      defineTool(GetObjectDraft_Tool, handleGetObjectDraft),
      defineTool(GetObjectVersionSource_Tool, handleGetObjectVersionSource),
      defineTool(GetObjectVersionDiff_Tool, handleGetObjectVersionDiff),
      defineTool(
        ListFunctionGroupIncludes_Tool,
        handleListFunctionGroupIncludes,
      ),
      defineTool(ListFunctionModules_Tool, handleListFunctionModules),
      // The object reads, one Get<Type> per type. All but GetFunctionInclude
      // are copies of high-level tools: same name, schema and handler,
      // withheld by getHandlers() when the high group is exposed alongside.
      defineTool(GetBehaviorDefinition_Tool, handleGetBehaviorDefinition),
      defineTool(
        GetBehaviorImplementation_Tool,
        handleGetBehaviorImplementation,
      ),
      defineTool(GetClass_Tool, handleGetClass),
      // The local includes of a class, each read by its own tool.
      defineTool(GetLocalDefinitions_Tool, handleGetLocalDefinitions),
      defineTool(GetLocalTypes_Tool, handleGetLocalTypes),
      defineTool(GetLocalMacros_Tool, handleGetLocalMacros),
      defineTool(GetLocalTestClass_Tool, handleGetLocalTestClass),
      defineTool(GetDataElement_Tool, handleGetDataElement),
      defineTool(GetDdl_Tool, handleGetDdl),
      defineTool(GetDomain_Tool, handleGetDomain),
      defineTool(GetTableSettings_Tool, handleGetTableSettings),
      defineTool(GetDdicFields_Tool, handleGetDdicFields),
      defineTool(GetTableType_Tool, handleGetTableType),
      defineTool(GetTextElements_Tool, handleGetTextElements),
      defineTool(GetFunctionGroup_Tool, handleGetFunctionGroup),
      defineTool(GetFunctionInclude_Tool, handleGetFunctionInclude),
      defineTool(GetFunctionModule_Tool, handleGetFunctionModule),
      defineTool(GetInterface_Tool, handleGetInterface),
      defineTool(GetMessageClass_Tool, handleGetMessageClass),
      defineTool(GetMessageClassMessage_Tool, handleGetMessageClassMessage),
      defineTool(GetMetadataExtension_Tool, handleGetMetadataExtension),
      defineTool(GetPackage_Tool, handleGetPackage),
      defineTool(GetProgram_Tool, handleGetProgram),
      defineTool(GetServiceBinding_Tool, handleGetServiceBinding),
      defineTool(GetServiceDefinition_Tool, handleGetServiceDefinition),
      defineTool(GetStructure_Tool, handleGetStructure),
      defineTool(GetTable_Tool, handleGetTable),
      // Copies of high-level tools: same name, schema and handler. Withheld
      // by getHandlers() when the high group is exposed alongside.
      defineTool(GetUnitTestResult_Tool, handleGetUnitTestResult),
      // A CDS unit test run's state and result, by its run id (owner,
      // 2026-12-26): copies of the high-level tools, as GetUnitTestResult.
      defineTool(GetCdsUnitTest_Tool, handleGetCdsUnitTest),
      defineTool(GetCdsUnitTestStatus_Tool, handleGetCdsUnitTestStatus),
      defineTool(GetCdsUnitTestResult_Tool, handleGetCdsUnitTestResult),
      // The checks: a syntax check runs on the system and writes nothing.
      defineTool(CheckBehaviorDefinition_Tool, handleCheckBehaviorDefinition),
      defineTool(CheckClass_Tool, handleCheckClass),
      defineTool(CheckDataElement_Tool, handleCheckDataElement),
      defineTool(CheckDdl_Tool, handleCheckDdl),
      defineTool(CheckMetadataExtension_Tool, handleCheckMetadataExtension),
      defineTool(CheckDomain_Tool, handleCheckDomain),
      defineTool(CheckFunctionGroup_Tool, handleCheckFunctionGroup),
      defineTool(CheckFunctionModule_Tool, handleCheckFunctionModule),
      defineTool(CheckInterface_Tool, handleCheckInterface),
      defineTool(CheckPackage_Tool, handleCheckPackage),
      defineTool(CheckProgram_Tool, handleCheckProgram),
      defineTool(CheckStructure_Tool, handleCheckStructure),
      defineTool(CheckTable_Tool, handleCheckTable),
      defineTool(CheckTableType_Tool, handleCheckTableType),
      // A service binding's types and a new binding's validation.
      defineTool(ListServiceBindingTypes_Tool, handleListServiceBindingTypes),
      defineTool(ValidateServiceBinding_Tool, handleValidateServiceBinding),
      // The per-object version tools: Versions, VersionSource, VersionDiff.
      ...buildObjectVersionTools().map((entry) =>
        defineTool(entry.toolDefinition, entry.handler),
      ),
      // The memory snapshots the system holds (copies of the debug tools):
      // reads on the instance's connection, outside any debug session.
      defineTool(MemorySnapshotList_Tool, handleMemorySnapshotList),
      defineTool(MemorySnapshotGet_Tool, handleMemorySnapshotGet),
      defineTool(MemorySnapshotDelta_Tool, handleMemorySnapshotDelta),
    ];
  }
}

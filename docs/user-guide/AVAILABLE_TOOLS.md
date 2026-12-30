# Available Tools Reference - MCP ABAP ADT Server

Generated from the tool definitions the server builds (not from docs).

## Summary

- Total tools: 410
- Read-only tools: 156
- High-level tools: 219
- Debug tools: 33
- Session tools: 2

## Handler Sets

`--set` (`ro`, the default, or `rw`) chooses the tools served, `--profile` (`tiny`, the default, or `full`) what the model sees of them. There is no `--exposition` (19.0.0).

- `readonly` -> [Read-Only Group](#read-only-group): `mcp-abap-adt` (and `-http`), under `--set ro` and `--set rw`. The set `ro` is listed exactly in [AVAILABLE_TOOLS_READONLY.md](AVAILABLE_TOOLS_READONLY.md): this group, the system and search tools, the debugger, the class, program and unit-test runs, profiling, the background-run tools, and on stdio the leftover-session list and logoff; nothing that creates, changes, activates, deletes or transports a development object
- `high` -> [High-Level Group](#high-level-group): `mcp-abap-adt`, `-http`, under `--set rw`
- `debug` -> [Debug Group](#debug-group): `mcp-abap-adt`, `-http`, under `--set ro` and `--set rw` alike
- every stdio binary -> [Session Group](#session-group) (leftover SAP sessions of an ended process: list and logoff). No http binary serves them: such a server holds the sessions of many users and writes no session file
- every Streamable HTTP binary (`mcp-abap-adt-http`) -> [Streamable HTTP Binaries](#streamable-http-binaries): the optional `state_handle` argument on every tool, and the long session (`SessionOpen`, `SessionClose`). No stdio binary serves these
- read envelopes (collect independent read calls under an `envelope_handle`, send them together, get every result by its number; see [BATCH_MODE.md](BATCH_MODE.md#envelopes-in-the-core-binaries)): `CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope` and `ListReadEnvelopes`, in every binary on this page; each read an envelope admits declares the optional `envelope_handle` and its description ends with one sentence about it. Compact batch mode (`HandlerBatch`) is the compact binaries'. The debugger batch of the full binaries is in the [Debug Group](#debug-group): `DebugBatchBegin`, `DebugBatchEnd`, and `DebugBatchAnswers`, which reads its answers
- compact -> [the compact package](../../compact/README.md): `mcp-abap-adt-compact` (and `-compact-http`)

## Structured answers

The tools marked **Structured answer** below have a public Zod output schema. Direct handler calls and scripts always receive their structured value alongside the legacy `content`. For MCP clients, opt in at server start with `--structured-content` (`MCP_STRUCTURED_CONTENT=true`, YAML `structured-content: true`). Default false: no `structuredContent` is sent over MCP. When enabled, the covered tools send it with every answer. `tools/list` carries no `outputSchema`, on core or compact, on or off (since 26.6.0: it was 96 KB of core's 237 KB analysis listing): the shape of each answer is described here, and an embedder converts a definition's Zod schema with `outputJsonSchema`. See [SCRIPT_RUNS.md](SCRIPT_RUNS.md) and [CLI_OPTIONS.md](CLI_OPTIONS.md).

Read `structuredContent.answer`. `detail` selects its shape as it selects the text's: at `detail: "terse"` (the default) the answer is `kind: "answer"`, `detail: "terse"` and `data.text`, the terse text exactly as `content` carries it and nothing more; at `medium` it is `kind: "answer"`, `detail: "medium"` and `data`, the medium text's answer as `content` carries it (its JSON value) and nothing more; at `full` `kind: "answer"` has typed `data`, the whole reading (for `GetWhereUsed`, compact `where_used` and the standard `GetObjectOutline` larger than the full text by design: their records carry the resolved using objects and counts, and each element's record, which no text level carries as JSON); `kind: "error"` has `errors` and the call fails as before. Partial failures stay in the data's `errors` (with per-target indices where applicable). SDK protocol failures may be content-only. Where supported, `kind: "raw"` carries the original `data.document` or ordered `data.responses` (status and body), not normalized records. Background and recording acknowledgments have their own kinds; the completed result retains its data.

Listing records have `object_type` (the returned ADT code, not a search alias), `object_name`, `package` (containing package), `parent` (immediate known enclosing identity), `role` and optional `uri` and `tech_name`. Unknown identity fields are null, not guessed. Compare type, name, package and parent, using URI/technical name where needed; prefer resolved URI. Occurrences may repeat an identity. `role: "result"` identifies an actual returned item; `role: "container"` identifies a grouping or unloaded node, not another result. A package found in a search is a result. Node IDs are not object names.

`totals.items` counts emitted result records, not distinct objects; `totals.containers` counts emitted container records. Optional totals are absent when unknown/not applicable: `references_sap` is SAP's reported count; `references_returned` counts selected references before snippet expansion; `usage_rows` counts emitted result records (for where-used, one per usage row); `snippets_absent` counts requested references omitted by SAP; `not_loaded` counts unloaded nodes, not objects; `elements` counts selected outline elements before paging. Keep totals per query/package.

**Distinct objects (26.5.11):** `GetWhereUsed`, `SearchObject` and `GetPackageContents` (and their compact routes) count the distinct objects of their result records (typed `data` at `full`); quote these counts rather than counting the records. `totals.objects` counts distinct objects, told apart by the record's `uri` alone, never by name or package (one name in two components is two objects; one object with many rows is one); `totals.unidentified` counts result records without a `uri`, never in `objects`; `totals.by_type` maps each ADT type code (`object_type`) to `{ objects, usage_rows, unidentified }` for its records; `totals.untyped` holds the same for records whose `object_type` is null and is absent when there is none. The groups add up: the `by_type` entries plus `untyped` give `objects`, `usage_rows` and `unidentified`. A failed read or walk counts nothing. Their terse text carries the same numbers (`# objects`, `# unidentified`, `# by_type`, `# untyped` lines), computed by the same counting function; outlines and node listings carry no object counts. A reader of that text skips the `#` lines before the column header: `SearchObject` and `GetPackageContents` now open with them, and a search that found nothing answers them alone, not an empty text.

**Compact parity:** `HandlerSearch.search_object` / `where_used`, `package_tree` with `flat`, `HandlerRead` TABLE/CLASS `source`, `metadata`, `size`, and its parts `outline` and `elements` (`targets` / `kinds` / `parts` / `index`) expose equivalent structured data for the corresponding reads. The inner answer adds an `operation` identifying the dispatched route (such as `TABLE.source`). Every other route answers its text alone, with no `structuredContent` (never a stub in place of the text). Because they serve such routes beside the structured ones, `HandlerRead` and `HandlerSearch` declare no output schema (MCP requires structured content on every success of a tool that declares one).

## Navigation

- [Read-Only Group](#read-only-group)
  - [Abapgit](#read-only-abapgit)
    - [CheckAbapGitExternalRepo](#checkabapgitexternalrepo-read-only-abapgit)
    - [CheckAbapGitRepo](#checkabapgitrepo-read-only-abapgit)
    - [GetAbapGitErrorLog](#getabapgiterrorlog-read-only-abapgit)
    - [GetAbapGitFile](#getabapgitfile-read-only-abapgit)
    - [GetAbapGitModifiedObjects](#getabapgitmodifiedobjects-read-only-abapgit)
    - [GetAbapGitStaging](#getabapgitstaging-read-only-abapgit)
    - [ListAbapGitRepos](#listabapgitrepos-read-only-abapgit)
  - [Adobe Form](#read-only-adobe-form)
    - [GetAdobeForm](#getadobeform-read-only-adobe-form)
  - [Background Run](#read-only-background-run)
    - [DiscardBackgroundRun](#discardbackgroundrun-read-only-background-run)
    - [GetBackgroundRun](#getbackgroundrun-read-only-background-run)
    - [ListBackgroundRuns](#listbackgroundruns-read-only-background-run)
  - [Behavior Definition](#read-only-behavior-definition)
    - [CheckBehaviorDefinition](#checkbehaviordefinition-read-only-behavior-definition)
    - [GetBehaviorDefinition](#getbehaviordefinition-read-only-behavior-definition)
  - [Behavior Implementation](#read-only-behavior-implementation)
    - [GetBehaviorImplementation](#getbehaviorimplementation-read-only-behavior-implementation)
  - [Class](#read-only-class)
    - [CheckClass](#checkclass-read-only-class)
    - [GetClass](#getclass-read-only-class)
    - [GetLocalDefinitions](#getlocaldefinitions-read-only-class)
    - [GetLocalMacros](#getlocalmacros-read-only-class)
    - [GetLocalTestClass](#getlocaltestclass-read-only-class)
    - [GetLocalTypes](#getlocaltypes-read-only-class)
  - [Common](#read-only-common)
    - [GetBehaviorDefinitionVersionDiff](#getbehaviordefinitionversiondiff-read-only-common)
    - [GetBehaviorDefinitionVersions](#getbehaviordefinitionversions-read-only-common)
    - [GetBehaviorDefinitionVersionSource](#getbehaviordefinitionversionsource-read-only-common)
    - [GetClassVersionDiff](#getclassversiondiff-read-only-common)
    - [GetClassVersions](#getclassversions-read-only-common)
    - [GetClassVersionSource](#getclassversionsource-read-only-common)
    - [GetDdlVersionDiff](#getddlversiondiff-read-only-common)
    - [GetDdlVersions](#getddlversions-read-only-common)
    - [GetDdlVersionSource](#getddlversionsource-read-only-common)
    - [GetFunctionModuleVersionDiff](#getfunctionmoduleversiondiff-read-only-common)
    - [GetFunctionModuleVersions](#getfunctionmoduleversions-read-only-common)
    - [GetFunctionModuleVersionSource](#getfunctionmoduleversionsource-read-only-common)
    - [GetInterfaceVersionDiff](#getinterfaceversiondiff-read-only-common)
    - [GetInterfaceVersions](#getinterfaceversions-read-only-common)
    - [GetInterfaceVersionSource](#getinterfaceversionsource-read-only-common)
    - [GetMetadataExtensionVersionDiff](#getmetadataextensionversiondiff-read-only-common)
    - [GetMetadataExtensionVersions](#getmetadataextensionversions-read-only-common)
    - [GetMetadataExtensionVersionSource](#getmetadataextensionversionsource-read-only-common)
    - [GetObjectDraft](#getobjectdraft-read-only-common)
    - [GetObjectVersionDiff](#getobjectversiondiff-read-only-common)
    - [GetObjectVersions](#getobjectversions-read-only-common)
    - [GetObjectVersionSource](#getobjectversionsource-read-only-common)
    - [GetProgramVersionDiff](#getprogramversiondiff-read-only-common)
    - [GetProgramVersions](#getprogramversions-read-only-common)
    - [GetProgramVersionSource](#getprogramversionsource-read-only-common)
    - [GetStructureVersionDiff](#getstructureversiondiff-read-only-common)
    - [GetStructureVersions](#getstructureversions-read-only-common)
    - [GetStructureVersionSource](#getstructureversionsource-read-only-common)
    - [GetTableTypeVersions](#gettabletypeversions-read-only-common)
    - [GetTableVersionDiff](#gettableversiondiff-read-only-common)
    - [GetTableVersions](#gettableversions-read-only-common)
    - [GetTableVersionSource](#gettableversionsource-read-only-common)
    - [GetTypeGroupVersionDiff](#gettypegroupversiondiff-read-only-common)
    - [GetTypeGroupVersions](#gettypegroupversions-read-only-common)
    - [GetTypeGroupVersionSource](#gettypegroupversionsource-read-only-common)
  - [Data Element](#read-only-data-element)
    - [CheckDataElement](#checkdataelement-read-only-data-element)
    - [GetDataElement](#getdataelement-read-only-data-element)
  - [Ddl](#read-only-ddl)
    - [CheckDdl](#checkddl-read-only-ddl)
    - [GetDdl](#getddl-read-only-ddl)
  - [Ddlx](#read-only-ddlx)
    - [CheckMetadataExtension](#checkmetadataextension-read-only-ddlx)
  - [Debugger](#read-only-debugger)
    - [MemorySnapshotDelta](#memorysnapshotdelta-read-only-debugger)
    - [MemorySnapshotGet](#memorysnapshotget-read-only-debugger)
    - [MemorySnapshotList](#memorysnapshotlist-read-only-debugger)
  - [Domain](#read-only-domain)
    - [CheckDomain](#checkdomain-read-only-domain)
    - [GetDomain](#getdomain-read-only-domain)
  - [Enhancement](#read-only-enhancement)
    - [GetEnhancementImpl](#getenhancementimpl-read-only-enhancement)
    - [GetEnhancements](#getenhancements-read-only-enhancement)
    - [GetEnhancementSpot](#getenhancementspot-read-only-enhancement)
  - [Function](#read-only-function)
    - [CheckFunctionGroup](#checkfunctiongroup-read-only-function)
    - [CheckFunctionModule](#checkfunctionmodule-read-only-function)
  - [Function Group](#read-only-function-group)
    - [GetFunctionGroup](#getfunctiongroup-read-only-function-group)
  - [Function Include](#read-only-function-include)
    - [GetFunctionInclude](#getfunctioninclude-read-only-function-include)
    - [ListFunctionGroupIncludes](#listfunctiongroupincludes-read-only-function-include)
    - [ListFunctionModules](#listfunctionmodules-read-only-function-include)
  - [Function Module](#read-only-function-module)
    - [GetFunctionModule](#getfunctionmodule-read-only-function-module)
  - [Include](#read-only-include)
    - [GetInclude](#getinclude-read-only-include)
    - [GetMainPrograms](#getmainprograms-read-only-include)
  - [Interface](#read-only-interface)
    - [CheckInterface](#checkinterface-read-only-interface)
    - [GetInterface](#getinterface-read-only-interface)
  - [Message Class](#read-only-message-class)
    - [GetMessageClass](#getmessageclass-read-only-message-class)
    - [GetMessageClassMessage](#getmessageclassmessage-read-only-message-class)
  - [Metadata Extension](#read-only-metadata-extension)
    - [GetMetadataExtension](#getmetadataextension-read-only-metadata-extension)
  - [Package](#read-only-package)
    - [CheckPackage](#checkpackage-read-only-package)
    - [GetPackage](#getpackage-read-only-package)
    - [GetPackageContents](#getpackagecontents-read-only-package)
  - [Program](#read-only-program)
    - [CheckProgram](#checkprogram-read-only-program)
    - [GetProgram](#getprogram-read-only-program)
  - [Read Envelope](#read-only-read-envelope)
    - [CreateReadEnvelope](#createreadenvelope-read-only-read-envelope)
    - [DiscardReadEnvelope](#discardreadenvelope-read-only-read-envelope)
    - [ExecuteReadEnvelope](#executereadenvelope-read-only-read-envelope)
    - [ListReadEnvelopes](#listreadenvelopes-read-only-read-envelope)
  - [Script Run](#read-only-script-run)
    - [GetScriptRun](#getscriptrun-read-only-script-run)
    - [StopScript](#stopscript-read-only-script-run)
  - [Search](#read-only-search)
    - [GetObjectsByType](#getobjectsbytype-read-only-search)
    - [GetObjectsList](#getobjectslist-read-only-search)
    - [SearchObject](#searchobject-read-only-search)
  - [Service Binding](#read-only-service-binding)
    - [GetServiceBinding](#getservicebinding-read-only-service-binding)
    - [ListServiceBindingTypes](#listservicebindingtypes-read-only-service-binding)
    - [ValidateServiceBinding](#validateservicebinding-read-only-service-binding)
  - [Service Definition](#read-only-service-definition)
    - [GetServiceDefinition](#getservicedefinition-read-only-service-definition)
  - [Source](#read-only-source)
    - [GetClassDefinition](#getclassdefinition-read-only-source)
    - [GetEventBody](#geteventbody-read-only-source)
    - [GetFormBody](#getformbody-read-only-source)
    - [GetFunctionModuleBody](#getfunctionmodulebody-read-only-source)
    - [GetFunctionModuleSignature](#getfunctionmodulesignature-read-only-source)
    - [GetMethodBody](#getmethodbody-read-only-source)
    - [GetMethodSignature](#getmethodsignature-read-only-source)
    - [GetProgramMain](#getprogrammain-read-only-source)
    - [GetSourcePart](#getsourcepart-read-only-source)
    - [ListClassMethods](#listclassmethods-read-only-source)
    - [ListProgramEvents](#listprogramevents-read-only-source)
    - [ListProgramForms](#listprogramforms-read-only-source)
  - [Structure](#read-only-structure)
    - [CheckStructure](#checkstructure-read-only-structure)
    - [GetDdicFields](#getddicfields-read-only-structure)
    - [GetStructure](#getstructure-read-only-structure)
    - [GetStructuresList](#getstructureslist-read-only-structure)
  - [System](#read-only-system)
    - [DescribeByList](#describebylist-read-only-system)
    - [GetAbapKeywordDocumentation](#getabapkeyworddocumentation-read-only-system)
    - [GetAdtTypes](#getadttypes-read-only-system)
    - [GetApplicationLog](#getapplicationlog-read-only-system)
    - [GetInactiveObjects](#getinactiveobjects-read-only-system)
    - [GetLongText](#getlongtext-read-only-system)
    - [GetObjectInfo](#getobjectinfo-read-only-system)
    - [GetObjectNodeFromCache](#getobjectnodefromcache-read-only-system)
    - [GetObjectOutline](#getobjectoutline-read-only-system)
    - [GetObjectStructure](#getobjectstructure-read-only-system)
    - [GetProgramVariant](#getprogramvariant-read-only-system)
    - [GetServiceBindingPreviewUrl](#getservicebindingpreviewurl-read-only-system)
    - [GetSqlQuery](#getsqlquery-read-only-system)
    - [GetTransaction](#gettransaction-read-only-system)
    - [GetTypeInfo](#gettypeinfo-read-only-system)
    - [GetWhereUsed](#getwhereused-read-only-system)
    - [RuntimeAnalyzeProfilerTrace](#runtimeanalyzeprofilertrace-read-only-system)
    - [RuntimeGetDumpById](#runtimegetdumpbyid-read-only-system)
    - [RuntimeGetGatewayErrorLog](#runtimegetgatewayerrorlog-read-only-system)
    - [RuntimeGetProfilerTraceData](#runtimegetprofilertracedata-read-only-system)
    - [RuntimeListFeeds](#runtimelistfeeds-read-only-system)
    - [RuntimeListProfilerTraceFiles](#runtimelistprofilertracefiles-read-only-system)
    - [RuntimeListSystemMessages](#runtimelistsystemmessages-read-only-system)
    - [SearchSource](#searchsource-read-only-system)
  - [Table](#read-only-table)
    - [CheckTable](#checktable-read-only-table)
    - [GetTable](#gettable-read-only-table)
    - [GetTableContents](#gettablecontents-read-only-table)
    - [GetTableSettings](#gettablesettings-read-only-table)
  - [Table Type](#read-only-table-type)
    - [CheckTableType](#checktabletype-read-only-table-type)
    - [GetTableType](#gettabletype-read-only-table-type)
  - [Text Elements](#read-only-text-elements)
    - [GetTextElements](#gettextelements-read-only-text-elements)
  - [Transport](#read-only-transport)
    - [GetTransport](#gettransport-read-only-transport)
    - [ListTransports](#listtransports-read-only-transport)
    - [ReadTransportActionLog](#readtransportactionlog-read-only-transport)
    - [ReadTransportObjects](#readtransportobjects-read-only-transport)
  - [Type Group](#read-only-type-group)
    - [GetTypeGroup](#gettypegroup-read-only-type-group)
  - [Unit Test](#read-only-unit-test)
    - [GetCdsUnitTest](#getcdsunittest-read-only-unit-test)
    - [GetCdsUnitTestResult](#getcdsunittestresult-read-only-unit-test)
    - [GetCdsUnitTestStatus](#getcdsunitteststatus-read-only-unit-test)
    - [GetUnitTestResult](#getunittestresult-read-only-unit-test)
- [High-Level Group](#high-level-group)
  - [Abapgit](#high-level-abapgit)
    - [LinkAbapGitRepo](#linkabapgitrepo-high-level-abapgit)
    - [PullAbapGitRepo](#pullabapgitrepo-high-level-abapgit)
    - [PushAbapGitRepo](#pushabapgitrepo-high-level-abapgit)
    - [SwitchAbapGitBranch](#switchabapgitbranch-high-level-abapgit)
    - [UnlinkAbapGitRepo](#unlinkabapgitrepo-high-level-abapgit)
  - [Adobe Form](#high-level-adobe-form)
    - [ActivateAdobeForm](#activateadobeform-high-level-adobe-form)
    - [CreateAdobeForm](#createadobeform-high-level-adobe-form)
    - [DeleteAdobeForm](#deleteadobeform-high-level-adobe-form)
    - [UpdateAdobeForm](#updateadobeform-high-level-adobe-form)
  - [Atc](#high-level-atc)
    - [CreateCheckVariant](#createcheckvariant-high-level-atc)
    - [DeleteCheckVariant](#deletecheckvariant-high-level-atc)
    - [GetATCChecks](#getatcchecks-high-level-atc)
    - [GetATCCustomizing](#getatccustomizing-high-level-atc)
    - [GetATCFindings](#getatcfindings-high-level-atc)
    - [GetATCResult](#getatcresult-high-level-atc)
    - [GetATCRunStatus](#getatcrunstatus-high-level-atc)
    - [GetCheckVariant](#getcheckvariant-high-level-atc)
    - [ListATCResults](#listatcresults-high-level-atc)
    - [ListCheckVariants](#listcheckvariants-high-level-atc)
    - [RunATC](#runatc-high-level-atc)
    - [UpdateCheckVariant](#updatecheckvariant-high-level-atc)
  - [Behavior Definition](#high-level-behavior-definition)
    - [ActivateBehaviorDefinition](#activatebehaviordefinition-high-level-behavior-definition)
    - [CheckBehaviorDefinition](#checkbehaviordefinition-high-level-behavior-definition)
    - [CreateBehaviorDefinition](#createbehaviordefinition-high-level-behavior-definition)
    - [DeleteBehaviorDefinition](#deletebehaviordefinition-high-level-behavior-definition)
    - [GetBehaviorDefinition](#getbehaviordefinition-high-level-behavior-definition)
    - [UpdateBehaviorDefinition](#updatebehaviordefinition-high-level-behavior-definition)
  - [Behavior Implementation](#high-level-behavior-implementation)
    - [CreateBehaviorImplementation](#createbehaviorimplementation-high-level-behavior-implementation)
    - [DeleteBehaviorImplementation](#deletebehaviorimplementation-high-level-behavior-implementation)
    - [GetBehaviorImplementation](#getbehaviorimplementation-high-level-behavior-implementation)
    - [UpdateBehaviorImplementation](#updatebehaviorimplementation-high-level-behavior-implementation)
  - [Class](#high-level-class)
    - [ActivateClass](#activateclass-high-level-class)
    - [CheckClass](#checkclass-high-level-class)
    - [CreateClass](#createclass-high-level-class)
    - [DeleteClass](#deleteclass-high-level-class)
    - [DeleteLocalDefinitions](#deletelocaldefinitions-high-level-class)
    - [DeleteLocalMacros](#deletelocalmacros-high-level-class)
    - [DeleteLocalTestClass](#deletelocaltestclass-high-level-class)
    - [DeleteLocalTypes](#deletelocaltypes-high-level-class)
    - [GetClass](#getclass-high-level-class)
    - [GetLocalDefinitions](#getlocaldefinitions-high-level-class)
    - [GetLocalMacros](#getlocalmacros-high-level-class)
    - [GetLocalTestClass](#getlocaltestclass-high-level-class)
    - [GetLocalTypes](#getlocaltypes-high-level-class)
    - [UpdateClass](#updateclass-high-level-class)
    - [UpdateLocalDefinitions](#updatelocaldefinitions-high-level-class)
    - [UpdateLocalMacros](#updatelocalmacros-high-level-class)
    - [UpdateLocalTestClass](#updatelocaltestclass-high-level-class)
    - [UpdateLocalTypes](#updatelocaltypes-high-level-class)
  - [Common](#high-level-common)
    - [ActivateObjects](#activateobjects-high-level-common)
    - [GetBehaviorDefinitionVersionDiff](#getbehaviordefinitionversiondiff-high-level-common)
    - [GetBehaviorDefinitionVersions](#getbehaviordefinitionversions-high-level-common)
    - [GetBehaviorDefinitionVersionSource](#getbehaviordefinitionversionsource-high-level-common)
    - [GetClassVersionDiff](#getclassversiondiff-high-level-common)
    - [GetClassVersions](#getclassversions-high-level-common)
    - [GetClassVersionSource](#getclassversionsource-high-level-common)
    - [GetDdlVersionDiff](#getddlversiondiff-high-level-common)
    - [GetDdlVersions](#getddlversions-high-level-common)
    - [GetDdlVersionSource](#getddlversionsource-high-level-common)
    - [GetFunctionModuleVersionDiff](#getfunctionmoduleversiondiff-high-level-common)
    - [GetFunctionModuleVersions](#getfunctionmoduleversions-high-level-common)
    - [GetFunctionModuleVersionSource](#getfunctionmoduleversionsource-high-level-common)
    - [GetInterfaceVersionDiff](#getinterfaceversiondiff-high-level-common)
    - [GetInterfaceVersions](#getinterfaceversions-high-level-common)
    - [GetInterfaceVersionSource](#getinterfaceversionsource-high-level-common)
    - [GetMetadataExtensionVersionDiff](#getmetadataextensionversiondiff-high-level-common)
    - [GetMetadataExtensionVersions](#getmetadataextensionversions-high-level-common)
    - [GetMetadataExtensionVersionSource](#getmetadataextensionversionsource-high-level-common)
    - [GetProgramVersionDiff](#getprogramversiondiff-high-level-common)
    - [GetProgramVersions](#getprogramversions-high-level-common)
    - [GetProgramVersionSource](#getprogramversionsource-high-level-common)
    - [GetStructureVersionDiff](#getstructureversiondiff-high-level-common)
    - [GetStructureVersions](#getstructureversions-high-level-common)
    - [GetStructureVersionSource](#getstructureversionsource-high-level-common)
    - [GetTableTypeVersions](#gettabletypeversions-high-level-common)
    - [GetTableVersionDiff](#gettableversiondiff-high-level-common)
    - [GetTableVersions](#gettableversions-high-level-common)
    - [GetTableVersionSource](#gettableversionsource-high-level-common)
    - [GetTypeGroupVersionDiff](#gettypegroupversiondiff-high-level-common)
    - [GetTypeGroupVersions](#gettypegroupversions-high-level-common)
    - [GetTypeGroupVersionSource](#gettypegroupversionsource-high-level-common)
  - [Data Element](#high-level-data-element)
    - [ActivateDataElement](#activatedataelement-high-level-data-element)
    - [CheckDataElement](#checkdataelement-high-level-data-element)
    - [CreateDataElement](#createdataelement-high-level-data-element)
    - [DeleteDataElement](#deletedataelement-high-level-data-element)
    - [GetDataElement](#getdataelement-high-level-data-element)
    - [UpdateDataElement](#updatedataelement-high-level-data-element)
  - [Ddl](#high-level-ddl)
    - [ActivateDdl](#activateddl-high-level-ddl)
    - [CheckDdl](#checkddl-high-level-ddl)
    - [CreateDdl](#createddl-high-level-ddl)
    - [DeleteDdl](#deleteddl-high-level-ddl)
    - [GetDdl](#getddl-high-level-ddl)
    - [UpdateDdl](#updateddl-high-level-ddl)
  - [Ddlx](#high-level-ddlx)
    - [ActivateMetadataExtension](#activatemetadataextension-high-level-ddlx)
    - [CheckMetadataExtension](#checkmetadataextension-high-level-ddlx)
    - [CreateMetadataExtension](#createmetadataextension-high-level-ddlx)
    - [UpdateMetadataExtension](#updatemetadataextension-high-level-ddlx)
  - [Domain](#high-level-domain)
    - [ActivateDomain](#activatedomain-high-level-domain)
    - [CheckDomain](#checkdomain-high-level-domain)
    - [CreateDomain](#createdomain-high-level-domain)
    - [DeleteDomain](#deletedomain-high-level-domain)
    - [GetDomain](#getdomain-high-level-domain)
    - [UpdateDomain](#updatedomain-high-level-domain)
  - [Function](#high-level-function)
    - [ActivateFunctionGroup](#activatefunctiongroup-high-level-function)
    - [ActivateFunctionModule](#activatefunctionmodule-high-level-function)
    - [CheckFunctionGroup](#checkfunctiongroup-high-level-function)
    - [CheckFunctionModule](#checkfunctionmodule-high-level-function)
    - [CreateFunctionGroup](#createfunctiongroup-high-level-function)
    - [CreateFunctionModule](#createfunctionmodule-high-level-function)
    - [UpdateFunctionGroup](#updatefunctiongroup-high-level-function)
    - [UpdateFunctionModule](#updatefunctionmodule-high-level-function)
  - [Function Group](#high-level-function-group)
    - [DeleteFunctionGroup](#deletefunctiongroup-high-level-function-group)
    - [GetFunctionGroup](#getfunctiongroup-high-level-function-group)
  - [Function Include](#high-level-function-include)
    - [CreateFunctionInclude](#createfunctioninclude-high-level-function-include)
    - [DeleteFunctionInclude](#deletefunctioninclude-high-level-function-include)
    - [UpdateFunctionInclude](#updatefunctioninclude-high-level-function-include)
  - [Function Module](#high-level-function-module)
    - [DeleteFunctionModule](#deletefunctionmodule-high-level-function-module)
    - [GetFunctionModule](#getfunctionmodule-high-level-function-module)
  - [Include](#high-level-include)
    - [ActivateInclude](#activateinclude-high-level-include)
    - [CreateInclude](#createinclude-high-level-include)
    - [DeleteInclude](#deleteinclude-high-level-include)
    - [UpdateInclude](#updateinclude-high-level-include)
    - [UpdateIncludeMetadata](#updateincludemetadata-high-level-include)
  - [Interface](#high-level-interface)
    - [ActivateInterface](#activateinterface-high-level-interface)
    - [CheckInterface](#checkinterface-high-level-interface)
    - [CreateInterface](#createinterface-high-level-interface)
    - [DeleteInterface](#deleteinterface-high-level-interface)
    - [GetInterface](#getinterface-high-level-interface)
    - [UpdateInterface](#updateinterface-high-level-interface)
  - [Message Class](#high-level-message-class)
    - [CreateMessageClass](#createmessageclass-high-level-message-class)
    - [CreateMessageClassMessage](#createmessageclassmessage-high-level-message-class)
    - [DeleteMessageClass](#deletemessageclass-high-level-message-class)
    - [DeleteMessageClassMessage](#deletemessageclassmessage-high-level-message-class)
    - [GetMessageClass](#getmessageclass-high-level-message-class)
    - [GetMessageClassMessage](#getmessageclassmessage-high-level-message-class)
    - [UpdateMessageClass](#updatemessageclass-high-level-message-class)
    - [UpdateMessageClassMessage](#updatemessageclassmessage-high-level-message-class)
  - [Metadata Extension](#high-level-metadata-extension)
    - [DeleteMetadataExtension](#deletemetadataextension-high-level-metadata-extension)
    - [GetMetadataExtension](#getmetadataextension-high-level-metadata-extension)
  - [Package](#high-level-package)
    - [CheckPackage](#checkpackage-high-level-package)
    - [CreatePackage](#createpackage-high-level-package)
    - [DeletePackage](#deletepackage-high-level-package)
    - [GetPackage](#getpackage-high-level-package)
    - [UpdatePackage](#updatepackage-high-level-package)
  - [Program](#high-level-program)
    - [ActivateProgram](#activateprogram-high-level-program)
    - [CheckProgram](#checkprogram-high-level-program)
    - [CreateProgram](#createprogram-high-level-program)
    - [DeleteProgram](#deleteprogram-high-level-program)
    - [GetProgram](#getprogram-high-level-program)
    - [UpdateProgram](#updateprogram-high-level-program)
  - [Script Run](#high-level-script-run)
    - [RunScript](#runscript-high-level-script-run)
    - [RunScripts](#runscripts-high-level-script-run)
  - [Service Binding](#high-level-service-binding)
    - [ActivateServiceBinding](#activateservicebinding-high-level-service-binding)
    - [CreateServiceBinding](#createservicebinding-high-level-service-binding)
    - [DeleteServiceBinding](#deleteservicebinding-high-level-service-binding)
    - [GetServiceBinding](#getservicebinding-high-level-service-binding)
    - [ListServiceBindingTypes](#listservicebindingtypes-high-level-service-binding)
    - [UpdateServiceBinding](#updateservicebinding-high-level-service-binding)
    - [ValidateServiceBinding](#validateservicebinding-high-level-service-binding)
  - [Service Definition](#high-level-service-definition)
    - [ActivateServiceDefinition](#activateservicedefinition-high-level-service-definition)
    - [CreateServiceDefinition](#createservicedefinition-high-level-service-definition)
    - [DeleteServiceDefinition](#deleteservicedefinition-high-level-service-definition)
    - [GetServiceDefinition](#getservicedefinition-high-level-service-definition)
    - [UpdateServiceDefinition](#updateservicedefinition-high-level-service-definition)
  - [Source](#high-level-source)
    - [UpdateSourcePart](#updatesourcepart-high-level-source)
  - [Structure](#high-level-structure)
    - [ActivateStructure](#activatestructure-high-level-structure)
    - [CheckStructure](#checkstructure-high-level-structure)
    - [CreateStructure](#createstructure-high-level-structure)
    - [DeleteStructure](#deletestructure-high-level-structure)
    - [GetStructure](#getstructure-high-level-structure)
    - [UpdateStructure](#updatestructure-high-level-structure)
  - [System](#high-level-system)
    - [GetPackageTree](#getpackagetree-high-level-system)
    - [RuntimeCreateProfilerTraceParameters](#runtimecreateprofilertraceparameters-high-level-system)
    - [RuntimeRunClass](#runtimerunclass-high-level-system)
    - [RuntimeRunProgram](#runtimerunprogram-high-level-system)
  - [Table](#high-level-table)
    - [ActivateTable](#activatetable-high-level-table)
    - [CheckTable](#checktable-high-level-table)
    - [CreateTable](#createtable-high-level-table)
    - [DeleteTable](#deletetable-high-level-table)
    - [GetTable](#gettable-high-level-table)
    - [UpdateTable](#updatetable-high-level-table)
    - [UpdateTableSettings](#updatetablesettings-high-level-table)
  - [Table Type](#high-level-table-type)
    - [ActivateTableType](#activatetabletype-high-level-table-type)
    - [CheckTableType](#checktabletype-high-level-table-type)
    - [CreateTableType](#createtabletype-high-level-table-type)
    - [DeleteTableType](#deletetabletype-high-level-table-type)
    - [GetTableType](#gettabletype-high-level-table-type)
    - [UpdateTableType](#updatetabletype-high-level-table-type)
  - [Text Elements](#high-level-text-elements)
    - [UpdateTextElements](#updatetextelements-high-level-text-elements)
  - [Transport](#high-level-transport)
    - [AddTransportObject](#addtransportobject-high-level-transport)
    - [CreateTransport](#createtransport-high-level-transport)
    - [CreateTransportTask](#createtransporttask-high-level-transport)
    - [MoveTransportObjects](#movetransportobjects-high-level-transport)
    - [RemoveTransportObject](#removetransportobject-high-level-transport)
    - [SortAndCompressTransportTask](#sortandcompresstransporttask-high-level-transport)
  - [Type Group](#high-level-type-group)
    - [ActivateTypeGroup](#activatetypegroup-high-level-type-group)
    - [CreateTypeGroup](#createtypegroup-high-level-type-group)
    - [DeleteTypeGroup](#deletetypegroup-high-level-type-group)
    - [UpdateTypeGroup](#updatetypegroup-high-level-type-group)
  - [Unit Test](#high-level-unit-test)
    - [CreateCdsUnitTest](#createcdsunittest-high-level-unit-test)
    - [CreateFunctionGroupUnitTest](#createfunctiongroupunittest-high-level-unit-test)
    - [CreateProgramUnitTest](#createprogramunittest-high-level-unit-test)
    - [CreateUnitTest](#createunittest-high-level-unit-test)
    - [DeleteCdsUnitTest](#deletecdsunittest-high-level-unit-test)
    - [DeleteUnitTest](#deleteunittest-high-level-unit-test)
    - [GetCdsUnitTest](#getcdsunittest-high-level-unit-test)
    - [GetCdsUnitTestResult](#getcdsunittestresult-high-level-unit-test)
    - [GetCdsUnitTestStatus](#getcdsunitteststatus-high-level-unit-test)
    - [GetUnitTestResult](#getunittestresult-high-level-unit-test)
    - [RunAbapUnit](#runabapunit-high-level-unit-test)
    - [RunCdsUnitTest](#runcdsunittest-high-level-unit-test)
    - [RunFunctionGroupUnitTest](#runfunctiongroupunittest-high-level-unit-test)
    - [RunFunctionModuleUnitTest](#runfunctionmoduleunittest-high-level-unit-test)
    - [RunProgramUnitTest](#runprogramunittest-high-level-unit-test)
    - [RunUnitTest](#rununittest-high-level-unit-test)
    - [UpdateCdsUnitTest](#updatecdsunittest-high-level-unit-test)
    - [UpdateFunctionGroupUnitTest](#updatefunctiongroupunittest-high-level-unit-test)
    - [UpdateProgramUnitTest](#updateprogramunittest-high-level-unit-test)
    - [UpdateUnitTest](#updateunittest-high-level-unit-test)
- [Debug Group](#debug-group)
  - [Debugger](#debug-debugger)
    - [AmdpDebugCancel](#amdpdebugcancel-debug-debugger)
    - [AmdpDebugGetTable](#amdpdebuggettable-debug-debugger)
    - [AmdpDebugSetBreakpoints](#amdpdebugsetbreakpoints-debug-debugger)
    - [AmdpDebugStart](#amdpdebugstart-debug-debugger)
    - [AmdpDebugStep](#amdpdebugstep-debug-debugger)
    - [AmdpDebugStop](#amdpdebugstop-debug-debugger)
    - [AmdpDebugWait](#amdpdebugwait-debug-debugger)
    - [DebugBatchAnswers](#debugbatchanswers-debug-debugger)
    - [DebugBatchBegin](#debugbatchbegin-debug-debugger)
    - [DebugBatchEnd](#debugbatchend-debug-debugger)
    - [DebugCreateMemorySnapshot](#debugcreatememorysnapshot-debug-debugger)
    - [DebugCreateWatchpoint](#debugcreatewatchpoint-debug-debugger)
    - [DebugDeleteBreakpoint](#debugdeletebreakpoint-debug-debugger)
    - [DebugDeleteWatchpoint](#debugdeletewatchpoint-debug-debugger)
    - [DebugGetMemorySizes](#debuggetmemorysizes-debug-debugger)
    - [DebugGetStack](#debuggetstack-debug-debugger)
    - [DebugGetVariables](#debuggetvariables-debug-debugger)
    - [DebugListBreakpoints](#debuglistbreakpoints-debug-debugger)
    - [DebugListWatchpoints](#debuglistwatchpoints-debug-debugger)
    - [DebugSetBreakpoints](#debugsetbreakpoints-debug-debugger)
    - [DebugSetSettings](#debugsetsettings-debug-debugger)
    - [DebugSetStackPosition](#debugsetstackposition-debug-debugger)
    - [DebugSetVariable](#debugsetvariable-debug-debugger)
    - [DebugStartListener](#debugstartlistener-debug-debugger)
    - [DebugStep](#debugstep-debug-debugger)
    - [DebugStepToLine](#debugsteptoline-debug-debugger)
    - [DebugStop](#debugstop-debug-debugger)
    - [DebugTakeOverListener](#debugtakeoverlistener-debug-debugger)
    - [DebugTerminate](#debugterminate-debug-debugger)
    - [DebugWait](#debugwait-debug-debugger)
    - [MemorySnapshotDelta](#memorysnapshotdelta-debug-debugger)
    - [MemorySnapshotGet](#memorysnapshotget-debug-debugger)
    - [MemorySnapshotList](#memorysnapshotlist-debug-debugger)
- [Session Group](#session-group)
  - [Leftover Session](#session-leftover-session)
    - [ListLeftoverSessions](#listleftoversessions-session-leftover-session)
    - [LogoffLeftoverSession](#logoffleftoversession-session-leftover-session)
- [Streamable HTTP Binaries](#streamable-http-binaries)
  - [SessionOpen](#sessionopen-streamable-http)
  - [SessionClose](#sessionclose-streamable-http)

---

<a id="read-only-group"></a>
## Read-Only Group

<a id="read-only-abapgit"></a>
### Read-Only / Abapgit

<a id="checkabapgitexternalrepo-read-only-abapgit"></a>
#### CheckAbapGitExternalRepo (Read-Only / Abapgit)
**Description:** [read-only] Checks an external git repository for abapGit before it is linked: its access and its branches.

**Source:** `src/handlers/abapgit/readonly/handleCheckAbapGitExternalRepo.ts`

**Parameters:**
- `detail` (string, optional, one of: `terse`, `medium`, `full`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `url` (string, required) - The remote repository URL over HTTPS, without a user, a password, a query or a fragment.

---

<a id="checkabapgitrepo-read-only-abapgit"></a>
#### CheckAbapGitRepo (Read-Only / Abapgit)
**Description:** [read-only] Checks that the system reaches an abapGit repository's remote and is let in.

**Source:** `src/handlers/abapgit/readonly/handleCheckAbapGitRepo.ts`

**Parameters:**
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="getabapgiterrorlog-read-only-abapgit"></a>
#### GetAbapGitErrorLog (Read-Only / Abapgit)
**Description:** [read-only] Reads the error log of the last abapGit pull or push of a repository, object by object.

**Source:** `src/handlers/abapgit/readonly/handleGetAbapGitErrorLog.ts`

**Parameters:**
- `app_log_key` (string, required) - The run log key ListAbapGitRepos answers for the repository's last run.
- `detail` (string, optional, one of: `terse`, `medium`, `full`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="getabapgitfile-read-only-abapgit"></a>
#### GetAbapGitFile (Read-Only / Abapgit)
**Description:** [read-only] Reads one file of an abapGit repository, as the system holds it or as the remote branch holds it.

**Source:** `src/handlers/abapgit/readonly/handleGetAbapGitFile.ts`

**Parameters:**
- `filename` (string, required) - The file name, as GetAbapGitStaging lists it (for example zcl_demo.clas.abap).
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.
- `version` (string, required, one of: `local`, `remote`) - Which version of the file: local (the system's) or remote (the remote branch's).

---

<a id="getabapgitmodifiedobjects-read-only-abapgit"></a>
#### GetAbapGitModifiedObjects (Read-Only / Abapgit)
**Description:** [read-only] Reads the objects a pull of an abapGit repository would modify in the system, before it runs.

**Source:** `src/handlers/abapgit/readonly/handleGetAbapGitModifiedObjects.ts`

**Parameters:**
- `detail` (string, optional, one of: `terse`, `medium`, `full`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="getabapgitstaging-read-only-abapgit"></a>
#### GetAbapGitStaging (Read-Only / Abapgit)
**Description:** [read-only] Reads the abapGit staging of a linked repository: what changed, to choose what a push commits.

**Source:** `src/handlers/abapgit/readonly/handleGetAbapGitStaging.ts`

**Parameters:**
- `detail` (string, optional, one of: `terse`, `medium`, `full`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="listabapgitrepos-read-only-abapgit"></a>
#### ListAbapGitRepos (Read-Only / Abapgit)
**Description:** [read-only] Lists the abapGit repositories linked in the system, or the one with a key or of one package (DEVC).

**Source:** `src/handlers/abapgit/readonly/handleListAbapGitRepos.ts`

**Parameters:**
- `detail` (string, optional, one of: `terse`, `medium`, `full`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `package_name` (string, optional) - Only the repository linked to this package.
- `repository_key` (string, optional) - Only the repository with this key.

---

<a id="read-only-adobe-form"></a>
### Read-Only / Adobe Form

<a id="getadobeform-read-only-adobe-form"></a>
#### GetAdobeForm (Read-Only / Adobe Form)
**Description:** [read-only] Reads an Adobe form (SFPF/5F, on premise): its source, which names its data provider, its metadata, its layout (the XDP) or its data schema (the XSD).

**Source:** `src/handlers/adobe_form/readonly/handleGetAdobeForm.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `adobe_form_name` (string, required) - Adobe form name, up to 30 characters.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `layout`, `schema`) - The part to read: "source" (default) the form's JSON document, "metadata" the ADT object document, "layout" the XDP (null when the form has none), "schema" the XSD of its data provider.
- `version` (string, optional (default: active), one of: `active`, `inactive`) - "active" (default) activated, "inactive" saved, not activated. A form with no inactive version answers SAP's refusal to "inactive".

---

<a id="read-only-background-run"></a>
### Read-Only / Background Run

<a id="discardbackgroundrun-read-only-background-run"></a>
#### DiscardBackgroundRun (Read-Only / Background Run)
**Description:** [read-only] Discards a background run by its run handle: a running read is cancelled and its session logged off, an ended run's answer deleted.

**Source:** `src/handlers/background_run/readonly/handleDiscardBackgroundRun.ts`

**Parameters:**
- `run_handle` (string, required) - The run_handle a background run answered at its start.

---

<a id="getbackgroundrun-read-only-background-run"></a>
#### GetBackgroundRun (Read-Only / Background Run)
**Description:** [read-only] Reads one of this session's background runs by its run handle, with the answer of a run that has ended.

**Source:** `src/handlers/background_run/readonly/handleGetBackgroundRun.ts`

**Parameters:**
- `run_handle` (string, required) - The run_handle a background run answered at its start.

---

<a id="listbackgroundruns-read-only-background-run"></a>
#### ListBackgroundRuns (Read-Only / Background Run)
**Description:** [read-only] Lists this session's background runs, running, finished and cancelled.

**Source:** `src/handlers/background_run/readonly/handleListBackgroundRuns.ts`

**Parameters:**
- None

---

<a id="read-only-behavior-definition"></a>
### Read-Only / Behavior Definition

<a id="checkbehaviordefinition-read-only-behavior-definition"></a>
#### CheckBehaviorDefinition (Read-Only / Behavior Definition)
**Description:** [read-only] Checks the syntax of a RAP behavior definition (BDEF).

**Source:** `src/handlers/behavior_definition/high/handleCheckBehaviorDefinition.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `name` (string, required) - BehaviorDefinition name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check — it goes into the checkrun body as chkrun:version, as ADT sends it. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="getbehaviordefinition-read-only-behavior-definition"></a>
#### GetBehaviorDefinition (Read-Only / Behavior Definition)
**Description:** [read-only] Reads the current source code of a RAP behavior definition (BDEF), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/behavior_definition/high/handleGetBehaviorDefinition.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_definition_name` (string, required) - BehaviorDefinition name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-behavior-implementation"></a>
### Read-Only / Behavior Implementation

<a id="getbehaviorimplementation-read-only-behavior-implementation"></a>
#### GetBehaviorImplementation (Read-Only / Behavior Implementation)
**Description:** [read-only] Reads the current source code of a RAP behavior implementation class (CLAS), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/behavior_implementation/high/handleGetBehaviorImplementation.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_implementation_name` (string, required) - BehaviorImplementation name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-class"></a>
### Read-Only / Class

<a id="checkclass-read-only-class"></a>
#### CheckClass (Read-Only / Class)
**Description:** [read-only] Checks the syntax of an ABAP class (CLAS) as stored or as the source given.

**Source:** `src/handlers/class/high/handleCheckClass.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class name.
- `source_code` (string, optional) - Optional: source code to validate. If provided, validates hypothetical code without creating object. Must include complete CLASS DEFINITION and IMPLEMENTATION sections.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' (last activated) or 'inactive' (current unsaved). Default: active.

---

<a id="getclass-read-only-class"></a>
#### GetClass (Read-Only / Class)
**Description:** [read-only] Reads the current source code of an ABAP class (CLAS), or its metadata. The local definitions, local types and implementations, local macros and local test classes of the class have read tools of their own. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetClass.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Structured answer:** `data.object`, `class_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.

**Parameters:**
- `class_name` (string, required) - Class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaldefinitions-read-only-class"></a>
#### GetLocalDefinitions (Read-Only / Class)
**Description:** [read-only] Reads the local definitions of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalDefinitions.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocalmacros-read-only-class"></a>
#### GetLocalMacros (Read-Only / Class)
**Description:** [read-only] Reads the local macros of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalMacros.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaltestclass-read-only-class"></a>
#### GetLocalTestClass (Read-Only / Class)
**Description:** [read-only] Reads the local test classes of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalTestClass.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaltypes-read-only-class"></a>
#### GetLocalTypes (Read-Only / Class)
**Description:** [read-only] Reads the local types and implementations of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalTypes.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-common"></a>
### Read-Only / Common

<a id="getbehaviordefinitionversiondiff-read-only-common"></a>
#### GetBehaviorDefinitionVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same RAP behavior definition (BDEF) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the RAP behavior definition's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the RAP behavior definition's version history.

---

<a id="getbehaviordefinitionversions-read-only-common"></a>
#### GetBehaviorDefinitionVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of a RAP behavior definition (BDEF).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `behavior_definition_name` (string, required) - RAP behavior definition name.

---

<a id="getbehaviordefinitionversionsource-read-only-common"></a>
#### GetBehaviorDefinitionVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of a RAP behavior definition (BDEF) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the RAP behavior definition's version history.

---

<a id="getclassversiondiff-read-only-common"></a>
#### GetClassVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP class (CLAS) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP class's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP class's version history.

---

<a id="getclassversions-read-only-common"></a>
#### GetClassVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP class (CLAS).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `class_name` (string, required) - ABAP class name.

---

<a id="getclassversionsource-read-only-common"></a>
#### GetClassVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP class (CLAS) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP class's version history.

---

<a id="getddlversiondiff-read-only-common"></a>
#### GetDdlVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same CDS view (DDLS) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the CDS view's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the CDS view's version history.

---

<a id="getddlversions-read-only-common"></a>
#### GetDdlVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of a CDS view (DDLS).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `ddl_name` (string, required) - CDS view name.

---

<a id="getddlversionsource-read-only-common"></a>
#### GetDdlVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of a CDS view (DDLS) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the CDS view's version history.

---

<a id="getfunctionmoduleversiondiff-read-only-common"></a>
#### GetFunctionModuleVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP function module (FUGR) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP function module's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP function module's version history.

---

<a id="getfunctionmoduleversions-read-only-common"></a>
#### GetFunctionModuleVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP function module (FUGR).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `function_group_name` (string, optional) - Owning function group name. Optional: without it, the group the repository search names is read.
- `function_module_name` (string, required) - ABAP function module name.

---

<a id="getfunctionmoduleversionsource-read-only-common"></a>
#### GetFunctionModuleVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP function module (FUGR) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP function module's version history.

---

<a id="getinterfaceversiondiff-read-only-common"></a>
#### GetInterfaceVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP interface (INTF) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP interface's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP interface's version history.

---

<a id="getinterfaceversions-read-only-common"></a>
#### GetInterfaceVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP interface (INTF).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `interface_name` (string, required) - ABAP interface name.

---

<a id="getinterfaceversionsource-read-only-common"></a>
#### GetInterfaceVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP interface (INTF) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP interface's version history.

---

<a id="getmetadataextensionversiondiff-read-only-common"></a>
#### GetMetadataExtensionVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same CDS metadata extension (DDLX) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the CDS metadata extension's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the CDS metadata extension's version history.

---

<a id="getmetadataextensionversions-read-only-common"></a>
#### GetMetadataExtensionVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of a CDS metadata extension (DDLX).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `metadata_extension_name` (string, required) - CDS metadata extension name.

---

<a id="getmetadataextensionversionsource-read-only-common"></a>
#### GetMetadataExtensionVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of a CDS metadata extension (DDLX) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the CDS metadata extension's version history.

---

<a id="getobjectdraft-read-only-common"></a>
#### GetObjectDraft (Read-Only / Common)
**Description:** [read-only] Reads whether an ABAP class (CLAS), interface (INTF), program (PROG), CDS view (DDLS), table (TABL) or other development object holds an unactivated change, and whose. When a FUNCTION_MODULE, if read, is named with function_group_name, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/common/readonly/handleGetObjectDraft.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - The function group of a FUNCTION_MODULE. Optional: without it, the group the repository search names is read.
- `object_name` (string, required) - Object name.
- `object_type` (string, required, one of: `PROGRAM`, `INCLUDE`, `INTERFACE`, `CLASS`, `BEHAVIOR_IMPLEMENTATION`, `FUNCTION_MODULE`, `FUNCTION_GROUP`, `DDL`, `BEHAVIOR_DEFINITION`, `METADATA_EXTENSION`, `SERVICE_DEFINITION`, `TABLE`, `STRUCTURE`, `DOMAIN`, `DATA_ELEMENT`, `TABLE_TYPE`) - Object type.

**On ABAP Cloud (`cloud`):** [read-only] Reads whether an ABAP class (CLAS), interface (INTF), function module (FUGR), CDS view (DDLS), table (TABL) or other development object holds an unactivated change, and whose. When a FUNCTION_MODULE, if read, is named with function_group_name, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Parameters (`cloud`):**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - The function group of a FUNCTION_MODULE. Optional: without it, the group the repository search names is read.
- `object_name` (string, required) - Object name.
- `object_type` (string, required, one of: `INTERFACE`, `CLASS`, `BEHAVIOR_IMPLEMENTATION`, `FUNCTION_MODULE`, `FUNCTION_GROUP`, `DDL`, `BEHAVIOR_DEFINITION`, `METADATA_EXTENSION`, `SERVICE_DEFINITION`, `TABLE`, `STRUCTURE`, `DOMAIN`, `DATA_ELEMENT`, `TABLE_TYPE`) - Object type.

---

<a id="getobjectversiondiff-read-only-common"></a>
#### GetObjectVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of a class (CLAS), program (PROG), CDS view (DDLS) or other source object from its version history and compares them. When object_type is any value but domain, data_element, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/common/readonly/handleGetObjectVersionDiff.ts`

**Parameters:**
- `content_uri_from` (string, required) - Content address of the OLD/base version from the object's version history on the connected system.
- `content_uri_to` (string, required) - Content address of the NEW/compare version from the object's version history on the connected system.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`, `include`, `function_group`, `service_binding`, `check_variant`, `domain`, `data_element`) - Object type (the same value the version history was read with). A domain or a data element: SAP refuses its versions' content, and the answer says where to read more.

**On ABAP Cloud (`cloud`):** [read-only] Reads two versions of a class (CLAS), program (PROG), CDS view (DDLS) or other source object from its version history and compares them. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Parameters (`cloud`):**
- `content_uri_from` (string, required) - Content address of the OLD/base version from the object's version history on the connected system.
- `content_uri_to` (string, required) - Content address of the NEW/compare version from the object's version history on the connected system.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`) - Object type (the same value the version history was read with).

---

<a id="getobjectversions-read-only-common"></a>
#### GetObjectVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP class (CLAS), program (PROG), function module (FUGR), table (TABL), CDS view (DDLS), enhancement or other versioned object. When object_type is any value but function_module, enhancement; or object_type is one of function_module, enhancement, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/common/readonly/handleGetObjectVersions.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - Owning function group name. Required when object_type is function_module.
- `object_name` (string, required) - Object name.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`, `include`, `function_group`, `service_binding`, `check_variant`, `table_type`, `domain`, `data_element`) - Object type. An enhancement is read as a source code plugin; for a class enhancement the version lists of its two includes are answered, each version's source read as an include.

**On ABAP Cloud (`cloud`):** [read-only] Reads the version history of an ABAP class (CLAS), program (PROG), function module (FUGR), table (TABL), CDS view (DDLS), enhancement or other versioned object. When object_type is any value but function_module, enhancement; or object_type is one of function_module, enhancement, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Parameters (`cloud`):**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - Owning function group name. Required when object_type is function_module.
- `object_name` (string, required) - Object name.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`, `table_type`) - Object type. An enhancement is read as a source code plugin.

---

<a id="getobjectversionsource-read-only-common"></a>
#### GetObjectVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP class (CLAS), program (PROG), function module (FUGR), CDS view (DDLS), enhancement or other versioned object from its version history. When object_type is any value but domain, data_element, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/common/readonly/handleGetObjectVersionSource.ts`

**Parameters:**
- `content_uri` (string, required) - Content address from the object's version history on the connected system.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`, `include`, `function_group`, `service_binding`, `check_variant`, `domain`, `data_element`) - Object type (the same value the version history was read with). A domain or a data element: SAP refuses its versions' content, and the answer says where to read more.

**On ABAP Cloud (`cloud`):** [read-only] Reads an older version of the source code of an ABAP class (CLAS), program (PROG), function module (FUGR), CDS view (DDLS), enhancement or other versioned object from its version history. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Parameters (`cloud`):**
- `content_uri` (string, required) - Content address from the object's version history on the connected system.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_type` (string, required, one of: `class`, `program`, `interface`, `function_module`, `table`, `structure`, `ddl`, `behavior_definition`, `metadata_extension`, `type_group`, `transformation`, `access_control`, `service_definition`, `enhancement`) - Object type (the same value the version history was read with).

---

<a id="getprogramversiondiff-read-only-common"></a>
#### GetProgramVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP program (PROG) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP program's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP program's version history.

---

<a id="getprogramversions-read-only-common"></a>
#### GetProgramVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP program (PROG), on ABAP Cloud one of SAP's standard programs.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `program_name` (string, required) - ABAP program name.

---

<a id="getprogramversionsource-read-only-common"></a>
#### GetProgramVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP program (PROG), on ABAP Cloud one of SAP's standard programs from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP program's version history.

---

<a id="getstructureversiondiff-read-only-common"></a>
#### GetStructureVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP structure (TABL) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP structure's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP structure's version history.

---

<a id="getstructureversions-read-only-common"></a>
#### GetStructureVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP structure (TABL).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `structure_name` (string, required) - ABAP structure name.

---

<a id="getstructureversionsource-read-only-common"></a>
#### GetStructureVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP structure (TABL) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP structure's version history.

---

<a id="gettabletypeversions-read-only-common"></a>
#### GetTableTypeVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP table type (TTYP).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `table_type_name` (string, required) - ABAP table type name.

---

<a id="gettableversiondiff-read-only-common"></a>
#### GetTableVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP table (TABL) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP table's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP table's version history.

---

<a id="gettableversions-read-only-common"></a>
#### GetTableVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP table (TABL).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `table_name` (string, required) - ABAP table name.

---

<a id="gettableversionsource-read-only-common"></a>
#### GetTableVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP table (TABL) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP table's version history.

---

<a id="gettypegroupversiondiff-read-only-common"></a>
#### GetTypeGroupVersionDiff (Read-Only / Common)
**Description:** [read-only] Reads two versions of the same ABAP type group from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP type group's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP type group's version history.

---

<a id="gettypegroupversions-read-only-common"></a>
#### GetTypeGroupVersions (Read-Only / Common)
**Description:** [read-only] Reads the version history of an ABAP type group.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `type_group_name` (string, required) - ABAP type group name.

---

<a id="gettypegroupversionsource-read-only-common"></a>
#### GetTypeGroupVersionSource (Read-Only / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP type group from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP type group's version history.

---

<a id="read-only-data-element"></a>
### Read-Only / Data Element

<a id="checkdataelement-read-only-data-element"></a>
#### CheckDataElement (Read-Only / Data Element)
**Description:** [read-only] Checks the syntax of an ABAP data element (DTEL).

**Source:** `src/handlers/data_element/high/handleCheckDataElement.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="getdataelement-read-only-data-element"></a>
#### GetDataElement (Read-Only / Data Element)
**Description:** [read-only] Reads an ABAP data element (DTEL) at the version asked, with its domain (DOMA) or built-in type, its labels, search help, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/data_element/high/handleGetDataElement.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-ddl"></a>
### Read-Only / Ddl

<a id="checkddl-read-only-ddl"></a>
#### CheckDdl (Read-Only / Ddl)
**Description:** [read-only] Checks the syntax of a CDS view (DDLS) as stored or as the source given.

**Source:** `src/handlers/ddl/high/handleCheckDdl.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - CDS view name to check, passed as ddl_name.
- `ddl_source` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Without `version` the active version is checked.

---

<a id="getddl-read-only-ddl"></a>
#### GetDdl (Read-Only / Ddl)
**Description:** [read-only] Reads the current source code of a CDS view (DDLS) or classic DDL view, or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/ddl/high/handleGetDdl.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - DDL source name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-ddlx"></a>
### Read-Only / Ddlx

<a id="checkmetadataextension-read-only-ddlx"></a>
#### CheckMetadataExtension (Read-Only / Ddlx)
**Description:** [read-only] Checks the syntax of a CDS metadata extension (DDLX).

**Source:** `src/handlers/ddlx/high/handleCheckMetadataExtension.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `name` (string, required) - Metadata extension name.
- `version` (string, optional (default: active), one of: `active`, `inactive`) - Which version to check: 'active' (default) or 'inactive', the unsaved one right after a write. This endpoint does not fall back to whichever exists.

---

<a id="read-only-debugger"></a>
### Read-Only / Debugger

<a id="memorysnapshotdelta-read-only-debugger"></a>
#### MemorySnapshotDelta (Read-Only / Debugger)
**Description:** [read-only] Compares two memory snapshots in a view: memory by kind, largest objects, an object's children or its referrers.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotDelta.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `from_id` (string, required) - Snapshot id to compare from.
- `key` (string, optional) - Object key, for children and references.
- `max_objects` (integer, required) - Most objects in a ranking, children or references answer, required; SAP requires a count for these views.
- `to_id` (string, required) - Snapshot id to compare to.
- `view` (string, optional (default: overview), one of: `overview`, `ranking`, `children`, `references`) - overview: memory by kind; ranking: the largest objects; children: what an object holds; references: what holds an object.

---

<a id="memorysnapshotget-read-only-debugger"></a>
#### MemorySnapshotGet (Read-Only / Debugger)
**Description:** [read-only] Reads one memory snapshot in a view: its header, memory by kind, largest objects, an object's children or its referrers.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotGet.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `key` (string, optional) - Object key, for children and references.
- `max_objects` (integer, required) - Most objects in a ranking, children or references answer, required; SAP requires a count for these views.
- `snapshot_id` (string, required) - Snapshot id.
- `view` (string, optional (default: overview), one of: `header`, `overview`, `ranking`, `children`, `references`) - header: the snapshot; overview: memory by kind; ranking: the largest objects; children: what an object holds; references: what holds an object.

---

<a id="memorysnapshotlist-read-only-debugger"></a>
#### MemorySnapshotList (Read-Only / Debugger)
**Description:** [read-only] Lists the memory snapshots the system holds, of one user when asked.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotList.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `user` (string, optional) - Only the snapshots of this SAP user.

---

<a id="read-only-domain"></a>
### Read-Only / Domain

<a id="checkdomain-read-only-domain"></a>
#### CheckDomain (Read-Only / Domain)
**Description:** [read-only] Checks the syntax of an ABAP domain (DOMA).

**Source:** `src/handlers/domain/high/handleCheckDomain.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `domain_name` (string, required) - Domain name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="getdomain-read-only-domain"></a>
#### GetDomain (Read-Only / Domain)
**Description:** [read-only] Reads an ABAP domain (DOMA) at the version asked, with its data type, length, output format, value table, fixed values, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/domain/high/handleGetDomain.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `domain_name` (string, required) - Domain name.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-enhancement"></a>
### Read-Only / Enhancement

<a id="getenhancementimpl-read-only-enhancement"></a>
#### GetEnhancementImpl (Read-Only / Enhancement)
**Description:** [read-only] Reads the active source code of an ABAP source code plug-in, or the metadata of it or of a BAdI implementation, by the enhancement implementation (ENHO) name. The metadata names the objects the implementation uses or enhances, each with its usage, and each implementation of a BAdI with its BAdI definition, its implementing class and whether it is active.

**Source:** `src/handlers/enhancement/readonly/handleGetEnhancementImpl.ts`

**Prompt:** the `get` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `enhancement_name` (string, required) - [read-only] Name of the enhancement implementation
- `enhancement_spot` (string, optional) - Collection of the implementation: "enhoxhh" for a source code plug-in, "enhoxhb" for a BAdI implementation. When absent, the type is found by the name.
- `part` (string, optional, one of: `source`, `metadata`) - The document to read: "source" the code of a source code plug-in, "metadata" the metadata of either. Absent: the code of a plug-in, the metadata of a BAdI implementation.

---

<a id="getenhancements-read-only-enhancement"></a>
#### GetEnhancements (Read-Only / Enhancement)
**Description:** [read-only] Reads the enhancement implementations (ENHO) of ABAP programs (PROG), includes (PROG), function groups (FUGR) or classes (CLAS) at their active version, and of their includes when asked. A source code plug-in comes with its enhancement option, its mode and its position. A program or function group lists those of its main source; an include and a function module have their own. The include of a module is named L, the name of the group, U and the number of the module. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/enhancement/readonly/handleGetEnhancements.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `detailed` (boolean, optional) - [read-only] true: every field of each enhancement, as read; false (default): each enhancement by name, type, source and the anchor of its plug-in (option, mode, position). Either way every object read is answered, one without enhancements with total_enhancements 0
- `envelope_handle` (string, optional) - Open read envelope handle.
- `include_nested` (boolean, optional) - [read-only] true: also the enhancements of every include of a program or function group, the includes of its function modules left out: read each of those by name, as an include
- `max_includes` (integer, optional) - [read-only] With include_nested true, the number of includes to read. Use 0 to read none. Omit to read every include found.
- `object_name` (string, optional) - Name of the ABAP object (with object_type; or give objects)
- `object_type` (string, optional) - [read-only] Type of the ABAP object. A class enhancement (ENHO/XH) is not listed: it is among the users of the class.
- `objects` (array, optional) - [read-only] Several objects, read together (give this or object_name and object_type)
- `program` (string, optional) - [read-only] An include's main program, when its metadata names none

---

<a id="getenhancementspot-read-only-enhancement"></a>
#### GetEnhancementSpot (Read-Only / Enhancement)
**Description:** [read-only] Reads an enhancement spot (ENHS) at its active version.

**Source:** `src/handlers/enhancement/readonly/handleGetEnhancementSpot.ts`

**Prompt:** the `get` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `enhancement_spot` (string, required) - Name of the enhancement spot. The classes that implement its BAdI are among the users of the interface of the BAdI.

---

<a id="read-only-function"></a>
### Read-Only / Function

<a id="checkfunctiongroup-read-only-function"></a>
#### CheckFunctionGroup (Read-Only / Function)
**Description:** [read-only] Checks the syntax of an ABAP function group (FUGR).

**Source:** `src/handlers/function/high/handleCheckFunctionGroup.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `function_group_name` (string, required) - Function group name.
- `version` (string, optional, one of: `active`, `inactive`) - Omitted or "inactive": each part as you have it, a part without an inactive version checked as active. "active": the active main program, your other inactive parts checked too.

---

<a id="checkfunctionmodule-read-only-function"></a>
#### CheckFunctionModule (Read-Only / Function)
**Description:** [read-only] Checks the syntax of an ABAP function module (FUGR) of a function group (FUGR).

**Source:** `src/handlers/function/high/handleCheckFunctionModule.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `function_group_name` (string, required) - Function group name containing the function module.
- `function_module_name` (string, required) - Function module name.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Default: active.

---

<a id="read-only-function-group"></a>
### Read-Only / Function Group

<a id="getfunctiongroup-read-only-function-group"></a>
#### GetFunctionGroup (Read-Only / Function Group)
**Description:** [read-only] Reads the source of an ABAP function group (FUGR) — its main program (PROG), the function pool that includes the group's TOP and function-module includes (PROG) — or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/function_group/high/handleGetFunctionGroup.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, required) - FunctionGroup name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-function-include"></a>
### Read-Only / Function Include

<a id="getfunctioninclude-read-only-function-include"></a>
#### GetFunctionInclude (Read-Only / Function Include)
**Description:** [read-only] Reads the current source code of an include (FUGR) of an ABAP function group (FUGR), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/function_include/readonly/handleGetFunctionInclude.ts`

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, required) - Function group containing the include.
- `include_name` (string, required) - Include name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="listfunctiongroupincludes-read-only-function-include"></a>
#### ListFunctionGroupIncludes (Read-Only / Function Include)
**Description:** [read-only] Lists the includes (FUGR) of an ABAP function group (FUGR), its TOP include among them, at its active version.

**Source:** `src/handlers/function_include/readonly/handleListFunctionGroupIncludes.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name.

---

<a id="listfunctionmodules-read-only-function-include"></a>
#### ListFunctionModules (Read-Only / Function Include)
**Description:** [read-only] Lists the function modules (FUGR) of an ABAP function group (FUGR), at its active version.

**Source:** `src/handlers/function_include/readonly/handleListFunctionModules.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name.

---

<a id="read-only-function-module"></a>
### Read-Only / Function Module

<a id="getfunctionmodule-read-only-function-module"></a>
#### GetFunctionModule (Read-Only / Function Module)
**Description:** [read-only] Reads the current source code of an ABAP function module (FUGR), BAPI and RFC-enabled ones too, with its parameter signature, or its metadata. When part is metadata and function_group_name is given, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/function_module/high/handleGetFunctionModule.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - Function group containing the function module. Optional: without it, the group the repository search names is read.
- `function_module_name` (string, required) - Function module name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-include"></a>
### Read-Only / Include

<a id="getinclude-read-only-include"></a>
#### GetInclude (Read-Only / Include)
**Description:** [read-only] Reads the current source code of an ABAP include (PROG), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/include/readonly/handleGetInclude.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `include_name` (string, required) - Include name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional, one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getmainprograms-read-only-include"></a>
#### GetMainPrograms (Read-Only / Include)
**Description:** [read-only] Reads the main programs (PROG) of an ABAP include (PROG): each program that includes it, or the function group (FUGR) it belongs to. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/include/readonly/handleGetMainPrograms.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `include_name` (string, required) - Include name.

---

<a id="read-only-interface"></a>
### Read-Only / Interface

<a id="checkinterface-read-only-interface"></a>
#### CheckInterface (Read-Only / Interface)
**Description:** [read-only] Checks the syntax of an ABAP interface (INTF).

**Source:** `src/handlers/interface/high/handleCheckInterface.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `interface_name` (string, required) - Interface name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check — it goes into the checkrun body as chkrun:version, as ADT sends it. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="getinterface-read-only-interface"></a>
#### GetInterface (Read-Only / Interface)
**Description:** [read-only] Reads the current source code of an ABAP interface (INTF), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/interface/high/handleGetInterface.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `interface_name` (string, required) - Interface name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-message-class"></a>
### Read-Only / Message Class

<a id="getmessageclass-read-only-message-class"></a>
#### GetMessageClass (Read-Only / Message Class)
**Description:** [read-only] Reads an ABAP message class (MSAG): its messages with their numbers and texts, and its master language. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/message_class/high/handleGetMessageClass.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `message_class_name` (string, required) - Message class name.

---

<a id="getmessageclassmessage-read-only-message-class"></a>
#### GetMessageClassMessage (Read-Only / Message Class)
**Description:** [read-only] Reads one message of an ABAP message class (MSAG) at its active version, with its number, text, self-explanatory and long-text flags, last changer and change time. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/message_class/high/handleGetMessageClassMessage.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `message_class_name` (string, required) - Parent message class name.
- `msgno` (string, required) - Message number (e.g., "001").

---

<a id="read-only-metadata-extension"></a>
### Read-Only / Metadata Extension

<a id="getmetadataextension-read-only-metadata-extension"></a>
#### GetMetadataExtension (Read-Only / Metadata Extension)
**Description:** [read-only] Reads the current source code of a CDS metadata extension (DDLX), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/metadata_extension/high/handleGetMetadataExtension.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `metadata_extension_name` (string, required) - MetadataExtension name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-package"></a>
### Read-Only / Package

<a id="checkpackage-read-only-package"></a>
#### CheckPackage (Read-Only / Package)
**Description:** [read-only] Checks the syntax of an ABAP package (DEVC).

**Source:** `src/handlers/package/high/handleCheckPackage.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `package_name` (string, required) - Package name.
- `super_package` (string, optional) - Optional, and not read by the check endpoint — see CheckPackageLow. Requiring it refused the call before any request was made, for a package with no parent.

---

<a id="getpackage-read-only-package"></a>
#### GetPackage (Read-Only / Package)
**Description:** [read-only] Reads an ABAP package (DEVC) at the version asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/package/high/handleGetPackage.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `package_name` (string, required) - Package name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getpackagecontents-read-only-package"></a>
#### GetPackageContents (Read-Only / Package)
**Description:** [read-only] Reads the objects of one or more ABAP packages (DEVC), with the objects of their subpackages when asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/package/readonly/handleGetPackageContents.ts`

**Structured answer:** `data.packages` preserves requested package order; each listing carries actual containing packages, parent identities, descriptions when requested and unloaded nodes marked as containers. Walks do not invent objects for traversal-only packages.

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_descriptions` (boolean, optional) - Include each object's description in the response. The walk's levels are then read as single requests, several at a time, rather than in ADT batch envelopes (default: false)
- `include_subpackages` (boolean, optional) - Include contents of subpackages recursively (default: false)
- `max_depth` (number, optional) - Maximum depth for recursive package traversal; absent, every level
- `package_name` (string, optional) - Name of the ABAP package (give this or package_names)
- `package_names` (array, optional) - Names of several ABAP packages, read together (give this or package_name)

---

<a id="read-only-program"></a>
### Read-Only / Program

<a id="checkprogram-read-only-program"></a>
#### CheckProgram (Read-Only / Program)
**Description:** [read-only] Checks the syntax of an ABAP program (PROG) or report.

**Source:** `src/handlers/program/high/handleCheckProgram.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `program_name` (string, required) - Program name.
- `version` (string, optional, one of: `active`, `inactive`) - Omitted or "inactive": each part as you have it, a part without an inactive version checked as active. "active": the active main program, your other inactive parts checked too.

---

<a id="getprogram-read-only-program"></a>
#### GetProgram (Read-Only / Program)
**Description:** [read-only] Reads the current source code of an ABAP program (PROG) or report, on ABAP Cloud one of SAP's standard programs, or its metadata. Each include of the program is an object of its own, with a read tool of its own. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/program/high/handleGetProgram.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `program_name` (string, required) - Program name.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-read-envelope"></a>
### Read-Only / Read Envelope

<a id="createreadenvelope-read-only-read-envelope"></a>
#### CreateReadEnvelope (Read-Only / Read Envelope)
**Description:** [read-only] Creates a collection of read calls under a handle that each of those calls names, sent to SAP together when the collection is executed.

**Source:** `src/handlers/read_envelope/readonly/readEnvelopeTools.ts`

**Parameters:**
- None

---

<a id="discardreadenvelope-read-only-read-envelope"></a>
#### DiscardReadEnvelope (Read-Only / Read Envelope)
**Description:** [read-only] Discards a collection of recorded read calls and ends its handle, giving how many calls it held.

**Source:** `src/handlers/read_envelope/readonly/readEnvelopeTools.ts`

**Parameters:**
- `envelope_handle` (string, required) - The handle of the collection, as its creation gave it.

---

<a id="executereadenvelope-read-only-read-envelope"></a>
#### ExecuteReadEnvelope (Read-Only / Read Envelope)
**Description:** [read-only] Executes a collection of recorded read calls, sending them to SAP together and giving each call's result under its number, in recording order.

**Source:** `src/handlers/read_envelope/readonly/readEnvelopeTools.ts`

**Parameters:**
- `envelope_handle` (string, required) - The handle of the collection, as its creation gave it.

---

<a id="listreadenvelopes-read-only-read-envelope"></a>
#### ListReadEnvelopes (Read-Only / Read Envelope)
**Description:** [read-only] Lists this session's open collections of read calls, each with its handle and how many calls it has recorded.

**Source:** `src/handlers/read_envelope/readonly/readEnvelopeTools.ts`

**Parameters:**
- None

---

<a id="read-only-script-run"></a>
### Read-Only / Script Run

<a id="getscriptrun-read-only-script-run"></a>
#### GetScriptRun (Read-Only / Script Run)
**Description:** [read-only] Reads one of this session's script runs by its handle, with its state and result, or lists this session's script runs. A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.

**Source:** `src/handlers/script_run/handleGetScriptRun.ts`

**Parameters:**
- `handle` (string, optional) - The handle a script run was started with; without it, this session's script runs are listed.

---

<a id="stopscript-read-only-script-run"></a>
#### StopScript (Read-Only / Script Run)
**Description:** [read-only] Stops one of this session's script runs by its handle, or discards a script run that has ended.

**Source:** `src/handlers/script_run/handleStopScript.ts`

**Parameters:**
- `handle` (string, required) - The handle a script run was started with.

---

<a id="read-only-search"></a>
### Read-Only / Search

<a id="getobjectsbytype-read-only-search"></a>
#### GetObjectsByType (Read-Only / Search)
**Description:** [read-only] Reads the objects of one type, such as classes (CLAS), tables (TABL), programs (PROG) or interfaces (INTF), in an ABAP package (DEVC) or other composite object. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/search/readonly/handleGetObjectsByType.ts`

**Structured answer:** It answers its terse list alone, so its structured answer is that text (`detail: "terse"`, `data.text`); both formats answer the same.

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `format` (string, optional) - [read-only] Output format: 'parsed' (default). 'raw' is accepted for backward compatibility and answers the same TSV.
- `node_id` (string, required) - [read-only] Numeric node ID from GetObjectStructure, not an object type.
- `parent_name` (string, required) - [read-only] Parent object name
- `parent_tech_name` (string, required) - [read-only] Parent technical name
- `parent_type` (string, required) - [read-only] Parent object type
- `with_short_descriptions` (boolean, optional) - [read-only] Include short descriptions (default true): a description column on each row

---

<a id="getobjectslist-read-only-search"></a>
#### GetObjectsList (Read-Only / Search)
**Description:** [read-only] Reads every object inside an ABAP program (PROG), function group (FUGR), class (CLAS), package (DEVC) or other composite object, down to its nested includes (PROG) and subcomponents. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/search/readonly/handleGetObjectsList.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` (array, optional) - [read-only] Several parents, read together (give this or parent_name)
- `parent_name` (string, optional) - [read-only] Parent object name (with parent_tech_name and parent_type; or give objects)
- `parent_tech_name` (string, optional) - [read-only] Parent technical name
- `parent_type` (string, optional) - [read-only] Parent object type (e.g. PROG/P, FUGR)
- `with_short_descriptions` (boolean, optional) - [read-only] With detail medium or full: read each object's description from its metadata (default: true)

---

<a id="searchobject-read-only-search"></a>
#### SearchObject (Read-Only / Search)
**Description:** [read-only] Finds ABAP repository objects by name or name pattern, of any type or of one: classes (CLAS), programs (PROG), tables (TABL), interfaces (INTF) and every other kind. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/search/readonly/handleSearchObject.ts`

**Structured answer:** `data.query`, `items`, `totals` and `errors` describe returned hits, including package hits. That is `full`; medium answers its text (the whole parsed document), terse its terse text, and raw retains the original document.

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `maxResults` (number, optional) - [read-only] Most results to read. Absent: SAP gives at most 200.
- `object_name` (string, required) - [read-only] Object name or mask (e.g. 'MARA*')
- `object_type` (string, optional) - [read-only] Optional: restrict the search to one type: a name of the system's object types list — a main type (e.g. CLAS, DEVC, TABL), an alias of one subtype (e.g. STRU for structures, DTAB for database tables, FUNC for function modules) or a group — or an ADT type code, which stands for the name that selects it (e.g. TABL/DS for STRU, FUGR/FF for FUNC, ENHO/XHH for ENHO), either case; or a name standing for a code, written in lower case (e.g. class, structure, table, function), read as its code: view is a CDS view (DDLS), dbview a dictionary view (VIEW). A value in upper case is a search name or a code first, so VIEW is the dictionary views; it is a name only when it is neither (CLASS is class). A logical database's program (SAPDB<ldb>) is filed as LDBA, not PROG: search it with LDBA or untyped.
- `object_types` (array, optional) - [read-only] Several types at once, each one object_type takes: one search per type, the objects found answered together. Give this or object_type.

---

<a id="read-only-service-binding"></a>
### Read-Only / Service Binding

<a id="getservicebinding-read-only-service-binding"></a>
#### GetServiceBinding (Read-Only / Service Binding)
**Description:** [read-only] Reads an OData service binding (SRVB) at its active version, with its binding definition, or its package (DEVC), person responsible and description, in the format asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_binding/high/handleGetServiceBinding.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...).
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Preferred response format. "json" requests JSON from endpoint, "xml" parses XML payload, "plain" returns raw text.
- `service_binding_name` (string, required) - Service binding name. Case-insensitive.

---

<a id="listservicebindingtypes-read-only-service-binding"></a>
#### ListServiceBindingTypes (Read-Only / Service Binding)
**Description:** [read-only] Lists the service binding (SRVB) types the system offers, such as OData V2 and OData V4, in the format asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_binding/high/handleListServiceBindingTypes.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Shape of the answer: the document as the server sent it, the same parsed, or a flat list of the type names.

---

<a id="validateservicebinding-read-only-service-binding"></a>
#### ValidateServiceBinding (Read-Only / Service Binding)
**Description:** [read-only] Validates a new OData service binding (SRVB) for a service definition (SRVD), in the package (DEVC) and version given, by SAP's transport check of its name and package.

**Source:** `src/handlers/service_binding/high/handleValidateServiceBinding.ts`

**Parameters:**
- `description` (string, optional) - Optional description used during validation.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` (string, required) - ABAP package of the binding, which the validation checks.
- `service_binding_name` (string, required) - Service binding name to validate.
- `service_binding_version` (string, optional) - Service binding version (for example: 1.0). Accepted for backward compatibility; the transport check this now runs does not read it.
- `service_definition_name` (string, required) - Service definition linked to binding. Accepted for backward compatibility; the transport check this now runs does not read it.

---

<a id="read-only-service-definition"></a>
### Read-Only / Service Definition

<a id="getservicedefinition-read-only-service-definition"></a>
#### GetServiceDefinition (Read-Only / Service Definition)
**Description:** [read-only] Reads the current source code of a service definition (SRVD), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_definition/high/handleGetServiceDefinition.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `service_definition_name` (string, required) - ServiceDefinition name.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-source"></a>
### Read-Only / Source

<a id="getclassdefinition-read-only-source"></a>
#### GetClassDefinition (Read-Only / Source)
**Description:** [read-only] Reads the definition of a class (CLAS): its sections and declarations.

**Source:** `src/handlers/source/readonly/handleGetClassDefinition.ts`

**Parameters:**
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="geteventbody-read-only-source"></a>
#### GetEventBody (Read-Only / Source)
**Description:** [read-only] Reads one event block of a program (PROG).

**Source:** `src/handlers/source/readonly/handleGetEventBody.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `event_name` (string, required) - Event name as the event list gives it.
- `include` (string, optional) - The include the event list names, for an event name found in several includes.
- `occurrence` (integer, optional) - Which block of a repeated event name in its include, from 1, as the event list gives it.
- `program_name` (string, required) - Program name.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getformbody-read-only-source"></a>
#### GetFormBody (Read-Only / Source)
**Description:** [read-only] Reads one form of a program (PROG).

**Source:** `src/handlers/source/readonly/handleGetFormBody.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `form_name` (string, required) - Form name.
- `program_name` (string, required) - Program name.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getfunctionmodulebody-read-only-source"></a>
#### GetFunctionModuleBody (Read-Only / Source)
**Description:** [read-only] Reads the source of one function module (FUGR).

**Source:** `src/handlers/source/readonly/handleGetFunctionModuleBody.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `function_group_name` (string, optional) - Its function group; without it, the group the repository search names.
- `function_module_name` (string, required) - Function module name.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getfunctionmodulesignature-read-only-source"></a>
#### GetFunctionModuleSignature (Read-Only / Source)
**Description:** [read-only] Reads the parameters of a function module (FUGR).

**Source:** `src/handlers/source/readonly/handleGetFunctionModuleSignature.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `function_group_name` (string, optional) - Its function group; without it, the group the repository search names.
- `function_module_name` (string, required) - Function module name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getmethodbody-read-only-source"></a>
#### GetMethodBody (Read-Only / Source)
**Description:** [read-only] Reads the implementation of one method of a class (CLAS).

**Source:** `src/handlers/source/readonly/handleGetMethodBody.ts`

**Parameters:**
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `local_class` (string, optional) - The local or test class the method belongs to, as the method list names it; omit for the class's own methods.
- `method_name` (string, required) - Method name, as the method list gives it.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getmethodsignature-read-only-source"></a>
#### GetMethodSignature (Read-Only / Source)
**Description:** [read-only] Reads the declaration of one method of a class (CLAS): its parameters and exceptions.

**Source:** `src/handlers/source/readonly/handleGetMethodSignature.ts`

**Parameters:**
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `local_class` (string, optional) - The local or test class the method belongs to, as the method list names it; omit for the class's own methods.
- `method_name` (string, required) - Method name, as the method list gives it.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getprogrammain-read-only-source"></a>
#### GetProgramMain (Read-Only / Source)
**Description:** [read-only] Reads the main source of a program (PROG) as stored, its INCLUDE statements unexpanded.

**Source:** `src/handlers/source/readonly/handleGetProgramMain.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last line to read, inside the unit, in the same numbering.
- `program_name` (string, required) - Program name.
- `start_line` (integer, optional) - First line to read, inside the unit, in the numbering of the answer's first_line and last_line (the include's).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getsourcepart-read-only-source"></a>
#### GetSourcePart (Read-Only / Source)
**Description:** [read-only] Reads selected ABAP source elements or ranges. An address is the element's type and name: a form PROG/PU (FUGR/PU in a function group), an event PROG/PE, a dialog module PROG/PM, a local class PROG/PL and its method PROG/PLM, a class method CLAS/OM, an interface method INTF/IO, a function module FUGR/FF; include, scope, side and occurrence single out one of several elements of one name, as the outline parts view shows them, or its ref does. An event handler that crosses an include is read through its includes, in reading order, when the call reads the active version of a whole element.

**Source:** `src/handlers/source/readonly/handleGetSourcePart.ts`

**Structured answer:** At `detail: full`: `data.object`, `version`, `parts` and `errors` retain the root and per-target results (at the default terse, the text: a head line per part, then its lines). Pass an outline's exact ref or address (one per target); each entry carries `target_index` (zero-based) and a `kind`. A `part` entry has address, `include`, inclusive one-based absolute bounds, `text`, `line_count` (the element's lines, not the include's), `source_hash` (SHA-256), `shares`, optional `etag` and optional `header`. An `expanded` entry has `address`, `header`, `complete` and `segments`. Relative `start_line`/`end_line` are separate from absolute bounds. Per-target errors preserve indices; failures do not produce synthetic parts. An `expanded` entry is a handler crossing `INCLUDE`, read on the active version with no line range; each segment is of kind `source` or `gap`.

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `full`) - "terse" (default) identifiers and summaries; "full" whole answer.
- `end_line` (integer, optional) - Inclusive last element-relative line.
- `function_group` (string, optional) - The function group of a FUGR/FF; without it, the group the repository search names.
- `object_name` (string, required)
- `object_type` (string, required, one of: `CLAS/OC`, `INTF/OI`, `PROG/P`, `PROG/I`, `FUGR/F`, `FUGR/FF`)
- `start_line` (integer, optional) - First element-relative line.
- `targets` (array, required) - At least one; ranges require one target.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="listclassmethods-read-only-source"></a>
#### ListClassMethods (Read-Only / Source)
**Description:** [read-only] Lists the methods of a class (CLAS) and of its local and test classes, and where each is declared and implemented.

**Source:** `src/handlers/source/readonly/handleListClassMethods.ts`

**Parameters:**
- `class_name` (string, required) - Class name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="listprogramevents-read-only-source"></a>
#### ListProgramEvents (Read-Only / Source)
**Description:** [read-only] Lists the event blocks of a program (PROG) and the includes (PROG) that hold them.

**Source:** `src/handlers/source/readonly/handleListProgramEvents.ts`

**Parameters:**
- `program_name` (string, required) - Program name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="listprogramforms-read-only-source"></a>
#### ListProgramForms (Read-Only / Source)
**Description:** [read-only] Lists the forms of a program (PROG) and the includes (PROG) that hold them.

**Source:** `src/handlers/source/readonly/handleListProgramForms.ts`

**Parameters:**
- `program_name` (string, required) - Program name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-structure"></a>
### Read-Only / Structure

<a id="checkstructure-read-only-structure"></a>
#### CheckStructure (Read-Only / Structure)
**Description:** [read-only] Checks the syntax of an ABAP structure (TABL) as stored or as the source given.

**Source:** `src/handlers/structure/high/handleCheckStructure.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_code` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `structure_name` (string, required) - Structure name.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Without `version` the active version is checked.

---

<a id="getddicfields-read-only-structure"></a>
#### GetDdicFields (Read-Only / Structure)
**Description:** [read-only] Reads every component of an ABAP database table (TABL), structure (TABL) or database view in one call, those of its includes (PROG) and append structures resolved. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/structure/readonly/handleGetDdicFields.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_name` (string, required) - Name of the database table, structure or database view.

---

<a id="getstructure-read-only-structure"></a>
#### GetStructure (Read-Only / Structure)
**Description:** [read-only] Reads an ABAP structure (TABL) at the version asked, with its source code, or its package (DEVC), person responsible and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/structure/high/handleGetStructure.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `structure_name` (string, required) - Structure name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getstructureslist-read-only-structure"></a>
#### GetStructuresList (Read-Only / Structure)
**Description:** [read-only] Reads the structures (TABL) embedded in one or more ABAP structures, through their includes and appends, down to the last, at the version asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/structure/readonly/handleGetStructuresList.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_extensions` (boolean, optional (default: true)) - [read-only] Also find extension (append) structures via where-used (objects that `extend type <this> with …`). Default true. Set false to skip the (slower) where-used lookups and return includes only.
- `structure_name` (string, optional) - Structure name (or give structure_names).
- `structure_names` (array, optional) - Several structure names, read together (give this or structure_name).
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-system"></a>
### Read-Only / System

<a id="describebylist-read-only-system"></a>
#### DescribeByList (Read-Only / System)
**Description:** [read-only] Describes several ABAP repository objects named in one call, each by its name and, when known, its type. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/system/readonly/handleDescribeByList.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` (array, required)

---

<a id="getabapkeyworddocumentation-read-only-system"></a>
#### GetAbapKeywordDocumentation (Read-Only / System)
**Description:** [read-only] Reads the ABAP keyword documentation of the system: its page for a word or phrase, or a topic a documentation link names, with the page's text and links. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/system/readonly/handleGetAbapKeywordDocumentation.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `language` (string, optional) - The documentation's language, as a link carries it or as asked; without it, the system's default answers.
- `query` (string, optional) - A word or phrase to search the documentation for. Give query or topic, not both.
- `topic` (string, optional) - A topic name, as a documentation link of an earlier answer carries it (its object). Give query or topic, not both.
- `topic_version` (string, optional) - The version that documentation link carries, sent as given; taken only with topic.

---

<a id="getadttypes-read-only-system"></a>
#### GetAdtTypes (Read-Only / System)
**Description:** [read-only] Reads the repository object types the ABAP system knows, by their type codes. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetAllTypes.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `max_item_count` (integer, optional) - Most object types to read. Absent: SAP gives at most 100; the largest count it accepts is 2147483647.
- `validate_type` (string, optional) - Type name to validate (optional)

---

<a id="getapplicationlog-read-only-system"></a>
#### GetApplicationLog (Read-Only / System)
**Description:** [read-only] Reads application logs (SLG1) — each header and its messages, texts in a language asked for; an undecodable log comes first, with its number and reason.

**Source:** `src/handlers/system/readonly/handleGetApplicationLog.ts`

**Parameters:**
- `date_from` (string, optional) - Logs written on or after this date (ALDATE), YYYYMMDD.
- `date_to` (string, optional) - Logs written on or before this date (ALDATE), YYYYMMDD.
- `external_id` (string, optional) - External ID (EXTNUMBER), or a pattern with *.
- `language` (string, optional) - SAP's one-character language key of the message texts (T100-SPRSL, CHAR 1), as stored: E, D, 1, …; not an ISO code such as EN. Not given: no texts, T100 not read.
- `log_number` (string, optional) - Log number (LOGNUMBER), 20 digits.
- `messages` (boolean, optional) - Default true: each log with its messages. false: the headers alone, BALDAT not read.
- `object` (string, optional) - Log object (SLG0), or a pattern with * for any characters.
- `program` (string, optional) - Program that wrote the log (ALPROG), or a pattern with *.
- `subobject` (string, optional) - Subobject, or a pattern with *.
- `transaction` (string, optional) - Transaction code (ALTCODE), or a pattern with *.
- `user` (string, optional) - User who wrote the log (ALUSER), or a pattern with *.

---

<a id="getinactiveobjects-read-only-system"></a>
#### GetInactiveObjects (Read-Only / System)
**Description:** [read-only] Reads the inactive ABAP objects of the system: classes (CLAS), tables (TABL), CDS views (DDLS) and other objects changed and awaiting activation. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetInactiveObjects.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.

---

<a id="getlongtext-read-only-system"></a>
#### GetLongText (Read-Only / System)
**Description:** [read-only] Reads SAPscript texts — forms, styles, standard texts, business object texts — each with its header; an undecodable text comes first, with key and reason.

**Source:** `src/handlers/system/readonly/handleGetLongText.ts`

**Parameters:**
- `id` (string, optional) - Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.
- `kind` (string, optional, one of: `FORM`, `STYLE`, `STANDARD_TEXT`, `LONG_TEXT`) - FORM (SE71), STYLE (SE72), STANDARD_TEXT (SO10) set their own text object; LONG_TEXT reads the one given as object. Not given: object names it.
- `language` (string, optional) - SAP's one-character language key (TDSPRAS) as stored. Not given: every language.
- `name` (string, required) - Text name (TDNAME), or a pattern with * for any characters.
- `object` (string, optional) - Text object (TDOBJECT), such as VBBK. Required with LONG_TEXT or without kind; refused beside FORM, STYLE and STANDARD_TEXT.

---

<a id="getobjectinfo-read-only-system"></a>
#### GetObjectInfo (Read-Only / System)
**Description:** [read-only] Reads the repository browser of a package (DEVC), class (CLAS), program (PROG), function group (FUGR) or other repository object, with descriptions and packages when asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/system/readonly/handleGetObjectInfo.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `enrich` (boolean, optional (default: true)) - [read-only] Whether to add description and package via SearchObject (default true)
- `include_descriptions` (boolean, optional (default: false)) - [read-only] Include each leaf's description, read from the leaf's metadata once the structure is read: one more read per leaf (in ADT batch envelopes where the system serves them), which on a large tree takes most of the call (default false)
- `maxDepth` (integer, optional) - [read-only] Maximum tree depth; absent, every level. 0 is the object alone. Every object's own type folders and their contents are shown at depth 1; a higher value only descends further for PACKAGES, expanding nested subpackages that many tiers deep — no captured node-structure document shows a non-package object usefully recursable beyond its own type folders, so other object types stay at one tier whatever the value.
- `objects` (array, optional) - [read-only] Several objects, read together (give this or parent_type and parent_name)
- `parent_name` (string, optional) - [read-only] Parent object name
- `parent_type` (string, optional) - [read-only] Parent object type (e.g. DEVC/K, CLAS/OC, PROG/P); with parent_name, or give objects

---

<a id="getobjectnodefromcache-read-only-system"></a>
#### GetObjectNodeFromCache (Read-Only / System)
**Description:** [read-only] Reads one repository object the last objects listing named, by its type, name and technical name, with the content at its URI in the active version.

**Source:** `src/handlers/system/readonly/handleGetObjectNodeFromCache.ts`

**Parameters:**
- `object_name` (string, required) - [read-only] Object name
- `object_type` (string, required) - [read-only] Object type
- `tech_name` (string, required) - [read-only] Technical name

---

<a id="getobjectoutline-read-only-system"></a>
#### GetObjectOutline (Read-Only / System)
**Description:** [read-only] Reads ABAP object components and their source locations. View "kinds" counts the elements by type and include, the smallest view; view "parts" gives the elements of the types chosen with their interfaces and addresses, narrowed by element_types, element_name and parent. Detail shapes the default outline alone. When view is absent and element_types is absent and element_name is absent and parent is absent; or view is given, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetObjectOutline.ts`

**Structured answer:** `data.object`, `version`, `view`, totals and errors identify the outline. Standard items carry element type/name, enclosing scope, parent and source positions; lines are one-based, columns zero-based, end positions exclusive. That is `full` (medium answers its text, terse its terse text). The `kinds` view counts types and includes; `parts` returns elements (type, name, scope — no record identity beside them) and interface entries; `index` returns the paged window as its text lists it: the includes once, each element naming its include by index, with offsets. Readable elements can supply the exact `ref` and/or `address` for GetSourcePart; keep scope, include, side and occurrence intact. Interface statements without the whole include have a null source hash.

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `element_name` (string, optional) - Exact element name or * mask, case ignored.
- `element_types` (array, optional) - ADT element types to keep (case ignored).
- `envelope_handle` (string, optional) - Open read envelope handle.
- `object_name` (string, required)
- `object_type` (string, required, one of: `CLAS/OC`, `INTF/OI`, `PROG/P`, `PROG/I`, `FUGR/F`) - An include gives its main program or function group outline.
- `parent` (string, optional) - Innermost enclosing element name, case ignored.
- `source_of` (array, optional) - Parts view: ADT element types whose source comes with the elements.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `view` (string, optional, one of: `kinds`, `parts`) - Omit for the standard outline. kinds: counts by type and include, the smallest answer. parts: flat elements with addresses, refs and interfaces, narrowed by element_types, element_name and parent. A view answers terse at every detail.

---

<a id="getobjectstructure-read-only-system"></a>
#### GetObjectStructure (Read-Only / System)
**Description:** [read-only] Reads the structure of an ABAP repository object, such as a CDS view (DDLS): its parts and their parts, down to the last level. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetObjectStructure.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `objectname` (string, required) - ADT object name (e.g. /CBY/ACQ_DDL)
- `objecttype` (string, required) - ADT object type (e.g. DDLS/DF)

---

<a id="getprogramvariant-read-only-system"></a>
#### GetProgramVariant (Read-Only / System)
**Description:** [read-only] Reads a program's selection-screen variants — each header and its parameter and select-option values; undecodable values come first, with the reason.

**Source:** `src/handlers/system/readonly/handleGetProgramVariant.ts`

**Parameters:**
- `language` (string, optional) - SAP's one-character language key of the variant texts (VARIT), as stored: E, D, 1, …. Not given: no texts, VARIT not read.
- `program` (string, required) - Program (REPORT) whose variants are read.
- `values` (boolean, optional) - Default true: each variant with its values. false: the headers alone, VARI not read.
- `variant` (string, optional) - Variant name, or a pattern with *. Not given: every variant.

---

<a id="getservicebindingpreviewurl-read-only-system"></a>
#### GetServiceBindingPreviewUrl (Read-Only / System)
**Description:** [read-only] Reads the Fiori preview URL of a published OData service binding (SRVB), with its service and $metadata URLs.

**Source:** `src/handlers/system/readonly/handleGetServiceBindingPreviewUrl.ts`

**Parameters:**
- `client` (string, optional) - Client for the sap-client parameter. Omitted, the client the system reports is used; an empty string leaves the parameter out.
- `entity_set` (string, optional) - Entity set to open. Omitted, the first one the service definition exposes is used.
- `language` (string, optional) - Logon language for the preview. Omitted, the language the system reports is used.
- `navigation` (string, optional) - Association or composition to follow. Omitted, the first one of the exposed root view is used.
- `service_binding_name` (string, required) - Service binding name.
- `target_entity_set` (string, optional) - Entity set the navigation reaches. Omitted, the second exposed entity set is used.

---

<a id="getsqlquery-read-only-system"></a>
#### GetSqlQuery (Read-Only / System)
**Description:** [read-only] Reads the data an ABAP SQL SELECT selects from database tables (TABL) and CDS views (DDLS), up to the number of records asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetSqlQuery.ts`

**Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `row_number` (number, required) - [read-only] Most records to read, required. SAP refuses 0, and the largest count it accepts is 2147483646.
- `sql_query` (string, required) - SQL query to execute

---

<a id="gettransaction-read-only-system"></a>
#### GetTransaction (Read-Only / System)
**Description:** [read-only] Reads the properties of an ABAP transaction code. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetTransaction.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `transaction_name` (string, required) - Name of the ABAP transaction

---

<a id="gettypeinfo-read-only-system"></a>
#### GetTypeInfo (Read-Only / System)
**Description:** [read-only] Reads the DDIC definition of a type name: each data element (DTEL), domain (DOMA), structure (TABL) or table type (TTYP) of that name, its inactive version where one exists.

**Source:** `src/handlers/system/readonly/handleGetTypeInfo.ts`

**Parameters:**
- `include_structure_fallback` (boolean, optional (default: true)) - When true (default), the name is also read as a DDIC structure; false leaves the structure read out.
- `type_name` (string, required) - Name of the ABAP type

---

<a id="getwhereused-read-only-system"></a>
#### GetWhereUsed (Read-Only / System)
**Description:** [read-only] Reads where an ABAP class (CLAS), function module (FUGR), table (TABL) or other repository object is used: every object that uses, calls or references it. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. When objects is absent and enable_only_types is absent and disable_types is absent, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleGetWhereUsed.ts`

**Prompt:** the `where_used` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Answer:** `terse` (default) is TSV: a `# total N` line, the object count lines, then the tab-separated header `type name element uri usage` and one row per usage, grouped under `# package P` lines. Read the columns by the header, never by position: `element` (and, with `in_object`, `code`) were added in 24.2.1, and a column may be added again.
- The object count lines (26.5.11) are exactly the numbers of the structured `totals`, computed by the same counting function: `# objects N` (distinct using objects, told apart by their URI: a class used from three methods is one object, two components' `MAIN` views are two), `# unidentified N` (usage rows without a URI, never counted as objects), one `# by_type TYPE objects N usage_rows N unidentified N` line per object type in type-code order, and `# untyped objects N usage_rows N unidentified N` when a usage has no type. With `objects`, each object has its own lines after its `# total`.
- A usage inside a method or a section of a class (SAP lists it with no type, the class only as its `parentUri`) is written under a `# in TYPE NAME` line that names the class by its type (`CLAS/OC`) and name, once per class, after the plain rows of its package; each row under it carries the method or section in `element` and its `usage`. The line holds until the next `# in` or `# package` line. The class is the node of the same answer at that `parentUri`, by the type SAP lists it with; a reference SAP leaves unresolved keeps its plain row. A program's usage names the program: SAP names no FORM.
- **`not_answered`** (26.6.0) opens the answer — the first line at `terse`, the first field at `medium` and `full` and in the structured query — where SAP keeps no where-used list for the object: a module of a customer-exit function group (`EXIT_<program>_<number>` among them), and the group itself. SAP answers those with a 0 like an object nobody uses, so the count says nothing about its users; the type SAP gives the object in its answer (`FUGS/…`, where any other module is `FUGR/FF`) tells the two apart. `next` then names what reads a module's callers from SAP's cross-reference index, by what the caller is served: the library script `workaround/read-callers.js`, else the SQL read; nothing where it has neither. A 0 without `not_answered` is SAP's count: no static use.
- `uri` is filled only for a reference SAP lists without a name, or without a type and with no node of the answer at its `parentUri`: such a row is answered as SAP gave it, its type empty, its URI telling where it is.
- **`in_object`** (type and name of one using object, as the answer names it) answers that object's usages only, each with the source line it is on in a `code` column, trimmed (`DATA: lv_test TYPE <data_element>.`), one row per line, after a `# in_object TYPE NAME: N usage(s)` line (`0 usage(s)` when it uses nothing, no error). The lines are read with one `usageSnippets` request over exactly that object's usages, as Eclipse reads them for the node opened (a usage that came without a line from a request of several is asked once more, alone); where a line's position names a method and the usage names none, that method is its `element`; a usage not in code has no line; a usage SAP's answer leaves out is counted on a `# no_snippet_sent N usage(s)` line (`snippets_absent: true` at medium and full). The type and the name may not be blank. Call it once per using object whose code is wanted; it is taken with one object, not with `objects`, and is not recorded in batch mode. A refused or unreadable `usageSnippets` read is the call's failure (step `read where-used code lines`).
- **`object_identifiers`** (the `object_identifier` of each usage wanted, as `full` gives it) answers the source lines of those usages and reads nothing else: no list, no scope, no metadata. Taken alone, not with an object, `objects`, `in_object` or a type filter. `terse` writes `# usages N`, then under a `# usage IDENTIFIER` line each line's `uri` (its position) and `code`; `full` answers `references`, each `object_identifier` with its `snippets`, empty for a usage SAP answered with no line, or `snippets_absent: true` for one SAP left out. A usage that came without a line from a call of several is asked once more, alone; a refused request is not asked again. For the lines of many using objects, read the list once at `full` and ask its identifiers here, four to a call (the fastest measured).
- `medium` is JSON, one object per row: an element usage carries the class's `type` and `name` with `element` beside them, every row `package_name`, `responsible`, `usage_information` (and with `in_object` its `code`), and `uri` only where terse shows it. `full` keeps SAP's fields as they came (`name`, `type`, `uri`, …) and adds `parent_uri`, `object_identifier`, for an element usage `parent_type`, `parent_name`, `parent_package` and `element`, and with `in_object` SAP's `snippets` (each line's `uri` with its position, `content` as SAP sent it, `matches`).

**Structured answer:** `data.queries` preserves requested target order with items, totals, errors and scope filters per query. Usage rows carry the resolved using object and separate `element`, original reference fields and `usage_information` where supplied (an empty value still marks a usage). Full preserves one record per reference with snippets; medium and terse answer their text. SAP reference counts are not object counts.

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `container` (string, optional, one of: `program`, `function_group`) - With object_type PROG/PX, required: whose text elements they are, program or function_group. Taken by PROG/PX alone.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `disable_types` (array, optional) - Remove these ADT object types from the default scope, keeping the rest (e.g. ['CLAS/OC'] to drop class usages). Applied on top of the default scope or of enable_only_types/enable_all_types.
- `enable_all_types` (boolean, optional (default: false)) - If true, expands the scope to all available object types (Eclipse 'select all' behavior) by flipping every isSelected flag in the scope XML. Default: false (SAP default scope). Note: on large systems this can make the search significantly slower.
- `enable_only_types` (array, optional) - Restrict the search to ONLY these ADT object types (e.g. ['TABL/DS','TABL/DT'] for structures, ['DDLS/DF'] for CDS sources). SAP applies the selection server-side, so unwanted types (e.g. hundreds of CLAS/OC) are never searched nor returned — use this instead of enable_all_types to avoid huge result sets. Values must be object-type codes from THIS object's where-used scope (the searchable categories, e.g. 'CLAS/OC','INTF/OI','FUGR/FF','DDLS/DF', not result-row codes like 'FUGR/F'). If any value is not searchable for the object the call returns an error listing the supported types — it never falls back to the unfiltered default set. Takes precedence over enable_all_types.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `in_object` (object, optional) - One object that uses it, as a where-used answer names it (type and name): the answer is then that object's usages only, each with its method or section and the source line it is on. Call once for each using object whose code lines are wanted; without it the answer is where each usage is, with no code lines.
- `object_identifiers` (array, optional) - The usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: the answer names each by it, with its lines. Only the lines are read, no where-used list: for the lines of many using objects, read the list once at full and ask its identifiers here, a few per call (4 was fastest, measured). Taken alone: not with an object, objects, in_object or a type filter.
- `object_name` (string, optional) - Name of the ABAP object (with object_type; or give objects). A function module as 'GROUP|FM_NAME' (function group, pipe, module) or its name alone: then the group the repository search names. A message class (MSAG/N) by its name alone: its list answers for all its messages; one message (MSAG/NN) as 'CLASS|NUMBER' (message class, pipe, a number of one to three digits). A static list: a use by a name held in a variable is not listed.
- `object_type` (string, optional) - Type of the ABAP object: an ADT type code (either case), or a name standing for one (in brackets after it): CLAS/OC (class), INTF/OI (interface), PROG/P (program), PROG/I (include), FUGR/F (functiongroup), FUGR/FF (function, functionmodule, function_module, func), DEVC/K (package), DDLS/DF (view), VIEW/DV (dbview), TABL/DT (table), TABL/DS (structure, stru), TTYP/DA, DOMA/DD (domain), DTEL/DE (dataelement), DCLS/DL, BDEF/BDO, DDLX/EX, SRVD/SRV, SRVB/SVB, DSFD/SCF, DSFI/SFI, XSLT/VT, MSAG/N, MSAG/NN, FTG2/FT, AUTH, ENHO/XHH, ENHO/XHB, ENHS/XSB, TYPE/DG, SFPF/5F, PROG/PX. A function module and a message (MSAG/NN) are named as object_name says. PROG/PX is a program's or a function group's text elements; container says which. A name is written in lower case: view is a CDS view (DDLS/DF). A value in upper case is a code, a main type or a search name of the system's object types list first, so VIEW is the dictionary views (VIEW/DV); it is a name only when it is none of these (CLASS is class). A main type, the part of a code before its slash, stands for its code when exactly one listed code has it. In upper case, a search name of the system's object types list stands for the listed code its list item has (e.g. STRU for TABL/DS).
- `objects` (array, optional) - Several objects, read together (give this or object_name and object_type). The type filters apply to every object.

**On ABAP Cloud (`cloud`):** [read-only] Reads where an ABAP class (CLAS), function module (FUGR), table (TABL) or other repository object is used: every object that uses, calls or references it. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. When objects is absent and enable_only_types is absent and disable_types is absent, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Parameters (`cloud`):**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `container` (string, optional, one of: `program`, `function_group`) - With object_type PROG/PX, required: whose text elements they are, program or function_group. Taken by PROG/PX alone.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `disable_types` (array, optional) - Remove these ADT object types from the default scope, keeping the rest (e.g. ['CLAS/OC'] to drop class usages). Applied on top of the default scope or of enable_only_types/enable_all_types.
- `enable_all_types` (boolean, optional (default: false)) - If true, expands the scope to all available object types (Eclipse 'select all' behavior) by flipping every isSelected flag in the scope XML. Default: false (SAP default scope). Note: on large systems this can make the search significantly slower.
- `enable_only_types` (array, optional) - Restrict the search to ONLY these ADT object types (e.g. ['TABL/DS','TABL/DT'] for structures, ['DDLS/DF'] for CDS sources). SAP applies the selection server-side, so unwanted types (e.g. hundreds of CLAS/OC) are never searched nor returned — use this instead of enable_all_types to avoid huge result sets. Values must be object-type codes from THIS object's where-used scope (the searchable categories, e.g. 'CLAS/OC','INTF/OI','FUGR/FF','DDLS/DF', not result-row codes like 'FUGR/F'). If any value is not searchable for the object the call returns an error listing the supported types — it never falls back to the unfiltered default set. Takes precedence over enable_all_types.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `in_object` (object, optional) - One object that uses it, as a where-used answer names it (type and name): the answer is then that object's usages only, each with its method or section and the source line it is on. Call once for each using object whose code lines are wanted; without it the answer is where each usage is, with no code lines.
- `object_identifiers` (array, optional) - The usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: the answer names each by it, with its lines. Only the lines are read, no where-used list: for the lines of many using objects, read the list once at full and ask its identifiers here, a few per call (4 was fastest, measured). Taken alone: not with an object, objects, in_object or a type filter.
- `object_name` (string, optional) - Name of the ABAP object (with object_type; or give objects). A function module as 'GROUP|FM_NAME' (function group, pipe, module) or its name alone: then the group the repository search names. A message class (MSAG/N) by its name alone: its list answers for all its messages; one message (MSAG/NN) as 'CLASS|NUMBER' (message class, pipe, a number of one to three digits). A static list: a use by a name held in a variable is not listed.
- `object_type` (string, optional) - Type of the ABAP object: an ADT type code (either case), or a name standing for one (in brackets after it): CLAS/OC (class), INTF/OI (interface), PROG/P (program), PROG/I (include), FUGR/F (functiongroup), FUGR/FF (function, functionmodule, function_module, func), DEVC/K (package), DDLS/DF (view), VIEW/DV (dbview), TABL/DT (table), TABL/DS (structure, stru), TTYP/DA, DOMA/DD (domain), DTEL/DE (dataelement), DCLS/DL, BDEF/BDO, DDLX/EX, SRVD/SRV, SRVB/SVB, DSFD/SCF, DSFI/SFI, XSLT/VT, MSAG/N, MSAG/NN, FTG2/FT, AUTH, ENHO/XHH, ENHO/XHB, ENHS/XSB, TYPE/DG, PROG/PX. A function module and a message (MSAG/NN) are named as object_name says. PROG/PX is a program's or a function group's text elements; container says which. A name is written in lower case: view is a CDS view (DDLS/DF). A value in upper case is a code, a main type or a search name of the system's object types list first, so VIEW is the dictionary views (VIEW/DV); it is a name only when it is none of these (CLASS is class). A main type, the part of a code before its slash, stands for its code when exactly one listed code has it. In upper case, a search name of the system's object types list stands for the listed code its list item has (e.g. STRU for TABL/DS).
- `objects` (array, optional) - Several objects, read together (give this or object_name and object_type). The type filters apply to every object.

---

<a id="runtimeanalyzeprofilertrace-read-only-system"></a>
#### RuntimeAnalyzeProfilerTrace (Read-Only / System)
**Description:** [read-only] Analyzes one view of an ABAP profiler trace, its hit list, its statements or its database accesses, ranked by time. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeAnalyzeProfilerTrace.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `top` (number, optional) - Number of top-ranked rows for the summary; absent, every row, ranked.
- `trace_id_or_uri` (string, required) - Profiler trace ID or full trace URI.
- `view` (string, optional (default: hitlist), one of: `hitlist`, `statements`, `db_accesses`)
- `with_system_events` (boolean, optional) - Include system events.

---

<a id="runtimegetdumpbyid-read-only-system"></a>
#### RuntimeGetDumpById (Read-Only / System)
**Description:** [read-only] Reads an ABAP runtime dump by its id, with a summary of where and why its program (PROG) terminated. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeGetDumpById.ts`

**Parameters:**
- `dump_id` (string, required) - The dump's id, or its URI as a dumps feed entry carries it.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `response_mode` (string, optional, one of: `payload`, `summary`, `both`) - What is returned: "payload" — the parsed dump, "summary" — runtime error, exception, terminated program, time, user and termination position, "both" — summary and payload. "summary" and "both" need view "default". Default: "both" with view "default", "payload" with the other views.
- `sections` (any, optional) - With view "formatted": the sections to read — their indexes, as the formatted view without sections lists them — or "all" for the whole text. Absent: the dump's summary and the list of its sections, without the text (it runs to hundreds of kilobytes).
- `view` (string, optional (default: default), one of: `default`, `summary`, `formatted`) - Dump view mode: default payload, summary section, or formatted long text. The summary fields are read from view "default" only.

---

<a id="runtimegetgatewayerrorlog-read-only-system"></a>
#### RuntimeGetGatewayErrorLog (Read-Only / System)
**Description:** [read-only] Reads the errors of the SAP Gateway error log, the one /IWFND/ERROR_LOG shows, or the detail of one error. When from is absent and to is absent, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeGetGatewayErrorLog.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `detail_kind` (string, optional) - The error's detail_kind, from the list at detail full: the kind its detail is read under. Required with opid.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `error_url` (string, optional) - An error's link, from the list (its detailUri at detail full): answers that error's detail instead of the list.
- `from` (string, optional) - Start of time range, YYYYMMDDHHMMSS in UTC. ADT ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (route sql), else the answer says first it is partial. At detail raw the answer is the feed ADT sent: its newest errors alone, from and to not applied and no table read.
- `max_results` (number, optional) - Most errors ADT is asked for ($top); ADT serves only its newest errors whatever is asked.
- `opid` (string, optional) - An error's opid, from the list at detail full: with detail_kind, answers that error's detail instead of the list.
- `service` (string, optional) - Errors of this service (its technical name, e.g. a service binding's service), exact match.
- `to` (string, optional) - End of time range, YYYYMMDDHHMMSS in UTC, inclusive.
- `user` (string, optional) - Filter errors by SAP username.

---

<a id="runtimegetprofilertracedata-read-only-system"></a>
#### RuntimeGetProfilerTraceData (Read-Only / System)
**Description:** [read-only] Reads one view of an ABAP profiler trace: its hit list, its statements or its database accesses. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeGetProfilerTraceData.ts`

**Parameters:**
- `auto_drill_down_threshold` (number, optional) - Auto drill-down threshold (for statements view).
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `id` (number, optional) - Statement node ID (for statements view).
- `limit` (integer, optional) - Most items of the view in one page, after the name filter; absent, every item.
- `name` (string, optional) - Keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.
- `offset` (integer, optional) - Zero-based position of the page in the items kept. Requires limit. Use next_offset from the previous page with the same filters.
- `trace_id_or_uri` (string, required) - Profiler trace ID or full ADT trace URI.
- `view` (string, required, one of: `hitlist`, `statements`, `db_accesses`) - Trace view to retrieve.
- `with_details` (boolean, optional) - Include statement details (for statements view).
- `with_system_events` (boolean, optional) - Include system events.

---

<a id="runtimelistfeeds-read-only-system"></a>
#### RuntimeListFeeds (Read-Only / System)
**Description:** [read-only] Lists the short dumps, system messages or SAP Gateway errors of an ABAP system by user and time, or the runtime feeds there are and their variants. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/system/readonly/handleRuntimeListFeeds.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `component` (string, optional) - Dumps whose application component contains this text, in any case.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `exception` (string, optional) - Dumps whose exception class contains this text, in any case.
- `feed_type` (string, optional, one of: `descriptors`, `variants`, `dumps`, `system_messages`, `gateway_errors`) - Feed to read. "descriptors" lists available feeds, "variants" lists feed variants, others read that specific feed. Default: descriptors.
- `feed_types` (array, optional) - Several feeds, read together with the same filters (give this or feed_type).
- `from` (string, optional) - Start of time range in YYYYMMDDHHMMSS format (UTC). The gateway_errors feed ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (# route sql), else the answer says first it is partial (# partial).
- `max_results` (integer, optional) - Most entries to return, a whole number of at least 1; absent, every entry of the range. SAP answers at most 100 per request and the pages are read in turn. An answer holds whole seconds, so it may hold a few entries fewer, or a crowded second more, than asked.
- `object_name` (string, optional) - Dumps whose terminated object name contains this text, in any case.
- `package` (string, optional) - Dumps whose object package contains this text, in any case.
- `runtime_error` (string, optional) - Dumps whose runtime error contains this text, in any case.
- `service` (string, optional) - Gateway errors of this service (its technical name), exact match. Gateway errors only.
- `to` (string, optional) - End of time range in YYYYMMDDHHMMSS format, inclusive; pass a previous next_to here to read on.
- `user` (string, optional) - Entries of this SAP user (exact match).

---

<a id="runtimelistprofilertracefiles-read-only-system"></a>
#### RuntimeListProfilerTraceFiles (Read-Only / System)
**Description:** [read-only] Lists the ABAP profiler traces recorded in the system. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeListProfilerTraceFiles.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.

---

<a id="runtimelistsystemmessages-read-only-system"></a>
#### RuntimeListSystemMessages (Read-Only / System)
**Description:** [read-only] Lists the system messages of the SAP system, the ones SM02 shows, optionally by one author. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleRuntimeListSystemMessages.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `from` (string, optional) - Start of time range in YYYYMMDDHHMMSS format.
- `max_results` (number, optional) - Maximum number of messages to return.
- `to` (string, optional) - End of time range in YYYYMMDDHHMMSS format.
- `user` (string, optional) - Filter by author username.

---

<a id="searchsource-read-only-system"></a>
#### SearchSource (Read-Only / System)
**Description:** [read-only] Searches ABAP source for a text: in the objects you name (a program (PROG) with its includes (PROG), a function group (FUGR), a class (CLAS)), or in packages (DEVC) when the object is unknown. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. The source search reads every source of the packages it is given, seconds per package and longer for a wide mask such as /FTI/*; where-used, an object's outline or a read of a known object come first. When packages is absent, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/system/readonly/handleSearchSource.ts`

**Parameters:**
- `answer` (string, optional, one of: `objects`, `lines`, `snippets`) - What each hit is answered as: snippets (line and snippet; the default), lines (line, no snippet) or objects (one entry per object and include with its number of hits).
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `exclude` (array, optional) - Substrings; a line containing any of them is dropped. Absent, no line is dropped.
- `exclude_comments` (boolean, optional) - Skip col-1 '*' and full-line '"' comment lines. Default false (comments are scanned).
- `include_subpackages` (boolean, optional) - Recurse into subpackages (default true).
- `max_hits` (integer, optional) - The most hits of the whole answer in scan order, after max_hits_per_object. At the limit no new targets start. With single requests, in-flight targets finish. truncated.by_max_hits marks omitted hits or unread sources. Absent, every object is read and every hit answered.
- `max_hits_per_object` (integer, optional) - The most hits answered per object, across its sources; absent, no limit. When an object has more, truncated.by_object_cap is true.
- `object_filter` (string, optional) - Glob applied to object names within each package (e.g. "Z*").
- `object_types` (array, optional) - Object types to scan, by main type: PROG (programs and program includes), FUGR, CLAS, INTF, DDLS, BDEF, DDLX, SRVD. Default: all of them.
- `objects` (array, optional) - The objects to search, when you know where the text is (give this or packages): a program or an include with every include its source names, down to the last; a function group with its function modules and includes; a class with its local includes; any other with its source. Each hit names the include or part it is in. Not with include_subpackages, object_filter or object_types, which choose among the objects of packages.
- `packages` (array, optional) - Packages to scan (give this or objects). Each entry is an exact package name or a mask: `*` stands for zero or more characters, `?` for one character, and a namespace prefix may lead it; `+`, `_`, `%` and `#` are characters of the name. A mask walks every package it matches, each with its subpackages unless include_subpackages is false: the more packages it matches, the longer the search runs. Every package is listed before the first source is read, so max_hits does not shorten that part: narrow a wide mask, or run the search in the background.
- `query` (string, required) - Primary substring to match (case-insensitive, ABAP CS).
- `query2` (string, optional) - Optional second substring. When set, both query and query2 must appear on the same line.
- `version` (string, optional, one of: `active`, `inactive`, `workingArea`) - The version every source is read at. Default active.

---

<a id="read-only-table"></a>
### Read-Only / Table

<a id="checktable-read-only-table"></a>
#### CheckTable (Read-Only / Table)
**Description:** [read-only] Checks the syntax of an ABAP database table (TABL) as stored or as the source given.

**Source:** `src/handlers/table/high/handleCheckTable.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_code` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `table_name` (string, required) - Table name.
- `version` (string, optional, one of: `active`, `inactive`, `new`) - Version to check: 'active', 'inactive', or 'new'. Without `version` the active version is checked.

---

<a id="gettable-read-only-table"></a>
#### GetTable (Read-Only / Table)
**Description:** [read-only] Reads an ABAP database table (TABL) at the version asked, with its source code, or its package (DEVC), person responsible and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table/high/handleGetTable.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Structured answer:** `data.object`, `table_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `table_name` (string, required) - Table name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="gettablecontents-read-only-table"></a>
#### GetTableContents (Read-Only / Table)
**Description:** [read-only] Reads the data of an ABAP database table (TABL) or CDS view (DDLS), as SE16 previews it, up to the number of records asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table/readonly/handleGetTableContents.ts`

**Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `max_rows` (number, required) - [read-only] Most records to read, required. SAP refuses 0, and the largest count it accepts is 2147483646.
- `table_name` (string, required) - Name of the ABAP table

---

<a id="gettablesettings-read-only-table"></a>
#### GetTableSettings (Read-Only / Table)
**Description:** [read-only] Reads the technical settings of an ABAP database table (TABL) at the version asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table/readonly/handleGetTableSettings.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `table_name` (string, required) - Table name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-table-type"></a>
### Read-Only / Table Type

<a id="checktabletype-read-only-table-type"></a>
#### CheckTableType (Read-Only / Table Type)
**Description:** [read-only] Checks an ABAP table type (TTYP) for errors and warnings.

**Source:** `src/handlers/table_type/high/handleCheckTableType.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `table_type_name` (string, required) - Table type name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="gettabletype-read-only-table-type"></a>
#### GetTableType (Read-Only / Table Type)
**Description:** [read-only] Reads an ABAP table type (TTYP) at the version asked, with its element type, access, key, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table_type/high/handleGetTableType.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `table_type_name` (string, required) - Table type name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-text-elements"></a>
### Read-Only / Text Elements

<a id="gettextelements-read-only-text-elements"></a>
#### GetTextElements (Read-Only / Text Elements)
**Description:** [read-only] Reads original-language text symbols, selection texts and headings of an ABAP program (PROG) or function group (FUGR), or text symbols of a class (CLAS).

**Source:** `src/handlers/text_elements/readonly/handleGetTextElements.ts`

**Parameters:**
- `object_kind` (string, required, one of: `program`, `function_group`, `class`) - Kind of object: program, function_group or class.
- `object_name` (string, required) - Name of the program, function group or class.
- `parts` (array, optional) - Parts to read: symbols, selections, headings. Default: every part of the object; a class has symbols only.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

**On ABAP Cloud (`cloud`):** [read-only] Reads original-language text symbols, selection texts and headings of an ABAP function group (FUGR) or SAP-delivered program (PROG), or text symbols of a class (CLAS).

**Parameters (`cloud`):**
- `object_kind` (string, required, one of: `program`, `function_group`, `class`) - Kind of object: program, function_group or class.
- `object_name` (string, required) - Name of the program, function group or class.
- `parts` (array, optional) - Parts to read: symbols, selections, headings. Default: every part of the object; a class has symbols only.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-transport"></a>
### Read-Only / Transport

<a id="gettransport-read-only-transport"></a>
#### GetTransport (Read-Only / Transport)
**Description:** [read-only] Reads an ABAP transport or one of its tasks by its number, and says which of the two it is.

**Source:** `src/handlers/transport/readonly/handleGetTransport.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_objects` (boolean, optional (default: true)) - With detail terse: list a task's objects, or the objects a request holds itself (default: true); their count is answered either way.
- `include_tasks` (boolean, optional (default: true)) - With detail terse: list a request's tasks (default: true); their count is answered either way.
- `transport_number` (string, required) - Transport request or task number

---

<a id="listtransports-read-only-transport"></a>
#### ListTransports (Read-Only / Transport)
**Description:** [read-only] Lists a user's transports, workbench, customizing and transport-of-copies alike, that the user owns or holds a task in. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/transport/readonly/handleListTransports.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `modifiable_only` (boolean, optional) - Modifiable requests only (true, the default), or modifiable and released requests (false; released ones from SAP's default window of the last 14 days).
- `user` (string, optional) - The SAP user whose requests to list, sent in upper case. Default: the session's login user.

---

<a id="readtransportactionlog-read-only-transport"></a>
#### ReadTransportActionLog (Read-Only / Transport)
**Description:** [read-only] Reads the action log of a transport or task: every event of its life, its objects added and taken out among them.

**Source:** `src/handlers/transport/readonly/handleReadTransportActionLog.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_number` (string, required) - Transport REQUEST or TASK number. A request answers its own lifecycle events; a task answers the events of the objects on it.

---

<a id="readtransportobjects-read-only-transport"></a>
#### ReadTransportObjects (Read-Only / Transport)
**Description:** [read-only] Reads the objects a transport or one of its tasks holds, each with the position a removal names.

**Source:** `src/handlers/transport/readonly/handleReadTransportObjects.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_number` (string, required) - Transport REQUEST or TASK number. A task answers its own entries; a request answers the entries of each of its tasks, each with its `task` number — the task a removal addresses.

---

<a id="read-only-type-group"></a>
### Read-Only / Type Group

<a id="gettypegroup-read-only-type-group"></a>
#### GetTypeGroup (Read-Only / Type Group)
**Description:** [read-only] Reads the current source code of an ABAP type group, or its metadata.

**Source:** `src/handlers/type_group/readonly/handleGetTypeGroup.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `part` (string, optional (default: source), one of: `source`, `metadata`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...).
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `type_group_name` (string, required) - Type group name, up to 5 characters.
- `version` (string, optional, one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="read-only-unit-test"></a>
### Read-Only / Unit Test

<a id="getcdsunittest-read-only-unit-test"></a>
#### GetCdsUnitTest (Read-Only / Unit Test)
**Description:** [read-only] Reads the status and result of a CDS unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `run_id` (string, required) - Run identifier returned by unit test run.

---

<a id="getcdsunittestresult-read-only-unit-test"></a>
#### GetCdsUnitTestResult (Read-Only / Unit Test)
**Description:** [read-only] Reads the result of a CDS unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTestResult.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `format` (string, optional, one of: `abapunit`, `junit`) - Result format: abapunit or junit.
- `run_id` (string, required) - Run identifier returned by unit test run.
- `with_navigation_uris` (boolean, optional (default: false)) - Include navigation URIs in result if supported.

---

<a id="getcdsunitteststatus-read-only-unit-test"></a>
#### GetCdsUnitTestStatus (Read-Only / Unit Test)
**Description:** [read-only] Reads the status of a CDS unit test run by its id.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTestStatus.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `run_id` (string, required) - Run identifier returned by unit test run.
- `with_long_polling` (boolean, optional (default: true)) - Enable long polling while waiting for status.

---

<a id="getunittestresult-read-only-unit-test"></a>
#### GetUnitTestResult (Read-Only / Unit Test)
**Description:** [read-only] Reads the result of an ABAP Unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetUnitTestResult.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `format` (string, optional, one of: `abapunit`, `junit`) - Result format: abapunit or junit.
- `run_id` (string, required) - Run id a unit test run answered.
- `with_navigation_uris` (boolean, optional) - Include navigation URIs in result if supported.

---

<a id="high-level-group"></a>
## High-Level Group

<a id="high-level-abapgit"></a>
### High-Level / Abapgit

<a id="linkabapgitrepo-high-level-abapgit"></a>
#### LinkAbapGitRepo (High-Level / Abapgit)
**Description:** Links an ABAP package (DEVC) to a remote abapGit repository on a branch and imports the branch's objects into it, recorded in a transport.

**Source:** `src/handlers/abapgit/high/handleLinkAbapGitRepo.ts`

**Parameters:**
- `background` (boolean, optional) - When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.
- `branch` (string, required) - The branch, as CheckAbapGitExternalRepo lists it (for example refs/heads/main).
- `package_name` (string, required) - The ABAP package the repository is linked to.
- `transport_request` (string, optional) - The transport request that records the objects written.
- `url` (string, required) - The remote repository URL over HTTPS, without a user, a password, a query or a fragment.

**On ABAP Cloud (`cloud`):** Links an ABAP package (DEVC) to a remote abapGit repository on a branch, mapping its folders to subpackages as asked.

**Parameters (`cloud`):**
- `branch` (string, required) - The branch, as CheckAbapGitExternalRepo lists it (for example refs/heads/main).
- `folder_logic` (string, optional, one of: `FULL`, `PREFIX`) - How the repository's folders map to subpackages: FULL or PREFIX (SAP's default FULL).
- `package_name` (string, required) - The ABAP package the repository is linked to.
- `transport_request` (string, optional) - The transport request that records the objects written.
- `url` (string, required) - The remote repository URL over HTTPS, without a user, a password, a query or a fragment.

---

<a id="pullabapgitrepo-high-level-abapgit"></a>
#### PullAbapGitRepo (High-Level / Abapgit)
**Description:** Pulls an abapGit repository from the branch it is linked on, importing every object changed in the remote, recorded in a transport.

**Source:** `src/handlers/abapgit/high/handlePullAbapGitRepo.ts`

**Parameters:**
- `background` (boolean, optional) - When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.
- `transport_request` (string, optional) - The transport request that records the objects written.

**On ABAP Cloud (`cloud`):** Pulls an abapGit repository from the branch it is linked on as an SAP job, recorded in a transport, its imported objects left inactive.

**Parameters (`cloud`):**
- `overwrite` (array, optional) - The objects listed by GetAbapGitModifiedObjects to overwrite with their remote version, each once, by type and name; a name the list holds under two types is refused, within one list or across both: SAP matches by name within each list, so a collision inside one list could take an object not named. SAP selects by name when its job runs, against the list as it stands then: of the objects outside the selection, the remote-only adds and updates are imported, and every other one (changes in the system, remote deletions, objects of other packages) keeps its system state; SAP leaves a package warning with action 5 (delete and re-create) out of every pull. Without it the job takes every other listed object.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.
- `transport_request` (string, optional) - The transport request that records the objects written.

---

<a id="pushabapgitrepo-high-level-abapgit"></a>
#### PushAbapGitRepo (High-Level / Abapgit)
**Description:** Pushes the objects and files chosen from an abapGit repository's staging to its remote branch, as a commit with its comment, author and committer.

**Source:** `src/handlers/abapgit/high/handlePushAbapGitRepo.ts`

**Parameters:**
- `author` (object, required) - The commit author: name and email (GetAbapGitStaging answers the proposal of this system).
- `background` (boolean, optional) - When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.
- `comment` (string, required) - The commit message.
- `committer` (object, required) - The committer: name and email (GetAbapGitStaging answers the proposal of this system).
- `objects` (array, required) - The objects and files to commit, each as GetAbapGitStaging with detail "medium" answers it.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

**On ABAP Cloud (`cloud`):** Pushes the objects and files chosen from an abapGit repository's staging to its remote branch as a commit, run as an SAP job.

**Parameters (`cloud`):**
- `author` (object, required) - The commit author: name and email (GetAbapGitStaging answers the proposal of this system).
- `comment` (string, required) - The commit message.
- `committer` (object, required) - The committer: name and email (GetAbapGitStaging answers the proposal of this system).
- `objects` (array, required) - The objects and files to commit, each as GetAbapGitStaging with detail "medium" answers it.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="switchabapgitbranch-high-level-abapgit"></a>
#### SwitchAbapGitBranch (High-Level / Abapgit)
**Description:** Switches an abapGit repository to a branch, creating the branch in the remote first when asked.

**Source:** `src/handlers/abapgit/high/handleSwitchAbapGitBranch.ts`

**Parameters:**
- `branch` (string, required) - The branch, as CheckAbapGitExternalRepo lists it (for example refs/heads/main).
- `create` (boolean, required) - true creates the branch in the remote when it does not exist; false switches to an existing branch only.
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="unlinkabapgitrepo-high-level-abapgit"></a>
#### UnlinkAbapGitRepo (High-Level / Abapgit)
**Description:** Unlinks an abapGit repository by its key, keeping its objects in the system and its remote as it is.

**Source:** `src/handlers/abapgit/high/handleUnlinkAbapGitRepo.ts`

**Parameters:**
- `repository_key` (string, required) - The key of a linked repository, as ListAbapGitRepos answers it.

---

<a id="high-level-adobe-form"></a>
### High-Level / Adobe Form

<a id="activateadobeform-high-level-adobe-form"></a>
#### ActivateAdobeForm (High-Level / Adobe Form)
**Description:** Activates an Adobe form (SFPF/5F), so its inactive version is in force.

**Source:** `src/handlers/adobe_form/low/handleActivateAdobeForm.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `adobe_form_name` (string, required) - Adobe form name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

---

<a id="createadobeform-high-level-adobe-form"></a>
#### CreateAdobeForm (High-Level / Adobe Form)
**Description:** Creates an Adobe form (SFPF/5F), with its data provider and its layout when given, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/adobe_form/high/handleCreateAdobeForm.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `abap_language_version` (string, optional, one of: `standard`, `cloudDevelopment`) - The form's ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP's default (standard).
- `activate` (boolean, optional) - Activate the form after the writes. Default: false.
- `adobe_form_name` (string, required) - Adobe form name, up to 30 characters.
- `data_provider` (string, optional) - The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER).
- `description` (string, required) - Adobe form description.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `layout` (string, optional) - The layout, a whole XDP document (UTF-8). Required when activate is true: a form activates only with a layout.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deleteadobeform-high-level-adobe-form"></a>
#### DeleteAdobeForm (High-Level / Adobe Form)
**Description:** Deletes an Adobe form (SFPF/5F), recorded in the transport given.

**Source:** `src/handlers/adobe_form/high/handleDeleteAdobeForm.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `adobe_form_name` (string, required) - Adobe form name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="updateadobeform-high-level-adobe-form"></a>
#### UpdateAdobeForm (High-Level / Adobe Form)
**Description:** Updates the data provider or layout of an existing Adobe form (SFPF/5F), checking SAP kept each, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/adobe_form/high/handleUpdateAdobeForm.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate the form after the writes. Default: false.
- `adobe_form_name` (string, required) - Adobe form name. The form must already exist.
- `data_provider` (string, optional) - The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER). At least one of data_provider and layout.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `layout` (string, optional) - The layout, a whole XDP document (UTF-8), replacing the form's. At least one of data_provider and layout.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-atc"></a>
### High-Level / Atc

<a id="createcheckvariant-high-level-atc"></a>
#### CreateCheckVariant (High-Level / Atc)
**Description:** Creates an ATC check variant of your own, inactive and empty: its checks are set by an update, recorded in the transport given.

**Source:** `src/handlers/atc/high/handleCreateCheckVariant.ts`

**Parameters:**
- `check_variant_name` (string, required) - Check variant name, up to 30 characters.
- `description` (string, required) - Check variant description.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletecheckvariant-high-level-atc"></a>
#### DeleteCheckVariant (High-Level / Atc)
**Description:** Deletes an ATC check variant of your own, recorded in the transport given.

**Source:** `src/handlers/atc/high/handleDeleteCheckVariant.ts`

**Parameters:**
- `check_variant_name` (string, required) - Check variant name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects.

---

<a id="getatcchecks-high-level-atc"></a>
#### GetATCChecks (High-Level / Atc)
**Description:** [read-only] Reads the ATC checks a check variant can hold: all of them by category, or the named ones with their class (CLAS), parameters and default values. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleGetATCChecks.ts`

**Parameters:**
- `check_names` (array, optional) - Checks to read with their parameters; absent: every check, without parameters.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.

---

<a id="getatccustomizing-high-level-atc"></a>
#### GetATCCustomizing (High-Level / Atc)
**Description:** [read-only] Reads the system's ATC customizing: the check variant a run uses by default, and the reasons and validities an exemption may name. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleGetATCCustomizing.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.

---

<a id="getatcfindings-high-level-atc"></a>
#### GetATCFindings (High-Level / Atc)
**Description:** [read-only] Reads the findings of an ATC run by its worklist, whether the run was waited for or goes on in the background. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleGetATCFindings.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `worklist_id` (string, required) - Worklist identifier an ATC run answered.

---

<a id="getatcresult-high-level-atc"></a>
#### GetATCResult (High-Level / Atc)
**Description:** [read-only] Reads a stored ATC result by its display ID: its findings with SAP's long texts, and the counts per priority. Read a result only after its run has finished. The findings carry SAP's long texts where the worklist the result is loaded into holds them (SAP keeps that worklist seven days); otherwise the answer says first that the texts are short, and why. A finding can already be fixed. Place a finding by its message and statement: its position can be that of a later run (seen on another release). Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleGetATCResult.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `count` (integer, optional) - How many findings to answer from from. Without it, to the last.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `display_id` (string, required) - Display ID of a stored ATC result.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `from` (integer, optional) - First finding to answer, from 1. With from or count, only that range, the total first. Without both, every finding.

---

<a id="getatcrunstatus-high-level-atc"></a>
#### GetATCRunStatus (High-Level / Atc)
**Description:** [read-only] Reads the status of an ATC run by its id, and whether it has ended.

**Source:** `src/handlers/atc/high/handleGetATCRunStatus.ts`

**Parameters:**
- `run_id` (string, required) - Run identifier an ATC run started with wait=false answered.

---

<a id="getcheckvariant-high-level-atc"></a>
#### GetCheckVariant (High-Level / Atc)
**Description:** [read-only] Reads an ATC check variant, repository or classic (Code Inspector): its checks and their parameter values; what of them stays unread comes first. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleGetCheckVariant.ts`

**Parameters:**
- `check_variant_name` (string, required) - Check variant name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="listatcresults-high-level-atc"></a>
#### ListATCResults (High-Level / Atc)
**Description:** [read-only] Lists the ATC results the system holds for a user or for every user, newest first, within an age range in days. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleListATCResults.ts`

**Parameters:**
- `age_max` (integer, optional) - Oldest age to list, in days.
- `age_min` (integer, optional) - Youngest age to list, in days.
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `central_only` (boolean, optional) - true lists central results only; absent lists every kind.
- `created_by` (string, required) - Whose results: a user name, or * for every user.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.

---

<a id="listcheckvariants-high-level-atc"></a>
#### ListCheckVariants (High-Level / Atc)
**Description:** [read-only] Lists the ATC check variants whose name matches a pattern, repository and classic (Code Inspector) ones alike. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/atc/high/handleListCheckVariants.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `max_results` (integer, optional) - How many variants SAP answers at most; absent: every one.
- `name` (string, required) - Name, or a pattern with *; * alone names every variant.

---

<a id="runatc-high-level-atc"></a>
#### RunATC (High-Level / Atc)
**Description:** [read-only] Runs the ABAP Test Cockpit checks of a check variant over the active version of ABAP objects and packages (DEVC), recording their findings in a new worklist.

**Source:** `src/handlers/atc/high/handleRunATC.ts`

**Parameters:**
- `check_variant` (string, optional) - ATC check variant. Omitted, the system's own default variant is used.
- `max_findings` (integer, optional) - Cap on findings the run records (maximumVerdicts). A whole number, at least 1. Absent, SAP's own.
- `objects` (array, required) - The objects to check. One run may cover several; each needs a name and a type.
- `wait` (boolean, optional (default: false)) - Hold the request until the checks finish and answer the finding counts. Default false: the run starts and answers a run_id to poll.

---

<a id="updatecheckvariant-high-level-atc"></a>
#### UpdateCheckVariant (High-Level / Atc)
**Description:** Updates the description and the checks of an ATC check variant of your own, keeping those unnamed; inactive until activated, recorded in the transport given.

**Source:** `src/handlers/atc/high/handleUpdateCheckVariant.ts`

**Parameters:**
- `check_variant_name` (string, required) - Check variant name.
- `checks` (array, optional) - Checks to add, or to set values of where the variant holds them; every other check stays.
- `description` (string, optional) - New description.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `remove_checks` (array, optional) - Checks to remove.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects.

---

<a id="high-level-behavior-definition"></a>
### High-Level / Behavior Definition

<a id="activatebehaviordefinition-high-level-behavior-definition"></a>
#### ActivateBehaviorDefinition (High-Level / Behavior Definition)
**Description:** Activates a RAP behavior definition (BDEF), so its inactive version is in force.

**Source:** `src/handlers/behavior_definition/low/handleActivateBehaviorDefinition.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Behavior definition name (root entity).

---

<a id="checkbehaviordefinition-high-level-behavior-definition"></a>
#### CheckBehaviorDefinition (High-Level / Behavior Definition)
**Description:** [read-only] Checks the syntax of a RAP behavior definition (BDEF).

**Source:** `src/handlers/behavior_definition/high/handleCheckBehaviorDefinition.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `name` (string, required) - BehaviorDefinition name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check — it goes into the checkrun body as chkrun:version, as ADT sends it. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="createbehaviordefinition-high-level-behavior-definition"></a>
#### CreateBehaviorDefinition (High-Level / Behavior Definition)
**Description:** Creates a managed, unmanaged, abstract or projection RAP behavior definition (BDEF) for a root entity, recorded in the transport given.

**Source:** `src/handlers/behavior_definition/high/handleCreateBehaviorDefinition.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after creation. Default: true; false where its views and class follow, to activate them together.
- `description` (string, optional) - Description
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `implementation_type` (string, required, one of: `Managed`, `Unmanaged`, `Abstract`, `Projection`) - Implementation type: 'Managed', 'Unmanaged', 'Abstract', 'Projection'
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `name` (string, required) - Behavior Definition name (usually same as Root Entity name)
- `package_name` (string, required) - Package name
- `root_entity` (string, required) - Root Entity name (CDS View name)
- `transport_request` (string, optional) - Transport request number, not a task

---

<a id="deletebehaviordefinition-high-level-behavior-definition"></a>
#### DeleteBehaviorDefinition (High-Level / Behavior Definition)
**Description:** Deletes a RAP behavior definition (BDEF), recorded in the transport given.

**Source:** `src/handlers/behavior_definition/high/handleDeleteBehaviorDefinition.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_definition_name` (string, required) - BehaviorDefinition name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getbehaviordefinition-high-level-behavior-definition"></a>
#### GetBehaviorDefinition (High-Level / Behavior Definition)
**Description:** [read-only] Reads the current source code of a RAP behavior definition (BDEF), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/behavior_definition/high/handleGetBehaviorDefinition.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_definition_name` (string, required) - BehaviorDefinition name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatebehaviordefinition-high-level-behavior-definition"></a>
#### UpdateBehaviorDefinition (High-Level / Behavior Definition)
**Description:** Updates the source code of an existing RAP behavior definition (BDEF), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/behavior_definition/high/handleUpdateBehaviorDefinition.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after update. Default: true; false where its views and class follow, to activate them together.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Behavior Definition name
- `source_code` (string, required) - New source code
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-behavior-implementation"></a>
### High-Level / Behavior Implementation

<a id="createbehaviorimplementation-high-level-behavior-implementation"></a>
#### CreateBehaviorImplementation (High-Level / Behavior Implementation)
**Description:** Creates the RAP behavior implementation class (CLAS) of a behavior definition (BDEF), with its description, recorded in the transport given.

**Source:** `src/handlers/behavior_implementation/high/handleCreateBehaviorImplementation.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_definition` (string, required) - Behavior Definition name. The behavior definition must exist. Accepted for compatibility; not forwarded to the create request — the shipped create endpoint posts a metadata document (name/description/package) only. The class is bound to this behavior definition when its FOR BEHAVIOR OF main source is written, separately, via UpdateClass.
- `class_name` (string, required) - Behavior Implementation class name.
- `description` (string, optional) - Class description. If not provided, class_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` (string, required) - Package name
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletebehaviorimplementation-high-level-behavior-implementation"></a>
#### DeleteBehaviorImplementation (High-Level / Behavior Implementation)
**Description:** Deletes a RAP behavior implementation class (CLAS), recorded in the transport given.

**Source:** `src/handlers/behavior_implementation/high/handleDeleteBehaviorImplementation.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_implementation_name` (string, required) - BehaviorImplementation name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getbehaviorimplementation-high-level-behavior-implementation"></a>
#### GetBehaviorImplementation (High-Level / Behavior Implementation)
**Description:** [read-only] Reads the current source code of a RAP behavior implementation class (CLAS), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/behavior_implementation/high/handleGetBehaviorImplementation.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `behavior_implementation_name` (string, required) - BehaviorImplementation name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatebehaviorimplementation-high-level-behavior-implementation"></a>
#### UpdateBehaviorImplementation (High-Level / Behavior Implementation)
**Description:** Updates the implementations of an existing RAP behavior implementation class (CLAS), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/behavior_implementation/high/handleUpdateBehaviorImplementation.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate behavior implementation after update. Default: true.
- `behavior_definition` (string, required) - Referenced Behavior Definition name. Accepted for compatibility; not forwarded to the write — the shipped update() no longer reads it (it writes the implementations include only, never the FOR BEHAVIOR OF main source).
- `class_name` (string, required) - Behavior Implementation class name. Must exist in the system.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `implementation_code` (string, required) - Implementation code for the implementations include. Contains the actual behavior implementation methods.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="high-level-class"></a>
### High-Level / Class

<a id="activateclass-high-level-class"></a>
#### ActivateClass (High-Level / Class)
**Description:** Activates an ABAP class (CLAS), so its inactive version is in force.

**Source:** `src/handlers/class/low/handleActivateClass.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

---

<a id="checkclass-high-level-class"></a>
#### CheckClass (High-Level / Class)
**Description:** [read-only] Checks the syntax of an ABAP class (CLAS) as stored or as the source given.

**Source:** `src/handlers/class/high/handleCheckClass.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class name.
- `source_code` (string, optional) - Optional: source code to validate. If provided, validates hypothetical code without creating object. Must include complete CLASS DEFINITION and IMPLEMENTATION sections.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' (last activated) or 'inactive' (current unsaved). Default: active.

---

<a id="createclass-high-level-class"></a>
#### CreateClass (High-Level / Class)
**Description:** Creates an ABAP class (CLAS), with its description, its superclass and its FINAL and CREATE PROTECTED settings, recorded in the transport given.

**Source:** `src/handlers/class/high/handleCreateClass.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class name.
- `create_protected` (boolean, optional) - Protected constructor. Default: false
- `description` (string, optional) - Class description (defaults to class_name).
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `final` (boolean, optional) - Mark class as final. Default: false
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `superclass` (string, optional) - Optional superclass name.
- `transport_request` (string, optional) - Transport request number (required for transportable packages), not a task.

---

<a id="deleteclass-high-level-class"></a>
#### DeleteClass (High-Level / Class)
**Description:** Deletes an ABAP class (CLAS), recorded in the transport given.

**Source:** `src/handlers/class/high/handleDeleteClass.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="deletelocaldefinitions-high-level-class"></a>
#### DeleteLocalDefinitions (High-Level / Class)
**Description:** Deletes the local definitions of an ABAP class (CLAS), activating the class when asked.

**Source:** `src/handlers/class/high/handleDeleteLocalDefinitions.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_delete` (boolean, optional (default: false)) - Activate parent class after deleting. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task.

---

<a id="deletelocalmacros-high-level-class"></a>
#### DeleteLocalMacros (High-Level / Class)
**Description:** Deletes the local macros of an ABAP class (CLAS), activating the class when asked.

**Source:** `src/handlers/class/high/handleDeleteLocalMacros.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_delete` (boolean, optional (default: false)) - Activate parent class after deleting. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task.

---

<a id="deletelocaltestclass-high-level-class"></a>
#### DeleteLocalTestClass (High-Level / Class)
**Description:** Deletes the local test classes of an ABAP class (CLAS), activating the class when asked.

**Source:** `src/handlers/class/high/handleDeleteLocalTestClass.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_delete` (boolean, optional (default: false)) - Activate parent class after deleting test class. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number (required for transportable objects), not a task.

---

<a id="deletelocaltypes-high-level-class"></a>
#### DeleteLocalTypes (High-Level / Class)
**Description:** Deletes the local types of an ABAP class (CLAS), activating the class when asked.

**Source:** `src/handlers/class/high/handleDeleteLocalTypes.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_delete` (boolean, optional (default: false)) - Activate parent class after deleting. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task.

---

<a id="getclass-high-level-class"></a>
#### GetClass (High-Level / Class)
**Description:** [read-only] Reads the current source code of an ABAP class (CLAS), or its metadata. The local definitions, local types and implementations, local macros and local test classes of the class have read tools of their own. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetClass.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Structured answer:** `data.object`, `class_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.

**Parameters:**
- `class_name` (string, required) - Class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaldefinitions-high-level-class"></a>
#### GetLocalDefinitions (High-Level / Class)
**Description:** [read-only] Reads the local definitions of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalDefinitions.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocalmacros-high-level-class"></a>
#### GetLocalMacros (High-Level / Class)
**Description:** [read-only] Reads the local macros of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalMacros.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaltestclass-high-level-class"></a>
#### GetLocalTestClass (High-Level / Class)
**Description:** [read-only] Reads the local test classes of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalTestClass.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="getlocaltypes-high-level-class"></a>
#### GetLocalTypes (High-Level / Class)
**Description:** [read-only] Reads the local types and implementations of an ABAP class (CLAS). With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/class/high/handleGetLocalTypes.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Parent class name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `size`) - What to read: "source" (default) the source code, "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updateclass-high-level-class"></a>
#### UpdateClass (High-Level / Class)
**Description:** Updates the source code of an existing ABAP class (CLAS), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/class/high/handleUpdateClass.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after update. Default: false.
- `class_name` (string, required) - Class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `source_code` (string, required) - Complete ABAP class source code.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="updatelocaldefinitions-high-level-class"></a>
#### UpdateLocalDefinitions (High-Level / Class)
**Description:** Updates the local definitions of an existing ABAP class (CLAS), activating the class when asked, recorded in the transport given.

**Source:** `src/handlers/class/high/handleUpdateLocalDefinitions.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_update` (boolean, optional (default: false)) - Activate parent class after updating local definitions. Default: false
- `class_name` (string, required) - Parent class name.
- `definitions_code` (string, required) - Updated source code for local definitions.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number (required for transportable objects), not a task.

---

<a id="updatelocalmacros-high-level-class"></a>
#### UpdateLocalMacros (High-Level / Class)
**Description:** Updates the local macros of an existing ABAP class (CLAS), activating the class when asked, recorded in the transport given.

**Source:** `src/handlers/class/high/handleUpdateLocalMacros.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_update` (boolean, optional (default: false)) - Activate parent class after updating local macros. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `macros_code` (string, required) - Updated source code for local macros.
- `transport_request` (string, optional) - Transport request number (required for transportable objects), not a task.

---

<a id="updatelocaltestclass-high-level-class"></a>
#### UpdateLocalTestClass (High-Level / Class)
**Description:** Updates the local test classes of an existing ABAP class (CLAS), activating the class when asked, recorded in the transport given.

**Source:** `src/handlers/class/high/handleUpdateLocalTestClass.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_update` (boolean, optional (default: false)) - Activate parent class after updating test class. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `test_class_code` (string, required) - Updated source code for the local test class.
- `transport_request` (string, optional) - Transport request number (required for transportable objects), not a task.

---

<a id="updatelocaltypes-high-level-class"></a>
#### UpdateLocalTypes (High-Level / Class)
**Description:** Updates the local types of an existing ABAP class (CLAS), activating the class when asked, recorded in the transport given.

**Source:** `src/handlers/class/high/handleUpdateLocalTypes.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate_on_update` (boolean, optional (default: false)) - Activate parent class after updating local types. Default: false
- `class_name` (string, required) - Parent class name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `local_types_code` (string, required) - Updated source code for local types.
- `transport_request` (string, optional) - Transport request number (required for transportable objects), not a task.

---

<a id="high-level-common"></a>
### High-Level / Common

<a id="activateobjects-high-level-common"></a>
#### ActivateObjects (High-Level / Common)
**Description:** Activates several ABAP repository objects of any type together in one activation, such as domains (DOMA), data elements (DTEL) and tables (TABL) at once.

**Source:** `src/handlers/common/high/handleActivateObjects.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` (array, required) - Array of objects to activate. Each object must have 'name' and 'type', and 'parentName' where its type needs one.
- `preaudit` (boolean, optional) - Request pre-audit before activation. Default: true. Sent as preauditRequested on both paths, single-object activation and group activation. With true a system may answer the objects still inactive and activate nothing. These codes and kinds (either case) and names (lower case) take single-object activation: CLAS/OC, PROG/P, INTF/OI, FUGR/F, TABL/DT, TABL/DS, DDLS/DF, DOMA/DD, DTEL/DE, BDEF/BDO, DDLX/EX, function_group, ddl, data_element, behavior_definition, metadata_extension, class, program, functiongroup, interface, table, structure, domain, dataelement, view, stru. So does a main type or a search name standing for one of these codes; any other call is a group activation.

**On ABAP Cloud (`cloud`):** Activates several ABAP repository objects of any type together in one activation, such as domains (DOMA), data elements (DTEL) and tables (TABL) at once.

**Parameters (`cloud`):**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` (array, required) - Array of objects to activate. Each object must have 'name' and 'type', and 'parentName' where its type needs one.
- `preaudit` (boolean, optional) - Request pre-audit before activation. Default: true. Sent as preauditRequested on both paths, single-object activation and group activation. With true a system may answer the objects still inactive and activate nothing. These codes and kinds (either case) and names (lower case) take single-object activation: CLAS/OC, INTF/OI, FUGR/F, TABL/DT, TABL/DS, DDLS/DF, DOMA/DD, DTEL/DE, BDEF/BDO, DDLX/EX, function_group, ddl, data_element, behavior_definition, metadata_extension, class, functiongroup, interface, table, structure, domain, dataelement, view, stru. So does a main type or a search name standing for one of these codes; any other call is a group activation.

---

<a id="getbehaviordefinitionversiondiff-high-level-common"></a>
#### GetBehaviorDefinitionVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same RAP behavior definition (BDEF) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the RAP behavior definition's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the RAP behavior definition's version history.

---

<a id="getbehaviordefinitionversions-high-level-common"></a>
#### GetBehaviorDefinitionVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of a RAP behavior definition (BDEF).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `behavior_definition_name` (string, required) - RAP behavior definition name.

---

<a id="getbehaviordefinitionversionsource-high-level-common"></a>
#### GetBehaviorDefinitionVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of a RAP behavior definition (BDEF) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the RAP behavior definition's version history.

---

<a id="getclassversiondiff-high-level-common"></a>
#### GetClassVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP class (CLAS) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP class's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP class's version history.

---

<a id="getclassversions-high-level-common"></a>
#### GetClassVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP class (CLAS).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `class_name` (string, required) - ABAP class name.

---

<a id="getclassversionsource-high-level-common"></a>
#### GetClassVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP class (CLAS) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP class's version history.

---

<a id="getddlversiondiff-high-level-common"></a>
#### GetDdlVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same CDS view (DDLS) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the CDS view's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the CDS view's version history.

---

<a id="getddlversions-high-level-common"></a>
#### GetDdlVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of a CDS view (DDLS).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `ddl_name` (string, required) - CDS view name.

---

<a id="getddlversionsource-high-level-common"></a>
#### GetDdlVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of a CDS view (DDLS) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the CDS view's version history.

---

<a id="getfunctionmoduleversiondiff-high-level-common"></a>
#### GetFunctionModuleVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP function module (FUGR) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP function module's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP function module's version history.

---

<a id="getfunctionmoduleversions-high-level-common"></a>
#### GetFunctionModuleVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP function module (FUGR).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `function_group_name` (string, optional) - Owning function group name. Optional: without it, the group the repository search names is read.
- `function_module_name` (string, required) - ABAP function module name.

---

<a id="getfunctionmoduleversionsource-high-level-common"></a>
#### GetFunctionModuleVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP function module (FUGR) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP function module's version history.

---

<a id="getinterfaceversiondiff-high-level-common"></a>
#### GetInterfaceVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP interface (INTF) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP interface's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP interface's version history.

---

<a id="getinterfaceversions-high-level-common"></a>
#### GetInterfaceVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP interface (INTF).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `interface_name` (string, required) - ABAP interface name.

---

<a id="getinterfaceversionsource-high-level-common"></a>
#### GetInterfaceVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP interface (INTF) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP interface's version history.

---

<a id="getmetadataextensionversiondiff-high-level-common"></a>
#### GetMetadataExtensionVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same CDS metadata extension (DDLX) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the CDS metadata extension's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the CDS metadata extension's version history.

---

<a id="getmetadataextensionversions-high-level-common"></a>
#### GetMetadataExtensionVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of a CDS metadata extension (DDLX).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `metadata_extension_name` (string, required) - CDS metadata extension name.

---

<a id="getmetadataextensionversionsource-high-level-common"></a>
#### GetMetadataExtensionVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of a CDS metadata extension (DDLX) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the CDS metadata extension's version history.

---

<a id="getprogramversiondiff-high-level-common"></a>
#### GetProgramVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP program (PROG) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP program's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP program's version history.

---

<a id="getprogramversions-high-level-common"></a>
#### GetProgramVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP program (PROG), on ABAP Cloud one of SAP's standard programs.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `program_name` (string, required) - ABAP program name.

---

<a id="getprogramversionsource-high-level-common"></a>
#### GetProgramVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP program (PROG), on ABAP Cloud one of SAP's standard programs from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP program's version history.

---

<a id="getstructureversiondiff-high-level-common"></a>
#### GetStructureVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP structure (TABL) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP structure's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP structure's version history.

---

<a id="getstructureversions-high-level-common"></a>
#### GetStructureVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP structure (TABL).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `structure_name` (string, required) - ABAP structure name.

---

<a id="getstructureversionsource-high-level-common"></a>
#### GetStructureVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP structure (TABL) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP structure's version history.

---

<a id="gettabletypeversions-high-level-common"></a>
#### GetTableTypeVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP table type (TTYP).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `table_type_name` (string, required) - ABAP table type name.

---

<a id="gettableversiondiff-high-level-common"></a>
#### GetTableVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP table (TABL) from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP table's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP table's version history.

---

<a id="gettableversions-high-level-common"></a>
#### GetTableVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP table (TABL).

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `table_name` (string, required) - ABAP table name.

---

<a id="gettableversionsource-high-level-common"></a>
#### GetTableVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP table (TABL) from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP table's version history.

---

<a id="gettypegroupversiondiff-high-level-common"></a>
#### GetTypeGroupVersionDiff (High-Level / Common)
**Description:** [read-only] Reads two versions of the same ABAP type group from its version history and compares them.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri_from` (string, required) - Opaque content_uri of the OLD/base version, from the ABAP type group's version history.
- `content_uri_to` (string, required) - Opaque content_uri of the NEW/compare version, from the ABAP type group's version history.

---

<a id="gettypegroupversions-high-level-common"></a>
#### GetTypeGroupVersions (High-Level / Common)
**Description:** [read-only] Reads the version history of an ABAP type group.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `type_group_name` (string, required) - ABAP type group name.

---

<a id="gettypegroupversionsource-high-level-common"></a>
#### GetTypeGroupVersionSource (High-Level / Common)
**Description:** [read-only] Reads an older version of the source code of an ABAP type group from its version history.

**Source:** `src/handlers/common/high/objectVersionTools.ts`

**Parameters:**
- `content_uri` (string, required) - Opaque content_uri of a version, from the ABAP type group's version history.

---

<a id="high-level-data-element"></a>
### High-Level / Data Element

<a id="activatedataelement-high-level-data-element"></a>
#### ActivateDataElement (High-Level / Data Element)
**Description:** Activates an ABAP data element (DTEL), so its inactive version is in force.

**Source:** `src/handlers/data_element/low/handleActivateDataElement.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

---

<a id="checkdataelement-high-level-data-element"></a>
#### CheckDataElement (High-Level / Data Element)
**Description:** [read-only] Checks the syntax of an ABAP data element (DTEL).

**Source:** `src/handlers/data_element/high/handleCheckDataElement.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="createdataelement-high-level-data-element"></a>
#### CreateDataElement (High-Level / Data Element)
**Description:** Creates an ABAP data element (DTEL), typed by a domain (DOMA), a built-in type or a reference, with its labels and search help, recorded in the transport given.

**Source:** `src/handlers/data_element/high/handleCreateDataElement.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `data_type` (string, optional (default: CHAR)) - Data type (e.g., CHAR, NUMC) or domain name when type_kind is 'domain'.
- `decimals` (number, optional (default: 0)) - Decimal places. Usually inherited from domain.
- `description` (string, optional) - Data element description. If not provided, data_element_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `heading_label` (string, optional) - Heading field label (max 55 chars). Applied during update step after creation.
- `length` (number, optional (default: 100)) - Data type length. Usually inherited from domain.
- `long_label` (string, optional) - Long field label (max 40 chars). Applied during update step after creation.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `medium_label` (string, optional) - Medium field label (max 20 chars). Applied during update step after creation.
- `package_name` (string, required) - Package name
- `search_help` (string, optional) - Search help name. Applied during update step after creation.
- `search_help_parameter` (string, optional) - Search help parameter. Applied during update step after creation.
- `set_get_parameter` (string, optional) - Set/Get parameter ID. Applied during update step after creation.
- `short_label` (string, optional) - Short field label (max 10 chars). Applied during update step after creation.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.
- `type_kind` (string, optional (default: domain), one of: `domain`, `predefinedAbapType`, `refToPredefinedAbapType`, `refToDictionaryType`, `refToClifType`) - Type kind: 'domain' (default), 'predefinedAbapType', 'refToPredefinedAbapType', 'refToDictionaryType', 'refToClifType'. If not specified, defaults to 'domain'.
- `type_name` (string, optional) - Type name: domain name (when type_kind is 'domain'), data element name (when type_kind is 'refToDictionaryType'), or class name (when type_kind is 'refToClifType')

---

<a id="deletedataelement-high-level-data-element"></a>
#### DeleteDataElement (High-Level / Data Element)
**Description:** Deletes an ABAP data element (DTEL), recorded in the transport given.

**Source:** `src/handlers/data_element/high/handleDeleteDataElement.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getdataelement-high-level-data-element"></a>
#### GetDataElement (High-Level / Data Element)
**Description:** [read-only] Reads an ABAP data element (DTEL) at the version asked, with its domain (DOMA) or built-in type, its labels, search help, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/data_element/high/handleGetDataElement.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `data_element_name` (string, required) - Data element name.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatedataelement-high-level-data-element"></a>
#### UpdateDataElement (High-Level / Data Element)
**Description:** Updates the type, labels, search help and SET/GET parameter of an existing ABAP data element (DTEL), replacing them whole and activating it when asked.

**Source:** `src/handlers/data_element/high/handleUpdateDataElement.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional (default: true)) - Activate data element after update (default: true)
- `data_element_name` (string, required) - Data element name to update
- `data_type` (string, optional) - Data type (CHAR, NUMC, etc.) - for predefinedAbapType or refToPredefinedAbapType
- `decimals` (number, optional) - Decimals - for predefinedAbapType or refToPredefinedAbapType
- `description` (string, optional) - New data element description
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `field_label_heading` (string, optional) - Heading field label (max 55 chars)
- `field_label_long` (string, optional) - Long field label (max 40 chars)
- `field_label_medium` (string, optional) - Medium field label (max 20 chars)
- `field_label_short` (string, optional) - Short field label (max 10 chars)
- `length` (number, optional) - Length - for predefinedAbapType or refToPredefinedAbapType
- `package_name` (string, required) - Package name
- `search_help` (string, optional) - Search help name
- `search_help_parameter` (string, optional) - Search help parameter
- `set_get_parameter` (string, optional) - Set/Get parameter ID
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.
- `type_kind` (string, optional (default: domain), one of: `domain`, `predefinedAbapType`, `refToPredefinedAbapType`, `refToDictionaryType`, `refToClifType`) - Type kind: domain, predefinedAbapType, refToPredefinedAbapType, refToDictionaryType, refToClifType
- `type_name` (string, optional) - Type name: domain name, data element name, or class name (depending on type_kind)

---

<a id="high-level-ddl"></a>
### High-Level / Ddl

<a id="activateddl-high-level-ddl"></a>
#### ActivateDdl (High-Level / Ddl)
**Description:** Activates a CDS view (DDLS), so its inactive version is in force.

**Source:** `src/handlers/ddl/low/handleActivateDdl.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - DDL source name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

---

<a id="checkddl-high-level-ddl"></a>
#### CheckDdl (High-Level / Ddl)
**Description:** [read-only] Checks the syntax of a CDS view (DDLS) as stored or as the source given.

**Source:** `src/handlers/ddl/high/handleCheckDdl.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - CDS view name to check, passed as ddl_name.
- `ddl_source` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Without `version` the active version is checked.

---

<a id="createddl-high-level-ddl"></a>
#### CreateDdl (High-Level / Ddl)
**Description:** Creates a CDS view (DDLS) or classic DDL view, with its description, recorded in the transport given.

**Source:** `src/handlers/ddl/high/handleCreateDdl.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - DDL source name.
- `description` (string, optional) - Optional description (defaults to ddl_name).
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `transport_request` (string, optional) - Transport request number (required for transportable packages), not a task.

---

<a id="deleteddl-high-level-ddl"></a>
#### DeleteDdl (High-Level / Ddl)
**Description:** Deletes a CDS view (DDLS) or classic DDL view, recorded in the transport given.

**Source:** `src/handlers/ddl/high/handleDeleteDdl.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - DDL source name.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getddl-high-level-ddl"></a>
#### GetDdl (High-Level / Ddl)
**Description:** [read-only] Reads the current source code of a CDS view (DDLS) or classic DDL view, or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/ddl/high/handleGetDdl.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_name` (string, required) - DDL source name.
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updateddl-high-level-ddl"></a>
#### UpdateDdl (High-Level / Ddl)
**Description:** Updates the DDL source of an existing CDS view (DDLS) or classic DDL view, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/ddl/high/handleUpdateDdl.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after update. Default: false.
- `ddl_name` (string, required) - DDL source name.
- `ddl_source` (string, required) - Complete DDL source code.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-ddlx"></a>
### High-Level / Ddlx

<a id="activatemetadataextension-high-level-ddlx"></a>
#### ActivateMetadataExtension (High-Level / Ddlx)
**Description:** Activates a CDS metadata extension (DDLX), so its inactive version is in force.

**Source:** `src/handlers/ddlx/low/handleActivateMetadataExtension.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Metadata Extension name.

---

<a id="checkmetadataextension-high-level-ddlx"></a>
#### CheckMetadataExtension (High-Level / Ddlx)
**Description:** [read-only] Checks the syntax of a CDS metadata extension (DDLX).

**Source:** `src/handlers/ddlx/high/handleCheckMetadataExtension.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `name` (string, required) - Metadata extension name.
- `version` (string, optional (default: active), one of: `active`, `inactive`) - Which version to check: 'active' (default) or 'inactive', the unsaved one right after a write. This endpoint does not fall back to whichever exists.

---

<a id="createmetadataextension-high-level-ddlx"></a>
#### CreateMetadataExtension (High-Level / Ddlx)
**Description:** Creates a CDS metadata extension (DDLX), with its description, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/ddlx/high/handleCreateMetadataExtension.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after creation. Default: true
- `description` (string, optional) - Description
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `name` (string, required) - Metadata Extension name
- `package_name` (string, required) - Package name
- `transport_request` (string, optional) - Transport request number, not a task

---

<a id="updatemetadataextension-high-level-ddlx"></a>
#### UpdateMetadataExtension (High-Level / Ddlx)
**Description:** Updates the source code of an existing CDS metadata extension (DDLX), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/ddlx/high/handleUpdateMetadataExtension.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate after update. Default: true
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Metadata Extension name
- `source_code` (string, required) - New source code
- `transport_request` (string, optional) - Transport request number (required for transportable packages), not a task.

---

<a id="high-level-domain"></a>
### High-Level / Domain

<a id="activatedomain-high-level-domain"></a>
#### ActivateDomain (High-Level / Domain)
**Description:** Activates an ABAP domain (DOMA), so its inactive version is in force.

**Source:** `src/handlers/domain/low/handleActivateDomain.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `domain_name` (string, required) - Domain name.

---

<a id="checkdomain-high-level-domain"></a>
#### CheckDomain (High-Level / Domain)
**Description:** [read-only] Checks the syntax of an ABAP domain (DOMA).

**Source:** `src/handlers/domain/high/handleCheckDomain.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `domain_name` (string, required) - Domain name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="createdomain-high-level-domain"></a>
#### CreateDomain (High-Level / Domain)
**Description:** Creates an ABAP domain (DOMA), with its data type, length, decimals, conversion exit, value table and fixed values, recorded in the transport given.

**Source:** `src/handlers/domain/high/handleCreateDomain.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional (default: true)) - (optional) Activate domain after creation (default: true)
- `conversion_exit` (string, optional) - (optional) Conversion exit routine name (without CONVERSION_EXIT_ prefix)
- `datatype` (string, optional (default: CHAR)) - (optional) Data type: CHAR, NUMC, DATS, TIMS, DEC, INT1, INT2, INT4, INT8, CURR, QUAN, etc.
- `decimals` (number, optional (default: 0)) - (optional) Decimal places (for DEC, CURR, QUAN types)
- `description` (string, optional) - (optional) Domain description. If not provided, domain_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `domain_name` (string, required) - Domain name.
- `fixed_values` (array, optional) - (optional) Array of fixed values for domain value range
- `length` (number, optional (default: 100)) - (optional) Field length (max depends on datatype)
- `lowercase` (boolean, optional (default: false)) - (optional) Allow lowercase input
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package the domain is created in.
- `sign_exists` (boolean, optional (default: false)) - (optional) Field has sign (+/-)
- `transport_request` (string, optional) - (optional) Transport request number, not a task. Required for transportable packages.
- `value_table` (string, optional) - (optional) Value table name for foreign key relationship

---

<a id="deletedomain-high-level-domain"></a>
#### DeleteDomain (High-Level / Domain)
**Description:** Deletes an ABAP domain (DOMA), recorded in the transport given.

**Source:** `src/handlers/domain/high/handleDeleteDomain.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `domain_name` (string, required) - Domain name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getdomain-high-level-domain"></a>
#### GetDomain (High-Level / Domain)
**Description:** [read-only] Reads an ABAP domain (DOMA) at the version asked, with its data type, length, output format, value table, fixed values, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/domain/high/handleGetDomain.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `domain_name` (string, required) - Domain name.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatedomain-high-level-domain"></a>
#### UpdateDomain (High-Level / Domain)
**Description:** Updates the data type, length, decimals, conversion exit, value table and fixed values of an existing ABAP domain (DOMA), replacing them whole.

**Source:** `src/handlers/domain/high/handleUpdateDomain.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional (default: true)) - Activate domain after update (default: true)
- `conversion_exit` (string, optional) - Conversion exit routine name (without CONVERSION_EXIT_ prefix)
- `datatype` (string, optional) - Data type: CHAR, NUMC, DATS, TIMS, DEC, INT1, INT2, INT4, INT8, CURR, QUAN, etc.
- `decimals` (number, optional) - Decimal places (for DEC, CURR, QUAN types)
- `description` (string, optional) - New domain description (optional)
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `domain_name` (string, required) - Domain name to update
- `fixed_values` (array, optional) - Array of fixed values for domain value range
- `length` (number, optional) - Field length (max depends on datatype)
- `lowercase` (boolean, optional) - Allow lowercase input
- `package_name` (string, required) - Package name
- `sign_exists` (boolean, optional) - Field has sign (+/-)
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.
- `value_table` (string, optional) - Value table name for foreign key relationship

---

<a id="high-level-function"></a>
### High-Level / Function

<a id="activatefunctiongroup-high-level-function"></a>
#### ActivateFunctionGroup (High-Level / Function)
**Description:** Activates an ABAP function group (FUGR), so its inactive version is in force.

**Source:** `src/handlers/function/low/handleActivateFunctionGroup.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name.

---

<a id="activatefunctionmodule-high-level-function"></a>
#### ActivateFunctionModule (High-Level / Function)
**Description:** Activates an ABAP function module (FUGR) of a function group (FUGR), so its inactive version is in force.

**Source:** `src/handlers/function/low/handleActivateFunctionModule.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, optional) - Function group name. Optional: without it, the group the repository search names.
- `function_module_name` (string, required) - Function module name.

---

<a id="checkfunctiongroup-high-level-function"></a>
#### CheckFunctionGroup (High-Level / Function)
**Description:** [read-only] Checks the syntax of an ABAP function group (FUGR).

**Source:** `src/handlers/function/high/handleCheckFunctionGroup.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `function_group_name` (string, required) - Function group name.
- `version` (string, optional, one of: `active`, `inactive`) - Omitted or "inactive": each part as you have it, a part without an inactive version checked as active. "active": the active main program, your other inactive parts checked too.

---

<a id="checkfunctionmodule-high-level-function"></a>
#### CheckFunctionModule (High-Level / Function)
**Description:** [read-only] Checks the syntax of an ABAP function module (FUGR) of a function group (FUGR).

**Source:** `src/handlers/function/high/handleCheckFunctionModule.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `function_group_name` (string, required) - Function group name containing the function module.
- `function_module_name` (string, required) - Function module name.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Default: active.

---

<a id="createfunctiongroup-high-level-function"></a>
#### CreateFunctionGroup (High-Level / Function)
**Description:** Creates an ABAP function group (FUGR), with its description, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/function/high/handleCreateFunctionGroup.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate function group after creation. Default: true. Set to false for batch operations.
- `description` (string, optional) - Function group description. If not provided, function_group_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name. Up to 26 characters.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="createfunctionmodule-high-level-function"></a>
#### CreateFunctionModule (High-Level / Function)
**Description:** Creates an ABAP function module (FUGR) in an existing function group (FUGR), with its description, recorded in the transport given.

**Source:** `src/handlers/function/high/handleCreateFunctionModule.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, optional) - Optional description for the function module
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Parent function group name
- `function_module_name` (string, required) - Function module name. Up to 30 characters.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="updatefunctiongroup-high-level-function"></a>
#### UpdateFunctionGroup (High-Level / Function)
**Description:** Updates the description of an existing ABAP function group (FUGR), recorded in the transport given.

**Source:** `src/handlers/function/high/handleUpdateFunctionGroup.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, required) - New description for the function group.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name. Must exist in the system.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="updatefunctionmodule-high-level-function"></a>
#### UpdateFunctionModule (High-Level / Function)
**Description:** Updates the source code of an existing ABAP function module (FUGR) in its function group (FUGR), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/function/high/handleUpdateFunctionModule.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate function module after source update. Default: false. Set to true to activate immediately.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, optional) - Function group name containing the function module. Optional: without it, the group the repository search names.
- `function_module_name` (string, required) - Function module name. Function module must already exist.
- `source_code` (string, required) - Complete ABAP function module source code, from FUNCTION to ENDFUNCTION.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable function modules.

---

<a id="high-level-function-group"></a>
### High-Level / Function Group

<a id="deletefunctiongroup-high-level-function-group"></a>
#### DeleteFunctionGroup (High-Level / Function Group)
**Description:** Deletes an ABAP function group (FUGR), recorded in the transport given.

**Source:** `src/handlers/function_group/high/handleDeleteFunctionGroup.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - FunctionGroup name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getfunctiongroup-high-level-function-group"></a>
#### GetFunctionGroup (High-Level / Function Group)
**Description:** [read-only] Reads the source of an ABAP function group (FUGR) — its main program (PROG), the function pool that includes the group's TOP and function-module includes (PROG) — or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/function_group/high/handleGetFunctionGroup.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, required) - FunctionGroup name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="high-level-function-include"></a>
### High-Level / Function Include

<a id="createfunctioninclude-high-level-function-include"></a>
#### CreateFunctionInclude (High-Level / Function Include)
**Description:** Creates an include (FUGR) in an existing ABAP function group (FUGR), with its description, recorded in the transport given.

**Source:** `src/handlers/function_include/high/handleCreateFunctionInclude.ts`

**Parameters:**
- `description` (string, optional) - Optional description for the include
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Parent function group name
- `include_name` (string, required) - Include name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletefunctioninclude-high-level-function-include"></a>
#### DeleteFunctionInclude (High-Level / Function Include)
**Description:** Deletes an include (FUGR) of an ABAP function group (FUGR), recorded in the transport given.

**Source:** `src/handlers/function_include/high/handleDeleteFunctionInclude.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name containing the include.
- `include_name` (string, required) - Include name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="updatefunctioninclude-high-level-function-include"></a>
#### UpdateFunctionInclude (High-Level / Function Include)
**Description:** Updates the source code of an existing include (FUGR) of an ABAP function group (FUGR), activating it when asked.

**Source:** `src/handlers/function_include/high/handleUpdateFunctionInclude.ts`

**Parameters:**
- `activate` (boolean, optional (default: false)) - Activate the include after the source update. Default: false. Set true to make the updated source the active version immediately.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group name containing the include.
- `include_name` (string, required) - Include name. Include must already exist.
- `source_code` (string, required) - Complete ABAP include source code.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable includes.

---

<a id="high-level-function-module"></a>
### High-Level / Function Module

<a id="deletefunctionmodule-high-level-function-module"></a>
#### DeleteFunctionModule (High-Level / Function Module)
**Description:** Deletes an ABAP function module (FUGR), recorded in the transport given.

**Source:** `src/handlers/function_module/high/handleDeleteFunctionModule.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, optional) - FunctionGroup name containing the function module. Optional: without it, the group the repository search names.
- `function_module_name` (string, required) - FunctionModule name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getfunctionmodule-high-level-function-module"></a>
#### GetFunctionModule (High-Level / Function Module)
**Description:** [read-only] Reads the current source code of an ABAP function module (FUGR), BAPI and RFC-enabled ones too, with its parameter signature, or its metadata. When part is metadata and function_group_name is given, with envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/function_module/high/handleGetFunctionModule.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `function_group_name` (string, optional) - Function group containing the function module. Optional: without it, the group the repository search names is read.
- `function_module_name` (string, required) - Function module name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="high-level-include"></a>
### High-Level / Include

<a id="activateinclude-high-level-include"></a>
#### ActivateInclude (High-Level / Include)
**Description:** Activates an ABAP include (PROG), so its inactive version is in force.

**Source:** `src/handlers/include/low/handleActivateInclude.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_name` (string, required) - Include name.

---

<a id="createinclude-high-level-include"></a>
#### CreateInclude (High-Level / Include)
**Description:** Creates an ABAP include (PROG), with its description and the comment header SAP writes into it, recorded in the transport given.

**Source:** `src/handlers/include/high/handleCreateInclude.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, optional) - Include description. If not provided, include_name is used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_name` (string, required) - Include name.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deleteinclude-high-level-include"></a>
#### DeleteInclude (High-Level / Include)
**Description:** Deletes an ABAP include (PROG), recorded in the transport given.

**Source:** `src/handlers/include/high/handleDeleteInclude.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_name` (string, required) - Include name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="updateinclude-high-level-include"></a>
#### UpdateInclude (High-Level / Include)
**Description:** Updates the source code of an existing ABAP include (PROG), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/include/high/handleUpdateInclude.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate the include after the write. Default: false.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_name` (string, required) - Include name. The include must already exist.
- `source_code` (string, required) - Complete ABAP source of the include.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="updateincludemetadata-high-level-include"></a>
#### UpdateIncludeMetadata (High-Level / Include)
**Description:** Updates the stored metadata of an existing ABAP include (PROG), replacing it whole, recorded in the transport given.

**Source:** `src/handlers/include/high/handleUpdateIncludeMetadata.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_name` (string, required) - Include name. The include must already exist.
- `metadata` (string, required) - The whole ADT metadata document of the include, as GetInclude part "metadata" returns it, with the changes made; it is sent as given and replaces the stored one.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-interface"></a>
### High-Level / Interface

<a id="activateinterface-high-level-interface"></a>
#### ActivateInterface (High-Level / Interface)
**Description:** Activates an ABAP interface (INTF), so its inactive version is in force.

**Source:** `src/handlers/interface/low/handleActivateInterface.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `interface_name` (string, required) - Interface name.

---

<a id="checkinterface-high-level-interface"></a>
#### CheckInterface (High-Level / Interface)
**Description:** [read-only] Checks the syntax of an ABAP interface (INTF).

**Source:** `src/handlers/interface/high/handleCheckInterface.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `interface_name` (string, required) - Interface name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check — it goes into the checkrun body as chkrun:version, as ADT sends it. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="createinterface-high-level-interface"></a>
#### CreateInterface (High-Level / Interface)
**Description:** Creates an ABAP interface (INTF), with its description, recorded in the transport given.

**Source:** `src/handlers/interface/high/handleCreateInterface.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, optional) - Interface description. If not provided, interface_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `interface_name` (string, required) - Interface name.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deleteinterface-high-level-interface"></a>
#### DeleteInterface (High-Level / Interface)
**Description:** Deletes an ABAP interface (INTF), recorded in the transport given.

**Source:** `src/handlers/interface/high/handleDeleteInterface.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `interface_name` (string, required) - Interface name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getinterface-high-level-interface"></a>
#### GetInterface (High-Level / Interface)
**Description:** [read-only] Reads the current source code of an ABAP interface (INTF), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/interface/high/handleGetInterface.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `interface_name` (string, required) - Interface name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updateinterface-high-level-interface"></a>
#### UpdateInterface (High-Level / Interface)
**Description:** Updates the source code of an existing ABAP interface (INTF), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/interface/high/handleUpdateInterface.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate interface after update. Default: true.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `interface_name` (string, required) - Interface name. Must exist in the system.
- `source_code` (string, required) - Complete ABAP interface source code with INTERFACE...ENDINTERFACE section.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="high-level-message-class"></a>
### High-Level / Message Class

<a id="createmessageclass-high-level-message-class"></a>
#### CreateMessageClass (High-Level / Message Class)
**Description:** Creates an ABAP message class (MSAG), with its description, recorded in the transport given.

**Source:** `src/handlers/message_class/high/handleCreateMessageClass.ts`

**Parameters:**
- `description` (string, optional) - (optional) Short description. If not provided, message_class_name is used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `message_class_name` (string, required) - Message class name.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - (optional) Transport request number, not a task. Required for transportable packages.

---

<a id="createmessageclassmessage-high-level-message-class"></a>
#### CreateMessageClassMessage (High-Level / Message Class)
**Description:** Creates a message in an existing ABAP message class (MSAG), with its number, text and self-explanatory flag, recorded in the transport given.

**Source:** `src/handlers/message_class/high/handleCreateMessageClassMessage.ts`

**Parameters:**
- `description` (string, optional) - (optional) Long description for the message.
- `message_class_name` (string, required) - Parent message class name.
- `msgno` (string, required) - Message number (e.g., "001").
- `msgtext` (string, required) - Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` (boolean, optional (default: false)) - (optional) Mark the message as self-explanatory (no long text needed). Default: false.
- `transport_request` (string, optional) - (optional) Transport request number, not a task. Required for transportable objects.

---

<a id="deletemessageclass-high-level-message-class"></a>
#### DeleteMessageClass (High-Level / Message Class)
**Description:** Deletes an ABAP message class (MSAG) with all its messages, recorded in the transport given.

**Source:** `src/handlers/message_class/high/handleDeleteMessageClass.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `message_class_name` (string, required) - Message class name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects, optional for local ones.

---

<a id="deletemessageclassmessage-high-level-message-class"></a>
#### DeleteMessageClassMessage (High-Level / Message Class)
**Description:** Deletes one message, by its number, from an ABAP message class (MSAG), keeping the class (CLAS) and its other messages.

**Source:** `src/handlers/message_class/high/handleDeleteMessageClassMessage.ts`

**Parameters:**
- `message_class_name` (string, required) - Parent message class name.
- `msgno` (string, required) - Message number to delete (e.g., "001").
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects, optional for local ones.

---

<a id="getmessageclass-high-level-message-class"></a>
#### GetMessageClass (High-Level / Message Class)
**Description:** [read-only] Reads an ABAP message class (MSAG): its messages with their numbers and texts, and its master language. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/message_class/high/handleGetMessageClass.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `message_class_name` (string, required) - Message class name.

---

<a id="getmessageclassmessage-high-level-message-class"></a>
#### GetMessageClassMessage (High-Level / Message Class)
**Description:** [read-only] Reads one message of an ABAP message class (MSAG) at its active version, with its number, text, self-explanatory and long-text flags, last changer and change time. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/message_class/high/handleGetMessageClassMessage.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `message_class_name` (string, required) - Parent message class name.
- `msgno` (string, required) - Message number (e.g., "001").

---

<a id="updatemessageclass-high-level-message-class"></a>
#### UpdateMessageClass (High-Level / Message Class)
**Description:** Updates the description of an existing ABAP message class (MSAG), recorded in the transport given.

**Source:** `src/handlers/message_class/high/handleUpdateMessageClass.ts`

**Parameters:**
- `description` (string, required) - New short description for the message class.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `message_class_name` (string, required) - Message class name.
- `transport_request` (string, optional) - (optional) Transport request number, not a task. Required for transportable objects.

---

<a id="updatemessageclassmessage-high-level-message-class"></a>
#### UpdateMessageClassMessage (High-Level / Message Class)
**Description:** Updates the text and flags of a message in an ABAP message class (MSAG), creating the message when the class (CLAS) lacks it, recorded in the transport given.

**Source:** `src/handlers/message_class/high/handleUpdateMessageClassMessage.ts`

**Parameters:**
- `description` (string, optional) - (optional) Long description for the message.
- `message_class_name` (string, required) - Parent message class name.
- `msgno` (string, required) - Message number (e.g., "001").
- `msgtext` (string, required) - New message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` (boolean, optional) - (optional) Mark the message as self-explanatory.
- `transport_request` (string, optional) - (optional) Transport request number, not a task. Required for transportable objects.

---

<a id="high-level-metadata-extension"></a>
### High-Level / Metadata Extension

<a id="deletemetadataextension-high-level-metadata-extension"></a>
#### DeleteMetadataExtension (High-Level / Metadata Extension)
**Description:** Deletes a CDS metadata extension (DDLX), recorded in the transport given.

**Source:** `src/handlers/metadata_extension/high/handleDeleteMetadataExtension.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `metadata_extension_name` (string, required) - MetadataExtension name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getmetadataextension-high-level-metadata-extension"></a>
#### GetMetadataExtension (High-Level / Metadata Extension)
**Description:** [read-only] Reads the current source code of a CDS metadata extension (DDLX), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/metadata_extension/high/handleGetMetadataExtension.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `metadata_extension_name` (string, required) - MetadataExtension name.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="high-level-package"></a>
### High-Level / Package

<a id="checkpackage-high-level-package"></a>
#### CheckPackage (High-Level / Package)
**Description:** [read-only] Checks the syntax of an ABAP package (DEVC).

**Source:** `src/handlers/package/high/handleCheckPackage.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `package_name` (string, required) - Package name.
- `super_package` (string, optional) - Optional, and not read by the check endpoint — see CheckPackageLow. Requiring it refused the call before any request was made, for a package with no parent.

---

<a id="createpackage-high-level-package"></a>
#### CreatePackage (High-Level / Package)
**Description:** Creates a new ABAP package (DEVC) under a super package, with its type, software component, transport layer and description.

**Source:** `src/handlers/package/high/handleCreatePackage.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `application_component` (string, optional) - Application component (optional, e.g., BC-ABA)
- `description` (string, optional) - Package description. If not provided, package_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `package_type` (string, optional (default: development), one of: `development`, `structure`) - Package type: 'development' (default) or 'structure'
- `record_changes` (boolean, optional) - Enable change recording for the package. Required for transportable packages. Default: false.
- `software_component` (string, optional) - Software component. If not provided, SAP will set a default.
- `super_package` (string, optional) - Optional: the package this package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `transport_layer` (string, optional) - Transport layer. Required for transportable packages.
- `transport_request` (string, optional) - Transport request number, not a task. Required if the package is transportable.

---

<a id="deletepackage-high-level-package"></a>
#### DeletePackage (High-Level / Package)
**Description:** Deletes an ABAP package (DEVC), recorded in the transport given.

**Source:** `src/handlers/package/high/handleDeletePackage.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `force_new_connection` (boolean, optional) - Force creation of a new connection (bypass cache). Useful when package was locked/unlocked and needs to be deleted in a fresh session. Default: false.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getpackage-high-level-package"></a>
#### GetPackage (High-Level / Package)
**Description:** [read-only] Reads an ABAP package (DEVC) at the version asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/package/high/handleGetPackage.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `package_name` (string, required) - Package name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatepackage-high-level-package"></a>
#### UpdatePackage (High-Level / Package)
**Description:** Updates the description of an existing ABAP package (DEVC), recorded in the transport given.

**Source:** `src/handlers/package/high/handleUpdatePackage.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, required) - New description for the package.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` (string, required) - Package name. Package must already exist.
- `transport_request` (string, optional) - Transport request number (required for transportable packages), not a task.

---

<a id="high-level-program"></a>
### High-Level / Program

<a id="activateprogram-high-level-program"></a>
#### ActivateProgram (High-Level / Program)
**Description:** Activates an ABAP program (report (PROG)), so its inactive version is in force.

**Source:** `src/handlers/program/low/handleActivateProgram.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Program name.

---

<a id="checkprogram-high-level-program"></a>
#### CheckProgram (High-Level / Program)
**Description:** [read-only] Checks the syntax of an ABAP program (PROG) or report.

**Source:** `src/handlers/program/high/handleCheckProgram.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `program_name` (string, required) - Program name.
- `version` (string, optional, one of: `active`, `inactive`) - Omitted or "inactive": each part as you have it, a part without an inactive version checked as active. "active": the active main program, your other inactive parts checked too.

---

<a id="createprogram-high-level-program"></a>
#### CreateProgram (High-Level / Program)
**Description:** Creates an executable ABAP program (PROG) or report, with its description and application area, recorded in the transport given.

**Source:** `src/handlers/program/high/handleCreateProgram.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `application` (string, optional) - Application area (e.g., 'S' for System, 'M' for Materials Management). Default: '*'
- `description` (string, optional) - Program description. If not provided, program_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `program_name` (string, required) - Program name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deleteprogram-high-level-program"></a>
#### DeleteProgram (High-Level / Program)
**Description:** Deletes an ABAP program (PROG) or report, recorded in the transport given.

**Source:** `src/handlers/program/high/handleDeleteProgram.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Program name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getprogram-high-level-program"></a>
#### GetProgram (High-Level / Program)
**Description:** [read-only] Reads the current source code of an ABAP program (PROG) or report, on ABAP Cloud one of SAP's standard programs, or its metadata. Each include of the program is an object of its own, with a read tool of its own. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/program/high/handleGetProgram.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `program_name` (string, required) - Program name.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updateprogram-high-level-program"></a>
#### UpdateProgram (High-Level / Program)
**Description:** Updates the source code of an existing ABAP program (PROG) or report, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/program/high/handleUpdateProgram.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate program after source update. Default: false. Set to true to activate immediately, or use ActivateObject for batch activation.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Program name. Program must already exist.
- `source_code` (string, required) - Complete ABAP program source code.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-script-run"></a>
### High-Level / Script Run

<a id="runscript-high-level-script-run"></a>
#### RunScript (High-Level / Script Run)
**Description:** Runs JavaScript in QuickJS with access to the session's MCP tools, including resource tools when available. In the program, mcp.call(name, args) calls a tool and resolves to its result: where structuredContent.answer.data is there, read it, as the text in content may name the same things otherwise; every tool of the session is callable but the session-bound ones (long and leftover sessions, the debugger batch), the background-run tools and the script tools, except that the program may start a script and wait for it, down to the server's nesting depth. Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs. A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit. A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.

**Source:** `src/handlers/script_run/handleRunScript.ts`

**Prompt:** the `analysis-call-graph`, `analysis-classes`, `analysis-code-facts`, `analysis-corpus`, `analysis-dependency-graph`, `analysis-development`, `analysis-examine-change-script`, `analysis-excerpt`, `analysis-explain-development-script`, `analysis-impact`, `analysis-read-sapscript-form`, `analysis-write-specification-script`, `workaround-class-enhancement-script`, `workaround-field-catalog-script`, `workaround-logs-script`, `workaround-texts-script`, `workaround-transport-keys-script`, `workaround-version-history-script` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `args` (object, optional) - A JSON object the program reads as the global args, with either script or script_uri; absent, args is {}.
- `script` (string, optional) - The program's body, run as an async function: mcp.call(name, args) calls a tool of this session and resolves to the tool's result; the value the body gives back with return is the run's result.
- `script_uri` (string, optional) - The uri WriteScript gave, or of another resource of kind script (WriteResource with kind script gives one, ListResources lists them), or another script URI the server's store reads. Supply either script or script_uri.
- `wait` (boolean, optional) - Absent or true: the call waits and answers once the run ended, with the run as it ended (its state, result or error, calls and log); the client's per-tool time limit bounds that wait, and a call cut by it stops its run. false: the call answers as soon as the run started, with its handle; the run goes on, and its handle reads it.

---

<a id="runscripts-high-level-script-run"></a>
#### RunScripts (High-Level / Script Run)
**Description:** Runs several JavaScript programs in QuickJS in parallel, each with its own sessions of the MCP tools, until all have ended. In the program, mcp.call(name, args) calls a tool and resolves to its result: where structuredContent.answer.data is there, read it, as the text in content may name the same things otherwise; every tool of the session is callable but the session-bound ones (long and leftover sessions, the debugger batch), the background-run tools and the script tools, except that the program may start a script and wait for it, down to the server's nesting depth. Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs. A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit. A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.

**Source:** `src/handlers/script_run/handleRunScripts.ts`

**Parameters:**
- `runs` (array, required) - The programs to run, at least one, each with script or script_uri and args; the result lists their runs in this order.

---

<a id="high-level-service-binding"></a>
### High-Level / Service Binding

<a id="activateservicebinding-high-level-service-binding"></a>
#### ActivateServiceBinding (High-Level / Service Binding)
**Description:** Activates an OData service binding (SRVB), so its inactive version is in force.

**Source:** `src/handlers/service_binding/low/handleActivateServiceBinding.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Service binding name.

---

<a id="createservicebinding-high-level-service-binding"></a>
#### CreateServiceBinding (High-Level / Service Binding)
**Description:** Creates an OData V2 or V4 service binding (SRVB), UI or Web API, for a service definition (SRVD), with its service name and version.

**Source:** `src/handlers/service_binding/high/handleCreateServiceBinding.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional (default: true)) - Activate the service binding after create, then read its service group. Default: true.
- `binding_variant` (string, optional (default: ODATA_V4_UI), one of: `ODATA_V2_UI`, `ODATA_V2_WEB_API`, `ODATA_V4_UI`, `ODATA_V4_WEB_API`) - Service binding variant. ODATA_V4_UI = OData V4 for Fiori Elements, ODATA_V4_WEB_API = OData V4 Web API, ODATA_V2_UI = OData V2 for Fiori Elements, ODATA_V2_WEB_API = OData V2 Web API.
- `description` (string, optional) - Optional description. Defaults to service_binding_name when omitted.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - ABAP package name.
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Accepted for backward compatibility; no longer affects the answer, which is always the structured write result.
- `service_binding_name` (string, required) - Service binding name.
- `service_definition_name` (string, required) - Referenced service definition name.
- `service_name` (string, optional) - Published service name. Default: service_binding_name if omitted.
- `service_version` (string, optional) - Published service version. Default: 0001.
- `transport_request` (string, optional) - Optional transport request for transport checks.

---

<a id="deleteservicebinding-high-level-service-binding"></a>
#### DeleteServiceBinding (High-Level / Service Binding)
**Description:** Deletes an OData service binding (SRVB), recorded in the transport given.

**Source:** `src/handlers/service_binding/high/handleDeleteServiceBinding.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Accepted for backward compatibility; no longer affects the answer, which is always the structured deletion result.
- `service_binding_name` (string, required) - Service binding name to delete.
- `transport_request` (string, optional) - Optional transport request for deletion transport flow.

---

<a id="getservicebinding-high-level-service-binding"></a>
#### GetServiceBinding (High-Level / Service Binding)
**Description:** [read-only] Reads an OData service binding (SRVB) at its active version, with its binding definition, or its package (DEVC), person responsible and description, in the format asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_binding/high/handleGetServiceBinding.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...).
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Preferred response format. "json" requests JSON from endpoint, "xml" parses XML payload, "plain" returns raw text.
- `service_binding_name` (string, required) - Service binding name. Case-insensitive.

---

<a id="listservicebindingtypes-high-level-service-binding"></a>
#### ListServiceBindingTypes (High-Level / Service Binding)
**Description:** [read-only] Lists the service binding (SRVB) types the system offers, such as OData V2 and OData V4, in the format asked. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_binding/high/handleListServiceBindingTypes.ts`

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Shape of the answer: the document as the server sent it, the same parsed, or a flat list of the type names.

---

<a id="updateservicebinding-high-level-service-binding"></a>
#### UpdateServiceBinding (High-Level / Service Binding)
**Description:** Updates the publication state of an existing OData service binding (SRVB), publishing or unpublishing its service.

**Source:** `src/handlers/service_binding/high/handleUpdateServiceBinding.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `binding_variant` (string, required (default: ODATA_V4_UI), one of: `ODATA_V2_UI`, `ODATA_V2_WEB_API`, `ODATA_V4_UI`, `ODATA_V4_WEB_API`) - Service binding variant. Determines OData version for publish/unpublish routing.
- `desired_publication_state` (string, required, one of: `published`, `unpublished`, `unchanged`) - Target publication state.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `response_format` (string, optional (default: xml), one of: `xml`, `json`, `plain`) - Accepted for backward compatibility; no longer affects the answer, which is always the structured write result.
- `service_binding_name` (string, required) - Service binding name to update.
- `service_name` (string, required) - Published service name, from the binding. Required: an OData V2 publication job resolves the service by name and version and refuses without them. Ignored for V4, where the request names its target on its own.
- `service_version` (string, optional) - Published service version. Default 0001. Used by an OData V2 publication job together with the service name; ignored for V4.

---

<a id="validateservicebinding-high-level-service-binding"></a>
#### ValidateServiceBinding (High-Level / Service Binding)
**Description:** [read-only] Validates a new OData service binding (SRVB) for a service definition (SRVD), in the package (DEVC) and version given, by SAP's transport check of its name and package.

**Source:** `src/handlers/service_binding/high/handleValidateServiceBinding.ts`

**Parameters:**
- `description` (string, optional) - Optional description used during validation.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` (string, required) - ABAP package of the binding, which the validation checks.
- `service_binding_name` (string, required) - Service binding name to validate.
- `service_binding_version` (string, optional) - Service binding version (for example: 1.0). Accepted for backward compatibility; the transport check this now runs does not read it.
- `service_definition_name` (string, required) - Service definition linked to binding. Accepted for backward compatibility; the transport check this now runs does not read it.

---

<a id="high-level-service-definition"></a>
### High-Level / Service Definition

<a id="activateservicedefinition-high-level-service-definition"></a>
#### ActivateServiceDefinition (High-Level / Service Definition)
**Description:** Activates a service definition (SRVD), so its inactive version is in force.

**Source:** `src/handlers/service_definition/low/handleActivateServiceDefinition.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Service definition name.

---

<a id="createservicedefinition-high-level-service-definition"></a>
#### CreateServiceDefinition (High-Level / Service Definition)
**Description:** Creates a service definition (SRVD) exposing CDS views (DDLS) as an OData service, with its source code when given, activating it when asked.

**Source:** `src/handlers/service_definition/high/handleCreateServiceDefinition.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate service definition after creation. Default: true.
- `description` (string, optional) - Service definition description. If not provided, service_definition_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `service_definition_name` (string, required) - Service definition name.
- `source_code` (string, optional) - Service definition source code (optional). If not provided, a minimal template will be created.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deleteservicedefinition-high-level-service-definition"></a>
#### DeleteServiceDefinition (High-Level / Service Definition)
**Description:** Deletes a service definition (SRVD), recorded in the transport given.

**Source:** `src/handlers/service_definition/high/handleDeleteServiceDefinition.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `service_definition_name` (string, required) - ServiceDefinition name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getservicedefinition-high-level-service-definition"></a>
#### GetServiceDefinition (High-Level / Service Definition)
**Description:** [read-only] Reads the current source code of a service definition (SRVD), or its metadata. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/service_definition/high/handleGetServiceDefinition.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `service_definition_name` (string, required) - ServiceDefinition name.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updateservicedefinition-high-level-service-definition"></a>
#### UpdateServiceDefinition (High-Level / Service Definition)
**Description:** Updates the source code of an existing service definition (SRVD), activating it when asked, recorded in the transport given.

**Source:** `src/handlers/service_definition/high/handleUpdateServiceDefinition.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate service definition after update. Default: true.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `service_definition_name` (string, required) - Service definition name. Must exist in the system.
- `source_code` (string, required) - Complete service definition source code.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="high-level-source"></a>
### High-Level / Source

<a id="updatesourcepart-high-level-source"></a>
#### UpdateSourcePart (High-Level / Source)
**Description:** Updates ABAP source in parts by unified diffs. Copy include, source_hash and include-relative first_line/last_line from the source-part read; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.

**Source:** `src/handlers/source/high/handleUpdateSourcePart.ts`

**Parameters:**
- `activate` (boolean, optional (default: false))
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `edits` (array, required) - At least one edit.
- `function_group` (string, optional) - The function group of a FUGR/FF; without it, the group the repository search names.
- `include` (string, required)
- `object_name` (string, required)
- `object_type` (string, required, one of: `CLAS/OC`, `INTF/OI`, `PROG/P`, `PROG/I`, `FUGR/F`, `FUGR/FF`)
- `source_hash` (string, required)
- `transport_request` (string, optional) - Transport request (not task), required for transportable packages.
- `version` (string, optional (default: active), one of: `active`, `inactive`) - Inactive for your own unactivated change.

**On ABAP Cloud (`cloud`):** Updates ABAP source in parts by unified diffs. Copy include, source_hash and include-relative first_line/last_line from the source-part read; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.

**Parameters (`cloud`):**
- `activate` (boolean, optional (default: false))
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `edits` (array, required) - At least one edit.
- `function_group` (string, optional) - The function group of a FUGR/FF; without it, the group the repository search names.
- `include` (string, required)
- `object_name` (string, required)
- `object_type` (string, required, one of: `CLAS/OC`, `INTF/OI`, `FUGR/F`, `FUGR/FF`)
- `source_hash` (string, required)
- `transport_request` (string, optional) - Transport request (not task), required for transportable packages.
- `version` (string, optional (default: active), one of: `active`, `inactive`) - Inactive for your own unactivated change.

---

<a id="high-level-structure"></a>
### High-Level / Structure

<a id="activatestructure-high-level-structure"></a>
#### ActivateStructure (High-Level / Structure)
**Description:** Activates an ABAP structure (TABL), so its inactive version is in force.

**Source:** `src/handlers/structure/low/handleActivateStructure.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `structure_name` (string, required) - Structure name.

---

<a id="checkstructure-high-level-structure"></a>
#### CheckStructure (High-Level / Structure)
**Description:** [read-only] Checks the syntax of an ABAP structure (TABL) as stored or as the source given.

**Source:** `src/handlers/structure/high/handleCheckStructure.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_code` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `structure_name` (string, required) - Structure name.
- `version` (string, optional, one of: `active`, `inactive`) - Version to check: 'active' or 'inactive'. Without `version` the active version is checked.

---

<a id="createstructure-high-level-structure"></a>
#### CreateStructure (High-Level / Structure)
**Description:** Creates an ABAP structure (TABL), with its description, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/structure/high/handleCreateStructure.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate structure after creation. Default: true. Set to false for batch operations (activate multiple objects later).
- `description` (string, optional) - Structure description. If not provided, structure_name will be used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `fields` (array, required) - Does not reach creation — the shipped create endpoint posts a metadata document only. Use UpdateStructure (with ddl_code) after creating to set the fields.
- `includes` (array, optional) - Does not reach creation — see `fields`. Use UpdateStructure (with ddl_code) after creating to set includes.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `structure_name` (string, required) - Structure name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletestructure-high-level-structure"></a>
#### DeleteStructure (High-Level / Structure)
**Description:** Deletes an ABAP structure (TABL), recorded in the transport given.

**Source:** `src/handlers/structure/high/handleDeleteStructure.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `structure_name` (string, required) - Structure name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="getstructure-high-level-structure"></a>
#### GetStructure (High-Level / Structure)
**Description:** [read-only] Reads an ABAP structure (TABL) at the version asked, with its source code, or its package (DEVC), person responsible and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/structure/high/handleGetStructure.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `structure_name` (string, required) - Structure name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatestructure-high-level-structure"></a>
#### UpdateStructure (High-Level / Structure)
**Description:** Updates the DDL source of an existing ABAP structure (TABL), which defines its components, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/structure/high/handleUpdateStructure.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate structure after source update. Default: true.
- `ddl_code` (string, required) - Complete DDL source code for structure. Example: '@EndUserText.label : \'My Structure\' @AbapCatalog.tableCategory : #TRANSPARENT define structure zz_s_test_001 { client : abap.clnt not null; id : abap.char(10); name : abap.char(255); }'
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `structure_name` (string, required) - Structure name. Structure must already exist.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="high-level-system"></a>
### High-Level / System

<a id="getpackagetree-high-level-system"></a>
#### GetPackageTree (High-Level / System)
**Description:** [read-only] Reads the whole hierarchy of one or more ABAP packages (DEVC): each package with its subpackages and their objects, down to the last level. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Source:** `src/handlers/system/high/handleGetPackageTree.ts`

**Parameters:**
- `background` (boolean, optional) - Default false: the call answers the result itself, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; GetBackgroundRun answers its result once, and DiscardBackgroundRun cancels it while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.
- `debug` (boolean, optional (default: false)) - Include diagnostic metadata in response (counts, types, hierarchy info). Default: false
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include_descriptions` (boolean, optional (default: false)) - Include each object's description in the response. The package metadata and the walk's levels are then read as single requests, several at a time, rather than in ADT batch envelopes. Default: false
- `include_subpackages` (boolean, optional (default: true)) - Include subpackages recursively in the tree. If false, subpackages are shown as first-level objects but not recursively expanded. Default: true
- `max_depth` (integer, optional) - Maximum depth for recursive package traversal. Absent: every level.
- `package_name` (string, optional) - Package name (give this or package_names)
- `package_names` (array, optional) - Several package names, read together (give this or package_name)

---

<a id="runtimecreateprofilertraceparameters-high-level-system"></a>
#### RuntimeCreateProfilerTraceParameters (High-Level / System)
**Description:** Creates the parameters of an ABAP profiler trace, scheduling it for a later profiled run of a class (CLAS) or a report (PROG).

**Source:** `src/handlers/system/high/handleRuntimeCreateProfilerTraceParameters.ts`

**Parameters:**
- `aggregate` (boolean, optional)
- `all_db_events` (boolean, optional)
- `all_dynpro_events` (boolean, optional)
- `all_internal_table_events` (boolean, optional)
- `all_misc_abap_statements` (boolean, optional)
- `all_procedural_units` (boolean, optional)
- `all_system_kernel_events` (boolean, optional)
- `amdp_trace` (boolean, optional)
- `description` (string, required) - Human-readable trace description.
- `explicit_on_off` (boolean, optional)
- `max_size_for_trace_file` (number, optional)
- `max_time_for_tracing` (number, optional)
- `sql_trace` (boolean, optional)
- `with_rfc_tracing` (boolean, optional)

---

<a id="runtimerunclass-high-level-system"></a>
#### RuntimeRunClass (High-Level / System)
**Description:** Runs an ABAP class (CLAS) implementing if_oo_adt_classrun and gives its console output, under the ABAP profiler when asked.

**Source:** `src/handlers/system/high/handleRuntimeRunClass.ts`

**Parameters:**
- `aggregate` (boolean, optional)
- `all_db_events` (boolean, optional)
- `all_dynpro_events` (boolean, optional)
- `all_internal_table_events` (boolean, optional)
- `all_misc_abap_statements` (boolean, optional)
- `all_procedural_units` (boolean, optional)
- `all_system_kernel_events` (boolean, optional)
- `amdp_trace` (boolean, optional)
- `background` (boolean, optional) - When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.
- `class_name` (string, required) - ABAP class name to execute.
- `description` (string, optional) - Profiler trace description (only used when profile=true).
- `explicit_on_off` (boolean, optional)
- `max_size_for_trace_file` (number, optional)
- `max_time_for_tracing` (number, optional)
- `profile` (boolean, optional) - When true, schedules a profiler trace and runs the class under it; the answer carries profiler_id (the scheduled trace parameters) and object_name (the name SAP gives the run's trace entries). SAP writes the trace after the run, and a trace entry carries no profiler id: the run's trace is the newest entry of RuntimeListProfilerTraceFiles for that object_name and your user that appeared after this call. Another run of the same class by the same user in between cannot be told apart. Read the trace with RuntimeGetProfilerTraceData or RuntimeAnalyzeProfilerTrace. No timestamp is answered. Default false.
- `sql_trace` (boolean, optional)
- `with_rfc_tracing` (boolean, optional)

---

<a id="runtimerunprogram-high-level-system"></a>
#### RuntimeRunProgram (High-Level / System)
**Description:** Runs an ABAP report (PROG) and gives its output, under the ABAP profiler when asked.

**Source:** `src/handlers/system/high/handleRuntimeRunProgram.ts`

**Parameters:**
- `aggregate` (boolean, optional)
- `all_db_events` (boolean, optional)
- `all_dynpro_events` (boolean, optional)
- `all_internal_table_events` (boolean, optional)
- `all_misc_abap_statements` (boolean, optional)
- `all_procedural_units` (boolean, optional)
- `all_system_kernel_events` (boolean, optional)
- `amdp_trace` (boolean, optional)
- `background` (boolean, optional) - When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.
- `description` (string, optional) - Profiler trace description (only used when profile=true).
- `explicit_on_off` (boolean, optional)
- `max_size_for_trace_file` (number, optional)
- `max_time_for_tracing` (number, optional)
- `profile` (boolean, optional) - When true, run with the profiler. Default false. Trace must be located afterwards via RuntimeListProfilerTraceFiles — program execution does not return traceId synchronously.
- `program_name` (string, required) - ABAP program name to execute.
- `sql_trace` (boolean, optional)
- `with_rfc_tracing` (boolean, optional)

---

<a id="high-level-table"></a>
### High-Level / Table

<a id="activatetable-high-level-table"></a>
#### ActivateTable (High-Level / Table)
**Description:** Activates an ABAP database table (TABL), so its inactive version is in force.

**Source:** `src/handlers/table/low/handleActivateTable.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `table_name` (string, required) - Table name.

---

<a id="checktable-high-level-table"></a>
#### CheckTable (High-Level / Table)
**Description:** [read-only] Checks the syntax of an ABAP database table (TABL) as stored or as the source given.

**Source:** `src/handlers/table/high/handleCheckTable.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `ddl_code` (string, optional) - Optional: DDL source code to validate instead of the saved version.
- `table_name` (string, required) - Table name.
- `version` (string, optional, one of: `active`, `inactive`, `new`) - Version to check: 'active', 'inactive', or 'new'. Without `version` the active version is checked.

---

<a id="createtable-high-level-table"></a>
#### CreateTable (High-Level / Table)
**Description:** Creates an ABAP database table (TABL) by its name, recorded in the transport given.

**Source:** `src/handlers/table/high/handleCreateTable.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, optional) - Does not reach creation — the shipped create endpoint has no description field of its own. Use UpdateTable (with ddl_code) after creating to set the DDL source, which carries the description.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name
- `table_name` (string, required) - Table name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletetable-high-level-table"></a>
#### DeleteTable (High-Level / Table)
**Description:** Deletes an ABAP database table (TABL), recorded in the transport given.

**Source:** `src/handlers/table/high/handleDeleteTable.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `table_name` (string, required) - Table name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="gettable-high-level-table"></a>
#### GetTable (High-Level / Table)
**Description:** [read-only] Reads an ABAP database table (TABL) at the version asked, with its source code, or its package (DEVC), person responsible and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table/high/handleGetTable.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Structured answer:** `data.object`, `table_name`, `version` and `part` identify the read. Source returns `source_part` and whole-include `line_count`; metadata retains the XML and package when known; size returns include, bytes, lines, hash and optional ETag, without source text. Source ranges have inclusive one-based lines in the include; empty or unknown bounds are null. The SHA-256 hash covers the whole include exactly as received, even for a range.

**Parameters:**
- `end_line` (integer, optional) - Last line of the source to answer, included. Without it, to the last line.
- `envelope_handle` (string, optional) - Open read envelope handle.
- `part` (string, optional (default: source), one of: `source`, `metadata`, `size`) - The document to read: "source" (default) the source code, "metadata" the ADT metadata document (package, responsible, description, ...), "size" the size of the source alone, from the same one read: its address, version, bytes, lines, source_hash and the etag SAP sent, no text.
- `start_line` (integer, optional) - First line of the source to answer, from 1. Without it, from the first line.
- `table_name` (string, required) - Table name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatetable-high-level-table"></a>
#### UpdateTable (High-Level / Table)
**Description:** Updates the DDL source of an existing ABAP database table (TABL), which defines its key, components and delivery class, activating it when asked.

**Source:** `src/handlers/table/high/handleUpdateTable.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate table after source update. Default: true.
- `ddl_code` (string, required) - Complete DDL source code for table. Example: '@EndUserText.label : \'My Table\' @AbapCatalog.tableCategory : #TRANSPARENT define table ztst_table { key client : abap.clnt not null; key id : abap.char(10); name : abap.char(255); }'
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `table_name` (string, required) - Table name. Table must already exist.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if object is local or already in transport.

---

<a id="updatetablesettings-high-level-table"></a>
#### UpdateTableSettings (High-Level / Table)
**Description:** Updates the technical settings of an existing ABAP database table (TABL), its data class, size category, buffering and logging, each given over the stored one.

**Source:** `src/handlers/table/high/handleUpdateTableSettings.ts`

**Parameters:**
- `activate` (boolean, required) - true activates the table after the settings are written; false leaves them inactive.
- `buffering` (object, optional) - Buffering; each field given replaces the stored one.
- `data_class` (string, optional) - Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `load_unit` (string, optional) - Load unit.
- `logging_enabled` (boolean, optional) - Whether changes to the table data are logged.
- `sharing_type` (string, optional) - Sharing type.
- `size_category` (string, optional) - Size category, a digit from 0 to 9.
- `storage_type` (string, optional) - Storage type.
- `table_name` (string, required) - Table name. The table must already exist.
- `translation` (string, optional) - Translation value; the translation flags keep their stored values.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if the table is local or already in a transport request.

**On ABAP Cloud (`cloud`):** Updates the technical settings of an existing ABAP database table (TABL), its data class, size category, buffering and logging, each given over the stored one.

**Parameters (`cloud`):**
- `activate` (boolean, required) - true activates the table after the settings are written; false leaves them inactive.
- `buffering` (object, optional) - Buffering; each field given replaces the stored one.
- `data_class` (string, optional) - Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `is_writable_by_amdp` (boolean, optional) - true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.
- `load_unit` (string, optional) - Load unit.
- `logging_enabled` (boolean, optional) - Whether changes to the table data are logged.
- `sharing_type` (string, optional) - Sharing type.
- `size_category` (string, optional) - Size category, a digit from 0 to 9.
- `storage_type` (string, optional) - Storage type.
- `table_name` (string, required) - Table name. The table must already exist.
- `translation` (string, optional) - Translation value; the translation flags keep their stored values.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if the table is local or already in a transport request.

---

<a id="high-level-table-type"></a>
### High-Level / Table Type

<a id="activatetabletype-high-level-table-type"></a>
#### ActivateTableType (High-Level / Table Type)
**Description:** Activates an ABAP table type (TTYP), so its inactive version is in force.

**Source:** `src/handlers/table_type/low/handleActivateTableType.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `table_type_name` (string, required) - Table type name.

---

<a id="checktabletype-high-level-table-type"></a>
#### CheckTableType (High-Level / Table Type)
**Description:** [read-only] Checks an ABAP table type (TTYP) for errors and warnings.

**Source:** `src/handlers/table_type/high/handleCheckTableType.ts`

**Prompt:** the `check` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `table_type_name` (string, required) - Table type name.
- `version` (string, optional, one of: `active`, `inactive`) - Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.

---

<a id="createtabletype-high-level-table-type"></a>
#### CreateTableType (High-Level / Table Type)
**Description:** Creates an ABAP table type (TTYP), with the type it holds, its access type and primary key, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/table_type/high/handleCreateTableType.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `access_type` (string, optional, one of: `standard`, `sorted`, `hashed`, `index`, `notSpecified`) - Access type of the table (ttyp:accessType).
- `activate` (boolean, optional (default: true)) - Activate the table type after creation (default: true).
- `data_type` (string, optional) - Built-in data type of the row (ttyp:builtInType/ttyp:dataType).
- `decimals` (number, optional) - Decimal places of the built-in row type (ttyp:builtInType/ttyp:decimals).
- `description` (string, optional) - Table type description. When left out, table_type_name is used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `key_definition` (string, optional, one of: `standard`, `rowType`, `empty`, `notSpecified`) - Definition of the primary key (ttyp:primaryKey/ttyp:definition).
- `key_kind` (string, optional, one of: `unique`, `nonUnique`, `notSpecified`) - Kind of the primary key (ttyp:primaryKey/ttyp:kind).
- `length` (number, optional) - Length of the built-in row type (ttyp:builtInType/ttyp:length).
- `package_name` (string, required) - Package the table type is created in.
- `row_type_kind` (string, optional, one of: `predefinedAbapType`, `dictionaryType`, `refToPredefinedAbapType`, `refToDictionaryType`, `refToClassOrInterfaceType`, `rangeTypeOnPredefinedType`, `rangeTypeOnDataelement`) - Kind of the row type (ttyp:rowType/ttyp:typeKind).
- `row_type_name` (string, optional) - Dictionary type used as the row type (ttyp:rowType/ttyp:typeName).
- `table_type_name` (string, required) - Table type name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="deletetabletype-high-level-table-type"></a>
#### DeleteTableType (High-Level / Table Type)
**Description:** Deletes an ABAP table type (TTYP), recorded in the transport given.

**Source:** `src/handlers/table_type/high/handleDeleteTableType.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `table_type_name` (string, required) - Table type name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.

---

<a id="gettabletype-high-level-table-type"></a>
#### GetTableType (High-Level / Table Type)
**Description:** [read-only] Reads an ABAP table type (TTYP) at the version asked, with its element type, access, key, package (DEVC) and description. With envelope_handle, records the call under the next number for later execution; its result comes back with the others.

**Source:** `src/handlers/table_type/high/handleGetTableType.ts`

**Prompt:** the `get`, `update` prompts ask the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `envelope_handle` (string, optional) - Open read envelope handle.
- `table_type_name` (string, required) - Table type name.
- `version` (string, optional (default: active), one of: `active`, `inactive`, `workingArea`) - "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.

---

<a id="updatetabletype-high-level-table-type"></a>
#### UpdateTableType (High-Level / Table Type)
**Description:** Updates the definition of an existing ABAP table type (TTYP): its description, the type it holds, its access type and primary key, activating it when asked.

**Source:** `src/handlers/table_type/high/handleUpdateTableType.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `access_type` (string, optional, one of: `standard`, `sorted`, `hashed`, `index`, `notSpecified`) - Access type of the table (ttyp:accessType).
- `activate` (boolean, optional (default: true)) - Activate the table type after the update (default: true).
- `data_type` (string, optional) - Built-in data type of the row (ttyp:builtInType/ttyp:dataType).
- `decimals` (number, optional) - Decimal places of the built-in row type (ttyp:builtInType/ttyp:decimals).
- `description` (string, optional) - New table type description.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `key_definition` (string, optional, one of: `standard`, `rowType`, `empty`, `notSpecified`) - Definition of the primary key (ttyp:primaryKey/ttyp:definition).
- `key_kind` (string, optional, one of: `unique`, `nonUnique`, `notSpecified`) - Kind of the primary key (ttyp:primaryKey/ttyp:kind).
- `length` (number, optional) - Length of the built-in row type (ttyp:builtInType/ttyp:length).
- `row_type_kind` (string, optional, one of: `predefinedAbapType`, `dictionaryType`, `refToPredefinedAbapType`, `refToDictionaryType`, `refToClassOrInterfaceType`, `rangeTypeOnPredefinedType`, `rangeTypeOnDataelement`) - Kind of the row type (ttyp:rowType/ttyp:typeKind).
- `row_type_name` (string, optional) - Dictionary type used as the row type (ttyp:rowType/ttyp:typeName).
- `table_type_name` (string, required) - Table type name. The table type must already exist.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.

---

<a id="high-level-text-elements"></a>
### High-Level / Text Elements

<a id="updatetextelements-high-level-text-elements"></a>
#### UpdateTextElements (High-Level / Text Elements)
**Description:** Updates the text elements of an existing ABAP program (PROG), function group (FUGR) or class (CLAS), each part given replacing its stored one, activating the object when asked.

**Source:** `src/handlers/text_elements/high/handleUpdateTextElements.ts`

**Parameters:**
- `activate` (boolean, required) - true activates the object together with its text elements after the write; false leaves them inactive.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `headings` (object, optional) - The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.
- `object_kind` (string, required, one of: `program`, `function_group`, `class`) - Kind of object: program, function_group, class.
- `object_name` (string, required) - Name of the program, function group or class.
- `selections` (array, optional) - The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `symbols` (array, optional) - The text symbols: the whole list; symbols left out are deleted.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if the object is local or already in a transport request.

**On ABAP Cloud (`cloud`):** Updates the text elements of an existing ABAP function group (FUGR) or class (CLAS), each part given replacing its stored one, activating the object when asked.

**Parameters (`cloud`):**
- `activate` (boolean, required) - true activates the object together with its text elements after the write; false leaves them inactive.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `headings` (object, optional) - The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.
- `object_kind` (string, required, one of: `function_group`, `class`) - Kind of object: function_group, class.
- `object_name` (string, required) - Name of the program, function group or class.
- `selections` (array, optional) - The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `symbols` (array, optional) - The text symbols: the whole list; symbols left out are deleted.
- `transport_request` (string, optional) - Transport request number, not a task. Optional if the object is local or already in a transport request.

---

<a id="high-level-transport"></a>
### High-Level / Transport

<a id="addtransportobject-high-level-transport"></a>
#### AddTransportObject (High-Level / Transport)
**Description:** Adds an existing ABAP object to a transport task, so it travels with the task's transport.

**Source:** `src/handlers/transport/high/handleAddTransportObject.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `object_name` (string, required) - Object name.
- `object_type` (string, required) - Object-directory type — CLAS, FUGR, TABL, DOMA — not an ADT type code like CLAS/OC.
- `pgmid` (string, optional (default: R3TR)) - Program id. Defaults to R3TR, a workbench object's.
- `transport_number` (string, required) - Number of the transport task the object is added to.

---

<a id="createtransport-high-level-transport"></a>
#### CreateTransport (High-Level / Transport)
**Description:** Creates a workbench or customizing transport with its description, and gives the task SAP creates with it the type asked.

**Source:** `src/handlers/transport/high/handleCreateTransport.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, required) - Transport request description (mandatory)
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `owner` (string, optional) - Transport owner (optional, defaults to current user)
- `target_system` (string, optional) - Target system for transport (optional, e.g., 'PRD', 'QAS'). If not provided, uses 'LOCAL'
- `task_type` (string, optional (default: S), one of: `S`, `R`, `X`) - The type given to the request's task: S — Development/Correction (default), R — Repair, X — Unclassified, as SAP creates it.
- `transport_type` (string, optional (default: workbench), one of: `workbench`, `customizing`) - Transport type: 'workbench' (cross-client) or 'customizing' (client-specific)

---

<a id="createtransporttask-high-level-transport"></a>
#### CreateTransportTask (High-Level / Transport)
**Description:** Creates a task of the type asked under an existing transport, owned by the SAP user named.

**Source:** `src/handlers/transport/high/handleCreateTransportTask.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `target_user` (string, required) - The user the task belongs to: an SAP user id (sent in upper case), e.g. DEVELOPER. Required — the server will not choose one, and naming another user is how a task is made for somebody else.
- `task_type` (string, optional (default: S), one of: `S`, `R`, `X`) - S — Development/Correction (default), R — Repair of an object this system does not own, X — leave it Unclassified, as the server creates it. An Unclassified task refuses AddTransportObject on premise (TK127).
- `transport_number` (string, required) - The REQUEST to create the task under — never another task. The number that comes back is the task, and that is what AddTransportObject, RemoveTransportObject and ReadTransportObjects address afterwards.

---

<a id="movetransportobjects-high-level-transport"></a>
#### MoveTransportObjects (High-Level / Transport)
**Description:** Moves objects from one transport task to another, each at its position in the task it leaves.

**Source:** `src/handlers/transport/high/handleMoveTransportObjects.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` (array, required) - The entries to move, at least one — each with object_name, object_type, position (in the source task) and an optional pgmid.
- `target_number` (string, required) - Number of the transport task the entries move to.
- `transport_number` (string, required) - Number of the transport task that holds the entries.

---

<a id="removetransportobject-high-level-transport"></a>
#### RemoveTransportObject (High-Level / Transport)
**Description:** Removes a named object from a transport task, at its position among the task's objects.

**Source:** `src/handlers/transport/high/handleRemoveTransportObject.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `object_name` (string, required) - Object name.
- `object_type` (string, required) - Object-directory type — CLAS, FUGR, TABL, DOMA — not an ADT type code like CLAS/OC.
- `pgmid` (string, optional (default: R3TR)) - Program id. Defaults to R3TR, a workbench object's.
- `position` (string, required) - Position of the object's entry in the task's object list. SAP accepts a removal whose object and position match no entry and removes nothing: the task's objects read afterwards show the result.
- `transport_number` (string, required) - Number of the transport task that holds the entry.

---

<a id="sortandcompresstransporttask-high-level-transport"></a>
#### SortAndCompressTransportTask (High-Level / Transport)
**Description:** Sorts the objects of a transport task and merges its duplicates.

**Source:** `src/handlers/transport/high/handleSortAndCompressTransportTask.ts`

**Prompt:** the `transport` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_number` (string, required) - Number of the transport task to sort and compress.

---

<a id="high-level-type-group"></a>
### High-Level / Type Group

<a id="activatetypegroup-high-level-type-group"></a>
#### ActivateTypeGroup (High-Level / Type Group)
**Description:** Activates an ABAP type group, so its inactive version is in force.

**Source:** `src/handlers/type_group/low/handleActivateTypeGroup.ts`

**Prompt:** the `activate` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `type_group_name` (string, required) - Type group name.

---

<a id="createtypegroup-high-level-type-group"></a>
#### CreateTypeGroup (High-Level / Type Group)
**Description:** Creates an ABAP type group, with its description; SAP writes its first statement into it, recorded in the transport given.

**Source:** `src/handlers/type_group/high/handleCreateTypeGroup.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `description` (string, optional) - Type group description. If not provided, type_group_name is used.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `master_language` (string, optional) - Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `package_name` (string, required) - Package name.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.
- `type_group_name` (string, required) - Type group name, up to 5 characters.

---

<a id="deletetypegroup-high-level-type-group"></a>
#### DeleteTypeGroup (High-Level / Type Group)
**Description:** Deletes an ABAP type group, recorded in the transport given.

**Source:** `src/handlers/type_group/high/handleDeleteTypeGroup.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable objects. Optional for local objects.
- `type_group_name` (string, required) - Type group name.

---

<a id="updatetypegroup-high-level-type-group"></a>
#### UpdateTypeGroup (High-Level / Type Group)
**Description:** Updates the source code of an existing ABAP type group, activating it when asked, recorded in the transport given.

**Source:** `src/handlers/type_group/high/handleUpdateTypeGroup.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `activate` (boolean, optional) - Activate the type group after the write. Default: false.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `source_code` (string, required) - Complete ABAP source of the type group.
- `transport_request` (string, optional) - Transport request number, not a task. Required for transportable packages.
- `type_group_name` (string, required) - Type group name. The type group must already exist.

---

<a id="high-level-unit-test"></a>
### High-Level / Unit Test

<a id="createcdsunittest-high-level-unit-test"></a>
#### CreateCdsUnitTest (High-Level / Unit Test)
**Description:** Creates an ABAP Unit test class for a CDS view (DDLS), from the test class source given, once the view supports CDS test doubles.

**Source:** `src/handlers/unit_test/high/handleCreateCdsUnitTest.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `cds_view_name` (string, required) - CDS view under test (DDL source). Must be active and testable with test doubles.
- `class_name` (string, required) - Name of the new global class that holds the tests.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` (string, required) - Package of the new test class.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable package.

---

<a id="createfunctiongroupunittest-high-level-unit-test"></a>
#### CreateFunctionGroupUnitTest (High-Level / Unit Test)
**Description:** Creates the ABAP Unit test classes of an ABAP function group (FUGR) from the test class source given, in a test include activated with the group.

**Source:** `src/handlers/unit_test/high/handleCreateFunctionGroupUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group that gets the tests. Must already exist.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="createprogramunittest-high-level-unit-test"></a>
#### CreateProgramUnitTest (High-Level / Unit Test)
**Description:** Creates the ABAP Unit test classes of an ABAP report (PROG) from the test class source given, in a test include of the report, and activates the report.

**Source:** `src/handlers/unit_test/high/handleCreateProgramUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Report that gets the tests. Must already exist.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="createunittest-high-level-unit-test"></a>
#### CreateUnitTest (High-Level / Unit Test)
**Description:** Creates the ABAP Unit test classes of an ABAP class (CLAS) from the test class source given, as its local test classes, and activates the class.

**Source:** `src/handlers/unit_test/high/handleCreateUnitTest.ts`

**Prompt:** the `create` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class that holds the tests. Must already exist.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="deletecdsunittest-high-level-unit-test"></a>
#### DeleteCdsUnitTest (High-Level / Unit Test)
**Description:** Deletes a CDS view (DDLS) test class, with the ABAP Unit test classes it holds.

**Source:** `src/handlers/unit_test/high/handleDeleteCdsUnitTest.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Test class of the CDS view.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="deleteunittest-high-level-unit-test"></a>
#### DeleteUnitTest (High-Level / Unit Test)
**Description:** Deletes the ABAP Unit test classes of an ABAP class (CLAS), keeping the class.

**Source:** `src/handlers/unit_test/high/handleDeleteUnitTest.ts`

**Prompt:** the `delete` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class that holds the tests. Must already exist.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="getcdsunittest-high-level-unit-test"></a>
#### GetCdsUnitTest (High-Level / Unit Test)
**Description:** [read-only] Reads the status and result of a CDS unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `run_id` (string, required) - Run identifier returned by unit test run.

---

<a id="getcdsunittestresult-high-level-unit-test"></a>
#### GetCdsUnitTestResult (High-Level / Unit Test)
**Description:** [read-only] Reads the result of a CDS unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTestResult.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `format` (string, optional, one of: `abapunit`, `junit`) - Result format: abapunit or junit.
- `run_id` (string, required) - Run identifier returned by unit test run.
- `with_navigation_uris` (boolean, optional (default: false)) - Include navigation URIs in result if supported.

---

<a id="getcdsunitteststatus-high-level-unit-test"></a>
#### GetCdsUnitTestStatus (High-Level / Unit Test)
**Description:** [read-only] Reads the status of a CDS unit test run by its id.

**Source:** `src/handlers/unit_test/high/handleGetCdsUnitTestStatus.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `run_id` (string, required) - Run identifier returned by unit test run.
- `with_long_polling` (boolean, optional (default: true)) - Enable long polling while waiting for status.

---

<a id="getunittestresult-high-level-unit-test"></a>
#### GetUnitTestResult (High-Level / Unit Test)
**Description:** [read-only] Reads the result of an ABAP Unit test run by its id, waiting while the run goes on.

**Source:** `src/handlers/unit_test/high/handleGetUnitTestResult.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `format` (string, optional, one of: `abapunit`, `junit`) - Result format: abapunit or junit.
- `run_id` (string, required) - Run id a unit test run answered.
- `with_navigation_uris` (boolean, optional) - Include navigation URIs in result if supported.

---

<a id="runabapunit-high-level-unit-test"></a>
#### RunAbapUnit (High-Level / Unit Test)
**Description:** Runs the ABAP Unit tests of a class (CLAS), report (PROG), function group (FUGR), function module's group, CDS view (DDLS), package (DEVC), waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunAbapUnit.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `duration` (object, optional) - Durations the run accepts.
- `risk_level` (object, optional) - Risk levels the run accepts.
- `scope` (object, optional) - Which tests the run covers. Assigned tests are test classes linked to the object by an ABAP Doc @testing relation (the tests of a CDS view are such).
- `target` (object, required) - What the run covers: an object (kind object, name, type) or a package (kind package, name, include_subpackages).
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="runcdsunittest-high-level-unit-test"></a>
#### RunCdsUnitTest (High-Level / Unit Test)
**Description:** Runs the ABAP Unit tests of a CDS view (DDLS) test class, waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunCdsUnitTest.ts`

**Parameters:**
- `class_name` (string, required) - Test class of the CDS view.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="runfunctiongroupunittest-high-level-unit-test"></a>
#### RunFunctionGroupUnitTest (High-Level / Unit Test)
**Description:** Runs every ABAP Unit test of a function group (FUGR), waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunFunctionGroupUnitTest.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group whose tests run.
- `runner` (string, optional (default: async), one of: `async`, `sync`) - async (default): starts the run; wait decides whether the call returns the result once the run finished or the run_id right after the start; suited to long suites. sync: one request that returns the finished result, called with wait left out.
- `scope` (object, optional) - Which tests the run covers, sent with either runner. Foreign tests are test classes linked to the object by an ABAP Doc @testing relation (a function module's tests are often linked so). With runner sync they execute only with foreign_tests true: with the defaults (foreign_tests false, add_foreign_tests_as_preview true) SAP lists them as a preview, unexecuted. Runner async executes them with the defaults as well.
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="runfunctionmoduleunittest-high-level-unit-test"></a>
#### RunFunctionModuleUnitTest (High-Level / Unit Test)
**Description:** Runs the ABAP Unit tests of the function group (FUGR) holding a function module (FUGR), waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunFunctionModuleUnitTest.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, optional) - Function group holding the function module, used by runner sync; without it, the group the repository search names.
- `function_module_name` (string, required) - Function module whose function group the tests run for.
- `runner` (string, optional (default: async), one of: `async`, `sync`) - async (default): starts the run; wait decides whether the call returns the result once the run finished or the run_id right after the start; suited to long suites. sync: one request that returns the finished result, called with wait left out.
- `scope` (object, optional) - Which tests the run covers, sent with either runner. Foreign tests are test classes linked to the object by an ABAP Doc @testing relation (a function module's tests are often linked so). With runner sync they execute only with foreign_tests true: with the defaults (foreign_tests false, add_foreign_tests_as_preview true) SAP lists them as a preview, unexecuted. Runner async executes them with the defaults as well.
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="runprogramunittest-high-level-unit-test"></a>
#### RunProgramUnitTest (High-Level / Unit Test)
**Description:** Runs the ABAP Unit tests of an ABAP report (PROG), waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunProgramUnitTest.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Report whose tests run.
- `runner` (string, optional (default: async), one of: `async`, `sync`) - async (default): starts the run; wait decides whether the call returns the result once the run finished or the run_id right after the start; suited to long suites. sync: one request that returns the finished result, called with wait left out.
- `scope` (object, optional) - Which tests the run covers, sent with either runner. Foreign tests are test classes linked to the object by an ABAP Doc @testing relation (a function module's tests are often linked so). With runner sync they execute only with foreign_tests true: with the defaults (foreign_tests false, add_foreign_tests_as_preview true) SAP lists them as a preview, unexecuted. Runner async executes them with the defaults as well.
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="rununittest-high-level-unit-test"></a>
#### RunUnitTest (High-Level / Unit Test)
**Description:** Runs the ABAP Unit tests of an ABAP class (CLAS), waiting for the result or giving the run's id at once.

**Source:** `src/handlers/unit_test/high/handleRunUnitTest.ts`

**Prompt:** the `unit_test` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class whose tests run.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `runner` (string, optional (default: async), one of: `async`, `sync`) - async (default): starts the run; wait decides whether the call returns the result once the run finished or the run_id right after the start; suited to long suites. sync: one request that returns the finished result, called with wait left out.
- `scope` (object, optional) - Which tests the run covers, sent with either runner. Foreign tests are test classes linked to the object by an ABAP Doc @testing relation (a function module's tests are often linked so). With runner sync they execute only with foreign_tests true: with the defaults (foreign_tests false, add_foreign_tests_as_preview true) SAP lists them as a preview, unexecuted. Runner async executes them with the defaults as well.
- `wait` (boolean, optional) - true (default): the call reads the run's status at once, and a run SAP answers running again by long polling, SAP holding each read until the run finishes, and returns the result of a run SAP answers finished, the call lasting as long as the run; a run SAP reports unstarted is read again by long polling, and a run that long-polled read reports unstarted returns the run_id and that status, and any other status is an error stating what SAP answered. false: the call answers the run_id right after the start, and the run's status and result are read by run_id. A long run under a client with a request time limit is started with false.

---

<a id="updatecdsunittest-high-level-unit-test"></a>
#### UpdateCdsUnitTest (High-Level / Unit Test)
**Description:** Updates the ABAP Unit test classes of a CDS view (DDLS) test class from the test class source given, activating it, recorded in the transport given.

**Source:** `src/handlers/unit_test/high/handleUpdateCdsUnitTest.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Test class of the CDS view. Must already exist.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="updatefunctiongroupunittest-high-level-unit-test"></a>
#### UpdateFunctionGroupUnitTest (High-Level / Unit Test)
**Description:** Updates the ABAP Unit test classes of an ABAP function group (FUGR) from the test class source given, activating the group, recorded in the transport given.

**Source:** `src/handlers/unit_test/high/handleUpdateFunctionGroupUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `function_group_name` (string, required) - Function group whose tests are replaced. Its test include must already exist.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="updateprogramunittest-high-level-unit-test"></a>
#### UpdateProgramUnitTest (High-Level / Unit Test)
**Description:** Updates the ABAP Unit test classes of an ABAP report (PROG) from the test class source given, activating the report, recorded in the transport given.

**Source:** `src/handlers/unit_test/high/handleUpdateProgramUnitTest.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `program_name` (string, required) - Report whose tests are replaced. Its test include must already exist.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="updateunittest-high-level-unit-test"></a>
#### UpdateUnitTest (High-Level / Unit Test)
**Description:** Updates the ABAP Unit test classes of an ABAP class (CLAS) from the test class source given, activating the class, recorded in the transport given.

**Source:** `src/handlers/unit_test/high/handleUpdateUnitTest.ts`

**Prompt:** the `update` prompt asks the model to call this tool ([PROMPTS.md](PROMPTS.md)).

**Parameters:**
- `class_name` (string, required) - Class that holds the tests. Must already exist.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `test_class_source` (string, required) - ABAP source of the local test classes: definitions and implementations, FOR TESTING. Replaces what the include holds.
- `transport_request` (string, optional) - Transport request, not a task. Required for a transportable object.

---

<a id="debug-group"></a>
## Debug Group

<a id="debug-debugger"></a>
### Debug / Debugger

<a id="amdpdebugcancel-debug-debugger"></a>
#### AmdpDebugCancel (Debug / Debugger)
**Description:** [debug] Cancels the execution of the stopped AMDP debuggee.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugCancel.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="amdpdebuggettable-debug-debugger"></a>
#### AmdpDebugGetTable (Debug / Debugger)
**Description:** [read-only] Reads the records of a table (TABL) variable at the AMDP stop, up to the number asked, through a SELECT over it when one is set.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugGetTable.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `query` (string, optional) - A SELECT over the variable.
- `row_number` (integer, required) - How many records SAP answers, at least 1; SAP requires it.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.
- `variable` (string, required) - The table variable to read.

---

<a id="amdpdebugsetbreakpoints-debug-debugger"></a>
#### AmdpDebugSetBreakpoints (Debug / Debugger)
**Description:** [debug] Sets the AMDP breakpoints of a debug session to the set asked, as the system confirms them.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugSetBreakpoints.ts`

**Parameters:**
- `breakpoints` (array, required) - Lines in SQLScript methods of a class. Catches every request of the connected SAP user, from this server and from anywhere else.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="amdpdebugstart-debug-debugger"></a>
#### AmdpDebugStart (Debug / Debugger)
**Description:** [debug] Starts an AMDP debug session of the connected SAP user with breakpoints in SQLScript methods, starting a background run once they are confirmed.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugStart.ts`

**Parameters:**
- `breakpoints` (array, required) - Lines in SQLScript methods of a class. Catches every request of the connected SAP user, from this server and from anywhere else.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `run` (object, optional) - A class (as a console application) or a report started in the background once listening; its outcome is reported as the end of the session.
- `stop_existing` (boolean, optional (default: false)) - Ends an AMDP debug session of this user left behind.

---

<a id="amdpdebugstep-debug-debugger"></a>
#### AmdpDebugStep (Debug / Debugger)
**Description:** [debug] Steps the stopped AMDP debuggee over a statement or on to the next stop.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugStep.ts`

**Parameters:**
- `action` (string, required, one of: `over`, `continue`) - over runs the current statement, continue runs to the next stop.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="amdpdebugstop-debug-debugger"></a>
#### AmdpDebugStop (Debug / Debugger)
**Description:** [debug] Stops the AMDP part of a debug session, releasing a suspended debuggee first.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugStop.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="amdpdebugwait-debug-debugger"></a>
#### AmdpDebugWait (Debug / Debugger)
**Description:** [read-only] Waits for the AMDP events of a debug session, up to the seconds asked.

**Source:** `src/handlers/debugger/debug/handleAmdpDebugWait.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `hold_seconds` (number, optional (default: 10)) - Longest wait for a change, at most 30 seconds.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugbatchanswers-debug-debugger"></a>
#### DebugBatchAnswers (Debug / Debugger)
**Description:** [read-only] Reads the outcome of each recorded debugger call of the last sending, by its number.

**Source:** `src/handlers/debugger/debug/handleDebugBatchAnswers.ts`

**Parameters:**
- `number` (integer, optional) - One batch number to read (an integer of at least 1); give this or numbers, not both.
- `numbers` (array, optional) - Several batch numbers to read, answered in the order given; give this or number, not both.

---

<a id="debugbatchbegin-debug-debugger"></a>
#### DebugBatchBegin (Debug / Debugger)
**Description:** [read-only] Starts recording the debugger calls at the stopped ABAP debuggee or at the AMDP break, each under the next number, to send them together. Over Streamable HTTP it runs inside a long session, and the state_handle it gives (the state_handle of that session) goes with every later call: send it as the state_handle argument of every call (or in the x-mcp-state-handle header).

**Source:** `src/handlers/debugger/debug/handleDebugBatchBegin.ts`

**Parameters:**
- None

---

<a id="debugbatchend-debug-debugger"></a>
#### DebugBatchEnd (Debug / Debugger)
**Description:** [debug] Ends the recording of debugger calls, sending them together on the session they were recorded on, and splits SAP's answer by call.

**Source:** `src/handlers/debugger/debug/handleDebugBatchEnd.ts`

**Parameters:**
- None

---

<a id="debugcreatememorysnapshot-debug-debugger"></a>
#### DebugCreateMemorySnapshot (Debug / Debugger)
**Description:** [debug] Creates a memory snapshot of the stopped ABAP debuggee.

**Source:** `src/handlers/debugger/debug/handleDebugCreateMemorySnapshot.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugcreatewatchpoint-debug-debugger"></a>
#### DebugCreateWatchpoint (Debug / Debugger)
**Description:** [debug] Creates a watchpoint on a variable of the stopped ABAP debuggee, stopping it when the variable changes, under a condition when one is set.

**Source:** `src/handlers/debugger/debug/handleDebugCreateWatchpoint.ts`

**Parameters:**
- `condition` (string, optional) - Stops only when this ABAP condition holds.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Variable to watch; a path reaches a component.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugdeletebreakpoint-debug-debugger"></a>
#### DebugDeleteBreakpoint (Debug / Debugger)
**Description:** [debug] Deletes one breakpoint of an ABAP debug session by its id, the rest staying armed.

**Source:** `src/handlers/debugger/debug/handleDebugDeleteBreakpoint.ts`

**Parameters:**
- `breakpoint_id` (string, required) - Breakpoint id.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugdeletewatchpoint-debug-debugger"></a>
#### DebugDeleteWatchpoint (Debug / Debugger)
**Description:** [debug] Deletes a watchpoint of the stopped ABAP debuggee by its id.

**Source:** `src/handlers/debugger/debug/handleDebugDeleteWatchpoint.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.
- `watchpoint_id` (string, required) - Watchpoint id.

---

<a id="debuggetmemorysizes-debug-debugger"></a>
#### DebugGetMemorySizes (Debug / Debugger)
**Description:** [read-only] Reads how much memory the stopped ABAP debuggee uses.

**Source:** `src/handlers/debugger/debug/handleDebugGetMemorySizes.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debuggetstack-debug-debugger"></a>
#### DebugGetStack (Debug / Debugger)
**Description:** [read-only] Reads the call stack of the stopped ABAP debuggee, each frame with its ADT object address and its place in the source.

**Source:** `src/handlers/debugger/debug/handleDebugGetStack.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debuggetvariables-debug-debugger"></a>
#### DebugGetVariables (Debug / Debugger)
**Description:** [read-only] Reads variables of the stopped ABAP debuggee by name, or the members of parent variables.

**Source:** `src/handlers/debugger/debug/handleDebugGetVariables.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `names` (array, optional) - Variables by name; a path reads a component or a table row.
- `parents` (array, optional) - Instead of names: members of these scopes, objects or tables.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debuglistbreakpoints-debug-debugger"></a>
#### DebugListBreakpoints (Debug / Debugger)
**Description:** [read-only] Lists the breakpoints an ABAP debug session armed.

**Source:** `src/handlers/debugger/debug/handleDebugListBreakpoints.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debuglistwatchpoints-debug-debugger"></a>
#### DebugListWatchpoints (Debug / Debugger)
**Description:** [read-only] Lists the watchpoints of the stopped ABAP debuggee.

**Source:** `src/handlers/debugger/debug/handleDebugListWatchpoints.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugsetbreakpoints-debug-debugger"></a>
#### DebugSetBreakpoints (Debug / Debugger)
**Description:** [debug] Sets breakpoints in an ABAP debug session: at a source position, optionally conditional, on an exception class, an ABAP statement or a message.

**Source:** `src/handlers/debugger/debug/handleDebugSetBreakpoints.ts`

**Parameters:**
- `breakpoints` (array, required) - Breakpoints: a line, an exception class, an ABAP statement or a message; a line breakpoint may carry a condition. Its breakpoints are one set, shared by every IDE of the same SAP user (in user mode, debugging the same request user; in terminal mode, whatever its ids), and each change rewrites that set as a whole.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugsetsettings-debug-debugger"></a>
#### DebugSetSettings (Debug / Debugger)
**Description:** [debug] Sets the debugger settings of an ABAP debug session at its current stop, applied again after each later attach.

**Source:** `src/handlers/debugger/debug/handleDebugSetSettings.ts`

**Parameters:**
- `background_rfc` (boolean, optional) - Debugs background RFC calls.
- `create_exception_object` (boolean, optional) - Creates the exception object even where a CATCH does not ask for it.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `shared_object_debugging` (boolean, optional) - Debugs shared objects.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.
- `system_debugging` (boolean, optional) - Steps into system programs and stops at breakpoints there.
- `update_debugging` (boolean, optional) - Debugs update tasks.

---

<a id="debugsetstackposition-debug-debugger"></a>
#### DebugSetStackPosition (Debug / Debugger)
**Description:** [debug] Sets the stack frame of a stopped debuggee whose variables are then shown, execution going on from the same point.

**Source:** `src/handlers/debugger/debug/handleDebugSetStackPosition.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `position` (integer, required) - Frame position as the stack numbers it; the stopped frame has the highest position.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugsetvariable-debug-debugger"></a>
#### DebugSetVariable (Debug / Debugger)
**Description:** [debug] Sets the value of a variable of the stopped ABAP debuggee.

**Source:** `src/handlers/debugger/debug/handleDebugSetVariable.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `name` (string, required) - Variable to set; a path reaches a component.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.
- `value` (string, required) - New value; converted to the type by the system.

---

<a id="debugstartlistener-debug-debugger"></a>
#### DebugStartListener (Debug / Debugger)
**Description:** [debug] Starts an ABAP debug session: arms breakpoints, listens for a debuggee and attaches the first one caught.

**Source:** `src/handlers/debugger/debug/handleDebugStartListener.ts`

**Parameters:**
- `breakpoints` (array, required) - Breakpoints, at least one breakpoint: a line, an exception class, an ABAP statement or a message; a line breakpoint may carry a condition. Its breakpoints are one set, shared by every IDE of the same SAP user (in user mode, debugging the same request user; in terminal mode, whatever its ids), and each change rewrites that set as a whole.
- `debugging_mode` (string, optional, one of: `user`, `terminal`) - user (when omitted) catches the requests of the request user; terminal catches the requests that carry this debug session's ids and needs no configuration: the run it starts carries them, so without run it catches only requests carrying the same ids.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `request_user` (string, optional) - User mode: the SAP user whose requests are caught; the connected user when omitted. Debugging another user's requests needs the debug authorization for that user. Not taken in terminal mode.
- `run` (object, optional) - A class (as a console application) or a report started in the background once listening; its outcome is reported as the end of the session.
- `settings` (object, optional) - Debugger settings, applied after each attach; a field left out keeps its value.

---

<a id="debugstep-debug-debugger"></a>
#### DebugStep (Debug / Debugger)
**Description:** [debug] Steps the stopped ABAP debuggee into a call, over it, out of it or on to the next stop, or leaves it running by detaching or freeing the debugger.

**Source:** `src/handlers/debugger/debug/handleDebugStep.ts`

**Parameters:**
- `action` (string, required, one of: `into`, `over`, `return`, `continue`, `detach`, `release_debugger`) - into enters the call, over runs it, return leaves the current one, continue runs to the next stop; detach lets the program run on, the listener and the breakpoints kept; release_debugger frees the debugger and the program runs on. detach and release_debugger apply to ABAP only.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugsteptoline-debug-debugger"></a>
#### DebugStepToLine (Debug / Debugger)
**Description:** [debug] Steps the stopped ABAP debuggee to a source position, running or jumping there.

**Source:** `src/handlers/debugger/debug/handleDebugStepToLine.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `include` (string, optional) - For a class: definitions, implementations, macros or testclasses; the main source when omitted.
- `line` (integer, required) - For a line: the line in the object source.
- `mode` (string, required, one of: `run`, `jump`) - run executes up to the line; jump moves there without executing what lies between.
- `object_name` (string, required) - For a line: the object holding it.
- `object_type` (string, required) - For a line: CLAS, PROG, INCL or FUNC.
- `parent_name` (string, optional) - For a function module: its function group.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugstop-debug-debugger"></a>
#### DebugStop (Debug / Debugger)
**Description:** [debug] Stops a debug session, ABAP and AMDP: releases a stopped debuggee, removes the breakpoints, stops listening and closes its connections.

**Source:** `src/handlers/debugger/debug/handleDebugStop.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugtakeoverlistener-debug-debugger"></a>
#### DebugTakeOverListener (Debug / Debugger)
**Description:** [debug] Takes the ABAP debugging of a user over from another debugger: arms breakpoints, listens for a debuggee and attaches the first one caught.

**Source:** `src/handlers/debugger/debug/handleDebugTakeOverListener.ts`

**Parameters:**
- `breakpoints` (array, required) - Breakpoints, at least one breakpoint: a line, an exception class, an ABAP statement or a message; a line breakpoint may carry a condition. Its breakpoints are one set, shared by every IDE of the same SAP user (in user mode, debugging the same request user; in terminal mode, whatever its ids), and each change rewrites that set as a whole.
- `debugging_mode` (string, optional, one of: `user`, `terminal`) - user (when omitted) catches the requests of the request user; terminal catches the requests that carry this debug session's ids and needs no configuration: the run it starts carries them, so without run it catches only requests carrying the same ids.
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `request_user` (string, optional) - User mode: the SAP user whose requests are caught; the connected user when omitted. Debugging another user's requests needs the debug authorization for that user. Not taken in terminal mode.
- `run` (object, optional) - A class (as a console application) or a report started in the background once listening; its outcome is reported as the end of the session.
- `settings` (object, optional) - Debugger settings, applied after each attach; a field left out keeps its value.

---

<a id="debugterminate-debug-debugger"></a>
#### DebugTerminate (Debug / Debugger)
**Description:** [debug] Terminates the stopped ABAP debuggee and its program (PROG) where it stands.

**Source:** `src/handlers/debugger/debug/handleDebugTerminate.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="debugwait-debug-debugger"></a>
#### DebugWait (Debug / Debugger)
**Description:** [read-only] Waits for the next stop or end of an ABAP debug session, up to the seconds asked, and tells its state.

**Source:** `src/handlers/debugger/debug/handleDebugWait.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `hold_seconds` (number, optional (default: 10)) - Longest wait for a change, at most 30 seconds.
- `state_handle` (string, required) - Opaque handle identifying the server-held state this operation works on.

---

<a id="memorysnapshotdelta-debug-debugger"></a>
#### MemorySnapshotDelta (Debug / Debugger)
**Description:** [read-only] Compares two memory snapshots in a view: memory by kind, largest objects, an object's children or its referrers.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotDelta.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `from_id` (string, required) - Snapshot id to compare from.
- `key` (string, optional) - Object key, for children and references.
- `max_objects` (integer, required) - Most objects in a ranking, children or references answer, required; SAP requires a count for these views.
- `to_id` (string, required) - Snapshot id to compare to.
- `view` (string, optional (default: overview), one of: `overview`, `ranking`, `children`, `references`) - overview: memory by kind; ranking: the largest objects; children: what an object holds; references: what holds an object.

---

<a id="memorysnapshotget-debug-debugger"></a>
#### MemorySnapshotGet (Debug / Debugger)
**Description:** [read-only] Reads one memory snapshot in a view: its header, memory by kind, largest objects, an object's children or its referrers.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotGet.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `key` (string, optional) - Object key, for children and references.
- `max_objects` (integer, required) - Most objects in a ranking, children or references answer, required; SAP requires a count for these views.
- `snapshot_id` (string, required) - Snapshot id.
- `view` (string, optional (default: overview), one of: `header`, `overview`, `ranking`, `children`, `references`) - header: the snapshot; overview: memory by kind; ranking: the largest objects; children: what an object holds; references: what holds an object.

---

<a id="memorysnapshotlist-debug-debugger"></a>
#### MemorySnapshotList (Debug / Debugger)
**Description:** [read-only] Lists the memory snapshots the system holds, of one user when asked.

**Source:** `src/handlers/debugger/debug/handleMemorySnapshotList.ts`

**Parameters:**
- `detail` (string, optional (default: terse), one of: `terse`, `medium`, `full`, `raw`) - "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `user` (string, optional) - Only the snapshots of this SAP user.

---

<a id="session-group"></a>
## Session Group

<a id="session-leftover-session"></a>
### Session / Leftover Session

<a id="listleftoversessions-session-leftover-session"></a>
#### ListLeftoverSessions (Session / Leftover Session)
**Description:** [read-only] Lists the SAP sessions of this server's destination left open by an ended server process, which may still hold locks. Each session's logoff is written-unanswered when its ended process wrote the logoff before SAP's answer arrived, so SAP has very probably ended it, and unwritten otherwise.

**Source:** `src/handlers/leftover_session/session/handleListLeftoverSessions.ts`

**Parameters:**
- None

---

<a id="logoffleftoversession-session-leftover-session"></a>
#### LogoffLeftoverSession (Session / Leftover Session)
**Description:** Logs off a leftover SAP session by its handle, releasing every lock it holds and deleting its record.

**Source:** `src/handlers/leftover_session/session/handleLogoffLeftoverSession.ts`

**Parameters:**
- `handle` (string, required) - The handle of a leftover session, as the list of leftover sessions answers it.

---

<a id="streamable-http-binaries"></a>
## Streamable HTTP Binaries

`mcp-abap-adt-http` (Streamable HTTP) serves the tools of `mcp-abap-adt` without `ListLeftoverSessions`, `LogoffLeftoverSession`, which are stdio's only, and beside them:

- **The `state_handle` argument.** On `mcp-abap-adt-http` (Streamable HTTP) every tool declares one more, optional argument, `state_handle` (string): "The state_handle SessionOpen (compact HandlerSession open) answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused." A tool whose own schema declares `state_handle` (the debugger tools) keeps its own declaration, required where it is required. No stdio binary declares it; the parameters listed per tool on this page are the stdio ones, without it.
- **The long session:** `SessionOpen`, `SessionClose`, served by no stdio binary. Their parameters below are the ones `mcp-abap-adt-http` registers, `state_handle` included.

<a id="sessionopen-streamable-http"></a>
### SessionOpen (Streamable HTTP)
**Description:** [read-only] Opens a long session on this server, keeping its server instance and SAP connection for every call that carries its state handle.

**Parameters:**
- `state_handle` (string, optional) - The state_handle SessionOpen (compact HandlerSession open) answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.

---

<a id="sessionclose-streamable-http"></a>
### SessionClose (Streamable HTTP)
**Description:** [read-only] Closes the long session a state handle names, stopping its script runs and logging off its SAP sessions; refused while it holds a lock, which is released first.

**Parameters:**
- `state_handle` (string, optional) - The state_handle SessionOpen (compact HandlerSession open) answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.

---

*Last updated: 2026-12-30*

# Structured answers — stage-one design

Date: 2026-12-08. Status: proposed.

Source: [#458](https://github.com/fr0ster/mcp-abap-adt/issues/458), [answer-standard addendum](https://github.com/fr0ster/mcp-abap-adt/issues/458#issuecomment-7521334935), and [owner's decision](https://github.com/fr0ster/mcp-abap-adt/issues/458#issuecomment-7521532929). The last comment supersedes the preceding proposal wherever they differ.

## 1. Goal and scope

A script can identify, count, filter and pass on the objects a handler read without interpreting TSV headings, indentation or JSON text. An embedder discovers the answer contract from public tool definitions. There are two channels of the same reading of SAP, not two readings: today's `content` remains byte-for-byte unchanged at every detail, and the new `structuredContent` is available to direct handler consumers and script runs, opt-in over MCP (off by default).

Stage one: the common frame and GetWhereUsed, GetPackageContents, SearchObject, GetObjectsByType, GetTable, GetClass, GetObjectOutline, GetSourcePart, including compact equivalents. Resolve the evidence in #458: group headings hid using objects; tree nodes were counted as usages; names alone were not identity; SAP's reference count was mistaken for object count; ADT codes differed from directory/search names; outline targets were lost between reads.

Non-goals: changing descriptions, meaning vectors, input contracts, existing content/error semantics, SAP request counts, caches, access checks, background/recording semantics or script eligibility; migrating unrelated tools; introducing server-chosen size limits or a parallel answer-description catalogue under `_meta`. Existing input schemas remain authoritative for composite arguments and variant-specific codes. No concrete SAP object, package, system or transport names in shipped descriptions, schema descriptions, comments or fixtures (CLAUDE.md).

## 2. Shared schema and projection

Proposed module `src/lib/structuredAnswers/`: shared Zod 4 schemas, inferred types and pure typed projections. Publish through `src/lib/handlers/index.ts` and the root entry. Each MCP schema has an object root. The following is the common schema (per-tool extensions below); use JSON values only, omit undefined, no Maps or class instances on the wire.

```ts
const Code = z.string().min(1);
const Name = z.string().min(1);
const Count = z.number().int().nonnegative();
const Line = z.number().int().positive();
const Detail = z.enum(['terse', 'medium', 'full', 'raw']);
const IdentityFields = {
  object_type: Code.nullable(),
  object_name: Name.nullable(),
  package: Name.nullable(),
  uri: z.string().optional(),
  tech_name: z.string().optional(),
};
const Parent = z.object(IdentityFields);
const RecordFields = {
  ...IdentityFields,
  parent: Parent.nullable(),
  role: z.enum(['result', 'container']),
};
const ObjectRecord = z.object(RecordFields);
const ItemError = z.object({
  object_type: Code.nullable(),
  object_name: Name.nullable(),
  code: z.string().min(1),
  message: z.string(),
  parent: Parent.optional(),
  target_index: Count.optional(),
  details: z.record(z.string(), z.json()).optional(),
});
const SourcePart = z.object({
  include: z.string(),
  first_line: Line.nullable(),
  last_line: Line.nullable(),
  source_hash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  text: z.string(),
});
const Totals = z.object({
  items: Count,
  containers: Count,
  references_sap: Count.optional(),
  references_returned: Count.optional(),
  usage_rows: Count.optional(),
  snippets_absent: Count.optional(),
  not_loaded: Count.optional(),
  elements: Count.optional(),
});
const Listing = z.object({
  items: z.array(ObjectRecord),
  totals: Totals,
  errors: z.array(ItemError),
});
const WireResponse = z.object({ status: z.number().int(), body: z.string() });
```

Extend RecordFields with typed fields per operation. Required nullable identity fields mean not supplied/resolved by the reading; never guess an object type, name or package. Use ADT's code (including unfamiliar codes received from SAP), not compact names or search aliases. Use enums for closed sets, e.g. outline root types, not an exhaustive enum rejecting future returned codes. Node IDs are not object names. Keep URI/technical name where available, especially for incomplete objects. Parent describes the immediate known enclosing object (URI alone when unresolved). Package is the containing package, not the name of a package object itself.

Object identity for comparisons is type + name + package + enclosing identity, augmented by URI/technical name as needed; prefer resolved object URI where available. Outline elements also need scope, include, address/ref and occurrence; usage records may repeat an object's identity with different element/reference/position. Do not deduplicate or claim a unique key where the reading lacks identity. Preserve reading order (the existing text writer alone decides textual grouping). Role is relative to the answer, not a classification by type: a package found in a search is a result; a node only holding usages is a container. Do not create synthetic items for headings.

Totals.items counts emitted role=result records, including repeated occurrences, not distinct objects; containers counts emitted role=container records. references_sap is SAP's reported reference count, never inferred; references_returned counts selected usage references before snippet expansion; usage_rows counts emitted usage records at the selected detail; snippets_absent counts requested references for which SAP omitted a snippet; not_loaded counts unloaded nodes, not objects; elements counts selected outline elements before paging. Missing count is absent, not zero. For a multi-target call keep totals per target rather than adding SAP reference counts as if distinct.

SourcePart uses inclusive one-based lines in the named include; null lines for an empty whole source or unknown position; hash is SHA-256 over the whole include's UTF-8 text exactly as received (`src/lib/sourceParts/sourceHash.ts`), never a clipped-text hash. Null hash when the reading has only a statement and not the whole include. Preserve relative start_line/end_line separately where applicable. No source text in size-only results.

### 2.1 Envelope

Each tool declares one Zod object, e.g. `z.object({ answer: z.discriminatedUnion('kind', arms) })`. The inner arms are `kind: 'answer', data: <tool-specific object>`; `kind: 'error', errors: z.array(ItemError).min(1)`; for raw-capable tools `kind: 'raw', data: { document: string }` (one read) or `{ responses: WireResponse[] }` (assembled). Detail-taking operations carry `detail` narrowed to the served levels on the inner arm; views/parts use literals in their data branches. Thus `structuredContent.answer.data` is the successful semantic data. For per-item failures keep `errors` beside successful entries, empty when none, not a call-level error. Wrapper acknowledgment and mixed compact arms are specified below. Closed unions, no arbitrary unknown object arm. Use `z.json()` for actual whole-parse fields or existing diagnostic data only. Supply schema descriptions for count meaning and field semantics, no concrete example names. JSON Schema conversion from the same Zod source with the SDK's output-side semantics; no coercions, transforms or refinements not represented in JSON Schema.

### 2.2 Existing reading and rendering seam

- `src/lib/strategies/detail.ts`: levelOf defaults to terse; detailOf maps medium to full for older projections/failure context. Label structured detail with levelOf, not detailOf.
- `src/lib/detail/levels.ts`: DetailTable/ListDetailTable, readingAt/answered choose the strategy before the read. formatted/written render the typed strategy value; written currently retains only `Written.answer` in `AdtReading.value`. AnswerTable/ListAnswerTable and listAnswerAt do the corresponding work for an assembled read.
- `src/lib/detail/listing.ts`: about, rows, headShape, RowSchemas bind typed lists to keys; writeListing traverses them into typed Line values; complete.ts/renderLines and tsvCells.ts escape and render. writeJson, writeJsonList and writeWhole use the same principle. Column.cell is a string formatter, not an object accessor. Keep the nominal Written completeness guarantee.
- `src/lib/answer.ts`: answer/return_answer project successful IAdtResponse values, then text/answers.json serialize. Some assembled handlers return McpResult directly.

Add opt-in paired projection helpers (proposed `answerWithStructure`/`projectedAnswer`): legacy formatter and typed structured projector take the same reading, before serialization. For written levels retain the typed read in a per-call pair or construct the paired projection before Written.answer is unwrapped; do not change unrelated tools' Written or AdtReading contracts. For assembled levels use the read handed to listAnswerAt. For JSON projections take the value before stringify. Share typed field access with existing descriptors where practical; never derive values from string cells, headings, renderLines, answerPayload, listedAnswer, or a cache. Parsing SAP's original wire XML with an existing reading is legitimate. No new SAP reads.

Extend McpResult in answer.ts, ToolResultLike in `src/lib/toolResult.ts`, and CallAnswer in `src/embeddable/admission/admitAndExecute.ts` with optional JSON-object structuredContent. Keep normalizeToolContent unchanged. Centralize envelope conversion (plainToolAnswer and server conversion) to preserve both channels; unrelated handlers still return their existing shape.

## 3. Per-tool contracts

In the following shapes Listing is extended with the specified data fields/typed items. All content stays exactly as today; these describe only the new channel.

### 3.1 GetWhereUsed

`src/handlers/system/readonly/handleGetWhereUsed.ts`, `src/lib/strategies/whereUsedList.ts`: WhereUsedRead = WhereUsedListRead plus args. whereUsedListReading reads utilWhereUsedReferences, resolves type-less element usages against nodes at parent_uri, preserves usage_information including empty string. usingObject and whereUsedRows/usageRows resolve owner and expand snippets. WHERE_USED_LISTS/WHERE_USED_CODE_LISTS/WHERE_USED_HEADS and WHERE_USED_ANSWERS render text.

Data `{ queries: [{ target: Parent, container?, in_object?: Parent, items, totals, errors, result_description?, enable_all_types?, enable_only_types?, disable_types? }], errors }`, single query for single form, one per objects entry in order for multi. Target code is the validated ADT code, not the alias; container is the existing PROG/PX discriminator. A failed query has empty items, no SAP totals and its error. Preserve input scope filters.

- **terse:** whereUsedRows(result), every usage row including those whose owner lives solely on the old `# in` line. Use owner type/name/package as standard identity and element separately; keep URI and parent reference, usage_information even if common value suppressed in text. Role=result iff usage_information is present (empty string qualifies). Omit pure grouping nodes as WHERE_USED_LISTS does. With in_object retain code snippets as expanded rows, usage information and element; count snippets_absent as omissions from SAP, not failures. Retain object_identifier from its original reference when available, before usageRows drops it.
- **medium:** same expanded rows, including non-usage nodes with role=container. Keep responsible and other read fields; preserve parent from the original parent URI and resolved node. An element usage is not a separate distinct class. Counts distinguish SAP total and emitted results, even with in_object filtering.
- **full:** result.references, one record per reference before expansion; canonical owner identity plus raw reference name/type when different, parent_type/name/package, parent_uri, object_identifier, responsible, usage_information, snippets (typed content, URI, positions as read), snippets_absent. Non-usage nodes are containers; usage_rows here counts emitted usage records, not snippet count.
- **raw:** assembled responses from wireAnswer, or its existing error fallback.

Use a common projector on WhereUsedRead in whereUsedOf and whereUsedFromAnswers (sequential and phased/batch). readsOf WeakMap already retains reads for LIST_ANSWERS; build multi-query structured output from those reads or paired single results, not answerPayload/listedAnswer (legacy list text still uses these). Keep fullWhereUsedJson cache unchanged, credential termination and GROUP|FM_NAME validation unchanged. Resolve parent identity from existing reference nodes including different components with same-named children; do not invent a parent if absent.

### 3.2 GetPackageContents

`src/handlers/package/readonly/handleGetPackageContents.ts`: ContentsRead (packageNames, single, descriptions, walked: PhaseResult<WalkedItem[]>[]), ContentsPart, partsOf/onlyPart, CONTENTS_ANSWERS/CONTENTS_LISTS; `src/lib/strategies/packageWalk.ts`: WalkedItem, assembleList, walkPackage/walkPackages. Project beside shown(ContentsRead) in answeredGetPackageContents using partsOf and its owning-package uppercase/fallback logic.

Data `{ packages: [{ package_name, items, totals, errors }], errors, include_subpackages?, max_depth?, include_descriptions? }`; same outer shape for single or multiple, preserving requested package order.

- **terse:** every WalkedItem in contentsRows: type/name/packageName, technical name, URI where read, description when asked; parent is actual containing package (DEVC/K), not necessarily the root. Listed subpackages are results if returned as objects; traversal-only packages are not synthetic results. WalkedItem.notLoaded is a type-node sentinel, role=container, not_loaded=true, never a fake object name.
- **medium:** same canonical records and all mediumItem fields (including nameless URI, description, technical name, not_loaded).
- **full:** same records and any additional assembleList fields, projected from WalkedItem (not parsed from JSON text).
- **raw:** assembled recorded responses or the existing full failure fallback.

Single failure from onlyPart remains call-level; failed parts in multi become ItemError from thrownEntry with asked package identity. No false empty-package assertion. Count unloaded nodes separately. Do not change batch/concurrent/sequential walk choice.

### 3.3 SearchObject

`src/handlers/search/readonly/handleSearchObject.ts`: SEARCH_READINGS, SEARCH_HITS_LISTS/SEARCH_HIT_COLUMNS, searchWith, searchObjects/SearchedObjects. Data Listing plus query (object_name mask, optional requested object_type and maxResults).

- **terse:** utilSearchHits yields ISearchResult[] before hitLines writes. Map name, type ?? unknownType, description, packageName and actual URI/parent/technical fields if available. All hits role=result (including packages); items counts hits returned, not possible matches.
- **medium/full:** whole(fullLevel)/fullLevel currently return the same whole parsed document or original string. Preserve that value as `document: z.json()`; obtain canonical hits via utilSearchHits at the same original wire response, not the serialized answer and not a second request. If the new typed read cannot classify a document that the old whole reading accepted, preserve the document and state a reading diagnostic, not a fabricated empty search.
- **raw:** rawLevel document string only, no forced parse.

searchObjects already captures terse hits alongside its answer; refactor into a call-local paired reading, preserving SearchedObjects.hits semantics (terse only, no hits on failure). searchNameOf still resolves input filters; output code is SAP's code.

### 3.4 GetObjectsByType

`src/handlers/search/readonly/handleGetObjectsByType.ts`: formatObjects(NodeLevel,...), OBJECTS_BY_TYPE_LISTS/HEADS, nodeItemsOf. No detail; format parsed/default and backward-compatible raw both answer the same TSV and get identical structured data. Data Listing plus `parent: Parent, node_id: string, note?: string`. The with_short_descriptions flag determines description presence.

Project before formatObjects serializes from NodeLevel.objects, incompleteObjects, notLoaded and childNodes, using nodeItemsOf for actual complete/incomplete objects. Map type ?? unknownType, objectName/name, techName, objectUri, description; preserve nameless entries. Parent type is the validated ADT code, parent name the name used in the read, parent_tech_name retained. Package is parent name for a package parent, otherwise only when known. Actual objects role=result; child nodes role=container with node_id (not an object name); unloaded nodes role=container with not_loaded=true. totals.items counts actual objects; legacy `# count` includes unloaded nodes but not child nodes, so do not use it for items. Preserve the inconclusive empty-level note. Keep CachedObject[] cache unchanged.

### 3.5 GetTable and GetClass

`src/handlers/table/high/handleGetTable.ts`, `src/handlers/class/high/handleGetClass.ts`: no detail, READ_PART_SIZED_FIELD defaults source; version defaults active. Data `object` (ObjectRecord, role=result, type TABL/DT or CLAS/OC, uppercase name), version, part literal, table_name/class_name equal to object_name for argument use. No table-content or local-class-include reads added.

- **source:** data adds `source_part: SourcePart, line_count, start_line?, end_line?`. In `src/lib/handlers/sourceRange.ts`, answerSourceRead currently hands its callback cut text and SourceCut; expose raw source to the opt-in structured projector before cutSource. include is the actual main-source address using the sourceSegment convention of size. Hash reading.raw, line_count via lineCountOf, first/last from cut or whole bounds (null for empty). Preserve byte-exact whole/range text and existing range refusals.
- **metadata:** data adds `metadata: string` from readTableMetadata/readClassMetadata (`src/lib/strategies/metadataReads.ts`, AdtReading<string>.raw). Derive package where known via packageRefNameOf (metadataFields.ts) on this already-read XML; keep original document; no mandatory successful parse or extra source read.
- **size:** data adds `include, bytes, lines, source_hash, etag?` from answerSizeRead/sizeOf in `src/lib/handlers/sourceSize.ts`, actual address and wire headers. No source_part or text; no metadata request; preserve legacy and range_with_size refusals. Package unknown on source/size stays null.

Extend these two shared answer helpers via opt-in projections, not a blanket migration of other source readers.

### 3.6 GetObjectOutline

`src/handlers/system/readonly/handleGetObjectOutline.ts`: OUTLINE_READS/OutlineRead, outlineAnswers, componentOf/componentEntry/linkOf, outlineLists; separate analyzer branch outlineView and `src/lib/sourceParts/outlineViews.ts`. Data header object (normalized repository identity), version and view literal. Preserve scope and ADT element codes separately from root repository code.

- **no view, terse:** view='standard', Listing with preorder records from componentOf(outline.base, outline.root). Root and structural-only group nodes role=container; actual named components returned for browsing role=result even if they have children. Parent and scope (outermost first) retain topology; definitionOf yields first positioned link else first link, keep resolved source/include and typed start/end points or fragment/type, visibility. Points are one-based lines, zero-based columns, end exclusive; do not claim an inclusive end line from a start point. Retain the identity needed to locate each component, not only the rendered cells.
- **medium:** same records, all componentEntry attributes (level, clif_name, include, description, constant, read_only, final, visibility) and all links; preserve children via parent/scope even if names repeat.
- **full:** same canonical tree records from IObjectOutline plus `outline: z.json()` whole parse, including base and original link fields.
- **raw:** OUTLINE_READS deliberately does not parse; one document raw arm, no forced component parse.
- **view=kinds:** ignores detail today. Data adds kinds `[{ type, count }]`, includes `[{ include, count }]`, totals.elements and errors (empty). kindsView(SourceOutline) counts every element including informational ones; no fake object records for counts.
- **view=parts:** data adds elements (standard records extended by elementFields: scope, include, readable, first_line/last_line, informational, address, ref and interface ID), totals, errors, interfaces. Build from keptElements and InterfaceAnswer before partsView/answered stringify. Keep informational elements as results unless purely grouping nodes; root separate. Preserve filtering/order, exact ref or address (with original type/name) accepted by SOURCE_PART_SHAPE; scripts pass one, not both. Interfaces keyed by id: statement or definition with SourcePart fields and shares as known; hash whole LocatedPart.text for a definition, null if statement-only. Preserve per-interface/address failures in errors linked by element index/id and details; absent interface is not failure. No invented targets for informational entries.
- **compact index:** outlineIndexAnswer; same elementFields without interface reads, offset, next_offset if present, totals.elements=kept.length before paging; totals.items/containers count window records. No new pagination or interface reads.

For views label actual view rather than claiming detail changes it. Preserve filterRefusal, legacy checks and a missing root refusal for parsed standard reads. Do not read metadata to fill package.

### 3.7 GetSourcePart

`src/handlers/source/readonly/handleGetSourcePart.ts`: sourceObjectOf, targetOf, partEntry, partsAnswer; `src/lib/sourceParts/types.ts`, schema.ts, answers.ts. No detail. Data `{ object, version, function_group?, parts, errors }`. SourceObject maps type/name; for FUGR/FF parent is FUGR/F with supplied group, not a composite module name. Keep function_group for the input that requires it.

Each part: kind='part', SourcePart, FullAddress (addressFields), shares, line_count (whole element, not include or clip length), etag?, start_line/end_line when a relative cut is asked, target_index in requested order. partEntry already computes absolute first_line/last_line and sourceHash(part.text) over the whole include, not cut.text. Project from Located<LocatedPart>[] and typed successful entries before partsAnswer stringify. Failed located targets become ItemError with object identity, target_index, address/ref and typed failure details. Successes and errors account for every target (index restores order); isError stays false for individual refusals even if all targets fail. range_outside, targets_empty, range_needs_one_target, invalid arguments/system and analyzer call-level failure remain call-level errors. No new reads.

## 4. Compact parity

Routes in `compact-readonly-entries/src/handlers/` return the structured value of the underlying read, never independently interpret its text. Reuse imported schema arms, adding an operation literal on a mixed tool's inner answer. Compose only the answer arms that the compact tool actually serves. For mixed tools use a Zod union of operation-discriminated objects (each with the underlying answer union) under the same object root, rather than a discriminatedUnion with duplicate `kind` literals. The operation and its payload must validate together.

| Compact route | Existing routing | Structured answer |
| --- | --- | --- |
| HandlerSystem action search_object / where_used | handleHandlerSystem.ts, defineTool(D.SearchObject/GetWhereUsed,...).call | same full-tool contracts |
| HandlerGet TABLE / CLASS, part source/metadata/size | handleHandlerGet.ts, compactReadRoutes.ts, compactPartRoutes.ts | GetTable/GetClass contracts; ADT codes, not compact names |
| HandlerGet PACKAGE, part contents | compactPartRoutes.ts, compactContentsRoutes/packageContents | GetPackageContents contract |
| HandlerGet part node_structure | addressReadOf routes to GetNodeStructureLow/handleGetNodeStructureOnce | shared node listing schema with GetObjectsByType |
| HandlerGetPartial | handleHandlerGetPartial.ts | targets → GetSourcePart; otherwise partialOutlineViewOf → GetObjectOutline kinds/parts/index |

The node_structure equivalent uses `src/handlers/system/low/handleGetNodeStructure.ts` NodeRead/LevelAnswer and nodeAnswers, already reusing OBJECTS_BY_TYPE_LISTS. Project its actual NodeLevel across terse, medium/full and assembled raw. Keep the distinction between handleGetNodeStructureOnce's one-read blank-package ambiguity (`blank`) and the standalone low handler's metadata check. Preserve actual node_id (including default), descriptions, child/unloaded nodes. This small shared projection is in scope because it serves the same node answer. HandlerGet object_structure/virtual_folders are different answers and not added. HandlerGetPartial is today's actual partial route; do not introduce historical source_part/outline parts on HandlerGet.

Mixed compact tools must accept their other successful routes too when outputSchema is declared. Use an explicit `kind: 'unstructured'` arm with actual dispatched operation/member/part and no invented data for out-of-stage routes. It means the legacy text is the only substantive answer, not that the read returned nothing. Attach at dispatch boundary, not in every unmigrated handler; no fallback for a broken in-stage projection. HandlerGetPartial is wholly in scope. Preserve variant and deny-list narrowing and input validation. No expansion of compact data or modification tools.

## 5. Schema publication and delivery

### 5.1 Current registration and SDK constraint

`src/lib/handlers/interfaces.ts`: ToolDefinition<S extends z.ZodObject> owns name, description, inputSchema, variants/members; HandlerEntry owns toolDefinition and call(context,args); defineTool checks arguments. VariantToolDefinition and `src/lib/variantToolSet.ts` servedDefinition select variant description/schema. `src/lib/listedTool.ts` listedTool builds listed description, inputSchema and searchMeta (toolSearchText, TOOL_SEARCH_META_KEY). There is no annotations property on today's library ToolDefinition; SDK registerTool accepts annotations, but group registration currently passes description/inputSchema/...listed.search, not annotations. Preserve any host-provided annotations; do not add readOnlyHint or reclassify tools in this work. `_meta["mcp-abap-adt/search"]` continues to name only offered members.

The servers do not hand-write tools/list. `src/embeddable/BaseMcpServer.ts` registerHandlers uses listedTool and registers SDK tools with state-handle/envelope input wrappers; SiteTool keeps the intrinsic entry for executeValidated/admitAndExecute, which scripts also use. StdioServer, StreamableHttpServer (including PerRequestServer) and SSE SessionServer inherit this path. EmbeddableMcpServer extends BaseMcpServer and registers its selected registry. Plain registration via CompositeHandlersRegistry and HandlerExporter.registerOnServer uses `src/lib/handlers/base/BaseHandlerGroup.ts` registerOneTool/registerToolOnServer and the same listedTool. HandlerExporter.getHandlerEntries hands out wrapped direct definitions/calls; createRegistry serves those definitions on a server.

Checked this checkout: package.json 26.5.8, SDK dependency ^1.32.0, installed SDK 1.32.1. In `node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js`, setToolRequestHandlers lists enabled tools, converting normalized Zod object schemas with strictUnions:true and pipeStrategy:'output'. registerTool passes config.outputSchema into _createRegisteredTool. On ordinary non-task calls validateToolOutput runs after the callback: no schema → skip, isError → skip; otherwise requires structuredContent and safeParseAsync against that object schema. Missing/invalid structuredContent is caught as an SDK error answer replacing the successful text. It validates rather than replacing the structuredContent with parsed data. The installed client/index.js likewise requires and validates structuredContent for a listed outputSchema unless the answer is an error.

**A successful MCP answer cannot omit structuredContent while its standard outputSchema is listed.** Off must omit both from the MCP registration/response; on must include both. Always declare the schema in the public/internal HandlerEntry definition. Do not register the schema and strip the answer field afterwards, publish an empty stand-in payload, mark successes as errors, patch SDK validation or provide a second schema copy in searchable metadata. A text-only MCP client cannot discover the standard output schema through tools/list; a direct embedder can always discover it from the definition.

### 5.2 Proposed registration

Add optional outputSchema: z.ZodObject to ToolDefinition; optional variant override only where shape varies. Preserve it through servedDefinition, listedTool, longToolInTheCall, variant/narrowing and access wrappers. Export a JSON Schema conversion beside defineTool, using output-side Zod conversion compatible with the SDK. Also expose scriptEligible in the public handlers/root export (already exported through the internal src/lib/scriptRuns/index.ts; no eligibility changes).

Register applicable outputSchema through listedTool and a common registration helper at BaseMcpServer and plain BaseHandlerGroup sites, including HandlerExporter.registerOnServer. The final SDK callback boundary (outside executeValidated/admission) keeps normalized content and current isError and conditionally includes structuredContent. Off omits the key entirely. No gate in HandlerEntry.call, plainToolAnswer, normalizeToolContent or script dispatch. No change to descriptions/search meta, including existing batch/run sentences. Host-registered unrelated tools keep the host's own registration contract. Unmigrated individual tools have no new schema or field.

### 5.3 Server switch

Proposed `--structured-content` / `MCP_STRUCTURED_CONTENT` / YAML `structured-content` boolean flag, default false in every binary/set. A server-start option, not a tool argument, destination field, HTTP header or session override. Follow ENABLE_DATA_TOOLS_ROW in `src/lib/config/authParameters.ts`: explicit true/false; blank or YAML null counts as not given; malformed values refuse startup. CLI > environment > YAML > false using readParameters; explicit false wins over lower true. Add STRUCTURED_CONTENT_ROW to CORE_PARAMETERS, HTTP_PARAMETERS and SSE_PARAMETERS (`server-runtime/src/stdio/config/coreParameters.ts`, http/config/httpParameters.ts, sse/config/sseParameters.ts). Add structuredContent?: boolean to `src/lib/config/IServerConfig.ts`, materialize via readers, forward launchers' resolved option through StdioServer, StreamableHttpServer (both pooled and per-request) and SSE SessionServer to BaseMcpServer. Generated help/templates include it.

Library hosts set `structuredContent?: boolean` on BaseMcpServer and EmbeddableMcpServerBaseOptions (forward constructor value). HandlerExporterOptions and plain group/registry registration accept the same explicit MCP option, default false, no process.env lookup by library hosts. Exporter's option governs its registerOnServer; for createRegistry the receiving server's option governs. getHandlerEntries and direct calls always carry the structured value. No coupling to data tools, read buffer, background or script availability.

### 5.4 Deferred and recorded answers

Admission may return an acknowledgment rather than the handler's answer, notably long reads and mixed compact tools. A registered outputSchema must cover these successes. Compose applicable explicit wrapper arms into the registered schema (intrinsic definition remains the synchronous contract): `kind: 'background_started'` data from answerBackgroundStarted (`src/lib/backgroundRuns/answers.ts`: run_handle: string, state='running', tool: string, object: string, started_at: string, message: string); `kind: 'envelope_recorded'` data `{ envelope_handle: string, number: Count }`; `kind: 'batch_recorded'` with `data: z.strictObject({})` (the legacy acknowledgment is `{ content: [] }`, no number at this boundary). Build at the same typed object construction sites, not from the JSON text (BaseMcpServer recording paths/background answers). If a recording call settles without recording, preserve its actual handler answer instead. Register only arms the site serves. No fabricated listing or new handle for an acknowledgment.

Preserve a completed handler's structuredContent through existing background records, read-envelope and batch result paths (`BackgroundRunAnswer` in src/lib/backgroundRuns/contract.ts; `BatchAnswer` in src/lib/batch/InstanceBatch.ts; BaseMcpServer.recordedAnswer and runConnectionless currently reconstruct content/isError). Retrieval returning one answer keeps its typed payload beside the existing header; retrieval of several uses a structured object with an array of `{ number, structuredContent }` entries for those results that carry it, not the last payload only. These retrieval tools are not a standard-schema migration; do not add their schemas in stage one. Gate only final delivery (including nested serialized retrieval payloads if any, without changing legacy text). No change in stored history, state, existing text or retrieval semantics. Script dispatch retains existing in-call and admission rules, not a deferred acknowledgment instead of a result.

## 6. Script-run pass-through

The runner already accepts structuredContent; it is the library's current envelope conversion that drops it.

- BaseMcpServer call site → `src/lib/scriptRuns/dispatcher.ts` → shared admission/executeValidated → CallAnswer. Plain fallback uses plainToolAnswer.
- HandlerExporter run context → `src/lib/scriptRuns/exporterContext.ts` → plainToolAnswer. Keep parity between direct-entry and plain SDK exporter runs and server runs.
- `src/lib/scriptRuns/run.ts` waits for dispatch by call ID and sends `{ type: 'answer', id, result: answer }` via child.send while run is running. One call in flight. Do not apply the MCP switch to this path.
- `script-runs/src/launch.ts` forks with serialization:'json'. `script-runs/src/runner/wire.ts` already defines McpResult with content: JsonValue[], isError?: boolean, structuredContent?: JSON object; it checks finite JSON values iteratively and exact outer message keys. runner.ts passes jsonText(message.result) to the worker; guest.ts/pump.ts/realm.ts resolve the pending mcp.call with the guest's JSON.parse of that result. This is serialization of the result envelope, not reparsing tool content.

Promise resolves to `{ content, structuredContent?, isError? }` with structured value unchanged and current flags preserved (no forced false). No schema repeated in messages and no new wire message. Existing runner tests include deeply nested structuredContent. No application-level result-message byte cap in this path; JSON IPC, worker strings and QuickJS heap use finite physical memory. SCRIPT_RUNS.md states no timeout/step/memory limit; existing guest stack and IPC/process failure behaviour remain. Resource text size and HTTP request parser (100 KB) are different boundaries, not answer caps. Additional result size means additional IPC bytes/heap use; no truncation or silent omission. Measure representative large JSON result bytes/heap in the embedder evaluation. A script may choose to return its structured data to the model, but the feature does not automatically insert it into model context.

## 7. Failure and raw handling

`src/lib/answer.ts` answerFailure, failurePayload, failureEntry, thrownEntry, answerThrown, answerCaught, return_answer; `src/lib/auth/answerFailure.ts`, `src/lib/utils.ts` return_error; and `src/lib/sourceParts/answers.ts` refusalFields/failedEntry/failedAnswer are the existing failure seams. Expose/reuse the typed failure payload before serialization. sapFields presently parses answerFailure text for legacy output; expose an equivalent typed payload accessor for the new channel. Preserve old text including plain errors, codes, message, origin, request and safe diagnostics. Map code from stated refusal code, actual SAP/ADT code where available, else existing named error category; document generic `read_failed` for uncoded plain failures, never infer by searching a message. Identity from target (null if unknown), details from original safe typed payload, not credentials, additional headers or raw thrown objects. Construct typed errors on pre-read, credential/access/system, argument and range refusal paths; admission can do so before handler runs. Whole failure is isError=true with error arm; per-item failure is in the successful data's errors, no flag change. Direct-entry validation throws stay thrown where that is existing API. SDK-created protocol/input errors before a callback may remain content-only (SDK skips output validation for errors); validate all library-created structured failure arms in tests.

Raw `src/lib/detail/wire.ts`: recordedWire captures status/body in order including failed parts; wireAnswer may return full's failure, or raw documents despite a parse failure. For assembled raw success replace the full structured value explicitly, not by spreading stale full structuredContent. For exchange failure or an explained partial read converted to isError=true, return the error arm built from the typed failed entries, preserving the existing full content fallback. If raw succeeds despite parse failure, send raw documents only. Keep raw_shape refusal. Existing refusesOrExplains/explainedFailure parse legacy text to maintain legacy behavior; do not use these parsing results to manufacture structured records or errors. A single-document raw reading retains original document without extra parsing.

## 8. Compatibility and versioning

Public schema and optional result field are additive; off means existing MCP listing and text remain as before, even for clients that prefer structuredContent to content. On means opt-in to larger answers/schema. Direct callers and scripts can ignore the new field and keep current parsers. No SDK upgrade required; preserve Node 22/24, TypeScript 6 and dependency rules in CLAUDE.md. The owner classifies this as the fix of a design problem (#458), released as a PATCH (26.5.9 if 26.5.8 remains current), recorded under Fixed like 26.5.8's WriteScript. Follow existing affected package/version, changelog and installed-copy release verification. No version change in this spec.

## 9. Tests and acceptance

Use real handler calls against existing sanitized fixture connections and analyzer stubs, not hand-written answer objects as substitutes. For each published schema safeParse the actual structuredContent and validate the SDK JSON Schema representation against the same value. Test invalid/missing fields and arms. Compare legacy content and isError to existing snapshots/assertions by byte equality, not parse/re-serialize. Preserve input schemas, search metadata, meaning vectors and no-literals gate. Only intentional opt-in schema additions can change listing fixtures.

| Test locus (existing unless proposed) | Coverage |
| --- | --- |
| src/__tests__/unit/structuredAnswers/ (new), detail/terseGoldens.test.ts, detail/multiObjectTerse.test.ts, detail/largeListing.test.ts, handleGetWhereUsedFilters.test.ts | All four details of where-used, package contents and search; where-used scope/sequential fallback, single/multi, in_object snippets, empty usage attribute, grouped owner, repeated names under distinct components, unresolved URI, roles/counts, partial/credential failures; package recursion/depth, descriptions, nameless and unloaded nodes, failed walk; search empty/unknown codes/whole-document diagnostic; objects-by-type both format spellings, descriptions, child/unloaded/incomplete nodes and inconclusive empty response. Assert no added SAP calls. |
| src/__tests__/unit/detail/{wire,rawNeverHides,rawDocuments}.test.ts | One vs assembled documents, failed parts, raw success despite parse failure, full error fallback and no stale structured full answer. |
| src/__tests__/unit/sourceParts/getSourcePart.test.ts, outline/getObjectOutline.test.ts and new paired source cases | Table/class source/default/empty/ranged/metadata/size, hashes, CRLF, counts, null package, no size text, invalid ranges; outline four details and all views, nested links, filters, index, per-interface refusal; source-part whole/multi/range/shared line, source hash, per-target and call failure. Feed exact outline ref/address into GetSourcePart. |
| compact-readonly-entries/src/__tests__/{compactSearchData,routesParseTargets,handlerSystem}.test.ts and new parity cases | All §4 routes both served variants, node_structure blank ambiguity and details, index pagination, mixed unstructured arms, unchanged text. |
| src/__tests__/unit/embeddable/plainRegistration.test.ts, exporterRegisterOnServer.test.ts, descriptions/registrySearchMeta.test.ts, toolSet/listedSchemas.test.ts; src/__tests__/parity/toolSetParity.test.ts | Direct schema and result independent of switch; real SDK client/server tools/list and call off (no outputSchema/structuredContent) vs on (valid matching data, unchanged text); exporter/plain/EmbeddableMcpServer, deny/variant narrowing, unaffected tools and custom hosts, search meta/annotations unchanged. Negative SDK test proves missing or invalid structured success becomes error. |
| src/__tests__/unit/{batch,backgroundRuns}/surface.test.ts | Applicable acknowledgment arms on real MCP connection, completed result association and delivery switch, no retrieval schema, current lifecycle and text. |
| src/__tests__/unit/scriptRuns/{dispatcher,channelParity,embedder,exporterContext,scriptTools}.test.ts, script-runs/src/__tests__/runner.test.ts, server-runtime/src/__tests__/scriptRunsWiring.test.ts | Real QuickJS script calls migrated read and compact equivalent with switch off/on, filters results and uses fields, outline target handoff, direct/exporter/server parity; large nested IPC payload with escape characters, unchanged content, optional field absent for unmigrated individual tool, errors and cancellation. |
| src/__tests__/unit/config/parameterTable.test.ts, server-runtime/src/{stdio,http,sse}/__tests__/config/*Parameters.test.ts and yamlShapes.test.ts, launcher tests | Default false, all forms and precedence incl explicit false, blank/null fallback, invalid refusal, help/template, forwarded to each instance/session on all transports and full/compact sets. |

Run fixture/unit suites first. Targeted real SAP integration checks on both served system kinds, soft mode for regression and hard mode for selected transport cases per CLAUDE.md and src/__tests__/integration/README.md. Shared object setup/activation requires owner collaboration; save complete logs, not truncated. Record platform and date, not landscape identifiers. No SAP measurement is claimed in this spec. Before release run installed-package tests and release gates. Acceptance: one SAP reading, two consistent channels; declared SDK schemas accept every success; no text changes; no additional SAP work; script and direct access independent of MCP switch; public discovery without dist imports.

## 10. Documentation to update during implementation

- docs/user-guide/AVAILABLE_TOOLS.md, AVAILABLE_TOOLS_READONLY.md, AVAILABLE_TOOLS_HIGH.md: covered shapes, identity/counts, raw and range semantics, compact equivalence.
- docs/user-guide/SCRIPT_RUNS.md: new mcp.call shape, example using fields rather than parsing content, other tools' fallback, memory/resource distinctions.
- docs/user-guide/TOOL_SEARCH.md: schema discovery outside search, unchanged meaning vectors and search meta.
- docs/configuration/YAML_CONFIG.md, docs/user-guide/CLIENT_CONFIGURATION.md, src/lib/config/README.md, generated help/templates: flag, precedence, default and schema/answer pairing.
- src/lib/handlers/README.md, src/embeddable/docs/ARCHITECTURE.md, docs/architecture/TOOLS_ARCHITECTURE.md: public API/schema conversion, scriptEligible, direct vs MCP delivery, typed projection/error arms.
- CHANGELOG.md: compatible feature, off-by-default connection, staged scope. All shipped examples, schema descriptions, fixtures and measurement notes follow CLAUDE.md naming rule. Remove this active spec after implementation or cancellation.

## 11. Open questions and recommendations

1. **MCP discovery while off:** recommend always publish definition internally, publish MCP outputSchema only when on. SDK/client require pairing; confirm this interpretation of owner's decision rather than duplicating schema in metadata.
2. **Raw:** recommend document/response arms, no normalization parse; callers wanting records choose non-raw.
3. **Incomplete identity/code vocabulary:** recommend required nullable fields with real URI/technical name where available and open returned ADT codes; do not guess types or distinct-object counts.
4. **Where-used terse containers:** recommend omit pure nodes at terse as its approved listing does, but put resolved owner on each usage; explicit containers at medium/full. Distinguish SAP reference and usage row counts.
5. **Mixed compact and deferred paths:** recommend explicit unstructured arm only outside staged compact routes and explicit acknowledgment arms where served; no migration of retrieval schemas. Preserve payload association.
6. **Source metadata/hashes:** recommend no new reads, null unknown package or statement-only hash; inclusive absolute lines separate from relative input lines, exact outline ref/address for handoff.
7. **Errors:** recommend typed original diagnostics with canonical ItemError and unchanged partial/error flag semantics; SDK-generated protocol failures remain allowed content-only.
8. **Extra metadata originally proposed:** defer refusal remedies, size classes and link tables until embedder measurement. Input schema, typed identities and argument-aligned fields suffice for stage one. Export scriptEligible without changing it.
9. **Allocation and schema size:** measure representative where-used, package and outline runs with both channels (IPC bytes, memory and model context) before extending scope. No server-selected truncation or detail switching.

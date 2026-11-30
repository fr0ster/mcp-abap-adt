# Migrating to 25.0.0

25.0.0 is a major (the owner's decision). Its main change: **the server chooses no limit of its
own** ([#391](https://github.com/fr0ster/mcp-abap-adt/issues/391),
[#400](https://github.com/fr0ster/mcp-abap-adt/pull/400)): every count, depth and parallelism is
now the consumer's or SAP's. Every change a caller on the 24.x contract can notice, and what it
does now:

- **Three arguments are required**: the data tools' `row_number` / `max_rows`, `max_objects` of
  the memory snapshots and `row_number` of the AMDP data preview — pass them ("Callers of the data
  tools, the memory snapshots and the AMDP data preview", below).
- **The server's default limits are gone**: pass the former value where you relied on it ("Callers
  that relied on a default limit", below); start with `--requests-in-flight=8` for the former
  parallelism.
- **Answers changed**: a terse debugger stop has no `stack_depth`, `GetIncludesList` no `truncated`,
  error texts are whole — a reader of those fields drops them ("Readers of an answer", below).
- **`GetObjectsList` keeps an object whose metadata read SAP refused** and goes on — a reader looks
  for `metadata_error` per object and `refused_objects` instead of a failed call (below).
- **`GetEnhancementImpl` answers SAP's `403` as SAP gave it**, with no repository search after it —
  a caller that relied on the search's explanation of the name's type runs `SearchObject` itself
  (below).
- **Access restrictions no longer check `CheckPackage` and `ValidateServiceBinding` on
  `package_name`** — a deployment that used `--allowed-packages` to keep those calls in its packages
  denies them by name with `--deny-actions` ("Access restrictions", below).
- **Tool lists and schemas**: the read-only binaries list every read (139 tools on stdio, against an
  on-premise system); every core tool's schema but the envelope tools' carries
  `additionalProperties` — a consumer that indexes or caches the tool list rebuilds it ("Consumers
  of the tool lists", below).
- **Embedders**: two header keys are deprecated, new header pairs and options exist ("Embedders",
  below).

Everything else adds tools or reads; activation and table settings send the same requests as in
24.2.2 (below). The [CHANGELOG](../CHANGELOG.md) has every item.

The packages are the eighteen of 24.2.x, all at **25.0.0**, every sibling range at `^25.0.0`. The
ADT dependencies move to `@mcp-abap-adt/adt-clients` 49, `@mcp-abap-adt/adt-strategies` 0.30 and
`@mcp-abap-adt/interfaces-adt` 34.2; `@mcp-abap-adt/adt-code-analyzer` 0.1.1 is new (the outline
views and `GetSourcePart`).

## Callers of the data tools, the memory snapshots and the AMDP data preview: the count is required

| Tool | Argument | Before | Now | For the former answer |
|---|---|---|---|---|
| `GetSqlQuery` | `row_number` | 100 when absent (`0` too) | required, sent as given | `row_number: 100` |
| `GetTableContents` | `max_rows` | 100 when absent (`0` too) | required, sent as given | `max_rows: 100` |
| compact `HandlerGetData` | `max_rows` | 100 when absent | required, sent as given | `max_rows: 100` |
| `MemorySnapshotGet`, `MemorySnapshotDelta` | `max_objects` | 50 when absent | required (SAP answers `400` without a count) | `max_objects: 50` |
| `AmdpDebugGetTable` | `row_number` (new) | always 100 | required (SAP answers `400` SY 530 without a count, both kinds) | `row_number: 100` |
| compact AMDP `getDataPreview` | `row_number` | handed on when given, else none sent | required, refused by the handler before any request | `row_number: 100` |

A call without the argument is refused before any request to SAP: by its schema, and compact AMDP
`getDataPreview` by its handler. For the SQL data tools SAP refuses `0` and a negative row count
with `400`, and accepts at most 2147483646 (measured on the BTP ABAP environment, 2026-11-27); the
AMDP schemas take a count of at least 1. For the SQL data tools, when fewer records are listed than the selection holds, the answer says
so: terse `# rows <listed> of <total>, cut at row_number <n>` (`cut at max_rows <n>` for
`GetTableContents`; `HandlerGetData` names the parameter of the read it routes to), medium and full `rows_listed` and
`cut_by`.

## Callers that relied on a default limit: pass it

Without the argument, these calls read what SAP gives — usually more than before; for
`GetAdtTypes` fewer.

| Tool | Argument | Former default | Absent now |
|---|---|---|---|
| `SearchObject`, compact `search_object` | `maxResults` | 100 (`0` too) | SAP's own bound (200 hits measured) |
| `RuntimeListFeeds` | `max_results` | 50, at most 1000 | every page, until SAP offers no next one |
| `GetPackageTree`, compact `package_tree` | `max_depth` | 5 | every level |
| `GetObjectInfo` | `maxDepth` | 1 (2 for programs and function groups in a direct call) | every level; `0` is the object alone |
| `GetIncludesList` | — | depth 20, then `truncated` | every level; no `truncated` mark |
| `GetEnhancements` | `max_includes` | 50 (`0` too) | every nested include |
| `RuntimeAnalyzeProfilerTrace`, compact profile `analyze` | `top` | 10 (`0` became 1) | every row |
| `RunATC` | `max_findings` | 100 | no cap sent (`maximumVerdicts` absent) |
| `GetAdtTypes` | `max_item_count` (new) | always 999 | SAP's own: 100 of 375 object types (measured); pass `999` for all |

The parallelism is the consumer's too: `SearchSource` on a destination without an ADT batch kept 8
source reads in flight, and the package walks' single-request reader 8. Now one request is in
flight unless the server is started with `--requests-in-flight=<requests>`
(`MCP_REQUESTS_IN_FLIGHT`, YAML `requests.inFlight`, an embedder's `requestsInFlight`); over RFC
always one. Start with `--requests-in-flight=8` for the former behaviour.

## Readers of an answer

- A terse debugger stop lists every frame; `stack_depth` is gone (ABAP and AMDP stops, compact
  stack).
- Error texts are never truncated (before: SAP's body at 2000 characters, the error log lines at
  500 and 1000, a preview URL's error page at 300).
- `GetObjectsList` at `detail` medium and full keeps an object whose metadata read SAP refused, with
  SAP's status and message (`metadata_error`, `METADATA_ERROR`, `# metadata_error`), and goes on;
  every level counts them (`# refused <n>`, `refused_objects`). A `401`, a credential refusal and a
  failed envelope still end the call.
- `GetEnhancementImpl` answers a `403` as SAP gave it, on premise and on ABAP Cloud: no repository
  search follows it. A caller that read the name's type from that search calls `SearchObject` with
  the name.
- A failed answer may carry `connection_cause`, `session_error` and `session_lost` (new fields;
  nothing removed).

## Consumers of the tool lists

- The read-only binaries (`mcp-abap-adt-ro`, `-http-ro`, `-sse-ro`) serve every read
  `mcp-abap-adt` serves: 139 tools on stdio against an on-premise system (78 in 24.2.2; 140 on
  Streamable HTTP, 138 on SSE; the data tools aside). The 51 reads that sat in the high and debug
  groups only (the class's local include reads, the `Check<Type>` tools, the per-type version tools,
  `ListServiceBindingTypes`, `ValidateServiceBinding`, the memory snapshot reads) join them, with
  the four read envelope tools, `GetSourcePart`, the type group reads and
  `GetAbapKeywordDocumentation`. The compact `-ro` binaries keep their tool count (one more
  `HandlerSystem` action, more `HandlerGet` parts).
- On ABAP Cloud `GetObjectOutline` takes `PROG/P`, and `GetMainPrograms`, compact `HandlerGet`
  `INCLUDE` part `main_programs` and `GetEnhancementImpl` are listed.
- Every core tool but the envelope tools is registered as a loose object, so its listed schema
  carries `additionalProperties`; its handler gets the arguments it got before.
- A consumer that indexes the tool list (a tool RAG, a cached tool list) indexes it again.

## Access restrictions

`CheckPackage` and `ValidateServiceBinding` are reads now, so `--allowed-packages` no longer
checks them on `package_name`: the restrictions check the write tools alone
([ACCESS_RESTRICTIONS.md](user-guide/ACCESS_RESTRICTIONS.md)). A deployment that must keep these two calls
out of other packages denies them with `--deny-actions`.

## Activation and table settings: no change for a caller

The activation tools and `UpdateTableSettings` / compact `HandlerUpdate` `TABLE_SETTINGS` send the
same requests and answer as in 24.2.2: with adt-clients 49 the server itself reads the inactive
objects after a checklist that leaves the outcome open (`src/lib/strategies/activationJudged.ts`),
and the table settings are read with their ETag, patched and written whole with `If-Match` — the
same GET and PUT under the same lock. An embedder that calls `@mcp-abap-adt/adt-clients` directly
follows the library's MIGRATION-49.

## Embedders

- `messageClassMessage.create` and `messageClassMessage.delete` of `DEFAULT_ADT_HEADERS` /
  `AdtOperation` (`@mcp-abap-adt/lib/adt-headers`) are deprecated: they have no effect since
  adt-clients 48 (the message tools send `messageClassMessage.update`) and are removed in a later
  major (they stay in 25.0.0: removing them is not part of this release).
- `DEFAULT_ADT_HEADERS` gains `tableSettings.updateMetadata` (the table settings PUT) and the type
  group pairs; a header port that states every operation states them too.
- `requestsInFlight` (`BaseMcpServer`, `EmbeddableMcpServer`, `HandlerExporter`) and
  `openEnvelopes` are new options; `codeAnalyzer` (`EmbeddableMcpServer`, `HandlerExporter`)
  replaces the shipped `@mcp-abap-adt/adt-code-analyzer`.

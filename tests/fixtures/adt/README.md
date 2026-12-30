# Raw ADT wire corpus

Real responses from a real SAP system, recorded byte for byte, so the result and
error strategies can be written against documents someone has actually seen. Writing a parser first
and meeting the document later is how the transport-tree parser broke in #168.

**What this is: a catalogue of response variants.** One endpoint answers
differently depending on the state it is asked about — a name that is free or
taken, an object locked or not, a package populated, empty or absent, a source
that compiles or does not. Those are not contradictions to be resolved; they are
the variants a strategy has to survive. The corpus exists to enumerate them, and
a gap here is a state nobody has seen the answer for, not a disagreement.

So read the coverage table below as: which endpoint, in which state, answered
what. Where an endpoint has one row, one state has been observed and the others
are unknown.

48 cases, 61 exchanges. Captured by `scripts/capture-adt-corpus.ts` (removed in #234; last at
`f78b9611`) against the ABAP trial system, package `ZMCP_SHR_PKG` and its 29 restored polygon objects.
Those are the 48 cases and 61 exchanges of that run; later cases were added by hand and are
listed in their own sections below (the last: `atc-result-by-display-id-objects`, 2026-11-03). The files in this
directory outnumber that run's.

## Layout

Each exchange is two files:

- `<case>--<NN>-<tag>.body.{xml,txt,json}` — the response body, unparsed.
- `<case>--<NN>-<tag>.json` — the sidecar: request method, url, **params**,
  caller headers, request body, and the response status and headers.

`_run-<timestamp>.json` is a run manifest: every case, its outcome and its
exchange count. A case recorded as `skipped` was never attempted; one recorded as
`completed` with zero exchanges was attempted and produced nothing.

Two runs built this corpus. The first captured nineteen cases and was cut short
before its own cleanup, which is why the manifest feature exists at all; it
predates that feature and left no manifest. The second topped the corpus up and
re-captured the nodestructure cases so they would carry `params`. Four bodies
from the first run were scrubbed of the SAP user id afterwards with a literal
substitution, the same one the recorder now performs during capture.

Read `request.effectiveUrl` in the sidecar, not `request.url`. `makeAdtRequest`
takes the query string as a separate `params` option and much of adt-clients uses
it, so the bare url does not identify the request. All twelve nodestructure
exchanges address the same endpoint and differ only in `params`.

## What is not verbatim

- **Request headers are the caller's, not the wire's.** The connection adds the
  default Accept, `sap-adt-connection-id`, the stateful-session headers, the CSRF
  token and Authorization below the interception point. That is also why no
  credential can appear here: the recorder never sees one.
- **The SAP user id is replaced with `SAPUSER01`.** SAP writes it into ordinary
  answer text, so it is substituted rather than dropped, an error strategy still
  has to see that a user name sits there. This makes the body a few bytes shorter
  than the recorded `content-length`. Do not assert on `content-length`.
- The CSRF handshake and the 403-retry are invisible here. They happen inside
  `makeAdtRequest`, below the interceptor.

The `system-description-*` cases (below) were recorded by a hand-run client, not
by the recorder, from three systems of three releases. Their bodies are byte for
byte except for these substitutions:

- **The host name becomes `abap.example.com`.** Discovery and core discovery
  write the system's own absolute URL into a few links (the push channel's
  `wss://` template, the stateful and stateless endpoint collections, two Web
  Dynpro configuration templates, the 7.40 ABAP documentation link). The host is
  replaced, the scheme and port are kept: they say whether the system advertises
  HTTPS, and a port is not an identity. 11 substitutions in all.
- **A system id inside a name becomes `SID`.** One software component of the
  cloud system carries the system id in its own name; `Z<id>_CONFIG_SWC` is
  recorded as `ZSID_CONFIG_SWC`. One substitution.
- **No `sap-client` value, user id, IP address or transport number** was in any
  of these answers, so nothing else was replaced. `DEV` as the release of `HOME`
  and `LOCAL` in `system/components` is SAP's own value, written on every
  release, not a system name.
- **The caller's `Accept` is `*/*`** on the six GETs (the server refuses a
  request with no Accept at all, `400` `acceptHeaderMissing`, measured on
  S/4HANA 2025); the POST carries Eclipse's typed Accept. The client added
  Authorization, the session cookie and, on the POST, the CSRF token; none is
  recorded. None of these systems sent `sap-adt-saplb`, so no sidecar carries
  it, and `set-cookie` is dropped.

## Normal cases

| Case | What provoked it | What came back |
|---|---|---|
| `read-class-source-text` | read `ZBP_MCP_SHR_I_ROOT` | 200, `text/plain`, ABAP source |
| `read-function-module-source-text` | read `Z_MCP_SHR_FM` in `ZMCP_SHR_FGRP` | 200, `text/plain`, ABAP source |
| `check-success-verdict` | check the active `ZBP_MCP_SHR_I_ROOT` | 200, `chkrun:checkReport status="processed"`, no messages |
| `activation-success-verdict` | activate the scratch class with valid source | 200, `chkl:properties activationExecuted="true"`, no `msg` children |
| `activation-nothing-to-activate` | activate the same class again, with nothing left to do | 200, `activationExecuted="false"`, `generationExecuted="true"`, **no `msg` children** — the attribute alone is not a refusal |
| `delete-success` | delete the scratch class, unlocked | 200 twice: `isDeletable="true"`, then `isDeleted="true"` |
| `read-table-metadata-structure` | read metadata of `ZMCP_SHR_RTABL` | 200, `blueSource` document |
| `read-package-contents-structure` | contents of `ZMCP_SHR_PKG` | 200, `asx:abap` with populated `OBJECT_TYPES` |
| `read-object-tree-structure` | walk `ZMCP_SHR_PKG`, depth 2 | 200 × 8, one root call then one per object type |
| `read-where-used-list-structure` | where-used on `ZBP_MCP_SHR_I_ROOT` | 200, `usageReferenceResult numberOfResults="1"` |
| `read-transport-search-configurations` | the saved transport searches this system holds | 200, `configurations:configurations`, one `configuration` addressed by an `atom:link href` |
| `read-transport-list-structure` | transport requests for the saved search above | 200, `tm:root` → `tm:workbench` → `tm:modifiable` → one `tm:request` |
| `lock-success` | lock the scratch class | 200, `asx:abap` carrying the lock handle |
| `unlock-success` | unlock with a valid handle | 200, **zero-byte body** |

## Recorded by hand, not by the script

| Case | What provoked it | What came back |
|---|---|---|
| `read-metadata-table-type` | `GET /sap/bc/adt/ddic/tabletypes/string_table`, Accept `application/vnd.sap.adt.tabletype.v1+xml`, an on-premise system, 2026-11-01 | 200, `ttyp:tableType` of SAP's `STRING_TABLE`: root description and `descriptionTextLimit="60"`, four `atom:link`s, a `packageRef` with a description of its own, `rowType`, `primaryKey`, `secondaryKeys`, and `ttyp:valueHelps` with SAP's value lists |

The body is the answer byte for byte, one line as SAP sent it, except that
`adtcore:responsible`, `changedBy` and `createdBy` were set to `SAP` and
`masterSystem` to `SID`. It was taken by a direct GET, not by
`scripts/capture-adt-corpus.ts`; the response headers were not recorded, and the
sidecar carries no timestamp. The table-type tests share it (`getTypeInfo`,
`tableTypePatch`, `tableTypeTools`, `includeTableTypeMetadataReads`).

| Case | What provoked it | What came back |
|---|---|---|
| `atc-results-list-central` | `GET /sap/bc/adt/atc/results?centralResult=true&createdBy=*&ageMin=0&ageMax=3650`, Accept `*/*`, the ABAP cloud trial system, 2026-11-02 | 200, `atcresult:resultList` of six `atcresult:result`, each `displayId`, `title`, `checkVariant`, an empty `runSeries`, `createdAt` and `aggregates` (`numPrio1`…`numPrio4`, `numFailure`) |
| `atc-result-by-display-id` | `GET /sap/bc/adt/atc/results/{displayId}?activeResult=false&includeExemptedFindings=false`, the same system and day | 200, the same `resultList` holding one result with `objects`: one `atcobject:object` (a function group) with three `atcfinding:finding`, each with its documentation `atom:link` and `quickfixes` |
| `atc-result-by-display-id-objects` | the same read of a run over three objects, the same system, 2026-11-03 | 200, one result with three `atcobject:object` (two classes and a function group) and four findings between them; the generated title names the user, set to `SAPUSER01` |
| `atc-results-list-empty` | `GET /sap/bc/adt/atc/results?activeResult=true&createdBy=*`, the same system and day | 200, an empty `atcresult:resultList` |

The bodies are the answers byte for byte, except that every SAP user id
(`author`, `processor`, `lastChangedBy`) was set to `SAPUSER01`. They were
taken by a direct GET; the response headers were not recorded.

| Case | What provoked it | What came back |
|---|---|---|
| `read-outline-class` | `GET /sap/bc/adt/oo/classes/{name}/objectstructure`, Accept `application/vnd.sap.adt.objectstructure.v2+xml`, a class the measurement created (types, attributes, an event, public, protected and private methods, an implemented interface), 2026-11-04 | 200, nested `abapsource:objectStructureElement`s with `visibility`, `level`, `clif_name`, and `atom:link`s positioned `./source/main#start=l,c;end=l,c` |
| `read-outline-local-class` | the same read of a class with a local class and a local type | 200, `CLAS/OCL`, `CLAS/OLD` and `CLAS/OLT` elements pointing into `./includes/definitions` and `./includes/implementations` |
| `read-outline-interface` | `GET /sap/bc/adt/oo/interfaces/{name}/objectstructure`, the same Accept | 200, `INTF/IT`, `INTF/IA`, `INTF/IE`, `INTF/IO` with positions |
| `read-outline-program` | `GET /sap/bc/adt/programs/programs/{name}/objectstructure`, the same Accept, on premise | 200, `PROG/PL`, `PROG/PLM`, `PROG/PY`, `PROG/PD`, `PROG/PE`, `PROG/PU`, `PROG/I`, `PROG/PX`; links name their target (`#type=…;name=…`), no positions |
| `read-outline-function-group` | `GET /sap/bc/adt/functions/groups/{name}/objectstructure`, the same Accept | 200, `FUGR/I`, `FUGR/PX` and `FUGR/FF` elements, each link a source URI |

The bodies are the answers byte for byte (plan D1's measurement, on premise and on ABAP cloud: the
same apart from object names), copied from adt-clients' corpus (`corpus/adt/answers/`); the
sidecars hold the request and the status, and no response header but the content type.
`GetObjectOutline` reads them.

| Case | What provoked it | What came back |
|---|---|---|
| `read-package-quick-search-mask` | `GET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query={shared package}*&maxResults=1000&objectType=DEVC`, Accept `application/xml`, an on-premise system, 2026-11-07 (plan D23b, Step 7) | 200, `adtcore:objectReferences` holding one `adtcore:objectReference` — `uri`, `type="DEVC/K"`, `name`, `packageName`, `description` — the package the `*` matches with zero characters; no count, no "more" marker |

The body is the answer byte for byte; it names no user. The sidecar keeps the response
headers with `sap-adt-saplb` set to `REDACTED`. It was taken by a direct GET from a live
test's connection, the request `searchObjects` (adt-clients) sends.

| Case | What provoked it | What came back |
|---|---|---|
| `search-adobe-form-new` | `GET /sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query={name}&objectType=SFPF`, Accept `application/xml`, an inactive form of the run's own created through ADT, on premise, 2026-12-30 | 200, one `adtcore:objectReference`, its `uri` under `/sap/bc/adt/formobjects/sfpf5f/` |
| `search-adobe-form-classic` | the same search of an inactive form of the run's own copied in transaction SFP | 200, one reference, its `uri` under `/sap/bc/adt/vit/wb/object_type/sfpf5f/`: the one answer that tells a classic form from a new one |

The bodies are the answers byte for byte; they name no user. The sidecars keep part of the response headers.

| Case | What provoked it | What came back |
|---|---|---|
| `activation-preaudit-still-inactive-751` | `POST /sap/bc/adt/activation?method=activate&preauditRequested=true`, one class reference, SAP_BASIS 751 (fr0ster/mcp-abap-adt#351, 2026-11-09) | 200, `ioc:inactiveObjects` of eight entries, two of them held here, no message; nothing activated |
| `activation-sync-activated-751` | the same reference with `preauditRequested=false`, the same system | 200, an empty body; activated |
| `activation-runs-absent-751` | `POST /sap/bc/adt/activation/runs?…`, the same system | 404: the system's discovery lists no `/activation/runs` |
| `system-description-751-partial` | `GET /sap/bc/adt/discovery`, the same system | the activation collections the issue lists, and nothing else |
| `activation-group-alone-s4-2025` | a function group's reference alone, `preauditRequested=true` then `false`, with the inactive list after each, S/4HANA 2025, 2026-11-09 | `ioc:inactiveObjects` (01), then `chkl:messages` `activationExecuted="false"` with no message (04); the inactive list still naming the group and `SAPL<group>` (02, 03, 05, 06) |
| `activation-reactivate-active-s4-2025` | a class activated (01), then again with `preauditRequested=false` (03), the inactive list after each, S/4HANA 2025, 2026-11-09 | `activationExecuted="true"`, then `activationExecuted="false"` with no message; every list empty — nothing to activate |

Copied from adt-clients' corpus (`corpus/adt/answers/`, `corpus/adt/discovery/`), notes
and placeholders as recorded there, laid out one element per line as that corpus keeps them,
with no line break after the XML declaration (as SAP sends it, so the ordered round trip holds): the 751 cases come from the issue's measurements, and of
the eight `ioc` entries only the two the issue shows in full are held (the note says so); the S/4HANA 2025 cases were taken by a hand-run probe, transport numbers and the user as
placeholders. The activation tests replay them (`activationNotActivated`, the group path's
discovery choice, the read after a run's silent results).

| Case | What provoked it | What came back |
|---|---|---|
| `dump-views-cloud` | `GET /sap/bc/adt/runtime/dump/{id}` (01), `…/summary` Accept `text/html` (02), `…/formatted` Accept `text/plain` (03): one dump in the three views `RuntimeGetDumpById` offers, the ABAP cloud trial system, 2026-11-27 (fr0ster/mcp-abap-adt#396) | 200 each: a `dump:dump` root whose attributes and termination link name the summary fields (01); an HTML fragment with a "Header Information" table (02); plain text with a header block (03). 02 and 03 are labelled in the logon language |

Taken by a hand-run probe through adt-clients' `getById`; the response headers were not
recorded. The user id is `SAPUSER01`, the user's GUID, the transaction and EPP ids and the EPP component name are zeroed, the
application server is `APPSERVER`, the system `SID`, the dump id `DUMPID`, the HTTP host
`sap.example.invalid`. The formatted body is cut after its chapter "Information on where
terminated" (the rest holds the variables of every active call); its last line says so.
`dumpSummaryViews.test.ts` replays the three.

## Refusals

| Case | What provoked it | How SAP refused |
|---|---|---|
| `refusal-object-not-found` | read class `ZMCP_BLD_NOPE_CLS99` | **404**, `exc:exception`, `type id="ExceptionResourceNotFound"` |
| `refusal-package-not-found-tree` | read package `ZMCP_BLD_NOPKG9X` | **404**, `exc:exception`, same type, different message class |
| `refusal-lock-held-by-other` | second LOCK while the first is held | **403**, `exc:exception`, `ExceptionResourceNoAccess` |
| `refusal-write-not-locked` | PUT source with a garbage lock handle | **423**, `exc:exception`, `ExceptionResourceInvalidLockHandle` |
| `refusal-check-nonexistent-object` | check a class that does not exist | **200**, `status="notProcessed"`, reason in `statusText` |
| `refusal-syntax-check` | check hypothetical broken source | **200**, `status="processed"` plus a `checkMessage type="E"` |
| `refusal-activation-fails` | activate the class after saving broken source | **200**, `activationExecuted="false"` plus `msg type="E"` |
| `refusal-delete-refused` | delete the class while still locked | **200** twice, `isDeletable="false"` then `isDeleted="false"` |
| `refusal-package-not-found-contents-empty` | contents of `ZMCP_BLD_NOPKG9X` | **200**, zero-byte body, no content-type |
| `refusal-package-not-found-objectslist-empty` | nodestructure on the same | **200**, zero-byte body |
| `refusal-package-not-found-hierarchy-direct` | hierarchy walk on the same | **200**, zero-byte body |
| `read-empty-package-contents` | both walkers on `ZMCP_BLD_PKG01`, which **exists and is empty** | **200**, zero-byte body |

## Coverage: endpoint by state

27 endpoints so far. Fifteen of them have exactly one observed state — that is
where the corpus is thin, not where it is wrong.

**Two or more states observed**

| endpoint | states seen |
|---|---|
| `/oo/classes/<obj>/source/main` | read, written, refused unlocked (423), absent (404) |
| `/repository/nodestructure` | populated, empty package, absent package, eight tree levels |
| `/oo/classes/<obj>` | locked, lock refused (403), unlocked, written |
| `/checkruns` | clean, syntax error, object absent |
| `/activation` | activated, refused |
| `/deletion/delete` | deleted, refused |
| `/deletion/check` | deletable, not deletable |
| `/oo/validation/objectname` | name free, name taken (400) |
| `/ddic/tables/validation` | name free, name taken (400) |
| `/ddic/ddl/validation` | name free, name taken (200 + `SEVERITY`) |
| `/packages/<obj>` | read, absent (404) |

**One state observed — the thin part**

`/ddic/domains/validation` (taken only) · `/functions/validation` (taken only) ·
`/oo/classes` create · `/ddic/domains` create · `/ddic/dataelements` create ·
`/cts/transportrequests` (empty list only) ·
`/repository/informationsystem/usageReferences` (one hit only) · and the seven
metadata reads, one object each.

## What a system says about itself: three releases

Three cases, recorded 2026-10-27, read-only: the requests Eclipse ADT sends at
logon, asked of one system per release. The case names the release, never the
system. `docs/architecture/SYSTEM_DESCRIPTION.md` reads them.

| Exchange | Request | Status | Body |
|---|---|---|---|
| `system-description-s4-2025--01-core-discovery` | `GET /sap/bc/adt/core/discovery` | 200 | 2 161 B, `atomsvc+xml`, 4 workspaces |
| `system-description-s4-2025--02-compatibility-graph` | `GET /sap/bc/adt/compatibility/graph` | 200 | 32 008 B, 207 nodes, 105 edges |
| `system-description-s4-2025--03-discovery` | `GET /sap/bc/adt/discovery` | 200 | 401 182 B, 126 workspaces, 831 collections |
| `system-description-s4-2025--04-system-components` | `GET /sap/bc/adt/system/components` | 200 | 18 969 B, `atom+xml` feed, 92 components |
| `system-description-s4-2025--05-objecttypes` | `GET …/informationsystem/objecttypes?maxItemCount=999&name=*&data=usedByProvider` | 200 | 100 415 B, 386 named items |
| `system-description-s4-2025--06-releasestates` | `GET …/informationsystem/releasestates?maxItemCount=999&name=*` | 200 | 13 329 B, 20 named items |
| `system-description-s4-2025--07-typestructure` | `POST /sap/bc/adt/repository/typestructure`, no body | 200 | 492 580 B, 721 type descriptors |
| `system-description-abap-cloud--01-core-discovery` | `GET /sap/bc/adt/core/discovery` | 200 | 2 159 B, 4 workspaces |
| `system-description-abap-cloud--02-compatibility-graph` | `GET /sap/bc/adt/compatibility/graph` | 200 | 32 008 B, identical to S/4HANA 2025's |
| `system-description-abap-cloud--03-discovery` | `GET /sap/bc/adt/discovery` | 200 | 444 622 B, 127 workspaces, 947 collections |
| `system-description-abap-cloud--04-system-components` | `GET /sap/bc/adt/system/components` | 200 | 2 599 B, 11 components |
| `system-description-abap-cloud--05-objecttypes` | `GET …/informationsystem/objecttypes?…` | 200 | 97 312 B, 373 named items |
| `system-description-abap-cloud--06-releasestates` | `GET …/informationsystem/releasestates?…` | 200 | 13 744 B, 21 named items |
| `system-description-abap-cloud--07-typestructure` | `POST /sap/bc/adt/repository/typestructure` | 200 | 470 556 B, 708 type descriptors |
| `system-description-basis-740--01-core-discovery` | `GET /sap/bc/adt/core/discovery` | **200** | **0 B, `text/html`** |
| `system-description-basis-740--02-compatibility-graph` | `GET /sap/bc/adt/compatibility/graph` | 200 | 28 516 B, 182 nodes, 95 edges |
| `system-description-basis-740--03-discovery` | `GET /sap/bc/adt/discovery` | 200 | 34 603 B, 36 workspaces, 125 collections |
| `system-description-basis-740--04-system-components` | `GET /sap/bc/adt/system/components` | **200** | **0 B, `text/html`** |
| `system-description-basis-740--05-objecttypes` | `GET …/informationsystem/objecttypes?…` | **404** | 26 B, `text/plain`: `No suitable resource found` |
| `system-description-basis-740--06-releasestates` | `GET …/informationsystem/releasestates?…` | **404** | 26 B, the same text |
| `system-description-basis-740--07-typestructure` | `POST /sap/bc/adt/repository/typestructure` | 200 | 201 721 B, 464 type descriptors |
| `system-description-basis-740--08-core-discovery-atomsvc` | `GET /sap/bc/adt/core/discovery`, Accept `application/atomsvc+xml` | **200** | **0 B, `text/html`**: the typed Accept changes nothing |
| `system-description-basis-740--09-system-components-atom` | `GET /sap/bc/adt/system/components`, Accept `application/atom+xml;type=feed` | **200** | **0 B, `text/html`** |

On 7.40 an unserved path answers in two ways. The two information-system lists
answer `404` with a line of plain text; `core/discovery` and `system/components`
answer **`200` with an empty `text/html` body**, whatever the Accept — the same
silence the package walkers answer with (measured). Why the two differ is not
on the wire; that the second pair has no handler at all on 7.40 is an inference.
A reading that takes `200` as "served" calls `core/discovery` present on 7.40.

## A delete is one request on adt-clients 18, not two

The chain used to be `POST /deletion/check` then `POST /deletion/delete`. On 18
the member sends the delete alone. Both documents are still here, under their
own case names rather than as steps of a chain that no longer exists:

| case | document |
|---|---|
| `deletion-check-allows` | `del:checkResponse`, `isDeletable="true"` |
| `refusal-deletion-check-refuses` | `del:checkResponse`, `isDeletable="false"` |
| `delete-success` | `del:deletionResult`, `isDeleted="true"` |
| `refusal-delete-refused` | `del:deletionResult`, `isDeleted="false"` |

`/deletion/check` is still a live endpoint and its document is a distinct shape,
so a handler that wants the verdict before deleting still has something to read.

## Create: three variants, one of which is silence

| family | status | body |
|---|---|---|
| class | **200** | **0 bytes, no content-type** |
| domain | **201 Created** | 1878 bytes, `domains.v2+xml` |
| data element | **201 Created** | 1345 bytes, `dataelements.v2+xml` |

Three endpoints, three answers. A class create answers nothing at all, so the
outcome is the status; the DDIC creates answer the full metadata of what they
made. A create strategy has to cope with a body that may not be there. Thirteen
more families are unrecorded, and a refused create — a name already taken,
reaching the endpoint rather than the validation — is unrecorded for all of
them.

A successful source write is the same: `PUT .../source/main` answers **200 with
zero bytes**. The corpus previously held only the refused write (423), so
nothing recorded that a write that works says nothing.

## Metadata: one variant per family, eight families

Eight families read off one system. Each negotiates its own media type, and
seven distinct root elements came back:

| family | media type | root |
|---|---|---|
| class | `oo.classes.v4+xml` | `class:abapClass` |
| function group | `functions.groups.v3+xml` | `group:abapFunctionGroup` |
| function module | `functions.fmodules.v3+xml` | `fmodule:abapFunctionModule` |
| DDL | `ddlSource+xml` | `ddl:ddlSource` |
| service definition | `ddic.srvd.v1+xml` | `srvd:srvdSource` |
| package | `packages.v2+xml` | `pak:package` |
| structure | `structures.v2+xml` | `blue:blueSource` |
| behavior definition | `blues.v1+xml` | `blue:blueSource` |

A reading proved against a table has not been proved against a class. The one
shared root is DDIC's generic envelope, and even there the media types differ —
which is what a reading would dispatch on. Only the active version of each has
been read; inactive, and an object that does not exist, are unrecorded.

The function group is worth a note: asking for `functions.groups.v2+xml`, the
value of the constant named `ACCEPT_FUNCTION_GROUP`, gets a **406** from this
system, which serves v3. The client's own read sends `*/*`, and so does the
capture.

## The ABAP keyword documentation (from adt-clients-v49.0.0)

`read-keyword-documentation-{query,topic,topic-link,no-hit}-{abap-cloud,s4-2025}--01-*` and
`refusal-keyword-documentation-version-1-{abap-cloud,s4-2025}--01-topic`: the pages of
`/sap/bc/adt/docu/abap/langu` recorded 2026-11-28 by a GET-only probe on ABAP cloud (trial) and
on premise (S/4HANA 2025), scrubbed of host, user fields (`SAPUSER01`), `sap-client` and the
application server name. Taken from fr0ster/mcp-abap-adt-clients at tag `adt-clients-v49.0.0`
(`packages/adt-clients/corpus/adt/answers/`, by `git show` of each file); each sidecar carries the
page's links (`links`) as the probe counted them. Read by
`unit/keywordDocumentation/keywordDocumentation.test.ts` and `unit/pins/keywordDocumentation.pins.test.ts`.

## Where-used: one name in many Web Dynpro components

`where-used-wdyn-same-names--01-function-module` and `--02-informationsystem-usagereferences`:
the where-used of one function module, Web Dynpro types only (`enable_only_types` `WDYN/YT`),
recorded 2026-12-09 on premise through `GetWhereUsed` at `detail: raw`. Twenty components each
hold a `COMPONENTCONTROLLER` using it and four a view `MAIN`: 21 `WDYN/YT` and 22 `WDYN/WZ`
usages, each with its own uri, under 39 component nodes and 89 package nodes. The bodies are byte for
byte except the system id in `resultDescription`, replaced by `SID`; the usage references body is
the part of SAP's `$batch` answer, and the scope read between the two is not kept. The raw answer
carries the responses only, so each sidecar's `url` is the endpoint the read addresses, not a
captured request, and its `headers` are empty. Read by `unit/whereUsed/whereUsedObjectCounts.test.ts`.

## Validation is not a check run

Two different questions, two different documents, and the word "check" appears
in both — which is what makes them easy to confuse.

**`validate`** asks whether a **name** is admissible for an object of this type
in this package. It never looks at source. Endpoints are per family:
`/oo/validation/objectname`, `/ddic/domains/validation`,
`/ddic/tables/validation`, `/ddic/ddl/validation`, `/functions/validation`.
The element `CHECK_RESULT` belongs to this document.

**`check`** asks whether **source** is correct. One endpoint for everything:
`POST /checkruns`. The document is `chkrun:checkRunReports`.

Each family answers the same question in its own way, measured here rather than
taken from anyone's notes:

| family | name taken | name free |
|---|---|---|
| class | **400** `exc:exception` `InvalidClifName` | 200 `CHECK_RESULT` `X` |
| domain | **400** `exc:exception` `InvalidObjName` | 200 `CHECK_RESULT` `X` |
| table | **400** `exc:exception` `InvalidObjName` | 200 `CHECK_RESULT` `X` |
| DDL | **200** `SEVERITY` `ERROR` + `SHORT_TEXT` | 200 `SEVERITY` `OK` |
| function group | **200** `SEVERITY` `ERROR` + `SHORT_TEXT` | — |

Three answer a taken name with the status; two answer 200 with the verdict in the body. The
discriminator in the second kind is the **value** of `SEVERITY`, not its
presence: a free name answers `OK`.

One name in these fixtures is worth explaining. The taken-domain case uses
`MANDT`, one of SAP's own. An invented `Z` name answers "free", and reading that
as "taken" would have invented a masking defect that is not there — which is
what the first attempt did before the name was checked.

## A unit test run: three exchanges, and the answer is in a header

| step | answer |
|---|---|
| `POST /abapunit/runs` | **201, zero bytes.** The run id is in the `Location` header and nowhere else |
| `GET /abapunit/runs/<id>` | `aunit:run`, `progress status="FINISHED"` — **identical whether the run passed or failed** |
| `GET /abapunit/results/<id>` | `aunit:runResult`; a method that failed carries `alerts` |

Two things follow. A result strategy is handed the whole answer rather than the
body because here the body is empty and the answer is a header. And the status
document reports progress, not verdict — reading pass/fail from it would call
every completed run a success.

The alert itself is the same pair as everywhere else:

```xml
<alert kind="failedAssertion" severity="critical">
  <title>Critical Assertion Error: 'deliberate failure for the corpus'</title>
  <details><detail text="True expected"/></details>
  <stack><stackEntry adtcore:uri=".../includes/testclasses#start=8,0;end=8,0"/></stack>
</alert>
```

ABAP Unit grades on its own scale — `critical`, `fatal`, `tolerable` — which the
reading maps onto the usual letters.

## What a strategy can rest on: a severity and a sentence

Every refusal that carries anything at all carries those two. The forms differ
in how much they add and in whether the severity is stated or has to be
supplied, but the reduction holds:

| form | severity | how |
|---|---|---|
| activation `msg` | `type="E"` | read |
| checkrun `checkMessage` | `chkrun:type="E"` | read |
| deletion `del:message` | `del:type="E"` | read |
| validation | `SEVERITY=ERROR` | read, normalised `ERROR` → `E` |
| `exc:exception` | — | **supplied**: the document is the refusal, the status is the verdict |
| checkrun, not processed | — | **supplied**: `status != "processed"`, reason in `statusText` |
| unit test `alert` | `severity="critical"` | read, normalised `critical`/`fatal` → `E`, `tolerable` → `W` |
| the package walkers | — | nothing to reduce: empty body |

`src/lib/adtRefusal.ts` makes that the contract. Every reading returns a
non-empty `messages`, each entry a normalised letter and the sentence. The two
forms that state no severity get one, because a caller who has to ask which
carriers happened to include one is back to handling five shapes.

Everything above that line is enrichment and may be absent: the T100 key and its
placeholders, a `code`, a line and a URI.

## Where the text comes from: SAP's own messages, rendered

Before the fields, the more useful question — **is the text a message from SAP,
or prose the ADT layer wrote?** Across the seventeen refusals captured, it is
SAP's own message every time. Nothing here looks invented by the HTTP layer.

What differs is whether the carrier keeps the message's **identity** or only its
rendered text.

**The proof is a text that appears twice.** "Resource CLASS ZMCP_BLD_NOPE_CLS99
does not exist." arrives in two documents:

| case | carrier | identity kept |
|---|---|---|
| `refusal-object-not-found` | `exc:exception/message` | **`SADT_RESOURCE` / `002`**, with `V1=CLASS`, `V2=<name>` |
| `refusal-check-nonexistent-object` | `chkrun:statusText` | none — the sentence alone |

Same SAP message, two carriers, and only one of them says which message it is.

**Every key the corpus has is a real ABAP message class.**

| key | message | seen in |
|---|---|---|
| `OO` / `002` | "Class & already exists" | class validation |
| `SWB_TOOL` / `016` | "& with the name & already exists" | domain and table validation — `V1` is the object type |
| `SWB_TOOL` / `025` | "Error while importing object & from the database" | package read |
| `SADT_RESOURCE` / `002` | "Resource & & does not exist." | object read |
| `SADT_RESOURCE` / `026` | "Resource & & is not locked (invalid lock handle: &)" | write without a lock |
| `EU` / `510` | "User & is currently editing &" | lock held |

`SWB_TOOL/016` serving both a domain and a table, with the object type in `V1`,
is the placeholder mechanism in plain view: one message, two renderings.

**Texts that arrive with no identity anywhere in the corpus.** "Data definition
X already exists", "Function group X already exists", "You are already editing
X", "Object X has been checked". Each is almost certainly a T100 message too —
compare "Class X already exists", which *does* come with `OO/002` — but the
carriers that deliver them do not say so, so from the wire alone they cannot be
told from prose.

**One family genuinely is not T100.** Syntax findings —
`Type "STRONG_BUT_NOT_A_REAL_TYPE" is unknown.` — carry
`code="MESSAGE(GTH)"` instead. That is the ABAP compiler's own identifier, not a
message class and number, and it arrives identically from an activation and from
a check run.

**What this means for a strategy.** Keep the sentence always, because it is the
only thing every carrier has. Keep the identity where it exists, because it is
the only thing a caller can match on without reading English — and note that
`IAdtError` has `code`, `adtType` and `namespace` but no home for a T100 key, so
carrying `SADT_RESOURCE/026` needs a decision. Never assume a carrier that
dropped the identity had none to give.

## What carries the error, field by field

This is the question the corpus exists to answer for error handling: **not how
many errors there are, but in what fields the information arrives.** Six forms,
and they carry very different amounts.

| form | sentence | severity | classification | message key | location |
|---|---|---|---|---|---|
| `exc:exception` | `message` | — (the status is the verdict) | `type@id` | **`T100KEY-ID` + `T100KEY-NO` + `V1..V3`** | — |
| activation `msg` | `shortText/txt` | `type` (`E`) | `code` | — | `line`, `href` |
| checkrun `checkMessage` | `chkrun:shortText` | `chkrun:type` | `chkrun:code` | not in our sample | `chkrun:uri` |
| checkrun, no message | `chkrun:statusText` | — | `chkrun:status` | — | — |
| deletion `del:message` | `del:text` | `del:type` (`S`/`E`) | — | — | — |
| validation `SEVERITY` | `SHORT_TEXT` | `SEVERITY` (`OK`/`ERROR`) | — | — | — |
| the walkers | — | — | — | — | — |

**Only `exc:exception` gives the full SAP triple.** A worked example:

```xml
<type id="ExceptionResourceInvalidLockHandle"/>
<message lang="EN">Resource CLASS ZMCP_BLD_ANSCH01 is not locked (invalid lock handle: ZZ_INVALID_LOCK_HANDLE_0001)</message>
<entry key="T100KEY-ID">SADT_RESOURCE</entry>
<entry key="T100KEY-NO">026</entry>
<entry key="T100KEY-V1">CLASS</entry>
<entry key="T100KEY-V2">ZMCP_BLD_ANSCH01</entry>
<entry key="T100KEY-V3">ZZ_INVALID_LOCK_HANDLE_0001</entry>
```

Message class, message number, and the placeholders that were substituted into
the sentence. From those the message can be rebuilt in any language, and matched
on without reading English. Note `T100KEY-NO` is `"026"` — zero-padded, and a
parser that coerces numeric text turns it into `26`, a key no system knows.

**Everywhere else it degrades.** Activation and check runs give a severity, a
sentence and a `code` shaped like `MESSAGE(GTH)` — useful, but not a T100
number. Deletion and validation give a severity and a sentence and nothing
machine-readable at all. A check that never ran gives a sentence in an
attribute, with no severity anywhere. The package walkers give nothing.

**One variant is known to exist and is not here.** adt-clients' check-run parser
reads `chkrun:t100Key` with `msgid`/`msgno`, so some check message somewhere
carries the key. None of ours does. That is a gap in the catalogue, tracked in
issue #200.

## The five refusal shapes

Where an error strategy should look differs by document. A message with
`type="E"` is the right signal in exactly one of the four.

**1. The HTTP status carries it.** `exc:exception`, always with a non-2xx status.
`type id` is a stable machine-readable code, `message` is the sentence,
`properties` holds the T100 message key and sometimes a `LONGTEXT` of SAPscript
HTML. Four cases.

**2. A boolean attribute carries it, under HTTP 200.** Activation answers
`chkl:properties activationExecuted="true|false"`. Deletion answers
`del:isDeleted="true|false"`, its pre-check `del:isDeletable="true|false"`.
Reading these as success because the status was 200 is the masking defect this
design exists to remove.

Do not key on the presence of `del:message` here. A *successful* delete still
carries one, with `del:type="S"` and an empty `del:text`. The attribute is the
verdict; `del:type` only explains it.

**Activation is the exception to its own rule, and the exception is
measured.** `activationExecuted="false"` with **no `msg` children at all**
does not mean SAP declined — it means SAP had nothing to activate. Activating
an already-active class answers exactly that
(`activation-nothing-to-activate`), and so does activating a function group
straight after creating one, because a function group is created active:
`adtcore:version="active"` stands on its metadata before any activation is
asked for. Both measured on trial, 2026-09-16. When SAP does have work, it
answers `activationExecuted="true"` in the same request — activation is not
deferred behind a 200 here. So the verdict is: `false` **plus** a `msg` of
type `E` is the refusal, and `false` alone is a no-op. Deletion's attribute
carries no such exception.

**3. Two attributes, then the messages.** `chkrun:checkReport` needs two
decisions from one document. `chkrun:status="notProcessed"` means the check never
ran at all and `chkrun:statusText` says why; there is no message list to inspect.
`status="processed"` means it ran, and only then does a
`chkrun:checkMessage chkrun:type="E"` mean the object is broken. This is the one
place where "a message with type E" is the correct signal, and it is only correct
after the status check.

**5. A name verdict in an `asx:abap` block.** Validation, for the families that
answer 200. `SEVERITY` other than `OK` is the refusal and `SHORT_TEXT` is the
sentence. Do not reach for this reading on a check-run document, or the other
way round.

**4. Nothing carries it.** The three package walkers answer HTTP 200 with a
zero-byte body and no content-type when the package does not exist. An existing
but empty package answers **identically**, same sha256. There is no signal in the
response, so no strategy can recover one. Only the extra existence round trip
that `GetPackageTree` already pays can tell the two apart. This settles the open
question about whether `GetPackageContents` and `GetObjectsList` should pay it.

## Moving this out

The readings in `src/lib/adtRefusal.ts` and this corpus are meant to leave
together, into a package of their own in the adt-clients repository, with this
file as the documentation of why the readings look the way they do.

**What makes that cheap, and is maintained deliberately:**

- `adtRefusal.ts` imports `fast-xml-parser` and nothing else. No MCP type, no
  handler, no config, nothing from this repository.
- The corpus is plain files. No generator, no build step.
- The fixture location is spelled once, in `src/__tests__/helpers/adtCorpus.ts`
  (test support, resolved from the repository root). Every test asks that
  module. Moving the corpus is one edit, not one per test file.

**What goes:** `src/lib/adtRefusal.ts`, `src/__tests__/helpers/adtCorpus.ts`,
`tests/fixtures/adt/` entire, `src/__tests__/unit/adtRefusalReadings.test.ts`,
`adtRefusalCorpus.test.ts`, `adtMetadataShapes.test.ts`, and this README.

**What stays:** `src/lib/answer.ts` and its tests. That is the MCP adapter —
it turns an answer into an `McpResult`, which is this server's business and not
a strategy's. `answerFromCorpus.test.ts` stays with it and keeps reading the
corpus from wherever it ends up.

**What has to be decided before it is published:** the fixtures carry this
system's own object names — `ZMCP_SHR_*`, `ZADT_BLD_*`, `ZMCP_BLD_*` — and its
package names. They are this project's test polygon rather than anyone's
business data, and the SAP user id is already a placeholder, so nothing here is
sensitive. But they are noise in a public package, and renaming them would break
the byte-for-byte promise that makes the corpus worth having. Renaming, or
keeping them and saying why, is a decision for the move.

## Regenerating

The capture script is gone (#234): written against adt-clients' members of
September 2026, it no longer compiled against adt-clients 37, and a script that
does not compile is one nobody can run. The corpus stays as it was recorded.
The script is in git history at `f78b9611` (`scripts/capture-adt-corpus.ts`),
for its scrubbing rules and its case list. A new capture is a new script against
the API of its day. Whatever it is, it must scrub as that one did (see
`corpusCarriesNoIdentity.test.ts`), create only scratch objects it removes, and
never run an auth command.

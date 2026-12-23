# Script library review against "Accepting a script"

Read-only static review of `script-library/scripts/**` in
`/home/okyslytsia/prj/mcp-abap-adt/.worktrees/guides-library` (branch `feat/guides-library`, working tree
including the uncommitted edits of `script-library/README.md` and `docs/architecture/TOOLS_ARCHITECTURE.md`).
Paths below are relative to that worktree; `wa/` = `script-library/scripts/workaround/core/`,
`an/` = `script-library/scripts/analysis/core/` unless a compact file is named.

**What this review did not do.** It ran nothing against SAP and started no server, so no claim below
about answer sizes or SAP behaviour is measured. The only run data used is the bench's own
recorded logs under `~/prj/mcp-abap-adt-bench/runs-measure*/` (read-only), to check two bench
incidents. Statements marked **[inference]** are my reading, not checked on a system. The analysis
scripts (≈14 000 lines) were read for structure, call sites, route logic and answers, not
line by line; their parsing logic (tokenizers, edge rules) was not reviewed.

## The rules applied

`script-library/README.md:246-274` ("Accepting a script"): (1) a live test on an on-premise system,
every route of a workaround script; (2) the cheapest way: no script for what one or two tool calls do;
routes ADT → SQL tables → RFC function module → temporary class, **chosen per case of the request**;
(3) a short structured answer; a resource only for what is too large or what another script reads
next. `docs/architecture/TOOLS_ARCHITECTURE.md:286-307` ("Answer size"): an answer states first
whether it is whole, what is left out and why.

## How the server uses `@route` (read in code)

The server does **not** choose a route. `@route` is parsed (`script-library/src/header.ts:436-482`)
and used only for words: `hereWords` (`script-library/src/catalog.ts:441-470`) lists the routes the
server's view gives "up to the first that serves every case — a later one never runs"
(`catalog.ts:434-440`), and is called only to build the catalog and `FindScript` text
(`catalog.ts:497`, `script-library/src/provider.ts:178`). No other use of `header.routes` exists in
`src`/`script-library/src` outside tests and the generated `shippedPieces.ts`. **The route is chosen by
each script's own code at run time**, and every script below does it for the whole request (or for
one read of it), not per case, except where noted. The Here line also presents routes as an ordered
fallback chain ("else it …"), which matches the scripts' code, not the per-case rule.

## Cross-cutting findings

1. **Rule 1 (live test) fails for 21 of 23 scripts, and for every compact twin.** Only
   `src/__tests__/integration/coverage/workaroundCallers.live.test.ts` runs library scripts on a
   system: `read-callers` (modules and messages, lines 153-175) and `read-enhancements` (functions,
   route `sql` only, lines 176-190), both on the `full` (core) binary (line 131). No other `.live.test.ts`
   or `integration/` file runs a library script: `guideTools.live.test.ts:75` only finds
   `impact.js` in a listing; `enhancements.live.test.ts` mentions "corpus" for adt-clients' corpus, not
   the script. `script-library/src/__tests__/*` run scripts against a fake runner
   (`stand.ts:1-7`: "Nothing leaves the process") — unit only. Consequently **no script can be
   accepted today**; the best verdict is "rework" (add live tests at least).
2. **Rule 3 (short answer) fails for every workaround script and for most analysis scripts.** The
   twelve workaround scripts carry the same `stored()` (e.g. `wa/read-field-catalog.js:70-110`,
   `wa/read-callers.js:69`, `wa/read-application-logs.js:85`, `wa/background-jobs.js:115`): every
   unit (one object, one screen, one log, one job …) is written as its own session resource plus an
   index resource, and the model is answered only the index URI, counts and `next: ReadResource`.
   For the typical small request (one table, two screens, one request's keys) the model must read the
   index and then every unit resource — the opposite of "data the model would read back whole goes
   into its answer". Recorded case: in `runs-measure3/20261222-claude-core-ours-module-pool-screens-1`
   the model followed a `read-screens` run with three `ReadResource` calls and a script of its own to
   read the per-screen resources (`tool-calls.jsonl`). Analysis scripts `call-graph`, `dependency-graph`,
   `corpus`, `classes`, `development`, `excerpt` answer counts and URIs only; `excerpt` is the clearest
   case: its whole purpose is lines to quote, and it answers `excerpts_uri` and a count
   (`an/excerpt.js:336-348`). `impact`, `code-facts`, `examine-change`, `explain-development` and
   `write-specification` put an evidence line or facts inline (`an/impact.js:1795-1808`,
   `an/examine-change.js:329-420`).
3. **"Says first what was not read" is uneven.** The workaround scripts carry `absent` /
   `incomplete` / `gaps` inline beside the counts (good), but per-unit `unread` / `missing` texts live
   in the unit resources and in the index's `holds` line only. `corpus`, `call-graph`,
   `dependency-graph`, `development` answer `gaps: <count>` / `unread: <count>` without saying what
   (`an/corpus.js:3368-3380`, `an/call-graph.js:1001-1009`), so the model learns *what* is missing only
   after reading a resource — what `TOOLS_ARCHITECTURE.md:296-301` forbids. `impact` and `code-facts`
   lead with `evidence` ("Partial: …", `an/impact.js:1798`).
4. **Route order and per-case choice.** Broken order: `read-enhancements` (SQL → helper class → ADT,
   `wa/read-enhancements.js:51-53`, chosen once for the whole request at `:898-911`) and
   `background-jobs` (RFC before SQL for list/log, `wa/background-jobs.js:72-73`, `:640`, `:929`).
   Not per case: every workaround script picks one route for the whole request; the clearest are
   `read-field-catalog` (refuses the whole run without temporary objects although the field list it
   already reads by `GetDdicFields` would answer part of it, `wa/read-field-catalog.js:515`) and
   `read-enhancements` (a later refused table throws the whole run, `:527`). Missing earlier routes
   **[inference]**: `read-field-catalog` has no SQL (DD03L/DD04T/DD07L/DD07T) and no RFC route
   (DDIF_FIELDINFO_GET is, to my knowledge, remote-enabled); `read-version-history` uses RFC only for
   REPS, though the SVRS_GET_VERSION_*_40 modules it runs in the class are used by SAP's remote
   version compare.
5. **Scripts that are one or two tool calls on their main route.** `read-modifications` (one
   `GetSqlQuery`, two for requests: `wa/read-modifications.js:350-359`), `read-transport-keys` (two,
   `wa/read-transport-keys.js:379-389`), `read-documentation` (two, `wa/read-documentation.js:388-399`),
   `read-callers` (two or three, `wa/read-callers.js:301-325`). Their value is the table knowledge (CROSS
   padding, SMODILOG columns, DOKHL version rule), which a guide can carry. Only the helper-class
   fallback of `read-transport-keys` / `read-documentation` is more than the model can do itself.
   Note: RFC has no model tool (`mcp.rfcCall` is script-only, `src/lib/scriptRuns/run.ts`), so a
   script whose work is one `rfcCall` (e.g. `read-sapscript-texts` route `rfc`) is not "what one tool
   call does".
6. **Core vs compact.** Workaround twins differ beyond tool names in one systematic way: the compact
   helper-class path locks, updates and unlocks (two extra calls) and creates the class without
   `final` (`script-library/scripts/workaround/compact/read-field-catalog.js:235-277`, same pattern in
   every compact helper-class script). `read-field-catalog` compact reads the field list with
   `HandlerGet` `object_type: 'TABLE'` for every object (compact file, the `readFields` diff), while core
   uses `GetDdicFields`, which reads tables, structures and views; compact serves `part: 'fields'` for
   `TABLE` and `STRUCTURE` as separate types (`src/lib/compact/readParts.ts:93-97`), so a structure or
   view given to the compact script may lose its field list **[suspected; verify]**. Analysis twins
   (`corpus`, `impact`, `development`, `code-facts`) replace the read envelope with compact batching and
   number recorded calls by their order (`places.size + 1`, "a refused one is not recorded") instead of
   the number the server returns — correct only if the server numbers exactly that way
   **[inference: risk]**; `classes` compact reads the outline by different code than core (diff of
   `an/classes.js` around its outline parsing, 107 changed lines).

## The two bench incidents

- **read-screens "929 include reads for two screens of SAPMV45A" was not read-screens.** In
  `runs-measure3/20261222-claude-core-ours-tiny-modifications-1` the model sent one `RunScripts`
  with `read-screens` (`programs: [SAPMV45A], screens: [8309, 8459]`) **and** an inline script of its
  own calling `GetFormBody` ×2, `GetInclude MV45AOZZ` and `ListProgramForms SAPMV45A`
  (`tool-calls.jsonl`). The server log (`mcp/c1a825f9-…/stderr.log`) holds 929
  `GET /sap/bc/adt/programs/includes/…`; `read-screens`' own wire is one class run
  (`POST /sap/bc/adt/oo/classrun/ZCL_TMP_RSC_0FC3361D`) plus its SQL and create/delete calls.
  `read-screens` reads no include at all (no include tool in `wa/read-screens.js:35-46` or its code).
  The fan-out is `ListProgramForms` on SAPMV45A **[inference from the log order; the per-call
  attribution is not in the log]**. read-screens' own unbounded case is different: without `screens`
  it reads every screen of each program (`wa/read-screens.js:358-361`, `:598-602`) and dumps every
  field of each (`:489-533`) through one console output.
- **read-field-catalog "53 fields, not read: no such table" for active structure FAGL_FC_DOCUMENTS.**
  The words come from `REFUSALS[1]` = "no such table, structure or view, or it is not active"
  (`wa/read-field-catalog.js:457-461`), put in `unread` as "the catalog: …" (`:474-479`) and in the
  index line (`:55`), whenever `DDIF_FIELDINFO_GET` raised `NOT_FOUND` in the class. The call passes no
  `ALL_TYPES` (`:352-355`); **[inference]** `DDIF_FIELDINFO_GET` without `ALL_TYPES = 'X'` raises
  `NOT_FOUND` for a type it does not process flat (a structure with a named include / deep component,
  as `FAGL_FC_DOCUMENTS` has: the bench answer shows include `BEZUGSNR` of `FAGL_FC_REFERENCE`). Either
  way the script does not reconcile the refusal with the 53-field list it just read from
  `GetDdicFields`: it asserts "no such table" for an object it has proof exists. The class output body
  is not logged, so the subrc cause is unmeasured.

## Summary table

| # | Script | What it does | Tool calls, typical run | Routes (declared order) / order ok? | Answer | Live test | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | analysis/call-graph | call graph of a stored corpus | 1 ReadResource index + 1 per unit + WriteResource per object slice + 3 | none (no SAP) | URIs + counts | none | rework (rule 1, 3) |
| 2 | analysis/classes | reads a handful of classes into resources | per class: metadata + outline + 5 includes = 7; + 1 per interface; + writes | none (ADT only) | URIs only | none | rework (rule 1, 3; overlaps corpus) |
| 3 | analysis/code-facts | spec facts tables from a corpus | ReadResource per unit; envelope batches of text elements / message classes / DDIC fields | none (ADT) | evidence + URIs + counts | none | rework (rule 1) |
| 4 | analysis/corpus | reads code unit by unit | per object outline + its includes/sources, envelope-batched; unbounded closure without depth | none (ADT) | URIs + counts (gaps as count) | none | rework (rule 1, 3; bound) |
| 5 | analysis/dependency-graph | dependency graph of a corpus | like call-graph | none | URIs + counts | none | rework (rule 1, 3) |
| 6 | analysis/development | packages, requests, members of a development | package contents + DescribeByList + per request ReadTransportObjects/GetTransport + versions + per ENHO GetEnhancementImpl | none (ADT) | URI + counts | none | rework (rule 1, 3) |
| 7 | analysis/examine-change | corpus → impact, or impact depth 1 | 2 RunScript + ReadResource of index/graph + 1 write | composite | facts inline | none | rework (rule 1) |
| 8 | analysis/excerpt | quotes lines from a stored corpus | ReadResource index + per unit + 1 WriteResource | none | URI + counts only | none | rework (rule 3: lines inline; rule 1) |
| 9 | analysis/explain-development | development/corpus/graphs in one run | 3-4 RunScript + reads + 1 write | composite | facts inline + URIs | none | rework (rule 1) |
| 10 | analysis/impact | where-used closure with lines | GetWhereUsed per hop (batched) + source reads per user + DescribeByList/packages | none (ADT) | evidence + URIs | listed only (guideTools) | rework (rule 1) |
| 11 | analysis/write-specification | explain-development + code-facts | 2 RunScript + 1 write | composite | facts + table URIs | none | rework (rule 1) |
| 12 | workaround/background-jobs | SM37 list/log/read/…/create over XBP or tables | list: 1 RFC (or 1 SQL TBTCO + 1 per log table + 1 T100) | rfc, sql / **broken: RFC before SQL** | resources | none | rework (order, per case, rule 3, 1) |
| 13 | workaround/read-application-logs | SLG1 headers + messages | 1 SQL BALHDR + 1 RFC GETDETAIL (or class: 5) | sql+rfc, sql+helper-class, helper-class / ok | resources | none | rework (bound, rule 3, 1) |
| 14 | workaround/read-callers | callers of FMs/exits, message uses from CROSS | 2 SQL + 1 SQL D010INC | sql / no ADT for plain FMs | resources | **yes** (core, both modes) | rework (rule 2 borderline, 3; compact live) |
| 15 | workaround/read-class-enhancement | code of class enhancements | SQL ENHOBJ + per enhancement 1 SQL TRDIR + 1 RFC per include (serial); without SQL up to 2+999 RFC per enhancement | rfc, helper-class / ok | resources | none | rework (silent drop, serial, rule 3, 1) |
| 16 | workaround/read-documentation | SE61 documents, message long texts | 2 SQL (or class: 5) | sql, helper-class / ok | resources | none | rework (SQL route = 2 calls; or remove) |
| 17 | workaround/read-enhancements | BAdI / classic BAdI / exit implementations | 1 + up to 14 SQL in lanes (+ GetEnhancementImpl per inactive) or ADT per item | sql, helper-class, adt / **broken: ADT last; whole request** | resources | **partial** (functions, sql) | rework (order, per case, throw on one table, rule 1) |
| 18 | workaround/read-field-catalog | DFIES catalog: offsets, domains, labels, fixed values | 1 GetDdicFields per object + 5 class calls | helper-class only / **no SQL, no RFC route** | resources | none | rework (routes, misleading refusal, rule 3, 1) |
| 19 | workaround/read-modifications | SMODILOG log | **1 SQL** (2 for requests) | sql / ok | resources | none | **remove** (rule 2: one tool call) |
| 20 | workaround/read-sapscript-texts | SO10/long texts | exact: 1 RFC; pattern: 1 SQL STXH + 1 RFC; or class 5 | rfc(when exact), sql+rfc, sql+helper-class, helper-class / ok | resources | none | rework (rule 3, 1) |
| 21 | workaround/read-screens | dynpro list, titles, texts, fields, flow | 3 SQL + 5 class calls | sql+helper-class, sql, helper-class / ok (no ADT exists) | resources | none | rework (rule 3, bound, 1) |
| 22 | workaround/read-transport-keys | E071K keys of requests | **2 SQL** (or class 5) | sql, helper-class / ok | resources | none | rework (SQL route = 2 calls; or remove) |
| 23 | workaround/read-version-history | VRSD directory, one version's code/definition | 1 SQL VRSD (+1 RFC for REPS) or 5 class calls | sql (when directory), sql+rfc (REPS), helper-class / partly per case | resources | none | rework (silent truncation, per case, 1) |

**Verdict count:** keep 0, rework 22, remove 1 (`read-modifications`). Two of the reworks
(`read-transport-keys`, `read-documentation`) are "remove unless the helper-class fallback is
wanted": on their main route they are two `GetSqlQuery` calls.

## Per-script notes

### Workaround

**background-jobs** (`wa/background-jobs.js`, 938 lines). SM37 actions. Read in code: the route is
`overRfc = needed(action).every(callable)` (`:640`), and one route serves the whole action
(`:929`); SQL serves list/log only (`:870-907`). Declared order `@route rfc` then `@route sql`
(`:72-73`) puts RFC before SQL for list/log, against ADT → SQL → RFC; per case a TemSe log
(`:899-904`, which SQL cannot read) would go to RFC and the rest to SQL. Log texts from T100 are fixed
to English (`LANGUAGE = 'E'`, `:455`). `list` with `name: '*'` and no dates reads all TBTCO rows
(`:266-268`, `:874`): no bound. Writes (create/start/…) are RFC only (correct). Compact: tool names
only (`GetSqlQuery`→`HandlerGetData`, `row_number`→`max_rows`). No live test. Verdict: rework.

**read-application-logs** (`wa/read-application-logs.js`, 641). BALHDR headers, then all messages in
one `BAPI_APPLICATIONLOG_GETDETAIL` (RFC or class). Read: one SQL read (`:624`) asks for
`max(numbers,1)` rows and re-reads for SAP's whole count; with `object` only (no dates) that is every
log of the object, and then every message of every log in one call (`:635-641`) — no limit argument
(`:7-20`). Message count check is good (`unread`, `:560-566`). Route order matches the code.
Compact: helper-class lock cycle. No live test. Verdict: rework (add a bound; answer inline).

**read-callers** (`wa/read-callers.js`, 355). CROSS type F / N with D010INC programs. Read: two SQL reads
side by side (`:301-311`) and one D010INC read (`:322`) — two to three tool calls. A refused or short
D010INC read is pushed into `incomplete` (`:323-324`) but each include then lists **itself** as its
program (`:339`), indistinguishable from "no program includes it". All function modules go to CROSS,
including ordinary ones whose where-used ADT serves (`GetWhereUsed`); only customer exits need it
**[inference: per case ADT first]**. `namesOf` (`:163`) is unused. Compact: names only. Live: yes, core
(`workaroundCallers.live.test.ts:153-175`). Verdict: rework (or move the CROSS knowledge to a guide).

**read-class-enhancement** (`wa/read-class-enhancement.js`, 597). Read: with SQL, TRDIR per enhancement,
one RFC `RPY_PROGRAM_READ` per include, all serial (`:434-447`). Without SQL it probes E, EIMP, then
EM001… and **stops at the first NOT_FOUND** (`:454-457`): a gap in the method numbering drops every
later method include silently; up to 999 serial RFC calls per enhancement. With class and no SQL it
uses `GetWhereUsed` and keeps only users whose EIMP declares LOCAL FRIENDS (`:483`, `:533`).
`@calls GetWhereUsed` is plain though only the RFC path uses it. Compact: `HandlerGet` where-used
action and lock cycle. No live test. Verdict: rework.

**read-documentation** (`wa/read-documentation.js`, 533). Read: two SQL reads (`:388-399`) — DOKHL and the
DOKHL×DOKTL join of every active version — and the newest active version chosen in JS (`:418-423`);
helper class with DOCU_GET otherwise (`:452-533`). The class path reads type E only when no type is
given (documented, `:13`). No RFC route considered **[inference: unverified whether DOCU_GET or a
reader is remote-enabled]**. Compact: lock cycle. No live test. Verdict: rework or remove (rule 2 on the
SQL route).

**read-enhancements** (`wa/read-enhancements.js`, 945). Read: route chosen once for the whole request
(`:898-911`) in order SQL → helper class → ADT (`:51-53`), so ADT, which reads a new BAdI's
implementations by its interface's where-used (`:746-760`), is used only when neither SQL nor temporary
objects exist. `bySql` gives up the route only when the **first** table is refused (`:522-523`); any
later refused table (e.g. one missing from `restrictions.allowed-tables`) throws the whole run
(`:527`) instead of reading that case another way. On route `adt`, `absent` is reported only for new
BAdIs (`:928-936`). Compact: tool map only. Live: functions on route sql (core). Verdict: rework.

**read-field-catalog** (`wa/read-field-catalog.js`, 524). Read: one route, the temporary class
(`:39`, `:515`); `GetDdicFields` per object in parallel (`:276-300`). Without temporary objects it throws
before anything (`:515`), though the field list is served. `DDIF_FIELDINFO_GET` without `ALL_TYPES`
(`:352-355`); its sy-subrc 1 becomes "no such table, structure or view, or it is not active"
(`:457-461`) even when the list read proves the object exists (`:474-479`) — see the bench incident
above. A fixed value text with `;` is split (`:444`). Missing SQL (DD03L/DD04T/DD07T) and RFC routes
**[inference]**. Compact reads lists with `HandlerGet TABLE` for every object **[suspected loss for
structures/views]**. No live test. Verdict: rework.

**read-modifications** (`wa/read-modifications.js`, 381). Read: one SQL read of SMODILOG (`:350` or the
TADIR join `:352-353`), two for requests (`:334`, `:359`); the rest is grouping (`:315-327`). This is
what one `GetSqlQuery` does; the column knowledge fits a guide. `absent` is dropped whole when any read
is short (`:374`). Compact: names only. No live test. Verdict: **remove** (rule 2).

**read-sapscript-texts** (`wa/read-sapscript-texts.js`, 551). Read: exact keys → one `RFC_READ_TEXT`
(`:529`) or the class; patterns → STXH by SQL then RFC or class (`:536-551`). Order and per-case
logic follow the header. On route rfc a text with no line is `missing` with the module's messages
(`:515`); title/change are absent on that route (documented). Compact: lock cycle. No live test.
Verdict: rework (rule 3; live).

**read-screens** (`wa/read-screens.js`, 628). Read: three SQL reads (D020S/D020T/D021T, `:596-608`),
then one class run calling `RPY_DYNPRO_READ` per screen (`:509-533`). Without `screens` every screen of
each program is read (`:358-361`); each screen's header, containers, fields and params dumped component
by component (`:489-499`) — large for a module pool. No include is read (contrary to the bench note,
see above). Route words match the code (no ADT serves screens). Compact: lock cycle. No live test.
Verdict: rework (rule 3; require or default-limit `screens`).

**read-transport-keys** (`wa/read-transport-keys.js`, 471). Read: two SQL reads (`:379-389`), else the same
SELECTs in a class (`:402-439`). On the SQL route it is two tool calls. Compact: lock cycle. No live
test. Verdict: rework or remove (rule 2 on the SQL route).

**read-version-history** (`wa/read-version-history.js`, 1015). Read: VRSD by SQL with 1000 rows first
(`:934-953`); it re-reads only when `total_rows` is given and larger (`:945`) — with no `total_rows`
and exactly 1000 rows it returns a truncated directory **without saying so**. `isError` of the SQL read
is treated as "no SQL" (`:939`), whatever the error. For a version of ENHO/DTED/DOMD the SQL directory
already read is discarded and the class reads the directory again (`:969`, `:973-1015`) — not per
case. Compact: lock cycle. No live test. Verdict: rework.

### Analysis

All eleven have no live test (rule 1). Their answers park data in resources by design (they feed
each other: `@stores corpus-index`, `development`), which rule 3 allows for "what another script
reads next"; the questions are the answer to the model and the bound.

- **call-graph** (`an/call-graph.js`, 1032): no SAP call; reads the corpus index and the stored units through `ReadResource`
  (`:65`), writes overview, outside list, whole graph
  and a slice per object (`:899-1030`). Answer: counts + URIs, `gaps` as a count (`:1001-1009`).
  Core = compact (2 changed lines). Rework (rule 1; say the gaps inline).
- **classes** (`an/classes.js`, 1134): per class metadata, outline and five includes (`:55-108`), each
  interface once; answer URIs only (`:1119-1134`). Overlaps `corpus` (its own header says so). Compact
  differs in outline handling (107 lines). Rework.
- **code-facts** (`an/code-facts.js`, 2497): reads units from resources, texts/message classes/DDIC fields
  by envelope (`:213-268`); answer leads with `evidence` (`:2473-2497`). Compact differs (batch,
  `TEXT_ELEMENTS` map). Rework (rule 1).
- **corpus** (`an/corpus.js`, 3415): without `depth` the walk goes "until it finds no new object" inside
  the development (`:19`, `:85-87`) — no bound on objects or reads; answer counts + URIs, `gaps` and
  `unread` as counts (`:3368-3380`). Compact differs (237 lines: batch numbering by order). Rework.
- **dependency-graph** (`an/dependency-graph.js`, 937): like call-graph (`:858-937`). Core = compact.
  Rework.
- **development** (`an/development.js`, 1145): ADT reads of packages, requests, versions, enhancements;
  answer `development_uri` and counts (`:1118-1145`). Compact differs (168 lines; search by
  `readMany`). Rework.
- **examine-change** (`an/examine-change.js`, 541): runs corpus then impact, or impact depth 1
  (`:512-534`); reads the index/graph back and answers facts inline (direct users, hops, gaps in
  words, `:329-420`) — the best answer shape of the library. Core = compact (6 lines). Rework (rule 1).
- **excerpt** (`an/excerpt.js`, 348): no SAP call; writes the excerpts to one resource and answers its URI
  and counts (`:336-348`) — the model must `ReadResource` to quote lines it asked for. Core = compact.
  Rework (answer the lines inline; rule 1).
- **explain-development** (`an/explain-development.js`, 656): composite (`:611-640`), facts inline
  (`:563-595`). Core = compact. Rework (rule 1).
- **impact** (`an/impact.js`, 2007): where-used per hop, sources per user; answer evidence-first
  (`:1795-1808`, `:1988-2007`). Compact differs (285 lines; batch numbering). Rework (rule 1).
- **write-specification** (`an/write-specification.js`, 321): explain-development then code-facts
  (`:230-241`); merges resources/next (`:270-321`). Core = compact. Rework (rule 1).

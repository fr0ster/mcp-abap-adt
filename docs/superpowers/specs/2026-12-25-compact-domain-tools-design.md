# Compact in 14 domain tools — design (26.6.0)


> Resource split (owner 2026-12-27, "Най 15"): resources are an MCP entity of their own, not a part of scripts — they hold large tool answers, data between calls and scripts alike. A new group **HandlerResource** takes `read`, `write`, `list`, `discard` (ReadResource, WriteResource, ListResources, DiscardResource; WriteScript is removed as a duplicate: a script is written with `write`, kind script). **HandlerScript** keeps only scripts: `run` (answers a list), `get`, `list`, `stop`, `find` (FindScript), `run_get`, `run_list`, `run_discard`. Compact has **15** groups; HandlerGetData is served only with `--enable-data-tools`, so a default start serves at most 14. Where this document says 14 groups or puts resources in HandlerScript, read this note.

> Run split (owner 2026-12-27, "Ок"): a tool's `readOnlyHint` is per tool, so a group mixing reads and runs loses parallel calls and auto-approval for its reads. HandlerProfile goes: its `list`/`view` move to **HandlerRead** (a trace read as an object), its `run`/`schedule` to a new **HandlerRun**, which also takes HandlerTest's `unit_run` and `atc_run`. HandlerTest keeps only reads (`syntax`, `atc_findings`, `atc_status`, `unit_status`, `unit_result`, `cds_status`, `cds_result`). The count stays 14 (HandlerRun takes HandlerProfile's place). Under `ro` HandlerRun is served: a run changes no repository object. Where this document says HandlerProfile or puts a run in HandlerTest, read this note.

> Naming (owner 2026-12-26): the read group is `HandlerRead` (until now `HandlerGet` in this text) and the write group `HandlerWrite` (until now `HandlerObject`; this text was renamed). Wave 2 builds them under the new names and renames the `HandlerObject` key in code (`ACTION_FACTS`, `objectContract.ts`, test helpers); where this document says `HandlerGet` as a *group*, read `HandlerRead`. Today's compact tool `HandlerGet` is one of HandlerRead's sources.
Status: draft for the owner. Source: the analyst's report `agent-compact14/report.md` (cited "R§n") and the
owner's decisions of 2026-12-25, which are binding. Worktree read: `.worktrees/bf-compact` (HEAD 5999f586f plus
the staged trims).

## 1. Intent

The compact server serves 55 tools today, and about a quarter of them are duplicates or halves of one domain.
The model has to choose among 25 to 54 tools per profile, and the same operation can be reached by two routes.
This release regroups compact into **14 domain tools**. Each group has one kind of answer, and reads are kept
apart from writes. Every operation has exactly one route. Profiles narrow what a tool offers (its actions,
object types and parts) instead of adding tools. Core is not touched.

## 2. Goals

- G1. Compact serves only these 14 tools: `HandlerGet`, `HandlerWrite`, `HandlerSearch`, `HandlerGetData`,
  `HandlerFeed`, `HandlerTest`, `HandlerProfile`, `HandlerDebug`, `HandlerTransport`, `HandlerAbapGit`,
  `HandlerScript`, `HandlerSession`, `HandlerHelp` and `HandlerBatch`. This holds for every profile, set
  (ro/rw), system kind and transport.
- G2. Each operation of today's 55 tools (plus the HTTP `HandlerSession`) is reached by exactly one
  group/action, or it is removed as a duplicate (section 7).
- G3. A compact profile is a declared table of `Group.action[.TYPE]` / `Group.TYPE[.part]` grants. A group is
  served when the profile opens at least one of its actions. A profile adds no tool by itself.
- G4. A removed name in an access list stops the start through the generic "names nothing" check. An unknown
  name on `tools/call` gets the SDK's answer, and in a script's `mcp.call` today's not-offered words. No alias,
  no MOVED/REMOVED row and no old-name answer (owner 2026-12-26).
- G5. The compact `tools/list` shrinks toward R§4 column C. A recorded ceiling per profile fails the build if
  it grows.
- G6. Everything this release changes is documented (sections 8 and 9).

## 3. Non-goals

- Core's tools, texts, profiles and fixtures do not change.
- No new SAP operation, and no change to what a handler sends to SAP.
- No re-baselining of the bench in this PR. That is the owner's step, after the release.
- Core gets no grant grammar. The deny grammar it parses today keeps its meaning.
- The cloud cells are not measured live: the cloud trial is down until January 2027. They are stated from the
  variant tables only.

## 4. Anti-goals (what this design must not become)

- No alias, shim or second route for a removed name, not even "for one release".
- No regex, no `any`, no runtime guard for something the compiler can prove, and no matching of SAP text.
- No timers, TTLs, hidden limits or retries in any tool.
- No generic "action router" that hides what a group serves. Each group's definition is narrowed and typed.
- No type list in description prose standing in for the schema enum.
- No profile defined by copying core's use-case tool lists.

## 5. Constraints

- One branch, one PR, small focused commits. Agents stage; the controller commits.
- Static types. Narrowed definitions are typed per group (`definition(variant, actionsLeft, typesLeft,
  partsLeft)`).
- Tests: the full suite at `--concurrency 2` passes with 0 failures; `npm run check:sources` passes when run
  alone.
- Live checks are read-only, on the on-premise system, with the configured test user. Any object a test needs
  is created in `$TMP`, and a test deletes only what it created.
- No SAP system, user or consumer names in committed text.
- `CHANGELOG.md` `[Unreleased]` carries a dated line and the breaking marker.

## 6. Decisions (owner, binding)

- D1. The 14 groups and their scope:
  - `HandlerGet`: reads.
  - `HandlerWrite`: create, update, delete, delete_check, lock/unlock, validate, activate, plus the
    activation reads.
  - `HandlerSearch`: object and source search, where-used, package, keyword documentation, virtual folders,
    the repository object list.
  - `HandlerGetData`.
  - `HandlerFeed`.
  - `HandlerTest`: check runs including ATC, unit tests, CDS unit tests.
  - `HandlerProfile`.
  - `HandlerDebug`.
  - `HandlerTransport`.
  - `HandlerAbapGit`.
  - `HandlerScript`: scripts, runs, background runs, resources.
  - `HandlerSession`: leftover sessions.
  - `HandlerHelp`: FindTool, the guides, UseProfile.
  - `HandlerBatch`.
- D2. Reads are kept apart from writes. Each group has one kind of answer: Diagnose is split into Feed, Test
  and Profile. Resources inside Script are an accepted exception.
- D3. Every duplicate in R§2 is removed. One route remains for each operation.
- D4. A compact profile narrows actions, types and parts only. A group appears when the profile opens one of
  its actions. Compact profiles have their own declared table and are no longer copied from core's use-case
  tool lists. Under `ro`, an action is served unless it changes a repository object: HandlerWrite serves its
  reads (validate, delete_check, binding_types, activation_status, activation_results) and none of its writes
  (owner 2026-12-26; shared contract SC14).
  A field only a closed part uses is left out of the narrowed definition, as for closed actions and types
  (owner 2026-12-26).
  A profile name means the same in both families: core's and compact's profile of one name serve the same
  objects and the same actions, carried by different tools (owner 2026-12-26). A test proves the sets equal.
- D5. Naming of the object:
  - `HandlerWrite` takes `object_name`.
  - `HandlerGet` takes `object_type` + `object_name` too (owner 2026-12-25); per-type name fields go. The holder of a nested object is `parent_name` in every group, and the name per type is the shared contract's table (§12, SC2–SC3); the library scripts and bench calls move in T16.
  - The `LOCAL_*` and `UNIT_TEST` types are dropped in compact. The scripts that use them move to CLASS +
    `include`.
- D6. `delete_check` is an action of `HandlerWrite`.
- D7. Grants have two axes: `Tool.action.TYPE` for action groups and `Tool.TYPE.part` for `HandlerGet`.
- D8. `readOnlyHint` is an optional flag on a definition, and no core definition gains it.
- D9. The `HandlerScript` action `run` always answers a list.
- D10. Core is not touched:
  - Core's tool list and texts are byte-identical. A test asserts this per profile × set × kind × transport.
  - Where compact shares a field text with core today, compact gets its own text.
- D11. Withdrawn (owner 2026-12-26): no MOVED/REMOVED rows and no old-name answers; see G4.
- D12. A repo check runs over every compact profile × set (ro/rw) × system kind. It refuses a tool outside the
  14 groups, and a profile that adds a tool in any way other than by opening an action.
- D13. Descriptions:
  - No type lists in the prose: types are schema enums, and a set the system supplies gets no list at all.
  - One short sentence of what comes back is allowed. FORM_MARKERS is lifted for the words that say what
    comes back, in compact only.
  - No "every X but Y" phrasing.
  - The batch rule is stated once.
- D14. Documentation:
  - `CHANGELOG.md` `[Unreleased]`, dated, with the breaking marker.
  - A section in `docs/MIGRATION-26.6.md` with an old → new table for every removed name and every changed
    field.
  - The compact docs regenerated.
  - Guides, use cases and the script library updated.
  - Library scripts that call old compact names are moved to the new ones.

### Reading of D8 (fact, not a new decision)

`HintedDefinition.readOnlyHint?: true` already exists (`src/lib/config/readOnlyHint.ts:110`). Core's
`handleRunScript.ts:100` and `handleRunScripts.ts:68` already set it. "Core never sets it" is therefore read as:
no core definition gains the flag in this release, and core's `readOnlyHintOf` stays as it is. The compact
narrowing sets the flag on the narrowed definition it registers.

## 7. Mapping: each tool/action → group/action

"=" means the name is unchanged. The column "Grant" shows the form used in profiles and access lists.

| Today (compact) | Action / value | → Group.action | Grant |
|---|---|---|---|
| HandlerGet | every type × source, metadata, urls, contents, fields, layout, schema, size, enhancements, main_programs, draft, action_log, object_structure | HandlerGet (=), part = | `HandlerGet.TYPE[.part]` |
| HandlerGet | TRANSPORT (one request) | HandlerGet.TRANSPORT (=) | `HandlerGet.TRANSPORT` |
| HandlerGet | part `node_structure` | **removed** (dup R§2.3) → HandlerSearch.object_list | — |
| HandlerGet | part `virtual_folders` | HandlerSearch.browse | `HandlerSearch.browse` |
| HandlerGet | parts `activation_status`, `activation_results` | HandlerWrite.activation_status / activation_results | `HandlerWrite.activation_status` |
| HandlerGet | types `UNIT_TEST`, `CDS_UNIT_TEST` | **removed** (dup R§2.1) → HandlerTest.unit_result / cds_result | — |
| HandlerGet | types `LOCAL_TEST_CLASS`, `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS` | **removed** (D5) → HandlerGet.CLASS + `include` | — |
| HandlerGet | PACKAGE part `contents` | **removed** → HandlerSearch.package_tree, which gains a flat mode answering what `contents` answers (`package`, `tech_name`, `uri`, `not_loaded`) (owner 2026-12-26; the two callers are unreleased scripts) | — |
| HandlerGetPartial | CLASS, INTERFACE, PROGRAM, INCLUDE, FUNCTION_GROUP, FUNCTION_MODULE | HandlerGet part `outline` (browse: `outline_view`, element filters, paging) and part `elements` (targets, `read` + `unit_name`, `list`); the line range → part `source` with `start_line`/`end_line` | `HandlerGet.TYPE.outline`, `HandlerGet.TYPE.elements` |
| HandlerVersionHistory | list / source / diff × 20 kinds | HandlerGet parts `versions`, `version_source`, `version_diff`; kinds as upper-case `object_type`; `transformation`, `access_control` → new types TRANSFORMATION, ACCESS_CONTROL serving only these parts; `enhancement` → ENHANCEMENT_IMPLEMENTATION | `HandlerGet.TYPE.versions` |
| HandlerCreate | 22 types | HandlerWrite.create | `HandlerWrite.create.TYPE` |
| HandlerUpdate | 32 types (minus LOCAL_*, UNIT_TEST) | HandlerWrite.update (part `source`) | `HandlerWrite.update.TYPE` |
| HandlerUpdatePartial | 6 types | HandlerWrite.update (part `edits`) | `HandlerWrite.update.TYPE` |
| HandlerDelete | 28 types (minus LOCAL_*, UNIT_TEST) | HandlerWrite.delete | `HandlerWrite.delete.TYPE` |
| HandlerDeletionCheck | 20 types | HandlerWrite.delete_check | `HandlerWrite.delete_check.TYPE` |
| HandlerLock | lock / unlock | HandlerWrite.lock / unlock | `HandlerWrite.lock.TYPE` |
| HandlerActivate | 23 types, `objects`, `object_adt_type` | HandlerWrite.activate | `HandlerWrite.activate.TYPE` |
| HandlerValidate | 19 types | HandlerWrite.validate | `HandlerWrite.validate.TYPE` |
| HandlerServiceBindingValidate | — | **removed** (dup R§2.4) → HandlerWrite.validate.SERVICE_BINDING | — |
| HandlerServiceBindingListTypes | — | HandlerWrite.binding_types | `HandlerWrite.binding_types` |
| HandlerSystem | search_source, search_object, where_used | HandlerSearch (=) | `HandlerSearch.<a>` |
| HandlerSystem | transports (a user's requests) | HandlerSearch.transports | `HandlerSearch.transports` |
| HandlerSystem | package_tree | HandlerSearch.package_tree | `HandlerSearch.package_tree` |
| HandlerSystem | keyword_documentation | HandlerSearch.keyword_documentation | `HandlerSearch.keyword_documentation` |
| HandlerSystem | atc_run, atc_status, atc_findings, atc_results, atc_result | HandlerTest (=) | `HandlerTest.<a>` |
| HandlerRepository | inactive_objects, adt_types, describe, structures, type_info, object_list | HandlerSearch (=) | `HandlerSearch.<a>` |
| HandlerRepository | transaction | HandlerGet.TRANSACTION (R F3) | `HandlerGet.TRANSACTION` |
| HandlerGetData | — | HandlerGetData (=) | `HandlerGetData` |
| HandlerFeed | list, view | HandlerFeed (=) | `HandlerFeed.<a>` |
| HandlerCheckRun | 14 types | HandlerTest.syntax | `HandlerTest.syntax.TYPE` |
| HandlerUnitTestRun | — | HandlerTest.unit_run | `HandlerTest.unit_run` |
| HandlerUnitTestStatus / Result | — | HandlerTest.unit_status / unit_result | `HandlerTest.<a>` |
| HandlerCdsUnitTestStatus / Result | — | HandlerTest.cds_status / cds_result | `HandlerTest.<a>` |
| HandlerProfileList / View | — | HandlerProfile.list / view | `HandlerProfile.<a>` |
| HandlerProfileRun | CLASS / PROGRAM | HandlerProfile.run (`target_type` kept) | `HandlerProfile.run.CLASS` |
| HandlerProfileSchedule | — | HandlerProfile.schedule | `HandlerProfile.schedule` |
| HandlerDebugSession / Step / Breakpoints / Maintain | `operation` value v (34 values) | HandlerDebug, `action` = v | `HandlerDebug.v` |
| HandlerDebugBatch | begin / end / answers | HandlerDebug.batch_begin / batch_end / batch_answers | `HandlerDebug.batch_*` |
| HandlerTransport | create_request, create_task, add_object, remove_object, move_objects, sort_and_compress | HandlerTransport (=) | `HandlerTransport.<a>` |
| HandlerAbapGitGet | repos, external_repo, staging, checks, file, modified_objects, error_log | HandlerAbapGit (=) | `HandlerAbapGit.<a>` |
| HandlerAbapGit | link, unlink, pull, push, switch_branch, branch_info | HandlerAbapGit (=); branch_info counted as a read | `HandlerAbapGit.<a>` |
| HandlerScriptRuns | 1..n runs | HandlerScript.run (answers a list) | `HandlerScript.run` |
| HandlerScriptRun | — | **removed** (dup R§2.7) → HandlerScript.run | — |
| HandlerScriptGet | with / without handle | HandlerScript.get / list | `HandlerScript.get` |
| HandlerScriptStop | — | HandlerScript.stop | `HandlerScript.stop` |
| FindScript | — | HandlerScript.find | `HandlerScript.find` |
| WriteScript | — | **removed** (dup R§2.8) → HandlerScript.resource_write (kind script) | — |
| HandlerBackgroundRunGet / List / Discard | — | HandlerScript.run_get / run_list / run_discard | `HandlerScript.<a>` |
| ReadResource / WriteResource / ListResources / DiscardResource | — | HandlerScript.resource_read / resource_write / resource_list / resource_discard | `HandlerScript.<a>` |
| HandlerLeftoverSessionList / Logoff (stdio) | — | HandlerSession.leftover_list / leftover_logoff | `HandlerSession.<a>` |
| HandlerSession (HTTP) | open / close | HandlerSession.open / close (served by transport) | `HandlerSession.<a>` |
| FindTool / FindGuide / ReadGuide / UseProfile | — | HandlerHelp.find_tool / find_guide / read_guide / use_profile | `HandlerHelp.<a>` |
| HandlerBatch | begin, end, answers | HandlerBatch (=) | `HandlerBatch.<a>` |

Changed fields:
- Debug `operation` → `action`.
- Debug batch `action` values gain the `batch_` prefix.
- `HandlerWrite` takes `object_name` in place of the per-type names of Create, Update and Delete.
- `HandlerScript` `run` answers a list, also for a single run.
- The kinds of `HandlerVersionHistory` become upper-case `object_type` values.
- `HandlerGetPartial`'s selector moves to `part: outline | elements`.
- `HandlerUpdatePartial` becomes `update` with `part: edits`.

## 8. What disappears

- Tools (41 names): `HandlerSystem`, `HandlerRepository`, `HandlerGetPartial`, `HandlerVersionHistory`,
  `HandlerCreate`, `HandlerUpdate`, `HandlerUpdatePartial`, `HandlerDelete`, `HandlerDeletionCheck`,
  `HandlerLock`, `HandlerActivate`, `HandlerValidate`, `HandlerServiceBindingValidate`,
  `HandlerServiceBindingListTypes`, `HandlerCheckRun`, `HandlerUnitTestRun`, `HandlerUnitTestStatus`,
  `HandlerUnitTestResult`, `HandlerCdsUnitTestStatus`, `HandlerCdsUnitTestResult`, `HandlerProfileList`,
  `HandlerProfileView`, `HandlerProfileRun`, `HandlerProfileSchedule`, `HandlerDebugSession`,
  `HandlerDebugStep`, `HandlerDebugBreakpoints`, `HandlerDebugMaintain`, `HandlerDebugBatch`,
  `HandlerAbapGitGet`, `HandlerScriptRun`, `HandlerScriptRuns`, `HandlerScriptGet`, `HandlerScriptStop`,
  `FindScript`, `WriteScript`, `HandlerBackgroundRunGet` / `List` / `Discard`, `ReadResource`,
  `WriteResource`, `ListResources`, `DiscardResource`, `HandlerLeftoverSessionList` / `Logoff`, `FindTool`,
  `FindGuide`, `ReadGuide`, `UseProfile`.
  - These names disappear **from compact only**. The resource, guide, script and UseProfile names remain core
    tools.
- Values: `HandlerGet` types `UNIT_TEST`, `CDS_UNIT_TEST` and `LOCAL_*`; parts `node_structure`,
  `virtual_folders`, `activation_status` and `activation_results` (the last three move); PACKAGE `contents` with
  its `max_results`; `HandlerUpdate` / `HandlerDelete` types `LOCAL_*` and `UNIT_TEST`; the Create/Update `name`
  field.
- Exports from `@mcp-abap-adt/lib` (`src/lib/compact/index.ts`), per R§5.6: `handlerDebug*Definition`,
  `compactUnitTest*Schema`, `compactProfile*Schema`, `compactServiceBinding*Schema`,
  `compactDeletionCheckSchema`, the `sourceParts` definitions, `repositoryDefinitionFor`,
  `versionHistoryDefinitionFor`, and the per-tool `TOOL_DEFINITION`s of `compact-readonly-entries` and
  `compact-modify`. The entry builders (`compactReadOnlyEntries`, `compactModifyEntries`,
  `compactRunEntries`, `compactAbapGitEntries(scope)`) stay, and their contents change.
- The duplicate tools: `HandlerServiceBindingValidate`, `WriteScript`, `HandlerScriptRun`.

## 9. Mechanisms (summary; the plan has the steps)

- M1. Compact owns its texts.
  - A new `src/lib/compact/fieldTexts.ts` is keyed by group and field. `.describe()` is applied to a compact
    copy, never to core's objects.
  - Compact keeps validating against core's `READ_DEFINITIONS` shapes.
  - `src/lib/description/purpose.ts` is not edited. Only the inputs its compact callers pass change.
- M2. The declared compact profile table is a new `guides/src/compactProfiles.ts`.
  - `makeProfiles` with `family: 'compact'` reads it.
  - The use cases' `compact` calls become the check: each one must be served by the declared profile.
  - `PROFILE_PIECES.core` stays byte-identical.
- M3. The grant grammar takes up to two values after the tool (`Tool.a.b`), with a `*` prefix on the last
  segment. A grant without a second value covers the whole of its first value, so `HandlerGet.CLASS` covers
  every part of CLASS. Core's entries keep one value.
- M4. Withdrawn (owner 2026-12-26; the table was dropped in 8550ac6a0).
- M5. Withdrawn (owner 2026-12-26): unknown names get the SDK's answer.
- M6. readOnlyHint per registration.
  - Each action carries today's hint of the tool it came from: the `[read-only]` tag, and whether it appears
    in `ORDERED_TOOLS`.
  - A registered group gets `readOnlyHint: true` on its narrowed definition only when every open action is a
    read and none is ordered.
  - `readOnlyHintOf` is unchanged.
- M7. Facts keyed by tool name become predicates over `Tool.action`, in compact tables only:
  - `COMPACT_READ_ONLY_TOOL_NAMES` (`src/lib/access/compactReadOnlyTools.ts`, `compactModifyTools.ts`);
  - `excludedFromScripts`;
  - `SCRIPT_RUN_TOOLS` (`src/lib/scriptRuns/tools.ts`);
  - `stateCreatingCalls`;
  - the capability needs in `src/lib/capabilities/capabilityMap.ts` / `capabilityCheck.ts`;
  - `src/lib/backgroundRuns/tools.ts`.
- M8. Action halves: `CompactHandlersGroup` (`src/lib/compact/group.ts`) assembles one group from the read
  half (`compact-readonly-entries`) and the write half (`compact-modify`).
- M9. The repo check is one generated test over profile × set × kind × transport (R§5.4, items 1–8). It
  replaces compact's per-profile checks in `makeProfiles.ts`.

## 10. Risks

- R1. Library scripts.
  - These compact scripts change: 19 call `WriteResource` / `ReadResource`; 9 workaround scripts call
    `HandlerCreate` / `Update` / `Delete` / `Lock` / `Activate` / `HandlerProfileRun` (their temporary-class
    route); 5 call `HandlerSystem`; 3 call `HandlerVersionHistory`; 3 call `HandlerScriptRun`; 2 call
    `HandlerGetPartial`; 3 use the `LOCAL_*` types.
  - The scripts' model-facing texts ("read it with ReadResource") change too.
  - `script-library/src/catalog.ts:48` names `HandlerScriptRun`.
  - The header grammar `@calls <tool> [<value>]` holds one value, and an object write needs action and type.
- R2. Core drift. A shared module edited for compact changes core's bytes. The core baseline guard (plan T1) is
  the first commit, and every later commit runs it.
- R3. Two-axis grants against the existing deny grammar. Today's split on `.` takes one value. ADT codes
  (`CLAS/OC`) contain no `.`, but the parser must stay plain code and must not mistake a code for a second
  axis.
- R4. Under `ro`, what changes no repository object stays served: the runs (`unit_run`, profile `run` /
  `schedule`), the debugger, the server's own state, and Object's reads. So several groups under `ro` are not
  read-only. The matrix's `SERVED_UNDER_RO` states each action; it is not a write leak.
- R5. Size. `HandlerGet` serves more than 60 fields whenever any type is open. Fields of closed parts drop (D4);
  the analysis profile is modelled near R§4 C (about 41 KB) before that. The ceiling records the measured value, not the estimate.
- R6. HTTP and stdio `HandlerSession` share a name and differ in actions. The matrix runs both transports, so
  a stdio start never lists `open` / `close`.
- R7. External consumers: embedders importing the removed exports, access lists, and bench prompts. The
  migration note covers them. The version step stays minor (26.6.0), by the owner's decision.

## 11. Open items left to the builder (each settled in its task, with evidence in the commit)

- O1. Settled (owner 2026-12-26, after T12a's check C1): one walk. `HandlerGet` PACKAGE `contents` goes;
  `HandlerSearch.package_tree` gains a flat mode answering `contents`'s list (`package`, `tech_name`, `uri`,
  `not_loaded`; subpackages as `contents` defaults), proven equal on the corpus answers; `corpus.js` and
  `development.js` (unreleased) move to it. The tree stays its default.
- O2. Settled (§12, A4): `transaction` → Get; `describe`, `type_info`, `structures` stay in Search; `structures`
  stays: T12a's check A4 found it the tree of a structure's includes, not the field list.
  - R§2.5 keeps `HandlerGet` PACKAGE `contents` and drops `package_tree`. D1 names "package" in Search.
  - Default: keep `HandlerSearch.package_tree` (11 references in the use cases and guides) and remove
    `HandlerGet` PACKAGE `contents` (2 scripts, `corpus.js` and `development.js`).
  - This default holds only after a parameter-parity check: `package_names` as a list, `detail`, `max_depth`.
  - If parity costs more than one field, bring it to the controller.
- O2. **Placement of `transaction`, `describe`, `type_info` and `structures`.** Are they single reads, which
  belong in Read, or lists, which belong in Search? The report moves only `transaction`. The builder reads
  each answer type and records it in the commit. Moving any of the others is a controller decision.
- O3. **The value-set text of `keyword_documentation`** in Search. Its answer is hits plus a topic text, and
  it stays in Search under D1.
- O4. Withdrawn (owner 2026-12-26): the SDK answers an unknown name.
- O5. **The action order in each enum.** Keep today's order where a tool is kept. New groups follow the
  mapping table.
- O6. **Whether `HandlerProfile` `list`/`view`-only narrowings** (analysis has none) get the hint. They follow
  M6 mechanically.

## 12. The compact tool contract

Every compact group tool meets this contract. A group task fills it with its actions; it never re-decides it.
The contract is typed in code (`CompactGroupContract`, `src/lib/compact/contract.ts`, task T12a): the shared
field definitions are imported, never re-declared, and one test runs every group over every matrix start.

### 12.1 Shape
- One tool per group, named `Handler<Domain>`. Its work is chosen by `action`; the enum lists only the actions
  served at this start.
- An action is a verb, or `<noun>_<verb>` inside a group that serves more than one kind of thing
  (`unit_run`, `resource_read`). One verb means one thing everywhere: `get` reads one, `list` lists,
  `run` starts a run, `stop` ends a run, `begin`/`end` open and close a state, `status`/`result` read a run.
- Read and write are separate groups (D1); a read group never serves a write.

### 12.2 Shared fields
- A field name means one thing in every group. The shared definitions (type, enum, text) are SC1–SC13:
  `object_type` (compact types; ADT codes and TADIR types only under their own names), `object_name` (always the
  exact name), `parent_name` / `parent_type` (the holder), `include` / `program_include`, `version`, `detail`,
  `max_<what>` / `limit` / `offset` / `top`, `background`, `objects[]` items, `state_handle`, `run_id`,
  `run_handle`, `query`.
- A group may add fields of its own; it may not give a shared name another type, enum or meaning. The listed
  exceptions (Feed filters, AbapGit staging items, HandlerTransport TADIR types, HandlerSearch's where-used
  `object_type` in the system's vocabulary — a type name or ADT code, SC1) are in the shared table.

### 12.3 Required fields
- The listed schema is flat, no `oneOf`. `required` holds only what every served action needs.
- A field one action requires is checked at run time and refused in one form: `<field> is required for <action>`.
  Its text starts `<action>: required.`
- An argument the chosen action does not take is refused in one form: `<field> is not an argument of action
  <action>` (ruling 2026-12-26, T12a review M6: the flat schema lists every action's fields, so a foreign one is
  refused, not ignored).

### 12.4 Narrowing by profile
- A name no action of the tool declares is refused as `<field> is not an argument of <tool>`. In a narrowed tool a field of an action the profile does not serve counts as such a name (controller 2026-12-27, wave-1 review M2).
- A profile opens actions, types and parts (`Tool.action`, `Tool.action.TYPE`, `Tool.TYPE.part`).
- The narrowed definition carries only what the open actions use: the action, type and part enums shrink; a
  field no open action uses is absent; an enum value no open action takes is absent.
- Descriptions and field texts speak only of open actions. Types and values live in the schema, never in prose.
- The narrowed tool is never larger than the tools it replaces in the same profile (checked).

### 12.5 Hints and ro
- Hints come from the action facts (`ACTION_FACTS`): every action is a read or a write; everything may run in
  parallel except lock → update → unlock (`ordered`).
- A tool's `readOnlyHint` is true only when every served action is a read.
- `ro` closes only changes of repository (dictionary) objects; reads, runs, debugging, profiling and server-own
  state stay served (SC14).

### 12.6 Batch
- Whether an action may go in HandlerBatch is stated once per action (the batch table), never in a description.

### 12.7 Answers
- A partial answer says first what is missing. A refusal names the field or action and what it takes.
- SAP's answer reaches the model as it is (a conflict, a wrong-kind id).

### 12.8 Same profile, same work
- A profile name serves the same objects and actions in core and compact (profileParity). Grain is not a
  difference: compact has HandlerBatch and separate lock/unlock.

### 12.9 Old names
- None are kept. A config naming an old tool stops the start ("names nothing"); an unknown tool on
  tools/call gets the SDK's answer.

### 12.10 Shared fields in detail (SC1–SC15)

#### SC1. `object_type`: one vocabulary per field name inside a group

- **Decision.**
  - **The compact upper-case vocabulary** (`CompactObjectType`, `src/lib/compact/compactObjectTypes.ts`) is the
    vocabulary of every `object_type` field that names an object a compact type names. That covers Get, Object,
    Test.syntax, Test `atc_objects[]` (below), Profile.run `target_type`, and the version kinds.
  - **ADT codes stay** only where the field takes a code set that is wider than the compact types and comes
    from the system. Such a field carries a name of its own:
    - `object_adt_type` (Object.activate single form, Get `object_structure`);
    - Object.activate `objects[].object_adt_type`, renamed from `objects[].type`;
    - Search `object_types` (the scan filter), `search_object_types`, the where-used `object_type` (a system
      type name or ADT code, today's rule);
    - Test `unit_run target.type` (run codes such as `RQRQ/RQ`, `CMPT` and `XSLT/VT`, which have no compact
      name).
  - **Object-directory (TADIR) types stay** in HandlerTransport `object_type` / `objects[].object_type`. An
    entry may be a LIMU sub-object with no compact type, and HandlerTransport has no other `object_type`.
  - **Test `atc_objects[].type`** (lower-case kinds) moves to the compact vocabulary:
    - `class`→CLASS, `interface`→INTERFACE, `function_group`→FUNCTION_GROUP, `package`→PACKAGE,
      `ddl_source`→DDL, `table`→TABLE, `behavior_definition`→BEHAVIOR_DEFINITION, `program`→PROGRAM,
      `program_include`→INCLUDE, `function_include`→FUNCTION_INCLUDE;
    - `class_include` becomes CLASS + `include` (SC4);
    - the item field is renamed `object_type`.
  - **The Debug line holder** (`object_type` of a step target and of `breakpoints[]`, today free text with
    "CLAS, PROG, INCL or FUNC" in its prose) becomes a schema enum over the compact vocabulary: CLASS, PROGRAM,
    INCLUDE, FUNCTION_MODULE. The debugger maps it to the ADT code. The type list leaves the prose.
- **Why.**
  - Inside one tool the model then never meets two vocabularies under one name.
  - A code set wider than the compact types keeps its codes: mapping it would hide objects, and a tool never
    hides data.
  - Types go in the schema, not in the prose.
- **Closes:** F1, and the vocabulary halves of F10 and F23.

#### SC2. `object_name`: the exact name of the object the call is about

- **Decision.**
  - `object_name` is always the exact name of the object the action works on. Filters and masks never use the
    name `object_name`.
  - The composite forms `GROUP|MODULE` and `CLASS|NUMBER` are dropped. The holding object goes in
    `parent_name` (SC3). This applies in Get, Object, Search where-used and its `objects[]`.
  - Search `search_object` takes its mask in `query`. Search's `query` already means "what to search for"
    (search_source, keyword_documentation).
  - Feed keeps `object_name` and `package` as substring filters. Every Feed field is a filter of the feed
    query, no Feed field names one object, and T18 keeps Feed's names. The shared table lists this exception.
  - Per type:

| Type | `object_name` | Other fields that stay (qualifiers, not names) |
|---|---|---|
| FUNCTION_MODULE | the module | `parent_name` = function group (optional, else resolved as today) |
| INCLUDE | the include | `parent_name` = function group for a function-group include |
| MESSAGE_CLASS_MESSAGE | the message number | `parent_name` = message class; `msgtext` (create/update) |
| PROGRAM_VARIANT | the variant | `parent_name` = program; `variant_language`, `variant_values` |
| STANDARD_TEXT, LONG_TEXT | the text name | `text_object`, `text_id`, `text_language` |
| FORM, STYLE | the form / style | — |
| APPLICATION_LOG | the log number, for one log | the `log_*` filters, when no number is given (a query, not a name) |
| TRANSPORT (Get) | the request number | — (HandlerTransport keeps `transport_number`: there the request holds the entry, and `object_name` is the entry) |
| ENHANCEMENT_IMPLEMENTATION / _SPOT | the implementation / spot | — |
| *_TEXT_ELEMENTS, TABLE_SETTINGS | the program / class / group / table | — |
| TRANSACTION | the transaction code | — |
| BEHAVIOR_IMPLEMENTATION | the class | `behavior_definition` (create) |
| BEHAVIOR_DEFINITION, METADATA_EXTENSION | the object | — (Create/Update `name` dropped, F3) |

- **Why.** One meaning per name (D5). The rows that have no single name keep their qualifiers as filters, so no
  read is lost.
- **Closes:** F2, G3, and part of F3.
- **Built in:** the new shared table (T12a), which both T16 and T21 import (D2).

#### SC3. One container field: `parent_name` (with `parent_type` where the type is not fixed)

- **Decision.**
  - `parent_name` is the name of the object that holds the addressed object: the function group of a function
    module or include, the message class of a message, the program of a variant, the owner of text elements.
  - It replaces:
    - `function_group_name` (Get, Object, Lock, VersionHistory, GetPartial);
    - `parentName` / `objects[].parentName` (Activate);
    - `atc_objects[].function_group`;
    - `message_class_name`, `program`, `program_name` where they name the holder.
  - `parent_type` is given only where the holder's type is not fixed by the object's type. That is Search
    where-used PROG/PX, which today uses `container` [program|function_group] and becomes `parent_type` [PROG|FUGR],
    in Search's ADT vocabulary.
  - Search `object_list`'s `parent_type` / `parent_name` name **the object whose list is read**. They become
    `object_type` / `object_name`, and its `objects[]` items take the same two fields.
  - GetPartial's `parent` (an outline filter) becomes `element_parent`, beside `element_types` and
    `element_name`.
  - `local_class` stays as it is: it addresses a unit inside the class and does not hold the object.
  - Debug's line `parent_name` already means this.
- **Why.** Six spellings are reduced to one. `container` carried a kind, not a name. `parent` collided.
- **Closes:** F15, G2.

#### SC4. `include`: the class's local include, as an enum; `program_include` for an include by name

- **Decision.**
  - `include` is the enum [definitions|implementations|macros|testclasses], meaning a CLASS's local include.
    Omitting it means the main source. It is used in:
    - Get `source` / `size` / outline / elements;
    - Object.update with `part: source` (the D5 replacement of LOCAL_*) and `part: edits`;
    - Test `atc_objects[]` (the old `class_include`);
    - the Debug line (today's words, now as an enum).
  - `program_include` is a string: an include by its name inside a PROGRAM or FUNCTION_GROUP. It is used for
    GetPartial's event-include disambiguation and for UpdatePartial's include of a function group or program.
    Omitted, it means the object's own source.
  - `include_name` is not reused. It is an old per-type name field that SC2 retires.
- **Why.**
  - Values that are a fixed set get an enum. Names stay a string.
  - One name per meaning resolves the enum-vs-string clash between Get and UpdatePartial.
  - D5 needs CLASS + include in both Get and Object.
- **Closes:** F7, D3, part of G7.

#### SC5. `version` is the ADT state. History is parts, not a version value

- **Decision.**
  - `version` is [active|inactive|workingArea] wherever an ADT state is read. Test.syntax and Object.update
    `edits` take the subset [active|inactive]. A value outside the action's subset is refused at run time,
    naming the subset.
  - The history is read only through the Get parts `versions`, `version_source` and `version_diff`. These parts
    do not take `version`, and keep `content_uri`, `content_uri_from` and `content_uri_to`.
  - AbapGit `file` keeps `version` [local|remote]. HandlerAbapGit has no ADT-state field, and its `objects[]`
    items are the staging answer copied as given (SC9). The shared table lists this exception.
- **Closes:** F6.

#### SC6. `detail`: one enum per tool, the union of its served actions

- **Decision.**
  - `detail` keeps today's four words [terse|medium|full|raw].
  - Its enum in a narrowed definition is the union of the values that the open actions or parts take. An
    action or part that takes fewer values refuses the others at run time, naming those it takes:
    - Get outline / elements take terse|full;
    - AbapGit takes terse|medium|full.
  - The field's text is prefixed by the actions that take it (the `search_source: …` precedent).
- **Closes:** F8.

#### SC7. Count limits

- **Decision.**
  - A count limit is spelled `max_<what it counts>` in snake_case. Search `maxResults` becomes `max_results`.
  - Get `max_results` ("accepted for compatibility", PACKAGE contents) goes with that part (C1).
  - `max_hits`, `max_hits_per_object`, `max_item_count`, `max_findings`, `max_rows` and `max_depth` stay: each
    names a different count.
  - Pagination is `limit` + `offset`.
  - `top` stays where it ranks (Feed, Profile view hitlist).
- **Why.** Smallest change. Only the camelCase spelling and the compatibility field break the rule.
- **Closes:** F20.

#### SC8. `background`: one text lead, with an action-scoped tail

- **Decision.** One lead for every group: "Default false: the result comes in the call, however long it takes."
  The tail is scoped by action and stated only for open actions:
  - reads (Get, Search, Feed, Profile view, GetData): "true: … run_discard cancels the background run while it
    runs".
  - runs (Profile run, AbapGit link): "true: … a started run cannot be stopped".
  - The HTTP clause is said once.
  - It lives in `fieldTexts.ts` `common` as one entry with the two tails.
- **Why.** Absent and `false` behave the same in both cases ("No default: without it the call waits"). Only the
  cancel sentence really differs.
- **Closes:** F13.

#### SC9. `objects` items name objects the way the group's single form does

- **Decision.** An `objects[]` item has the group's single-form fields:
  - Get enhancement hosts: `{object_type, object_name}`;
  - Search where-used: `{object_type, object_name, parent_type?, parent_name?}`;
  - Search describe and object_list: `{object_type, object_name}`, which replaces `{name, type, parent_type,
    parent_name}`;
  - Object.activate: `{object_adt_type, object_name, parent_name?, uri?}`;
  - Transport: `{object_type (TADIR), object_name, position?, pgmid?}`.
  - **Exception, listed in the shared table:** AbapGit `objects[]` is copied verbatim from its own staging answer
    `{wbkey, version, uri, type, name, package_name, files}`. It is SAP's payload, never typed by the model.
- **Why.** Search no longer has two item shapes in one field.
- **Closes:** F10.

#### SC10. `state_handle`: one name, one meaning (the instance's state handle); no new field

- **Decision.**
  - `state_handle` is the handle of this server instance's state. It is the same value whether a debug opening
    call or `HandlerSession open` answered it (code facts above).
  - The merged HandlerDebug declares it once: optional in the schema, required at run time for every action
    that does not open the debug state, `batch_*` included. Over HTTP the host's injection skips it
    (`withStateHandle`).
  - Its text: "The handle of this server's state. The opening actions [enum-scoped] answer it when it is
    omitted; over Streamable HTTP HandlerSession open answers the same handle. Every other action takes it."
  - The DebugBatch sentence "as the state_handle argument" folds into this.
  - The Debug words that name "HandlerDebugSession operation end" become "HandlerDebug action end".
- **Why.** There is only one handle, so a second name would invent a difference.
- **Closes:** F11, D8.

#### SC11. `run_id`: one field per group; the action decides the run kind

- **Decision.**
  - In Test, `run_id` is what the run action answered:
    - unit_status / unit_result read a unit_run's id;
    - cds_status / cds_result read the id a CDS unit run answered;
    - atc_status reads atc_run's id.
  - In Object, `run_id` is an activation run's id (activation_status / activation_results).
  - Get loses `run_id` and `with_long_polling` with the activation parts (T21).
  - A wrong-kind id gets SAP's answer as it is.
  - Texts are prefixed by action.
  - `handle` (Script run, Session leftover) and `run_handle` (background run, answered in every group) keep
    their names.
- **Closes:** F18, F12.

#### SC12. Required fields: flat schema, per-action run-time check (the T11 precedent)

- **Decision.**
  - The listed schema has no `oneOf`. `required` holds only what every served action needs (for an action group,
    `action`). In a narrowed definition it also holds what every open action needs.
  - Each per-action required field:
    - is checked at run time, refused as `<field> is required for <action>`;
    - has a text that starts `<action>: required.`
  - The required fields that today are schema-required in a merged tool become run-time required. Those
    fields: Test `run_id` and syntax `object_type`/`object_name`; Profile view `trace_id_or_uri`/`view` and run
    `target_type`; Help `uri` / `name`; Session `handle`; Debug `kind`, `state_handle`; Object `object_name`, the
    UpdatePartial four, ServiceBindingValidate's `service_definition_name`/`package_name`.
- **Closes:** F24, G1.

#### SC13. Rename-only rulings shared across groups

These are field names that collide and are renamed once:

- **FindTool's inner `action` becomes `task`.** Its values stay [read|search|…|batch]: a task word, not a group
  action. So T12 needs no knowledge of the final verbs (F14, D9).
- **`name`:**
  - Create/Update `name` for BDEF/DDLX is dropped (`object_name` names it).
  - GetPartial's unit `name` becomes `unit_name`.
  - Profile view `name` (filter) and Help `use_profile` `name` (the tool profile) keep it: one meaning inside
    each group (F3).
- **`view`:** GetPartial `view` becomes Get `outline_view`, so Get has no bare `view`. Profile keeps field
  `view` beside action `view`. These are two fields, `action` and `view`, and they read naturally (F9).
- **`kind`, `uri`, `scope`, `query`, `description`, `package_*`:**
  - one meaning inside each group, kept (F4, F16, F17, F19, F21);
  - `packages` (Search search_source) stays the list of masks, `package_name(s)` the exact packages (F22).

#### SC14. `ro` (owner rule, applied)

- **Decision.**
  - `ro` serves every action that changes no repository object.
  - Object's reads are served under `ro`: `validate`, `delete_check`, `binding_types`, `activation_status`,
    `activation_results`. Its writes are closed: create, update, delete, lock, unlock, activate.
  - Runs, debugging, profiling and server-own state stay served, as `SERVED_UNDER_RO` already lists them.
  - Transport writes and AbapGit writes stay closed under `ro`. A request or a pull changes SAP, not server
    state, and core's `ro` serves neither (D4 family equality; core is not touched).
  - The D4 equality test proves core `ro` serves the same reads. A mismatch is a compact-table fix, never a core
    edit.
- **Closes:** C7, G5.

#### SC15. Group action facts fixed once

`ACTION_FACTS` and the matrix's expected sets are corrected in T12a:

- add `package_tree` to HandlerSearch (C2, G10);
- HandlerBatch becomes `{ read: true, ordered: true }`. Per M6 it is tagged `[read-only]` and is in
  `ORDERED_TOOLS`. The result is still no hint, and the matrix reads it as a read under `ro` (G10).
- the HandlerGet expected types/parts list (T10 N2):
  - today's family minus §8;
  - plus TRANSACTION, TRANSFORMATION and ACCESS_CONTROL;
  - plus the history parts on the version kinds (C4).


## 13. The profiles by kind of work (owner, 2026-12-31)

The owner divided the reading work into six profiles; `analysis` goes and is not kept beside them. `development`, `tiny` and `full` stay. No released version has `analysis`, so there is no old name to serve. The names are the same in core and compact and mean the same work (12.8).

### 13.1 What each is for

| Profile | Work | Use cases |
|---|---|---|
| `code` | read a program, a class, a function group, its enhancements, its rules and checks | explain-development, write-specification, find-business-rule, find-enhancements, find-authorization-checks |
| `model` | tables, CDS, RAP, services, forms, packages | trace-field, find-reusable-api, package-overview, check-data |
| `changes` | versions, drafts, transports | examine-change |
| `quality` | ATC and syntax checks, read only | check-quality (new: the ATC and check steps of examine-change, as a goal of its own) |
| `support` | dumps, logs, Gateway errors, traces | analyze-dump, analyze-execution, analyze-failing-request, find-message-origin, find-missing-authorization |
| `debug` | the debugger | debug-program (new: the debugger steps of analyze-execution, as a goal of its own) |

### 13.2 What each holds

- **Base of `code`, `model`, `changes`, `quality`, `support`:** SearchObject, SearchSource, GetObjectOutline, GetSourcePart, GetProgram, GetInclude, GetClass, GetFunctionModule, GetDdicFields, GetWhereUsed, GetSqlQuery, and `RunScripts`.
- **`code`:** GetInterface, GetLocalTypes, GetLocalDefinitions, GetLocalMacros, GetFunctionInclude, GetFunctionGroup, GetMainPrograms, GetTextElements, GetMessageClassMessage, GetEnhancements, GetEnhancementImpl, GetEnhancementSpot, GetAbapKeywordDocumentation, GetTransaction, DescribeByList, GetPackageTree, GetTypeGroup, GetTable, GetLocalTestClass, GetMessageClass, GetLongText (a SAPscript text a program names; added 2026-12-31).
- **`model`:** GetTable, GetStructure, GetTableType, GetDataElement, GetDomain, GetDdl, GetMetadataExtension, GetBehaviorDefinition, GetServiceDefinition, GetServiceBinding, GetServiceBindingPreviewUrl, GetPackage, GetPackageTree, GetInterface, GetLocalTypes, DescribeByList, GetAdobeForm, GetStructuresList.
- **`changes`:** GetObjectVersions, GetObjectVersionSource, GetObjectVersionDiff, GetObjectDraft, GetInactiveObjects, GetTransport, ListTransports, ReadTransportObjects, ReadTransportActionLog, GetPackageTree, CheckProgram.
- **`quality`:** GetATCChecks, GetATCCustomizing, GetATCResult, ListATCResults, GetCheckVariant, ListCheckVariants, the object checks (CheckTable, CheckStructure, CheckFunctionModule, CheckDdl, CheckBehaviorDefinition, CheckClass, CheckInterface, CheckProgram), GetInactiveObjects, DescribeByList.
- **`support`:** RuntimeListFeeds, RuntimeGetDumpById, RuntimeGetGatewayErrorLog, the profiler tools, RuntimeRunClass, RuntimeRunProgram, GetApplicationLog, GetLongText, GetMessageClassMessage, GetTextElements, GetProgramVariant, GetLocalTypes, GetBehaviorDefinition.
- **`debug`:** every debugger tool `support` holds today, SearchObject, SearchSource, GetObjectOutline, GetSourcePart, RuntimeRunClass, RuntimeRunProgram. No other code read: a debugging session needs the place, not the analysis.
- What every profile holds beside its SAP tools (`profileGrants.ts`) stays: guides, scripts, resources, results of background runs.
- A cluster stays whole. Where a cluster above would be cut (the read envelopes, the checks), the cluster decides, and the difference is named in the report.
- Compact grants the same work by its own members.

### 13.3 A step that is another profile's work

- A use case may reach into another profile: a dump leads to the debugger, a development to its service. Such a call carries the profile it belongs to. It grants nothing to the use case's own profile. The prompt keeps the step and asks for the switch, by the mechanism that already asks for it where the model lacks a tool.
- The build refuses a call marked with a profile that does not hold the tool, and an unmarked call whose tool its own profile does not hold by 13.2. A reading use case marks no call as `development`: a read has a reading profile.
- A step of another profile does not by itself list a prompt: with a profile in use, a prompt is listed where that profile, or one the model can switch to, does its own work.

### 13.4 Checks

- Interfering with a running program (`supportOnly`) belongs to `debug` alone.
- The five reading profiles and `debug` change no development object; `ro` serves each of them whole.
- The frozen lists, ceilings and matrices are recorded again for the eight profiles. The sizes reported to the owner on 2026-12-31 were computed by hand and leave out what every profile holds beside; the recorded ones replace them.

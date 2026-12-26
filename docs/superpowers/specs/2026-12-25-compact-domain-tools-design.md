# Compact in 14 domain tools — design (26.6.0)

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

- G1. Compact serves only these 14 tools: `HandlerGet`, `HandlerObject`, `HandlerSearch`, `HandlerGetData`,
  `HandlerFeed`, `HandlerTest`, `HandlerProfile`, `HandlerDebug`, `HandlerTransport`, `HandlerAbapGit`,
  `HandlerScript`, `HandlerSession`, `HandlerHelp` and `HandlerBatch`. This holds for every profile, set
  (ro/rw), system kind and transport.
- G2. Each operation of today's 55 tools (plus the HTTP `HandlerSession`) is reached by exactly one
  group/action, or it is removed as a duplicate (section 7).
- G3. A compact profile is a declared table of `Group.action[.TYPE]` / `Group.TYPE[.part]` grants. A group is
  served when the profile opens at least one of its actions. A profile adds no tool by itself.
- G4. A name that is removed stops the start when it appears in an access list, and the refusal names its
  replacement. On `tools/call` and in a script's `mcp.call`, an unknown name answers its replacement. No alias
  is served.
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
  - `HandlerObject`: create, update, delete, delete_check, lock/unlock, validate, activate, plus the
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
  tool lists. `HandlerObject` is not served under `ro`.
  A field only a closed part uses is left out of the narrowed definition, as for closed actions and types
  (owner 2026-12-26).
  A profile name means the same in both families: core's and compact's profile of one name serve the same
  objects and the same actions, carried by different tools (owner 2026-12-26). A test proves the sets equal.
- D5. Naming of the object:
  - `HandlerObject` takes `object_name`.
  - `HandlerGet` takes `object_type` + `object_name` too (owner 2026-12-25); per-type name fields go, extra fields stay only where an object is nested (function group of a function module, class of a method); the library scripts and bench calls move in T16.
  - The `LOCAL_*` and `UNIT_TEST` types are dropped in compact. The scripts that use them move to CLASS +
    `include`.
- D6. `delete_check` is an action of `HandlerObject`.
- D7. Grants have two axes: `Tool.action.TYPE` for action groups and `Tool.TYPE.part` for `HandlerGet`.
- D8. `readOnlyHint` is an optional flag on a definition, and no core definition gains it.
- D9. The `HandlerScript` action `run` always answers a list.
- D10. Core is not touched:
  - Core's tool list and texts are byte-identical. A test asserts this per profile × set × kind × transport.
  - Where compact shares a field text with core today, compact gets its own text.
- D11. A removed compact name in an access list stops the start and names its replacement (MOVED or REMOVED).
  The rows apply only under a compact server. An unknown name on `tools/call` and in `mcp.call` answers its
  replacement.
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
| HandlerGet | parts `activation_status`, `activation_results` | HandlerObject.activation_status / activation_results | `HandlerObject.activation_status` |
| HandlerGet | types `UNIT_TEST`, `CDS_UNIT_TEST` | **removed** (dup R§2.1) → HandlerTest.unit_result / cds_result | — |
| HandlerGet | types `LOCAL_TEST_CLASS`, `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS` | **removed** (D5) → HandlerGet.CLASS + `include` | — |
| HandlerGet | PACKAGE part `contents` | see open item O1 | — |
| HandlerGetPartial | CLASS, INTERFACE, PROGRAM, INCLUDE, FUNCTION_GROUP, FUNCTION_MODULE | HandlerGet parts `outline`, `elements` | `HandlerGet.TYPE.outline` |
| HandlerVersionHistory | list / source / diff × 20 kinds | HandlerGet parts `versions`, `version_source`, `version_diff`; kinds as upper-case `object_type` | `HandlerGet.TYPE.versions` |
| HandlerCreate | 22 types | HandlerObject.create | `HandlerObject.create.TYPE` |
| HandlerUpdate | 32 types (minus LOCAL_*, UNIT_TEST) | HandlerObject.update (part `source`) | `HandlerObject.update.TYPE` |
| HandlerUpdatePartial | 6 types | HandlerObject.update (part `edits`) | `HandlerObject.update.TYPE` |
| HandlerDelete | 28 types (minus LOCAL_*, UNIT_TEST) | HandlerObject.delete | `HandlerObject.delete.TYPE` |
| HandlerDeletionCheck | 20 types | HandlerObject.delete_check | `HandlerObject.delete_check.TYPE` |
| HandlerLock | lock / unlock | HandlerObject.lock / unlock | `HandlerObject.lock.TYPE` |
| HandlerActivate | 23 types, `objects`, `object_adt_type` | HandlerObject.activate | `HandlerObject.activate.TYPE` |
| HandlerValidate | 19 types | HandlerObject.validate | `HandlerObject.validate.TYPE` |
| HandlerServiceBindingValidate | — | **removed** (dup R§2.4) → HandlerObject.validate.SERVICE_BINDING | — |
| HandlerServiceBindingListTypes | — | HandlerObject.binding_types | `HandlerObject.binding_types` |
| HandlerSystem | search_source, search_object, where_used | HandlerSearch (=) | `HandlerSearch.<a>` |
| HandlerSystem | transports (a user's requests) | HandlerSearch.transports | `HandlerSearch.transports` |
| HandlerSystem | package_tree | see open item O1 | — |
| HandlerSystem | keyword_documentation | HandlerSearch.keyword_documentation | `HandlerSearch.keyword_documentation` |
| HandlerSystem | atc_run, atc_status, atc_findings, atc_results, atc_result | HandlerTest (=) | `HandlerTest.<a>` |
| HandlerRepository | inactive_objects, adt_types, describe, structures, type_info, object_list, include_tree | HandlerSearch (=) | `HandlerSearch.<a>` |
| HandlerRepository | transaction | HandlerGet.TRANSACTION (R F3; see O2) | `HandlerGet.TRANSACTION` |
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
- `HandlerObject` takes `object_name` in place of the per-type names of Create, Update and Delete.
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
  `virtual_folders`, `activation_status` and `activation_results` (the last three move); one of the two package
  walks (O1); `HandlerUpdate` / `HandlerDelete` types `LOCAL_*` and `UNIT_TEST`.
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
- M4. Family-scoped MOVED / REMOVED.
  - `src/lib/access/deniedActions.ts` `MOVED` gains a family tag, tool → tool moves with values kept, and moves
    from one name to several actions.
  - `parseDeniedEntry` takes the set kind.
  - A REMOVED row names what replaces the duplicate.
- M5. Unknown names.
  - Under compact, `tools/call` with a removed name answers its replacement. So does `mcp.call`
    (`src/lib/scriptRuns/front.ts` `notOfferedWords`).
  - Nothing is executed for such a call.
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
- R4. Under `ro`, the run halves (`unit_run`, profile `run` / `schedule`) stay served, as today ("ro runs
  code"), so `HandlerTest` and `HandlerProfile` under `ro` are not read-only. The matrix check states this; it
  must not count it as a write leak.
- R5. Size. `HandlerGet` serves more than 60 fields whenever any type is open. Fields of closed parts drop (D4);
  the analysis profile is modelled near R§4 C (about 41 KB) before that. The ceiling records the measured value, not the estimate.
- R6. HTTP and stdio `HandlerSession` share a name and differ in actions. The matrix runs both transports, so
  a stdio start never lists `open` / `close`.
- R7. External consumers: embedders importing the removed exports, access lists, and bench prompts. The
  migration note covers them. The version step stays minor (26.6.0), by the owner's decision.

## 11. Open items left to the builder (each settled in its task, with evidence in the commit)

- O1. **The package walk** is a conflict between the report and the owner's list.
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
- O4. **The tools/call path for an unknown name** (SDK `McpServer` dispatch, `server-runtime/src/protocol/`).
  The builder locates where compact can answer before "not found".
- O5. **The action order in each enum.** Keep today's order where a tool is kept. New groups follow the
  mapping table.
- O6. **Whether `HandlerProfile` `list`/`view`-only narrowings** (analysis has none) get the hint. They follow
  M6 mechanically.

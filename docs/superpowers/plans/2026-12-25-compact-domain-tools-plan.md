# Compact in 14 domain tools: implementation plan (26.6.0)


> Run split (owner 2026-12-27, "Ок"): a tool's `readOnlyHint` is per tool, so a group mixing reads and runs loses parallel calls and auto-approval for its reads. HandlerProfile goes: its `list`/`view` move to **HandlerRead** (a trace read as an object), its `run`/`schedule` to a new **HandlerRun**, which also takes HandlerTest's `unit_run` and `atc_run`. HandlerTest keeps only reads (`syntax`, `atc_findings`, `atc_status`, `unit_status`, `unit_result`, `cds_status`, `cds_result`). The count stays 14 (HandlerRun takes HandlerProfile's place). Under `ro` HandlerRun is served: a run changes no repository object. Where this document says HandlerProfile or puts a run in HandlerTest, read this note.

> Naming (owner 2026-12-26): the read group is `HandlerRead` (until now `HandlerGet` in this text) and the write group `HandlerWrite` (until now `HandlerWrite`). Wave 2 builds them under the new names; where this document says `HandlerGet` as a *group* or `HandlerWrite`, read `HandlerRead` / `HandlerWrite`. Today's compact tool `HandlerGet` is one of HandlerRead's sources.
Spec: `spec.md` (beside this file). The plan is a list of steps, not code. Each task names its files, the
interfaces it touches, the tests that prove it, how to verify it, and a commit point. Agents stage; the
controller commits. Every task ends green: suite, `check:sources` and the core guard.

## Global Constraints

- One branch and one PR, in the `bf-compact` worktree. Commits are small and focused. Never use `git stash` or
  `--no-verify`.
- Static types throughout: no `any`, no `as` to silence the compiler, no regex in production code, and no
  matching of SAP text.
- No timers, TTLs, hidden limits or retries in tools. A partial answer says so first.
- **Core does not move.** From T1 on, the core baseline guard runs with every task. A diff in core's
  `tools/list` stops the task.
- A group's library scripts, guides, use-case calls and fixtures move **in the same task** as the group. Any
  later task would leave the suite red. This departs from report step 9, which batches the moves at the end.
- No MOVED / REMOVED rows for old compact names (owner 2026-12-26: the model takes the names tools/list gives;
  the script library is new in 26.6.0 and moves in the same tasks). A config entry naming a removed compact name
  is caught by the existing unmatched-entry check at start.
- Verification, at the end of every task, in order:
  - `npm run build`
  - `npm run test:build`
  - `node tools/run-tests.mjs --concurrency 2 --file-timeout 600` (0 failures)
  - `npm run check:sources`, run alone.
- Live checks:
  - Read-only, on the on-premise system: `MCP_TEST_CONFIG=tests/test-config.onprem.yaml`, the configured
    user, and the tunnel left untouched.
  - The start banner prints the password: filter it out of stderr. Stop on a wrong password, and log off at
    the end.
  - Any object is created only in `$TMP`, and only what the test created is deleted.
- No SAP system, user or consumer names in committed text. Each `CHANGELOG.md` line is dated 2026-12-25.
- Commit message files go in the agent's own scratch subdirectory. Each ends with the session's attribution
  trailers.

## Tasks

### T0: Goal, spec and plan in the tree
- Files:
  - `docs/superpowers/specs/2026-12-25-compact-14-groups-design.md` (from `spec.md`);
  - `docs/superpowers/plans/2026-12-25-compact-14-groups-plan.md`.
- Proof: none; documents only.
- Commit: `docs(superpowers): compact in 14 groups, design and plan`. Both files are deleted in T26.

### T1: Core baseline guard (scope rule D10)
- Files:
  - new fixture directory `tests/fixtures/tools/core-tools-list/`: one JSON per core profile × set (ro, rw) ×
    kind (onprem, cloud) × transport (stdio, http), holding the exact `tools/list` (name, description,
    inputSchema, annotations);
  - new test `src/__tests__/unit/toolSet/coreToolsListFrozen.test.ts`.
- The starts use deferred logon and no SAP, the same harness as `compactSurface.test.ts` and
  `variantSurface.test.ts`.
- Also record the compact baseline sizes per profile × set × kind in
  `tests/fixtures/tools/compact-sizes-before.json`. It is only a reference for T24.
- Proof:
  - the test passes on HEAD;
  - one byte changed in any core description turns it red (break it on purpose, then revert).
- Commit: `test(core): core tools/list frozen per profile × set × kind × transport`.

### T2: Grant grammar with two axes (D7, M3)
- Files:
  - `src/lib/access/deniedActions.ts`: `DeniedEntry` gets an optional second value and a prefix flag on the
    last segment;
  - `src/lib/access/accessLists.ts`;
  - `src/lib/access/narrowing.ts`: `Narrowing` gains `parts` / second-axis values; `servesPair` becomes
    generic.
  - The parser is plain code.
- Interfaces:
  - `parseDeniedEntry(text, name, setKind)`;
  - `AllowedEntry` with `second?: string`.
- Tests: `src/__tests__/unit/access/deniedActions.test.ts` and `accessLists.test.ts` gain these cases:
  - `Tool.a.TYPE`, `Tool.TYPE.part` and `Tool.a.*`;
  - `HandlerActivate.CLAS/OC`, which stays a one-value entry;
  - a one-value grant covering every second value;
  - every core entry of today parsing exactly as before.
- Commit: `feat(access): grants and denials take a second value`.

### T3: MOVED / REMOVED scoped to the family, and many-way moves (D11, M4)
- Files:
  - `src/lib/access/deniedActions.ts`: `MOVED` becomes rows of `{ old, now: readonly string[], family:
    'compact' | 'all', kind: 'moved' | 'removed' }`; tool → tool moves keep their values;
  - the callers that pass the set kind (`ProviderView.setKind`).
  - The existing rows keep their words.
- Tests:
  - `deniedActions.test.ts`: a compact-scoped row refuses under compact and is a valid core tool under core;
    one name refuses with several replacements;
  - the existing `HandlerDumpList` → `HandlerFeed.list` rows are unchanged.
  - No row for a new name yet.
- Commit: `feat(access): moved names, scoped to the family, may go to several actions`.

### T4: Unknown names answer their replacement (M5) — CANCELLED by the owner 2026-12-26
- Files:
  - `src/lib/scriptRuns/front.ts` (`notOfferedWords` takes the MOVED lookup under compact);
  - the tools/call path (open item O4: locate the dispatch in `server-runtime/src/protocol/` or
    `src/lib/handlers/base/BaseHandlerGroup.ts`).
  - One lookup function exported from `deniedActions.ts`.
- Tests:
  - a unit test of the lookup;
  - `server-runtime` tests: `tools/call` with a MOVED name under compact answers the replacement and runs
    nothing; under core the same name runs normally;
  - `mcp.call` from a script gets the same words.
  - Seed the tests with a test-only row, since no real rows exist yet.
- Commit: `feat(compact): an unknown name names where it went`.

### T5: readOnlyHint per registration (D8, M6)
- Files:
  - new `src/lib/compact/actionFacts.ts`: per group, each action's `read` and `ordered` flags, taken from
    today's tool of origin;
  - the narrowed `definition()` in `src/lib/access/narrowing.ts` sets `readOnlyHint: true` only when every
    open action is a read and none is ordered.
  - `src/lib/config/readOnlyHint.ts` is not edited.
- Tests:
  - a unit test over `actionFacts`;
  - the T1 guard stays green.
- Commit: `feat(compact): hint decided by the actions a registration serves`.

### T6: Facts keyed by tool name become `Tool.action` predicates (M7)
- Files:
  - `src/lib/access/compactReadOnlyTools.ts`, `compactModifyTools.ts`;
  - `src/lib/scriptRuns/tools.ts`, `eligibility.ts`, `exclusions.ts`;
  - `src/lib/capabilities/capabilityMap.ts`, `capabilityCheck.ts`;
  - `src/lib/backgroundRuns/tools.ts`;
  - `src/lib/handlers/groups/DebugBatchHandlersGroup.ts`.
  - The predicates take `(tool, action)`. Core's keys stay.
- Tests: the existing tests for these tables, plus a case per predicate for an action-level answer.
- Commit: `refactor(compact): per-action facts instead of per-tool names`.

### T7: Action halves in one group (M8)
- Files:
  - `src/lib/compact/group.ts` (`CompactHandlersGroup`);
  - `compact-readonly-entries/src/group.ts`, `compact-modify/src/group.ts`.
- What it does: a group's entry is assembled from the halves each package contributes. Its action enum is
  the union of the halves; its definition is narrowed once.
- Tests: `src/__tests__/unit/toolSet/compactGroupContext.test.ts`, extended with one group assembled from
  two halves and a half missing (a read-only embedding).
- Commit: `feat(compact): one group assembled from the halves of two packages`.

### T8: Compact owns its field and description texts (M1, D13)
- Files:
  - new `src/lib/compact/fieldTexts.ts`;
  - `src/lib/compact/compactSchemas.ts`, `compactDescriptions.ts`, `repositoryReads.ts`, `memberTexts.ts`:
    they read the compact table and stop calling `.describe()` on core's objects.
  - The description rules in `src/__tests__/unit/descriptions/descriptionRules.ts`, for compact only:
    - no word equal to a value of the tool's `object_type` enum;
    - no "every X but Y";
    - the batch rule only in `HandlerBatch`;
    - the FORM_MARKERS what-comes-back words allowed, at most one sentence.
- Tests:
  - `compactPairFacts.test.ts` and `purpose.test.ts`;
  - the T1 guard;
  - a new case proving a compact text edit leaves core's bytes unchanged.
- Measure: compact sizes against T1's reference.
- Commit: `feat(compact): own field texts; descriptions list no types`.

### T9: Declared compact profiles (D4, M2)
- Files:
  - new `guides/src/compactProfiles.ts`, typed as `Record<ProfileName, readonly CompactGrant[]>`. At this step
    it holds today's served actions, written against today's tool names, which keep the behaviour;
  - `guides/src/makeProfiles.ts`: `family: 'compact'` reads the table, and `checkWhole` / `checkCalls`
    become a check that every use case's `compact` call is served;
  - `guides/src/profileGrants.ts`;
  - `guides/src/profilePieces.ts`, regenerated by `npm run pieces:generate`.
- Tests:
  - the existing guides tests;
  - a new one asserting that `PROFILE_PIECES.core` is byte-identical to the fixture taken before this task;
  - compact profiles serve exactly what they served before (the T1 compact reference).
- Commit: `feat(guides): compact profiles declared, use cases check them`.

### T10: Matrix check, report mode (D12, M9)
- Files: new `src/__tests__/unit/toolSet/compactGroupsMatrix.test.ts`, generated over profile (5) × set (2) ×
  kind (2) × transport (2), 40 starts with deferred logon.
- Assertions (R§5.4, items 1–8):
  1. every tool is in the 14 names;
  2. a group is served if and only if one of its actions is open;
  3. under `ro`, no write in any enum; the run halves are allowed (spec R4);
  4. the hint follows M6;
  5. no enum value appears as a word in the description;
  6. every use case's call is served;
  7. the size is under the ceiling;
  7a. no field of a closed part is served (D4), once T16 lands;
  8. the core guard.
- In report mode, items 1, 2 and 7 write findings without failing. All other items enforce from now on.
- Commit: `test(compact): matrix check over profile × set × kind × transport (report)`.

### Tasks T11–T22: one group each

Shared steps for each of these tasks:
- Build the group's definition and handler, delegating to today's handlers.
- Remove the old tools from the entry builders.
- No MOVED / REMOVED rows for the group's old names (owner 2026-12-26).
- Update the declared profiles in `guides/src/compactProfiles.ts`, the use cases' compact calls
  (`guides/src/useCases/*.ts`), `guides/src/clusters/compact.ts`, `guides/src/compactGroups.ts`,
  `guides/src/compactExamples.ts`, and the data files `tools/low-to-compact.json`, `tools/tool-search.json`
  and `tools/batch-handlers.json`.
- Update the affected fixtures (`tests/fixtures/tools/variant-surface.json`, `tests/fixtures/sets/*.json`,
  `tests/fixtures/guides/guides-on.json`, `tests/fixtures/tools/*.json`).
- Move the library scripts that call the group's old names: their `@calls` headers and their model-facing
  texts.

Proof for each:
- the group's unit tests;
- the existing handler tests, rewired;
- a config naming one of its old names stops the start (the generic "names nothing" check; T4 was cancelled);
- the matrix (T10) shows no finding for that group.
- the review checks every `ACTION_FACTS` change against spec §7 (the matrix takes its expected actions from that table; T10 review N1).

### T11: HandlerScript
- Files:
  - `src/lib/compact/scriptRuns/` (merge `handleHandlerScriptRuns.ts`, `handleHandlerScriptGet.ts`,
    `handleHandlerScriptStop.ts`; delete `handleHandlerScriptRun.ts`);
  - `src/lib/compact/backgroundRuns/`;
  - compact-only definitions for resources and FindScript beside `src/lib/resources/scriptTools.ts` and
    `src/lib/scriptRuns/scriptTools.ts` (core's definitions untouched);
  - `script-library/src/catalog.ts:48` (the run tool name).
- Header grammar: `script-library/src/header.ts` gets `@calls <tool> [<action> [<TYPE>]]`, with tests in
  `script-library/src/__tests__/header.test.ts` and `headersComplete.test.ts`.
- Scripts: every compact script calling `WriteResource` / `ReadResource` (19) or `HandlerScriptRun` (3:
  `write-specification.js`, `explain-development.js`, `examine-change.js`), and their "read it with …" texts.
- The answer of `run` is a list (D9). The answer's words name "background run".
- Live: `run` of one library script read-only on the on-premise system; the answer is a list of one.
- Commit: `feat(compact)!: HandlerScript joins scripts, runs, background runs and resources`.

## Order after T11a (owner 2026-12-26)
- T12a first (the contract), then the groups, in waves of parallel worktrees once the owner agrees: Session, Debug, GetData+Feed, AbapGit, Transport; then Get, Object, Profile, Test (ATC out of HandlerSystem before Search), Search; then Help (FindTool's index of all groups); HandlerScript's remaining part (resources, find, the library scripts' `@calls`) last, written afresh against the final groups (the T11b WIP patch is a map of call sites, not code to apply).
- Shared files (actionFacts.ts, fieldTexts.ts, compactProfiles.ts, batch-handlers.json, tool-search.json): each group adds its own rows only; fixtures re-recorded once per wave after the merge.
- Profile alignment (T9b items) after all groups, in T24.

### T12: HandlerHelp
- Files: compact-only definitions calling the handlers of `src/lib/resources/guideTools.ts` and
  `src/lib/access/profileSwitch.ts` (`USE_PROFILE`); `use_profile` is ordered and is absent in full.
- Tests: `tinyModelTools.test.ts`, the guide tool tests, and the `list_changed` after `use_profile`.
- Commit: `feat(compact)!: HandlerHelp joins FindTool, the guides and UseProfile`.

### T12a: Shared contract (spec §12)
- Implements spec §12 (the compact tool contract): `CompactGroupContract` typed in `src/lib/compact/contract.ts`, the shared field definitions imported by every group, one test over every group and matrix start.
- Files: new `src/lib/compact/objectContract.ts` (typed per CompactObjectType: object_name meaning, parent, include, ADT code; the listed exceptions); `src/lib/compact/fieldTexts.ts` `common` (background lead + tails, detail, state_handle, required-field words, limits); `src/lib/compact/actionFacts.ts` (Search `package_tree`; HandlerBatch read+ordered); `src/lib/access/narrowing.ts` (actions axis for three-token `@calls`, T11a M1, + catalogPerServer case); HandlerBatch's own text (the batch rule once); the matrix's expected Get types/parts (T10 N2).
- Checks recorded in the commit, each read-only against the stand-in: package_tree vs Get `contents` answers on the corpus/development inputs (C1); `structures` vs Get `fields` (A4); `enhancement` history on ENHANCEMENT_IMPLEMENTATION (C4); a function-group include read as INCLUDE + parent_name (SC4). A difference stops the task and goes to the owner.
- No group changes shape here: the table is imported by T13–T22.
- Tests: a unit test over the table (every CompactObjectType has one row; no exception outside the list); the T1 guard; the matrix.
- Commit: `feat(compact): one shared object and field contract for the 14 groups`.

### T13: HandlerSession
- Files:
  - `src/lib/compact/session/` merged with `src/lib/compact/longSession/`;
  - the actions by transport: stdio serves `leftover_*`, HTTP serves `open` / `close` and `leftover_*` where
    served today.
- Tests: `httpToolDocs.test.ts`, and the leftover-session tests.
- Commit: `feat(compact)!: HandlerSession holds the leftover sessions`.

### T14: HandlerDebug
- Files:
  - `src/lib/compact/debug/*`: one definition, `operation` renamed to `action`, and batch values
    `batch_begin` / `batch_end` / `batch_answers`;
  - the words in `shared.ts` that name "HandlerDebugSession operation end";
  - `src/lib/handlers/groups/DebugBatchHandlersGroup.ts` facts (via T6);
  - `stateCreatingCalls`.
- Tests:
  - the debugger unit tests (`amdp-debugger` fixtures);
  - excluded-from-scripts stays true for `batch_*` only.
- Docs touched in this task: `docs/user-guide/DEBUGGER.md` (compact parts).
- Commit: `feat(compact)!: HandlerDebug, action in place of operation`.

### T15: HandlerAbapGit
- Files:
  - `src/lib/compact/abapGit/` (merge `handleHandlerAbapGitGet.ts` into `handleHandlerAbapGit.ts`;
    `definitions.ts`);
  - `branch_info` is flagged a read; the cloud and onprem actions follow the variant tables.
- Tests:
  - the abapGit unit tests;
  - the matrix: `ro` serves the reads only, with the hint true.
- Commit: `feat(compact)!: HandlerAbapGit holds reads and writes`.

### T16: HandlerGet
- Carried from T12a review M5: fold `NEW_GET_TYPES` into `CompactObjectType` and delete `ContractObjectType`.
- Carried from T10 review N2: a typed expected-types/parts list for HandlerGet in the matrix (today's family minus the §8 removals plus TRANSACTION, TRANSFORMATION and ACCESS_CONTROL; history parts on the version kinds; from T12a's table).
- Files:
  - `compact-readonly-entries/src/handlers/handleHandlerGet.ts`, `compactReadRoutes.ts`,
    `compactPartRoutes.ts`, `compactGetRefusals.ts`;
  - `handleHandlerGetPartial.ts` and `handleHandlerVersionHistory.ts`, folded in as parts;
  - `src/lib/compact/readParts.ts`, `sourceParts.ts`, `compactObjectTypes.ts`, `compactMatrix.ts`.
- What changes:
  - Add the parts `outline`, `elements`, `versions`, `version_source` and `version_diff`, and the type
    `TRANSACTION`.
  - Drop `UNIT_TEST`, `CDS_UNIT_TEST`, the `LOCAL_*` types, `node_structure` and PACKAGE `contents` (with
    `max_results`; owner 2026-12-26). The activation parts move to T21; `virtual_folders` leaves in T17.
  - The part axis is wired into the grants; a field only closed parts use drops from the narrowed definition
    (D4, owner 2026-12-26), and HandlerGetPartial's `read`/`list` enums narrow with its parts.
  - One name field: `object_type` + `object_name` replace the per-type name fields (owner 2026-12-25); a nested object's holder is `parent_name` (T12a table, SC2–SC4). Every library script and use case calling HandlerGet with a per-type name moves in this task.
- Scripts:
  - `corpus.js`, `classes.js` (GetPartial);
  - `development.js`, `impact.js`, `corpus.js` (VersionHistory);
  - `classes.js`, `corpus.js`, `impact.js`: `LOCAL_*` → CLASS + `include`.
- Tests:
  - `compactGetNamesAndParts.test.ts`, `compactGetBackground.test.ts`;
  - the source-parts fixtures;
  - `script-library/src/__tests__/analysisClasses.test.ts`, `corpusLines.test.ts`, and the others the moved
    scripts have.
- Live: outline, versions and a `LOCAL_*` replacement read via `include`, all read-only.
- Commit: `feat(compact)!: HandlerGet takes outlines, elements and versions; duplicate reads go`.

### T17: HandlerSearch
- Carried from T8 review: the where-used scope text says "an ADT type code of the where-used scope (either case)" and keeps `view` / `dbview` only as rules; no list of names. `FIELD_TEXTS` is rekeyed to the group in each group task (T11–T22).
- Files:
  - `handleHandlerSystem.ts` and `handleHandlerRepository.ts` merged into a Search handler in
    `compact-readonly-entries`;
  - `src/lib/compact/repositoryReads.ts`;
  - `browse` from `virtual_folders`.
- `package_tree` and `browse` (from Get `virtual_folders`) arrive; no MOVED row. Apply SC2/SC3/SC7/SC9 renames (where-used `parent_type`, search_object `query`, `max_results`, `objects[]`).
- Scripts: `read-enhancements.js`, `corpus.js`, `impact.js`, `read-class-enhancement.js`, `development.js`
  (`HandlerSystem`); `corpus.js`/`development.js` move from Get PACKAGE `contents` to `package_tree`'s flat mode.
- `package_tree` flat mode (owner 2026-12-26): answers `contents`'s list (`package`, `tech_name`, `uri`,
  `not_loaded`); a test over the corpus answers proves it equal to today's `contents`; Get PACKAGE `contents`
  leaves in T16, so until T17 the two scripts keep a route (move them in T16 to HandlerSystem package_tree flat
  mode if T17 has not landed: T16 and T17 run in the same wave).
- Tests:
  - the search unit tests;
  - `src/handlers/search/readonly/handleGetObjectsList.ts` tests;
  - `impactWhereUsed.test.ts`.
- Commit: `feat(compact)!: HandlerSearch joins system and repository searches`.

### T18: HandlerGetData and HandlerFeed
- What changes: texts only (T8 rules); the names are kept.
- Tests: the existing ones, and `dataTools.test.ts`.
- Commit: `refactor(compact): HandlerGetData and HandlerFeed texts`.

### T19: HandlerTest
- Files:
  - `handleHandlerCheckRun.ts`, `handleHandlerUnitTestStatus.ts`, `handleHandlerUnitTestResult.ts`,
    `handleHandlerCdsUnitTest*.ts` (read half);
  - `compact-modify/src/handlers/handleHandlerUnitTestRun.ts` (run half);
  - the ATC actions and their FIELD_TEXTS out of `handleHandlerSystem.ts` (before T17); `atc_objects[]` on compact types and `parent_name`/`include` (SC1, SC3, SC4).
  - Under `ro`, `unit_run` is served as today.
- Tests:
  - `compactUnitTestRunTarget.test.ts`;
  - the ATC tests;
  - `src/__tests__/unit/toolSet/readOnlyPlacement.test.ts`.
- Commit: `feat(compact)!: HandlerTest holds checks, ATC and unit tests`.

### T20: HandlerProfile
- Files: `handleHandlerProfileList.ts` and `handleHandlerProfileView.ts` (read half);
  `handleHandlerProfileRun.ts` and `handleHandlerProfileSchedule.ts` (run half).
- Scripts: the 9 workaround scripts that call `HandlerProfileRun`.
- Tests:
  - `compact-modify/src/__tests__/profileTools.test.ts`;
  - `compactProfileViewWindow.test.ts`.
- Commit: `feat(compact)!: HandlerProfile holds list, view, run and schedule`.

### T21: HandlerWrite
- Files:
  - the read half (`handleHandlerDeletionCheck.ts`, `handleHandlerValidate.ts`,
    `handleHandlerServiceBindingListTypes.ts`, and the activation reads from `compactReadRoutes.ts`);
  - the write half (`compact-modify/src/handlers/handleHandlerCreate.ts`, `handleHandlerUpdate.ts`,
    `handleHandlerUpdatePartial.ts`, `handleHandlerDelete.ts`, `handleHandlerLock.ts`,
    `handleHandlerActivate.ts`, `compactWriteRoutes.ts`);
  - delete `handleHandlerServiceBindingValidate.ts`;
  - `src/lib/compact/activationCall.ts`, `lockAnswers.ts`.
- What changes:
  - `object_name` replaces the per-type names. The mapping to each handler's own field lives in one typed
    table.
  - Under `ro` its reads are served, its writes closed (SC14).
- Scripts: the 9 workaround scripts (`HandlerCreate`, `Update`, `Delete`, `Lock`, `Activate`).
- Tests:
  - `compact-modify/src/__tests__/*` (create, update, delete, lock and activation single-call tests);
  - `compact-readonly-entries/src/__tests__/deletionCheck.test.ts`.
- Live: one workaround script that creates its temporary class in `$TMP`, profiles it and deletes it. This is
  the only write, and it touches only the object the test created. If the controller requires a strictly
  read-only run, skip this check and say so.
- Commit: `feat(compact)!: HandlerWrite holds every object write on object_name`.

### T22: HandlerTransport
- What changes: the actions are unchanged; writes only; not served under `ro`; texts under T8.
- Tests: `compact-modify/src/__tests__/transportTool.test.ts`, `transportSurface.test.ts`.
- Commit: `refactor(compact): HandlerTransport texts`.

### T23: Exports and embedders
- Files:
  - `src/lib/compact/index.ts`;
  - `compact-readonly-entries/src/index.ts`, `compact-modify/src/index.ts`;
  - `tools/check-exports.js`.
- What changes: remove what spec section 8 lists. The entry builders stay.
- Tests: the export check and `src/__typechecks__`.
- Commit: `feat(compact)!: removed per-tool exports`.

### T24: Matrix check enforced, sizes recorded
- Carried from T12a review M1: `facts` and `batch` in the contract derived from one source (`ACTION_FACTS` a const record, batch-handlers.json), not stated twice.
- Profile alignment (owner 2026-12-26, after the regroup): CDS unit tests in development of both families and the three CDS reads in core full; trace scheduling in support of both; open in compact BEHAVIOR_IMPLEMENTATION draft, INCLUDE/INTERFACE outline+part, TYPE_GROUP activation, stepJumpToLine; grain rows (envelopes↔batch, lock/unlock, checkListener) are not differences.
- Carried from T10 review: N3 presence check on `full ro` (read facts plus SERVED_UNDER_RO); N4 a split tool with no action enum gives a finding under its own name; N5 `profileGrants` builds its held-beside part from `heldBeside(family)`.
- Carried from T10 review (M9): remove compact's per-profile checks in `guides/src/makeProfiles.ts` that the matrix now replaces.
- Files: `compactGroupsMatrix.test.ts` (all items enforce); a ceiling fixture of the measured sizes per
  profile × set × kind × transport.
- Measure:
  - before/after `tools/list` bytes per profile, against T1's reference and R§4 C;
  - the measurement is the only command running at the time.
- Commit: `test(compact): the 14-group matrix enforced, size ceilings recorded`.

### T25: Docs
- Files:
  - `CHANGELOG.md` `[Unreleased]`: one dated line with the breaking marker;
  - `docs/MIGRATION-26.6.md`: a new section "Compact in 14 tools", with the old → new table of spec section 7
    for every removed name and changed field (debugger `operation` → `action`, the `batch_*` values,
    `object_name`, the script `run` list, the version-history kinds, `part: edits` / `outline` /
    `elements`), the §12 renames, and what embedders lose;
  - the generated `compact/docs/AVAILABLE_TOOLS.md` (`compact/tools/generate-docs.js`);
  - the READMEs: `compact/README.md`, `compact-http/README.md`, `compact-readonly-entries/README.md`,
    `compact-modify/README.md`;
  - the compact parts of: `docs/user-guide/COMPACT_REPOSITORY_READS.md`, `SCRIPT_RUNS.md`, `BATCH_MODE.md`,
    `GUIDES_AND_LIBRARY.md`, `ACCESS_RESTRICTIONS.md`, `TOOL_SEARCH.md`, `SOURCE_PARTS.md`,
    `OWN_PROFILES_PROMPTS_GUIDES.md`, `docs/configuration/YAML_CONFIG.md`, `README.md`;
  - `script-library/scripts/*/USE.md`.
  - The core docs are left as they are.
- Proof: a grep over compact docs, guides and compact library scripts for every removed name finds hits in
  `MIGRATION-26.6.md` and `CHANGELOG.md` only.
- Commit: `docs(compact): 14 groups, migration note`.

### T26: Final verification and cleanup
- Steps:
  - The full suite at `--concurrency 2`; `check:sources` alone; the T1 guard.
  - Live, read-only, on the on-premise system with the configured user: one call per group under the
    `development` and `analysis` profiles, `ro` and `rw`. An old name in an access list stops the start (names
    nothing); an old name on `tools/call` gets the SDK's answer.
  - Delete the two `docs/superpowers` files from T0, after writing what they still owe into the PR
    description.
- Commit: `docs(superpowers): compact 14 groups done`.

Task count: 27 (T0–T26).

## Review Focus (inputs most likely to bite)

- **Core bytes.** Any edit to `purpose.ts`, `readDefinitions.ts`, `resources/group.ts`, `guideTools.ts`,
  `readOnlyHint.ts` or `makeProfiles.ts` that reaches core. T1's guard must be the oracle, and it must be
  shown red once.
- **Grant grammar edges:**
  - `HandlerActivate.CLAS/OC`;
  - a `*` prefix on the middle segment, which is refused;
  - `HandlerGet.CLASS` covering every part;
  - an action-level deny that leaves a type with no action, so the type leaves the enum;
  - a profile whose grants leave a group with no action, so the group is not served.
- **Hints under `ro`.** `HandlerTest` and `HandlerProfile` keep their run halves in `ro`. `HandlerAbapGit`
  under `ro` gets the hint. `HandlerHelp` gets it only without `use_profile`.
- **`object_name` mapping.** Each per-type field of today's Create, Update and Delete must map one to one.
  FUNCTION_MODULE needs `function_group_name` beside it, and the include and enhancement types have their own
  second names.
- **Script answers.** `run` with one run must answer a list. The three scripts that read the single shape
  must change in T11.
- **Header grammar.** `@calls HandlerWrite create CLASS` vs `@calls HandlerGet CLASS`: the per-server
  catalog (`catalogPerServer.test.ts`) must refuse a script whose call the profile does not serve.
- **O1 (package walk).** Read PACKAGE `contents` takes `package_names` as a list and `detail: 'full'` in
  `corpus.js` / `development.js`. `package_tree` must take the same before Read's part goes.
- **Description check.** "No enum value as a word" must not refuse legitimate words that equal a type
  (`PACKAGE`, `TRANSPORT`). Decide per group which words are exempt, written as a typed list in the test, not
  as a pattern.
- **HTTP vs stdio `HandlerSession`.** One name with different action sets. The matrix must run both
  transports.

### T20b: HandlerRun (owner 2026-12-27)
- HandlerProfile's `list`/`view` → HandlerRead (type or part for traces, by §12 and the T16 shape); `run`/`schedule` → HandlerRun; HandlerTest's `unit_run`/`atc_run` → HandlerRun. HandlerProfile is removed; old names stop the start (generic check).
- HandlerRead and HandlerTest are read-only tools (`readOnlyHint` true); HandlerRun is not; ACTION_FACTS, batch table, profiles (core/compact parity §12.8), guides, use cases, library scripts' `@calls`, fixtures follow.
- Tests: the moved actions' tests rewired; a test that HandlerRead, HandlerTest list as read-only and HandlerRun does not; ro serves HandlerRun.
- Live: one profiled run of a harmless program, then the trace listed and read through HandlerRead.
- Commit: `feat(compact)!: HandlerRun holds every run; traces read through HandlerRead`.

### T11c: HandlerScript and HandlerResource (owner 2026-12-27, "Най 15")
- Last, after every other group works; written afresh against the final groups (the T11b WIP patch is a map of
  call sites only).
- HandlerResource: `read`, `write`, `list`, `discard` from ReadResource, WriteResource, ListResources,
  DiscardResource; WriteScript removed (a script is `write` with kind script). readOnlyHint from the served
  actions (§12.5): `read`/`list` are reads, `write`/`discard` are not.
- HandlerScript: `run` (a list), `get`, `list`, `stop`, `find` (FindScript), `run_get`, `run_list`,
  `run_discard`.
- Guides only through HandlerHelp.read_guide: HandlerResource `read` serves no guide address.
- Library scripts: `@calls <tool> [<action> [<TYPE>]]` on the final 15 names; the "read it with …" texts follow.
- HandlerExporter lists the compact names under compact.
- Tests: the old six names stop the start through the generic check; profileParity; the matrix; tiny's
  narrowed set.
- Live: run one library script read-only (a list of one), then HandlerResource list and read of what it wrote;
  HandlerScript find by name.
- Commits: `feat(compact)!: HandlerResource holds every MCP resource` and
  `feat(compact)!: HandlerScript joins scripts, runs and background runs`.

# Support reads over ADT — plan

The goal is `2026-11-28-support-reads-goal.md` and the spec is `2026-11-28-support-reads-spec.md`.
This plan breaks the spec into steps. Every behaviour is in the spec, not here; a step names
its spec section.

## How every step runs

- **TDD.** First the failing test the spec names, then the change that makes it pass, then
  the repository's own gates: build, `lint:check`, `test:check` and the unit tests. Every
  step ends green; no test is committed red.
- **Generated and pinned files with the change.** Every file a test compares against the
  tool set is regenerated in the same commit as the change it pins, so no check goes red
  between steps. The list was taken from a search of `src/__tests__` for every test that
  reads a generated file or asserts a count. Each file, with the tests that pin it:
  - `docs/user-guide/AVAILABLE_TOOLS.md`, `AVAILABLE_TOOLS_READONLY.md` and
    `AVAILABLE_TOOLS_HIGH.md`, written by `tools/generate-tools-docs.js`:
    `readOnlyToolsPage`, `httpToolDocs` and `toolDocsGenerator`;
  - `compact/docs/AVAILABLE_TOOLS.md`: `httpToolDocs`;
  - `tools/tool-search.json`: `toolSearchTable`, `variantSearchMeta`, `semanticItems` and
    `listedSchemas`;
  - under `tests/fixtures/tools/`:
    - `listed-schemas.json`: `fixtureBytes`, `listedSchemas`, `rebuiltDescriptions`,
      `hardModeBinaries` and `coverageKeys`;
    - `variant-surface.json`: `fixtureBytes` and `variantSurface`;
    - `http-surface.json` and `stdio-sse-surface.json`: `fixtureBytes`,
      `transportSurface` and `dataTools`;
    - `listed-prompts.json` and `prompt-texts.json`: `fixtureBytes`, `promptListing` and
      `toolDocsGenerator`;
    - `surface.json`: `compactSurface` and `toolSurface`;
    - `rebuilt-descriptions.json`: `rebuiltDescriptions`;
    - `changed-handler-requests.json`: `changedHandlerRequests` and `draft.pins`. A new
      `HandlerGet` type adds its cases (one per value of the dispatching argument per
      variant), each recorded from the parity stand-in and reviewed in the diff;
    - `coverage-ledger.json` and the served-tool count in `coverageLedger.test.ts` (329
      today): see **Coverage** below;
  - `tools/long-handlers.json`: `longHandlers`, `batchHandlers` and `toolSurface`, in
    step 12;
  - `tools/batch-handlers.json` with `docs/user-guide/BATCH_MODE.md` (`batchModePage`,
    `batchHandlers` and the `batch/` tests): unchanged, because the support reads are not
    admitted to batch mode (spec §4.1 "Batch"). Step 18 checks that they stay equal.

  Searched and not touched by this work, because none of them lists these tools or entries:
  `shipped-readings.json` (a fixed list of tools), `terse-goldens.json`,
  `stateful-sites.json`, `connection-ends.json`, `separate-runs.json`,
  `node-test-placed.json`, `low-to-compact.json`, `PROMPTS.md`, `CLIENT_CONFIGURATION.md`
  and `MIGRATION-24.0.md`. If a step's own run shows otherwise, the file is regenerated in
  that step.

  A step that adds or changes a tool, a compact type or an action regenerates every file in
  this list that the tool or entry appears in.
- **Lists an entry must join.** A search of `src/` and `src/__tests__` for the lists that
  name every long tool, every `HandlerSystem` action or every `HandlerGet` type found the
  ones below. Each is changed in the same step as the entry it lists. Lists that are only
  samples (some tools or actions, for one test's cases) are not listed here.
  - **A full tool that declares `detail`** (steps 8–11): `JSON_ANSWERING` in
    `detailSurface.test.ts`, which compares its exact set with the tools that declare
    `detail`.
  - **A long tool** (step 12):
    - `LONG_TOOLS` (`src/lib/longTools.ts`);
    - `tools/long-handlers.json`;
    - `LONG_BY_REQUESTS` in `sources/batchHandlers.test.ts` (exact set equality);
    - `LONG_TOOL_ARGS` in `longTools/harness.ts` (the arguments of the parameterised
      long-tool tests).
  - **A `HandlerGet` type** (step 13):
    - `CompactObjectType` and `COMPACT_OBJECT_TYPES` (`compactObjectTypes.ts`);
    - `compactMatrix.ts`;
    - `compactDescriptions.ts` (a `Record` over the types);
    - `COMPACT_READ_ROUTES` and `READ_ONPREM` (`adtProjections.ts`);
    - the name properties and the per-type takes map (`compactSchemas.ts`);
    - the route table of `compactReadRoutes.ts` and `SOURCE_REFUSALS` in
      `compactGetRefusals.ts`, with the metadata part's table in `compactPartRoutes.ts`.
      Their keys are kept equal by `compactGetRefusals.test.ts`.

    `projectionWalk.test.ts` walks every projected value and needs no entry, but its run
    must reach each new type's route.
  - **A `HandlerSystem` action** (step 14):
    - `SYSTEM_ACTIONS`, `SYSTEM_ACTION_TOOLS`, `ACTION_WORDS`, `SYSTEM_PAIRS` and
      `COMPACT_SYSTEM_TAKES` (`compactSchemas.ts`);
    - `ARGS` in `handlerSystem/longTool.test.ts` (a `Record` over the actions);
    - `MISSING` in `handlerSystem/argumentsBeforeConnection.test.ts` (each action's required
      arguments: here the missing `query` / `topic`).

    `listedSchema.test.ts` derives its cases from `SYSTEM_ACTIONS`.
  - **A batch-recordable entry:** none in this work. `tools/batch-handlers.json` and
    `BATCH_ENTRY_CASES` (`helpers/batchEntryCases.ts`) are left as they are (spec §4.1
    "Batch").
- **Coverage.** Each step that makes a coverage key served (`coverageKeys.ts`: for example
  `GetApplicationJobCatalog#source`, `HandlerGet#APPLICATION_JOB_CATALOG#metadata` or
  `HandlerSystem#keyword_documentation`) does all of this in the same commit:
  - adds the key's row to `coverage-ledger.json`: its unit file, whose `pinCases` pin it,
    and its live file per kind, `onprem` and `cloud`, whose `liveCall` calls it;
  - writes that live file in the step, since the ledger scans live files and does not run
    them;
  - moves the served-tool count in `coverageLedger.test.ts`: +1 for each new full tool,
    while the compact entries add keys but no tool.

  `coverage-debt.json` does not grow: it is the owner's ratchet and only shrinks. The live
  files written in steps 8–14 run in step 19.
- **Small commits.** One logical change per commit, in English, each message ending with the
  attribution lines.
- **Worktrees.** Work happens in a worktree under the repository's `.worktrees/`. A main
  checkout's branch is never switched.
- **Registry only.** Every dependency comes from the registry.
  - After every install, the lockfile is checked: no `"link": true` but a repository's own
    workspace siblings, and every third-party entry resolved from the registry.
  - A lockfile is only regenerated by npm.
- **No versions.** The plan changes no package's own version. A dependency range moves only
  to a version that is published.
- **Live runs.**
  - Read-only runs on cloud (trial) are allowed; they stop at any `401`.
  - An on-premise run starts only on the owner's go, and the controller says when a stage is
    ready for one.
  - Every live log is saved whole.
- **CI and review.**
  - CI's own step list runs locally before every push, and the PR's CI is checked after it.
  - Each stage ends with an external review on its PR, and every finding is fixed there.
- **Docs audit before each release.** Every guide, usage example and description the
  stage's change touches is found by search and updated, not only the files a step names.

## Stage 1 — `@mcp-abap-adt/interfaces-adt` (spec §1)

This stage is its own PR in `mcp-abap-adt-interfaces`. Its release happens once, together
with the other open tasks that need interfaces-adt, at the controller's call.

1. **`accept` on the application-log options.** In `src/runtime/IApplicationLog.ts`, add
   `accept?: string` to `IGetApplicationLogObjectOptions` and to
   `IGetApplicationLogSourceOptions`. The typecheck comes first: an option object carrying
   `accept` compiles for both.
2. **`src/runtime/IApplicationJob.ts`:** `IGetApplicationJobOptions`,
   `IApplicationJobCatalog` and `IApplicationJobTemplate`. The typechecks prove that each is
   implementable and that its `analyse` overloads narrow.
3. **`src/runtime/IAbapKeywordDocumentation.ts`:** the three `…Params` types,
   `IKeywordDocumentationOptions` and `IAbapKeywordDocumentation`, with the same
   typechecks.
4. **Exports.** Every new type is exported from `src/index.ts`, and a typecheck imports each
   one from the package entry.
5. **Table rows.** Add the three rows to `ADT_TYPES_ONPREM` and `ADT_TYPES_CLOUD` with their
   evidence cases (§1.2). The existing table typechecks pass.
6. **Docs.** `CHANGELOG.md` and `README.md` (§1.3), then the docs audit. Confirm that the
   package still holds types and constants only.
7. **PR.** Push and open the PR, with CI green, then the external review, then the merge.
8. **Release gate** (spec §4.9, for this package):
   - semver ranges only;
   - every range resolves on the registry;
   - the lockfile audit;
   - after the controller's release, a clean install from the registry into an empty
     directory.

## Stage 2 — `@mcp-abap-adt/adt-strategies` and `@mcp-abap-adt/adt-clients` (spec §2, §3)

This stage is its own PR in `mcp-abap-adt-clients`. It builds against the interfaces-adt of
Stage 1 only once that is published. The PR merges with the other open clients tasks, and
one adt-clients 49.0.0, with its adt-strategies, is cut after all of them at the controller's
call. Everything Stage 3 needs from these packages is settled in this stage.

1. **Take interfaces-adt.** Move the dependency range to the published interfaces-adt in
   both packages, regenerate the lockfile, and run the lockfile audit.
2. **Test configuration.** Add the keyword-documentation key, default `SELECT`, to the base
   template (`src/__tests__/helpers/test-config.yaml.template`) and its schema
   (`docs/development/TEST_CONFIG_SCHEMA.md`). The config tests come first: the key is read,
   with its default.
3. **Capture the corpus** (§3.4).
   - A hand-run, GET-only capture script under the job's temporary directory captures:
     - the object document and the source of one hit per type, per kind;
     - the hit-list, topic and "Not found" pages, per kind;
     - the `500` of a 21-character APLO name, for both reads;
     - the `500` of `version=1`.
   - The script writes each page's link sidecar by its own count of `a href`.
   - Cloud is run here; on premise, on the owner's go.
   - Sanitise as §3.4 requires (the user fields, the external host, `sap-client`), check
     every case for anything left, and check that every sidecar names its kind and release.
   - Commit the cases, then delete the script.
4. **`utilDiscoveryTemplates`** (§2.1). Tests first, on the three recorded discoveries and a
   malformed answer.
5. **`docuPage`.**
   - Tests first:
     - the element-by-element link comparison against the sidecars;
     - no `data:` in `text`;
     - the edge fixtures: empty, `#` and relative hrefs, a truncated page, a body with no
       `html`, a page with no `title`.
   - Then the tokenizer, in plain code with no regex.
6. **`jsonDocument`.** Tests first: one source per type per kind, plus a body that does not
   parse.
7. **`bluesMetadata`.** Tests first: one document per type per kind, a document with
   another root, and a document without `changedAt` and `packageRef`.
8. **Export** the readings and their types from adt-strategies.
9. **The failure path on an HTML `500`** (spec §4.4). A unit test on the two captured pages
   (the 21-character APLO name and `version=1`), run through `analyseException`, pins three
   things:
   - the verdict's status `500`;
   - its message;
   - its `response` carrying the body unchanged.

   This is the behaviour Stage 3 relies on. It was read in the code and needs no new
   reading; a change it turns out to need is made here, in this PR, before the release.
10. **The address records** `APPLICATION_LOG`, `APPLICATION_JOB_CATALOG`,
    `APPLICATION_JOB_TEMPLATE` and `KEYWORD_DOCUMENTATION`.
    - The `objects.test.ts` cases come first.
    - Adding the records makes `noHardcodedObjectAddresses.test.ts` refuse
      `applicationLog/read.ts`. So this step and step 11 land in one commit, which ends
      green.
11. **The application-log members**, with the tests written first. For `getObject` and
    `getSource`, the tests in `ApplicationLog.test.ts` assert:
    - the URL with `seg()` for every name case of §3.3;
    - the exact query parameter set, present and absent;
    - the relation header kept;
    - the default `Accept` and a given one;
    - `timeout: 0`;
    - exactly one request;
    - `404`, `406` and both captured HTML `500`s through `analyse`, with status and body.

    Then the members move onto `APPLICATION_LOG` with the `accept` option.
12. **The job members.**
    - Tests first: add `getApplicationJobCatalog`, `getApplicationJobTemplate` and
      `applicationJobDocuments` to `publicApiSurface.test.ts`, plus the unit tests of §3.3
      (the same list as step 11).
    - Then the members.
13. **The keyword-documentation members.**
    - Tests first: add `getKeywordDocumentation` and `keywordDocumentationDocuments` to
      `publicApiSurface.test.ts`, plus the unit tests of §3.3 for `query`, `topic` and
      `position`, `''` values sent as empty parameters included.
    - Then the members.
14. **Conformance.** The conformance check holds the three table rows to the recorded
    typestructure.
15. **Live tests** (§3.3):
    - definitions: positive, namespaced, absent, the 21-character APLO name;
    - keyword documentation: the configured query, the no-hit query, the topic proven by its
      own selector links, link fidelity, the version matrix, `406`, and the position
      measurement.

    Run them on cloud first with `npm run test:detached`. Then the controller reports the
    stage ready, and the on-premise run follows on the owner's go. Every failure is fixed
    before the stage goes on.
16. **ERRATA** (§3.3): each entry with its exact case and its evidence, naming the corpus
    cases.
17. **Docs.**
    - `README.md`, `CHANGELOG.md` and `scripts/address-matrix.ts` (§3.5), and the
      adt-strategies `README.md` and `CHANGELOG.md`.
    - The docs audit, then `check:docs`.
18. **PR.** Push and open the PR, with CI green, then the external review, then the merge.
19. **Release gate** (§4.9) for adt-strategies and adt-clients:
    - the ranges and the lockfile audit;
    - adt-strategies is published before adt-clients;
    - after the controller cuts 49.0.0, a clean install of each from the registry into an
      empty directory.

## Stage 3 — `mcp-abap-adt` 24.3.0 (spec §4)

Stages 1 and 2 are released (interfaces-adt 34.2.0, adt-strategies 0.30.0, adt-clients 49.0.0),
and main takes them (#400). The owner narrowed this stage on 2026-11-30 (the goal's "Scope of
24.3.0"): the keyword documentation alone. The definition reads (APLO, SAJC, SAJT) are not
built, `APLO/TYP`, `SAJC` and `SAJT` stay in `NOT_YET_SERVED`, and the steps that built them
are gone. The branch is #404's, rebased onto main.

1. **The scope in the documents.** The goal, the spec and this plan state the narrowed scope,
   the measured table and what moves out. One commit.
2. **The refusal code** `support_read_not_served`, with its fixed words (§4.5, §4.6); no
   `support_read_not_eligible` (§4.5). Unit test first.
3. **The eligibility table** (`src/lib/supportReads/eligibility.ts`): the three keyword
   documentation forms per kind (§4.5), each eligible row naming its live test, with its unit
   test; its equality with `available_in` and the compact action's kinds.
4. **`served.ts`**, tests first: kept, shared, reset and fail-closed; per system key; the
   three recorded discoveries (basis-740 included: no `query` template); the request counts of
   the §4.5 table.
5. **`GetAbapKeywordDocumentation`**, tests first (§4.7): the strict schema and its
   refinements, `topic_version` and empty values followed as given, the `DetailTable` with
   every link at every level and the as-sent fallback, the wire tests of both forms, the
   `version=1` `500` at every level, registration in `SystemHandlersGroup` and
   `READ_DEFINITIONS`. The no-limits source test over `src/lib/supportReads/` and the handler.
6. **The long read:** `LONG_TOOLS`, `tools/long-handlers.json`, `LONG_BY_REQUESTS` and
   `LONG_TOOL_ARGS` in one commit; a `run_handle`, and the background answer equal to the
   in-call answer.
7. **Compact `HandlerSystem`:** `keyword_documentation` in `SYSTEM_ACTIONS`,
   `SYSTEM_ACTION_TOOLS`, `ACTION_WORDS`, `SYSTEM_PAIRS` and `COMPACT_SYSTEM_TAKES`, the new
   properties through `said()`; routing, a foreign property refused, the refinements; left out
   on `legacy`.
8. **Batch:** with a communication batch open, the action is refused `batch_not_recordable`,
   nothing sent, no entry allocated; `tools/batch-handlers.json` unchanged.
9. **Access restrictions:** each of the two deny entries refuses with no request.
10. **Coverage and live:** the ledger rows of `GetAbapKeywordDocumentation` and
    `HandlerSystem#keyword_documentation`, their pins, and
    `coverage/keywordDocumentation.live.test.ts`; the template entry for the keyword.
11. **Generated and pinned files** regenerated in the steps that change what they pin; the
    counts (core and core-ro +1) in the READMEs and `HANDLERS_MANAGEMENT.md`; the CHANGELOG
    entry, saying what is not served and why.
12. **Live runs.** Cloud (trial) first, read only, stopping at any `401`; on premise on the
    owner's go, with the command the controller gives.
13. **Push**, CI green, the external review; every finding fixed in this PR.
14. **Before the tag:** the full integration run on both kinds, `npm run test:install`, and
    this goal, spec and plan deleted, what they owe moved into the PR description.

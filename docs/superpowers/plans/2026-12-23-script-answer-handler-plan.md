# Script answer handler and script rework — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One server-side handler decides, by a configured threshold, whether a script's answer reaches the model whole or as a summary plus session resources; then every library script is reworked in one edit each to the library's acceptance rules.

**Architecture:** Part 1 places a script run's `result` at the run's end — where the runner's `done` message becomes the run answer (`src/lib/scriptRuns/run.ts`, the `result` built near line 1201) — for every top-level run answer to the model. Part 2 reworks each script (core and compact twin together) on top of it: routes ADT → SQL → RFC → temporary class per case, `return { summary, data }`, correctness fixes, live test with sizes.

**Tech Stack:** TypeScript (server, `src/lib`), the QuickJS script runner, the script library (`script-library/`), node:test via `tools/run-tests.mjs`, live tests through `npm run test:integration`.

**Spec:** `docs/superpowers/specs/2026-12-23-script-answer-handler-design.md`. The per-script defects to fix: `docs/superpowers/plans/2026-12-23-script-review-notes.md` (the static review, file:line). The acceptance rules: `script-library/README.md` "Accepting a script"; tool answers: `docs/architecture/TOOLS_ARCHITECTURE.md` "Answer size".

## Global Constraints

- Threshold option: `--script-answer-max-kb`, env `MCP_SCRIPT_ANSWER_MAX_KB`, YAML `scripts.answer-max-kb`; a positive whole number of KiB.
- Measure: UTF-8 bytes of the result's JSON text.
- Split result: a JSON object with exactly the keys `summary` and `data`; anything else is unsplit.
- Large split answer: `{ summary, data_stored: { resources: [{ uri, holds }], bytes } }`; large unsplit: `{ data_stored: { resources: [{ uri, holds }], bytes, shape } }`.
- Data is stored as session resources of kind `transfer` through the store `WriteResource` uses; `--resource-max-mb` bounds each; data larger than one resource is split by top-level items; an item larger than one resource is refused alone, named with the store's words, the rest stored.
- A summary larger than the threshold goes to the model as it is, with a warning.
- Script routes: ADT → tables by SQL (`--enable-data-tools`) → a function module over RFC → a temporary class only where `--allow-temporary-objects` enables it; chosen per case of the request.
- A script whose work is one or two tool calls is removed.
- No regex in production code, no `any`, static types first; no timers, TTLs, limits or retries of our own beyond the configured threshold; no unscoped module globals.
- Served descriptions follow `src/lib/description/descriptionRules.ts`; no SAP system names, named consumer or other MCP server in committed public text.
- CHANGELOG: a dated `[Unreleased]` entry per change; never rewrite released versions.
- Live SAP writes only on objects the tests create; temporary objects only in `$TMP` with prefix `ZCL_TMP_`; `$TMP` `ZCL_TMP_%` checked before and after a live run (expected only `ZCL_TMP_INSPECT_SG_DB`, `ZCL_TMP_ISLM_PING`, `ZCL_TMP_TEST`); never print credentials (filter the start banner's `Password:` line from stderr).
- Tests: `npm run test:build`, then `node tools/run-tests.mjs --concurrency N` (full suite adds `--file-timeout 600`); edit test files before `npm run build`; `npm run check:sources` never at the same time as the suite. Live: `MCP_TEST_CONFIG=/home/okyslytsia/prj/mcp-abap-adt/tests/test-config.onprem.yaml npm run test:integration -- <src paths>`.
- Agents stage and write a message file; the controller commits (the commit needs the owner's PIN). No `git stash`, no `--no-verify`, never commit `.superpowers/`.

## Rulings made while planning (the owner checks these)

- **Nested runs are not placed.** A run started by a script (`mcp.call('RunScript' …)` inside a run) answers its caller whole: the handler acts only on the answer that goes to the model. A composing script reads its inner runs' data as today.
- **No store in reach** (a run without a session key or with the store refused): a large answer goes to the model whole, with a warning that says it could not be stored and why. Correctness before economy: nothing is lost.
- **Provisional default:** until the measurement (Task 13), the default constant `DEFAULT_SCRIPT_ANSWER_MAX_KB` is 64, marked provisional in its doc comment and in the CHANGELOG entry; Task 13 replaces it with the measured value or the owner's choice. The release does not ship the provisional value.

## Review Focus

1. A script that returns nothing (`result` absent): the answer stays without `result`, nothing stored — test in Task 2.
2. A result `{ summary, data, extra }` or `{ summary }` alone: unsplit, measured whole — test in Task 2.
3. A large answer when the store refuses (`resource_too_large` for every item, or `resource_store_unavailable`): the model gets the summary and the refusal words, never a silent drop — test in Task 2.
4. The same run's answer read again later as a task's result (`GetScriptRun` / `tasks/get`): the same placed answer, not a second store — test in Task 3.
5. `RunScripts` with one small and one large run: each placed by itself, the small one whole — test in Task 3.

---

## Part 1 — the handler

### Task 1: the threshold option

**Files:**
- Modify: `src/lib/config/authParameters.ts` (a row beside `RESOURCE_MAX_MB_ROW`, ~line 1407)
- Modify: `src/lib/config/IServerConfig.ts` (field beside `resourceMaxMb`, ~line 122)
- Modify: `src/lib/scriptRuns/owner.ts` (`ScriptRunOwnerOptions`, beside `parallelCalls`)
- Modify: the place that passes `resourceMaxMb` / `parallelCalls` from the config to the owner (find with `git grep -n "parallelCalls:" src`)
- Modify: `src/embeddable/index.ts` only if the refusal must be re-exported like `resourceMaxMbRefusal` — EmbeddableMcpServer gets no new export; skip if not required
- Test: `src/__tests__/unit/config/` — the existing parameter-table tests (find with `git grep -ln "RESOURCE_MAX_MB_ROW" src/__tests__`)

**Interfaces:**
- Produces: `SCRIPT_ANSWER_MAX_KB_CLI = '--script-answer-max-kb'`, `SCRIPT_ANSWER_MAX_KB_ENV = 'MCP_SCRIPT_ANSWER_MAX_KB'`, `SCRIPT_ANSWER_MAX_KB_YAML = 'scripts.answer-max-kb'`, `DEFAULT_SCRIPT_ANSWER_MAX_KB = 64` (provisional), `SCRIPT_ANSWER_MAX_KB_ROW: Parameter` with `key: 'scriptAnswerMaxKb'`; `IServerConfig.scriptAnswerMaxKb?: number | undefined`; `ScriptRunOwnerOptions.answerMaxKb?: number | undefined`, read once into `owner.answerMaxBytes: number`.

- [ ] **Step 1: Write the failing tests**: the row parses `'1'` → 1 and `'512'` → 512; refuses `'0'`, `'-1'`, `'1.5'`, `'abc'` with the row's refusal words naming the option; blank or absent → 64; the owner exposes `answerMaxBytes === 64 * 1024` by default and `10 * 1024` for `answerMaxKb: 10`.
- [ ] **Step 2: Run them, expect FAIL** (`SCRIPT_ANSWER_MAX_KB_ROW` not defined).
- [ ] **Step 3: Implement** the row like `RESOURCE_MAX_MB_ROW` (custom parse, no upper bound of ours), the config field, the owner option and its pass-through; help text: what it bounds, the unit, the default.
- [ ] **Step 4: Run the tests, expect PASS**; `npm run lint` clean.
- [ ] **Step 5: Stage and write the commit message** `feat(script-runs): --script-answer-max-kb, the threshold of a script's answer`.

### Task 2: the placement function

**Files:**
- Create: `src/lib/scriptRuns/answerPlacement.ts`
- Test: `src/__tests__/unit/scriptRuns/answerPlacement.test.ts`

**Interfaces:**
- Consumes: `answerMaxBytes` (Task 1); a write port with the shape of the resource tools' write (`src/lib/resources/port.ts`, `resourceTools`), kind `transfer`, scope `session`.
- Produces:
  - `type PlacedAnswer = { readonly result: JsonValue; readonly stored: readonly StoredPart[]; readonly warning?: string }`
  - `type StoredPart = { readonly uri: string; readonly holds: string }`
  - `placeAnswer(result: JsonValue, options: { readonly maxBytes: number; readonly write: AnswerWrite; readonly script: string }): Promise<PlacedAnswer>` where `AnswerWrite` is the narrow write the run hands it (text, description, mime `application/json`) answering `{ uri } | { refusal: string }`.
  - `answerBytes(result: JsonValue): number` — UTF-8 bytes of `JSON.stringify(result)`.
  - `splitOf(result: JsonValue): { summary: JsonValue; data: JsonValue } | undefined` — exactly two own keys `summary` and `data`.

- [ ] **Step 1: Write the failing tests**, each asserting the returned `result` exactly:
  - small split (`{summary:{n:1},data:[1,2]}`, maxBytes 1024) → result unchanged, `stored` empty, no write called;
  - small unsplit (`[1,2,3]`) → unchanged;
  - large split (data an array of 300 objects, maxBytes 1024) → `{ summary, data_stored: { resources: [{uri,holds}], bytes } }`, `bytes` = `answerBytes(data)`, one write;
  - large unsplit object → `{ data_stored: { resources, bytes, shape: { type: 'object', keys: [...] } } }`; large unsplit array → `shape: { type: 'array', length: N }`;
  - data larger than one resource (a write port that refuses above a size) → split by top-level items into several resources, listed in item order;
  - one item the store refuses alone → its refusal words named in `data_stored.refused: [{ item, refusal }]`, the rest stored;
  - every write refused / store unavailable → result is the whole answer plus `warning` naming why (Review Focus 3, the "no store" ruling);
  - summary alone larger than maxBytes → `summary` kept whole, `warning` says the summary exceeds the threshold;
  - `{summary, data, extra}` and `{summary}` → unsplit (Review Focus 2);
  - `answerBytes` counts multibyte characters by UTF-8 (`'ї'` is 2 bytes).
- [ ] **Step 2: Run, expect FAIL** (module missing).
- [ ] **Step 3: Implement** `placeAnswer` and helpers in `answerPlacement.ts`: plain code, no regex; `holds` words built from the script name and what the part holds (`<script> / data, items 1 to 40 of 300`), following the description rules.
- [ ] **Step 4: Run, expect PASS**; lint clean.
- [ ] **Step 5: Stage and write the message** `feat(script-runs): a script's answer placed by its size`.

### Task 3: the run answers use it

**Files:**
- Modify: `src/lib/scriptRuns/run.ts` (where `result` enters the run answer, ~line 1201) or `src/lib/scriptRuns/answers.ts` — the one place a waiting answer and a task's stored result both pass; record the choice in the commit message
- Modify: the nested-run path (`src/lib/scriptRuns/exporterContext.ts`, `nested`) so inner runs stay unplaced
- Test: `src/__tests__/unit/scriptRuns/runScripts.test.ts`, `scriptRunTasks.test.ts`, `nestedRuns.test.ts` (add cases), using `runHarness.ts`

**Interfaces:**
- Consumes: `placeAnswer`, `PlacedAnswer` (Task 2); `owner.answerMaxBytes` (Task 1).
- Produces: a run answer whose `result` is `PlacedAnswer.result`, with `warning` (if any) in the answer beside `result`; placement happens once per run and the placed answer is what a task returns on every later read.

- [ ] **Step 1: Write the failing tests**: `RunScript` with a script returning a large split answer → the answer's `result` has `data_stored` and `ReadResource` of each URI returns the data part; `RunScripts` with one small and one large run → each placed by itself (Review Focus 5); a task-mode run read twice through `GetScriptRun` → the same URIs, one write (Review Focus 4); a script that returns nothing → no `result` (Review Focus 1); a nested run returning a large answer → its caller receives it whole; compact `HandlerScriptRun` / `HandlerScriptRuns` → the same.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the call at the chosen place, using the run's own session key for the writes.
- [ ] **Step 4: Run these tests and the `src/__tests__/unit/scriptRuns` directory, expect PASS.**
- [ ] **Step 5: Stage and write the message** `feat(script-runs): every run's answer goes through the placement`.

### Task 4: the words

**Files:**
- Modify: the descriptions of `RunScript`, `RunScripts`, `GetScriptRun` and the compact twins (find with `git grep -ln "name: 'RunScript'" src/handlers`)
- Modify: the scripts guide (find with `git grep -ln "guide/scripts" guides src`)
- Modify: `script-library/README.md` "What a script answers" (the paragraph that says the scripts keep what they read in resources, ~line 109): replace with the handler's rule and `return { summary, data }`
- Modify: `docs/user-guide/SCRIPT_RUNS.md` (a section on how a large answer arrives); `CHANGELOG.md` `[Unreleased] - 2026-12-23` Added entry (the option, the provisional default)
- Regenerate: tool docs (`npm run build` runs the generators; commit what they write)
- Test: the description-rules and tool-docs tests already in the suite

- [ ] **Step 1: Write the words** — the model is told a large answer arrives as a summary plus resources, read with `ReadResource`; the operator is told the option.
- [ ] **Step 2: `npm run build`, then the description and tool-docs tests, expect PASS.**
- [ ] **Step 3: Stage and write the message** `docs(script-runs): a large answer arrives as a summary and resources`.

### Task 5: live proof of part 1

**Files:**
- Create: `src/__tests__/integration/coverage/scriptAnswerPlacement.live.test.ts`

- [ ] **Step 1: Write the live test**: through the server binary on the on-premise test system, `RunScript` of an inline script that reads one known package's contents and returns `{ summary: { objects: n }, data: <the list> }` with `--script-answer-max-kb=1` → `data_stored` with URIs that `ReadResource` returns, and with the default → the answer whole; record both answer sizes in the test's log line.
- [ ] **Step 1b: The same under `--profile=tiny`**: tiny serves no SAP tool, only the helper tools (scripts, guides, resources, `UseProfile`), so every SAP read there is a script's answer. Run an inline script written as a model writes one (an `mcp.call` of `GetPackageContents`, returning the raw answer, unsplit) under `--profile=tiny` with `--script-answer-max-kb=1` → `data_stored` with `shape`; record its size beside the others.
- [ ] **Step 2: Check `$TMP` `ZCL_TMP_%`, run it live, check `$TMP` again.** Expected PASS (a single-file run may exit 1 from the coverage-ledger teardown).
- [ ] **Step 3: Full suite** (`npm run test:build`, `node tools/run-tests.mjs --concurrency 8 --file-timeout 600`), then `npm run check:sources` and `npm run lint` — not at the same time.
- [ ] **Step 4: Stage and write the message** `test(script-runs): a script's answer placed on a real system`.

## Part 2 — the scripts, one edit each

Every task below is the same edit applied to one script, core and compact twin together, in `script-library/scripts/<group>/{core,compact}/<name>.js`, with its `USE.md` section, its unit tests (`script-library/src/__tests__/`), the regenerated `src/shipped.ts` and `src/shippedPieces.ts` (`npm run pieces:generate`), and a live test. **The per-script edit:**

1. **Keep or remove** (by the review notes' verdict; a script of one or two tool calls is removed with its `USE.md` section, catalog entries and tests, and whatever points at it is pointed elsewhere). Before removing, check tiny: there the model has no SAP tool and writes a one-line script instead, learning the tool through `FindTool`; if removing the script costs the model in tiny an extra `FindTool` turn or more, the script stays and the reason is written in its `USE.md` section and the commit message.
2. **Routes** ADT → SQL → RFC → temporary class, per case; `@route` in that order; a refused route for one case leaves the others read.
3. **Correctness:** every defect the review notes list for the script; what it could not read comes first in `summary`, with why and how to get it.
4. **The answer:** `return { summary, data }`; the script's own `stored()` and `WriteResource` for its answer removed (kept only for data another script reads next, declared in `@stores`).
5. **Core and compact** differ only in the tools called.
6. **Live test** in `src/__tests__/integration/coverage/<name>.live.test.ts`: every route the test system serves, the answer's facts asserted, the sizes of `summary` and `data` on a typical and a large object written to `docs/superpowers/plans/2026-12-23-script-answer-sizes.md` (one row per script and object).

**Steps of every script task:**
- [ ] Write the failing unit tests for the new routes and the `{ summary, data }` answer; run, expect FAIL.
- [ ] Rework core and compact; `npm run pieces:generate`; run the library tests, expect PASS.
- [ ] Write the live test; check `$TMP`; run it live; check `$TMP`; expect PASS; add the size rows.
- [ ] Stage and write the message `fix(library): <name> — routes ADT → SQL → RFC → temporary class per case, answer { summary, data }, live test`.
- [ ] **Show the owner the check before the next script** (owner 2026-12-23): the live test's output (each route run, the facts asserted, pass or fail), the answer's sizes (summary and data, typical and large object), the SAP requests the run made, and `$TMP` before and after. The next script starts only after the owner has seen it.

### Task 6: read-field-catalog (the pattern)
Routes: ADT `GetDdicFields` for the field list; SQL `DD03L`, `DD04T`, `DD01L`, `DD07L`, `DD07T` for offsets, domains, check tables, conversion exits, labels, fixed values; the temporary class with `DDIF_FIELDINFO_GET` only for what SQL is not served for. The `not_found` wording fixed (review notes). Live objects: `FAGL_FC_DOCUMENTS` (the structure of the failed bench run) and one large table.

### Task 7: read-screens
### Task 8: read-enhancements (ADT first; one refused table no longer fails the run)
### Task 9: background-jobs (SQL before RFC for list and log)
### Task 10: read-sapscript-texts
### Task 11: read-callers (ADT where-used first for function modules and messages, `CROSS` by SQL after)
### Task 12: the remaining scripts, one task each in this order
`read-application-logs`, `read-class-enhancement`, `read-version-history`, `read-documentation` and `read-transport-keys` (removed if the review verdict holds), `read-modifications` (removed), then the analysis scripts: `corpus`, `excerpt`, `call-graph`, `dependency-graph`, `code-facts`, `impact`, `classes`, `development`, `examine-change`, `explain-development`, `write-specification`. Each is its own task with the per-script edit and steps above; the executor creates one task entry per script in the ledger.

### Task 13: the default threshold and the release gate
- [ ] From `docs/superpowers/plans/2026-12-23-script-answer-sizes.md`, the tiny rows included (Task 5 step 1b, and the model-written scripts' answers), propose the default to the owner (the smallest value that keeps every typical answer whole); on the owner's word set `DEFAULT_SCRIPT_ANSWER_MAX_KB`, its help text and the CHANGELOG entry; drop "provisional".
- [ ] Full suite, `npm run check:sources`, `npm run lint`, `npm audit` — one at a time.
- [ ] Delete this plan, the spec, the review notes and the sizes file from `docs/superpowers/` (what they still owe goes into the PR description first).
- [ ] Stage and write the message `chore(script-runs): the measured default answer threshold`.

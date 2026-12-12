# RunScripts and a configurable readOnlyHint — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One synchronous tool call runs several scripts in parallel under the call's own bound, outside the session's runs; `readOnlyHint` becomes a configurable annotation with an honest default.

**Architecture:** A `RunScripts` call runs each script as a normal `ScriptRun` through the owner, but bound to a call-local runs adapter (`SessionScriptRuns` that reserves without the host store), so no place of the session is taken and nothing is recorded. The call keeps its own FIFO and starts the next item when one of its scripts ends. The client's cancellation reaches the call through the SDK's request signal. `readOnlyHint` is a definition field the operator's pattern list replaces; every `registerStructuredTool` site passes it as `annotations`.

**Tech Stack:** TypeScript, zod, `@modelcontextprotocol/sdk`, node:test.

**Spec:** `docs/superpowers/specs/2026-12-12-run-scripts-design.md`

## Global Constraints

- No regex in production code; no `any`; no `as` casts to dodge types; no timers or TTLs; no limits of our own beyond the spec's bound.
- Static types first; runtime checks only for data from outside the type system (tool arguments, config).
- `RunScript` and the store contract `IScriptRuns` do not change.
- `RunScripts` / `HandlerScriptRuns`: no place of the session's run limit, no record in the host store, no handle in the answer, invisible to `GetScriptRun` / `StopScript`.
- The call's bound: `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML `script_runs.parallel` / lib option `scriptRunsParallel` on `ScriptRunOwnerOptions`; positive integer; default `16`; checked as `parallelCalls` is.
- Access: `RunScripts` takes `RunScript`'s verdict (`HandlerScriptRuns` takes `HandlerScriptRun`'s) unless its own name is listed exactly; an exact `deny: RunScripts` closes it alone, an exact `allow: RunScripts` opens it even while `RunScript` is closed; patterns reach both alike.
- A long session is required on Streamable HTTP (`createsState: true`, as `RunScript`).
- Cancellation over Streamable HTTP is out of scope (owner): stdio, SSE and the exporter path are wired and tested; on HTTP the SDK signal is not joined (a disconnect must not stop the call); the docs say only the host's shutdown stops a never-ending call there.
- readOnlyHint config: `--read-only-hint-actions` / `MCP_READ_ONLY_HINT_ACTIONS` / YAML `annotations.read-only-hint` / lib option `toolAnnotations: { readOnlyHint?: readonly string[] }`; empty list: YAML `[]`, CLI/env `none`.
- Tests: no time bounds; run targeted files with `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`; the full `npm test` once at the end.
- Never `git stash`, never `--no-verify`, never commit `.superpowers/`. Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`.
- Docs consumer-agnostic; clients may be named in the client table only.

## Review Focus

1. An abort that lands while a script is between "held by the owner" and "program sent" means the program is never sent: the held run is stopped through its own (non-discarding) stop. The call settles once the pending startup step returns (a stalled connection source keeps it waiting: no timers, documented).
2. A script failing before it starts (connection source refused, runner fault) still lets the call join every script that did start, and answers that item `failed`.
3. A full session (at its `script_run_limit`) still runs a `RunScripts`, and `GetScriptRun` without a handle lists none of its scripts.
4. Over stdio, a client's `notifications/cancelled` stops the call's scripts (the shipped registration path takes `extra.signal`, which today is dropped before `executeValidated`).
5. Session end (`cutSession`, `cutBy`) and a direct `owner.killAll()` stop the call's queued items too: no item starts after teardown began.

---

### Task 1: Call-local runs and the call's bound

**Files:**
- Create: `src/lib/scriptRuns/callRuns.ts`
- Modify: `src/lib/scriptRuns/owner.ts` (`scriptRunsParallel` option, read once, checked with `isParallelCalls` / its refusal words naming `scriptRunsParallel`), `src/lib/scriptRuns/index.ts` (exports)
- Test: `src/__tests__/unit/scriptRuns/callRuns.test.ts`

**Interfaces:**
- Produces: `callScriptRuns(session: SessionScriptRuns): SessionScriptRuns` — `key` and `live()` follow `session` (the session's end still stops the scripts); `reserve` grants a fresh opaque handle (128 random bits, base64url, as the store's own handles; no such helper exists in the owner yet) without asking the store; `begin` / `finish` record nothing (`finish` answers `'kept'`); `get` → `undefined`; `list` → `[]`; `discard` → `'not-available'`. `ScriptRunOwner.scriptRunsParallel: number`.
- Must hold: the adapter keeps the real session key (so `cutSession` and `cutBy` reach the runs), and the owner's public `list`, `get` and `stop` never show or touch a held call-local run: mark such runs at their start (a `callLocal: true` on the start input, kept on the `ScriptRun`) and filter them in those three methods.
- Produces also: `ScriptRunOwner` call hooks: `owner.openCall(key: SessionKey, instance: object): CallScope | { readonly refused: 'shutdown' }` with `CallScope.stopped: boolean`, `CallScope.stop(): void` (what the call's request abort calls), `CallScope.onStop(fn)` and `close()`; a scope is found by `cutSession(key)` and by `cutBy(instance)` from its opening, before any run is held; `cutSession(key)`, `cutBy(instance)` (for the call's instance) and `killAll()` stop every open call scope of the key / all, so a call's scheduler starts no more items; after `killAll()` (or the host shutdown latch) `openCall` refuses (`{ refused: 'shutdown' }`), so a batch whose context was still being acquired when the owner shut down never starts (the exporter awaits `callContext()` before the handler: `HandlerExporter.ts:1520`). A run `hold` under a scope registers its stop with the scope synchronously.

- [ ] **Step 1: Write failing tests:** a run started through `owner.start` with `callScriptRuns(session)` runs to its end while the host store refuses every `reserve` (limit 0); the host store saw no `reserve`, `finish` or `discard`; while the run is held open, `owner.list(session)`, `owner.get(handle, session)` and `owner.stop(handle, session)` show or touch nothing of it; `cutSession(key)`, `cutBy(instance)` and `killAll()` each stop it and mark its call scope stopped; a run held under a stopped scope is stopped at `hold`, before its program is sent; `scriptRunsParallel` defaults to 16, `0` / `1.5` / `-1` throw the `parallelCalls`-style refusal naming `scriptRunsParallel`.
- [ ] **Step 2: Run** `src/__tests__/unit/scriptRuns/callRuns.test.ts` — FAIL.
- [ ] **Step 3: Implement** `callScriptRuns` and the option.
- [ ] **Step 4: Run** it and `start.test.ts`, `stateMachine.test.ts`, `cleanup.test.ts`, `sessionRuns.test.ts` — PASS.
- [ ] **Step 5: Prove load-bearing:** make `reserve` delegate to the store → the limit-0 test goes red; drop the owner's call-local filter in `list` → the listing test red; drop the scope stop in `killAll` → its test red; revert.
- [ ] **Step 6: Commit** `feat(script-runs): runs of one call outside the session's runs, and the call's bound`.

### Task 2: The RunScripts answer

**Files:**
- Modify: `src/lib/scriptRuns/port.ts` (a new `ScriptRunBatchTools` beside `ScriptRunTools`, which stays unchanged), `src/handlers/interfaces.ts` (`scriptRunBatch?`), `src/lib/scriptRuns/answers.ts`, and the two sites that build contexts with `scriptRuns` today — `BaseMcpServer.ts:3526` and `HandlerExporter.ts:1038` — to inject `scriptRunBatch` too
- Test: `src/__tests__/unit/scriptRuns/runScripts.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: a separate optional capability beside the existing port, so a custom `HandlerContext` implementing only `ScriptRunTools` still type-checks: `HandlerContext.scriptRunBatch?: ScriptRunBatchTools` with `openCall(): CallScope | { readonly refused: 'shutdown' }` (the owner's `openCall` with the call's session key and instance; the refusal answered as `RunScript` answers a shutdown), `startInCall(scope: CallScope, script: string, args: JsonObject | undefined): Promise<StartAnswer | StartRefusal>` (as `start`, on `callScriptRuns`, the run registered with the scope at `hold`), `readScript?`, `readonly scriptRunsParallel: number`; a context without it refuses `RunScripts` as a context without `scriptRuns` refuses `RunScript`; `answerScriptsStarted(context: HandlerContext, source: { runs: readonly RunScriptsItem[] }, signal: AbortSignal): Promise<ScriptRunToolAnswer | FailureAnswer>`, `type RunScriptsItem = z.output<typeof RUN_SCRIPTS_ITEM_SCHEMA>` (the schema lives in Task 3's handler file; create it here if Task 3 has not, and Task 3 reuses it).
- Answer: `{ runs: [ … ] }` in input order; each item `runDocument` of its ended run without `handle`; an item failing before its start: `{ state: 'failed', error: <the refusal's document> }`.
- Refusal for an unreadable uri: the reason `RunScript` gives for that uri (not available, wrong kind, store unavailable) with the item's index in the words (add an indexed variant beside the existing words in `src/lib/auth/serverRefusal.ts`; `RunScript`'s words unchanged).

- [ ] **Step 1: Write failing tests:**
  - `scripts run in parallel` — three scripts await a shared gate: all running before it opens.
  - `the answer keeps input order`; `one failure keeps the rest`.
  - `the call's bound queues the rest in order` — bound 2, four scripts: never more than 2 running; start order 1,2,3,4.
  - `a full session still runs a RunScripts` (Review Focus 3).
  - `an unreadable script_uri refuses the whole call with its index`, nothing started; RunScript's words for the same uri unchanged.
  - `a failure before start keeps the call joined` (Review Focus 2): item 2's source refused while item 1 runs → the call answers after item 1 ends, item 2 `failed`.
  - `an abort stops every script` — running and queued; one abort right after `hold`, before the program is sent (Review Focus 1): the program is never sent; the call's promise settles (assert it resolves, with the fake connection source handing its connection over); `killAll()` while a `script_uri` read is pending: no script starts after the read returns; `killAll()` before `openCall` (context acquisition pending): the call is refused as shut down and starts nothing; `cutBy(instance)` and `cutSession(key)` while a `script_uri` read is pending and no run is held: the scope is stopped and no script starts; a request abort calls `scope.stop()`. A connection source that never answers keeps that item's cleanup waiting (no timer, by rule) — documented, not tested as settling.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement:** open the call scope before the first await; resolve all scripts (check the scope after each read); a FIFO over the items with up to `scriptRunsParallel` in flight, FIFO meaning the order of admission to a place; the scope checked before each dispatch; each `startInCall` → `ended()`; on `signal` abort or the scope stopped: stop the scope (its held runs through their own stop, never a discard), start no more, settle all; close the scope at the end; the answer only if not aborted.
- [ ] **Step 4: Run** — PASS. Break "resolve first" → the index test red; break the bound (no limit) → the bound test red; revert.
- [ ] **Step 5: Commit** `feat(script-runs): several scripts in one call under the call's bound`.

### Task 3: The tools, their access and coverage

**Files:**
- Create: `src/handlers/script_run/handleRunScripts.ts`, `src/lib/compact/scriptRuns/handleHandlerScriptRuns.ts`
- Modify: `src/lib/handlers/groups/ScriptRunHandlersGroup.ts`, `src/lib/compact/scriptRuns/group.ts`, `src/lib/scriptRuns/tools.ts` (names; `startsScriptRun` covers both), the access code that decides `RunScript` (`src/lib/access/deniedActions.ts`, `withoutDenied.ts`, `toolAccess.ts`: `RunScripts` takes `RunScript`'s verdict, then its own), `tools/tool-search.json`, the coverage ledger and `pinCases` (`src/__tests__/unit/coverage/coverageLedger.test.ts` and what it reads)
- Test: `src/__tests__/unit/scriptRuns/tools.test.ts`, `src/__tests__/unit/access/` (a new `runScriptsAccess.test.ts`)

**Interfaces:**
- Consumes: Task 2's `answerScriptsStarted`.
- Produces: `RUN_SCRIPTS_SCHEMA = z.object({ runs: z.array(item).min(1) })`, item = `RUN_SCRIPT_SCHEMA`'s `script`, `script_uri`, `args` with the same describe texts and the exactly-one refine, no `wait`; `TOOL_DEFINITION` / `READ_ONLY_TOOL_DEFINITION` for both, the read-only ones tagged as RunScript's are.
- Description purpose: "Runs several JavaScript programs in QuickJS in parallel, each with its own sessions of the MCP tools, and answers once all have ended." plus RunScript's notes, plus "At most N run at once; the rest wait in order and start as these end. They take no place of the session's runs and have no handle. Cancelling the call stops them." (N = the owner's `scriptRunsParallel`, put on at registration as the `parallelCalls` note is).

- [ ] **Step 1: Write failing tests:** both tools listed wherever `RunScript` / `HandlerScriptRun` are (`reads` scope included); excluded from scripts; `runs: []` and an item with both `script` and `script_uri` refused; the description names N; a call on Streamable HTTP without `SessionOpen` refused as `RunScript`'s is; access: exact `deny: RunScript` closes `RunScripts`; `allow: RunScript` under `deny: *` opens both; exact `deny: RunScripts` closes it alone; exact `allow: RunScripts` under `deny: RunScript` opens it alone; `Run*` and `*` reach both as they reach `RunScript` today (beside a script-only list too); `script-only-actions: RunScripts` (and `HandlerScriptRuns`) refused at startup exactly as `RunScript` is today; tiny's ceiling: an exact `deny: RunScripts` hides it there (the ceiling paths in `toolAccess.ts:200` must apply the alias's own exact verdict); the same pairs for `HandlerScriptRun` / `HandlerScriptRuns`; tiny's ceiling carries both.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** definitions, handlers (each passes the request signal it receives to `answerScriptsStarted`), group entries (`createsState: true`, `connectionless: true`, as RunScript's), names, access mapping (the base verdict unless the own name is listed exactly), the bound note at registration (beside the `parallelCalls` note in `BaseMcpServer.ts:2874`, reading `scriptRunsParallel`), tool-search entries (keywords `run scripts`, `parallel scripts`, `several scripts`), ledger and pin entries for both tools and every SAP variant the ledger checks (a live case or a documented reason each), the script eligibility table (`eligibility.test.ts:81`), the variant-surface fixture regenerated (`variantSurface.test.ts:69`), and `HandlerExporter.registerOnServer()`'s own script-run group (`HandlerExporter.ts:846`) given `scriptRunsParallel` beside `parallelCalls`, its `tools/list` checked.
- [ ] **Step 4: Run** the touched tests and the tool-search, description, access and coverage suites — PASS.
- [ ] **Step 5: Commit** `feat(script-runs): RunScripts and HandlerScriptRuns`.

### Task 4: The client's cancellation reaches the call

**Files:**
- Modify: `server-runtime/src/sse/SseServer.ts` only if the SSE path does not already hand the SDK signal through (`:764`); `src/embeddable/BaseMcpServer.ts` — the registered callback (`:2696`) takes `extra.signal` and joins it **only on stdio and SSE**: on Streamable HTTP a client disconnect closes the request transport and the SDK aborts that signal (`StreamableHttpServer.ts:499`), which must not stop the call (design: HTTP out of scope) — gate the join by the transport the instance serves, with a test that an HTTP disconnect leaves the call running and passes it on (today it is dropped before `executeValidated`); around `:4110` the SDK signal joins the signal a `RunScripts` / `HandlerScriptRuns` handler gets; the exporter path (`HandlerExporter.ts:1533`) already passes it — keep both the same
- Test: `src/__tests__/unit/scriptRuns/runScriptsCancel.test.ts` — a real `McpServer` over an in-memory transport (stdio-like), and the SSE path. Streamable HTTP is out of scope (owner).
- Known limit, not worked around (SDK 1.32.1): a cancellation of request id `0` does not abort `extra.signal`. A client's first request is `initialize`, so a tool call rarely has id `0`; note it in the docs and in the PR for an upstream report.

- [ ] **Step 1: Write failing test** (Review Focus 4): a client starts `RunScripts` with two scripts that wait on a gate, sends `notifications/cancelled` for the request; both scripts end `stopped` (observed through the fake runner), their connections logged off; the server stays usable for the next call.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; also the existing cancellation / request-signal tests.
- [ ] **Step 5: Commit** `feat(script-runs): a cancelled RunScripts stops its scripts`.

### Task 5: Configuration — the bound and readOnlyHint

**Files:**
- Create: `src/lib/config/readOnlyHint.ts`
- Modify: the tool definition type in `src/lib/handlers/interfaces.ts` (`readOnlyHint?: true`); the read-only definitions of `RunScript`, `RunScripts`, `HandlerScriptRun`, `HandlerScriptRuns` (`readOnlyHint: true`); `src/lib/structuredAnswers/registration.ts` (`annotations?: { readOnlyHint: true }` in `config`, passed to `server.registerTool`); the three sites (`BaseHandlerGroup.ts:198`, `BaseMcpServer.ts:2754`, `HandlerExporter.ts:1523`) and the exporter's forwarding to ordinary group registrations (`HandlerExporter.ts:1447`); `src/lib/config/IServerConfig.ts`; the parameter tables and launchers for stdio, SSE and HTTP (`server-runtime/src/stdio/config/coreParameters.ts:434`, `src/lib/config/authParameters.ts:333`, and their SSE/HTTP counterparts) for both `read-only-hint-actions` and `script-runs-parallel`; the launcher seams that carry the owner's options (`server-runtime/src/scriptRuns.ts:75` `launcherScriptRuns`, `script-runs/src/host.ts:46`), which forward only `parallelCalls` today; the exporter and embeddable options; the transport classes that build or forward server options (SSE session creation `SseServer.ts:637`, HTTP per-request server creation `StreamableHttpServer.ts:888`)
- Test: `src/__tests__/unit/annotations/readOnlyHint.test.ts`, a config test beside the existing access-restriction config tests

**Interfaces:**
- Produces: `parseReadOnlyHintList(raw: string | readonly string[]): readonly ToolPattern[]` — tool-name patterns as deny lists take them (exact, `prefix*`, `*`), plain character code, a value pattern `Tool.VALUE` refused naming it, `none` → `[]`; `readOnlyHintOf(definition, list: readonly ToolPattern[] | undefined): boolean` — `undefined` → `definition.readOnlyHint === true`, else a match.
- The empty list must survive the config reader: YAML `[]` and CLI/env `none` give `[]`, not "not given" (the access-list reader collapses `[]` to absence; do not reuse that step).

- [ ] **Step 1: Write failing tests:** defaults per set read from `tools/list` (core-ro: `RunScript`, `RunScripts`; compact-ro: `HandlerScriptRun`, `HandlerScriptRuns`; core / compact: none); `none` and YAML `[]` → no annotation anywhere; `GetClass,Run*` in core → exactly those; `HandlerGet.CLASS` refused at startup; CLI, env, YAML and the lib option give the same result; an exporter-registered ordinary tool matched by the list carries the annotation; the `tools/list` of an SSE session and of a Streamable HTTP request carries it too; tools without a match carry no `annotations` key; `--script-runs-parallel 4` reaches the owner and the description (CLI, env, YAML) and leaves `parallelCalls` at its own value, and the reverse.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; break the `none` handling → its test red; revert.
- [ ] **Step 5: Commit** `feat(config): readOnlyHint list and the RunScripts bound`.

### Task 6: Docs and CHANGELOG

**Files:** `docs/user-guide/SCRIPT_RUNS.md`, `docs/user-guide/ACCESS_RESTRICTIONS.md` (RunScripts governed as RunScript), the configuration reference that lists `--script-only-actions` (`grep -rln "script-only-actions" docs README.md`), `src/embeddable/docs/ARCHITECTURE.md` (lib options), `CHANGELOG.md` (Unreleased → Added)

- [ ] **Step 1:** SCRIPT_RUNS.md: RunScripts — input, answer, the two levels of parallel scripts (table from the spec), the call's bound, a script that never ends holds its place, cancelling (nothing readable after; over Streamable HTTP the cancellation and even `SessionClose` queue behind the call and the idle bound pauses during it, so only the host's shutdown stops it there; the SDK's id-0 limit), the long session it needs, that a cancellation prevents any program from being sent after the stop while the call settles only once a pending startup step returns, when to prefer it over several `RunScript` calls. ACCESS_RESTRICTIONS.md: the access rule with an example (`deny: RunScript` + `allow: RunScripts`).
- [ ] **Step 2:** a "Parallel calls by client" table: Codex (`readOnlyHint`, or `supports_parallel_tool_calls` in `config.toml` for the write sets), Claude Code (`readOnlyHint` only), Cline (`maxParallelToolCalls`), Gemini CLI (always parallel).
- [ ] **Step 3:** config examples for `read-only-hint` and `script-runs-parallel` (YAML, CLI, env, lib option); read-only means the ABAP system only (resource writes stay allowed); the warning: a writing tool in the list drops approval prompts in some clients and lets Claude Code retry it after a disconnect.
- [ ] **Step 4:** CHANGELOG Added: the two tools, the bound, the readOnlyHint setting, the lib options.
- [ ] **Step 5: Commit** `docs: RunScripts and readOnlyHint`.

### Task 7: Live check (controller runs it)

- [ ] **Step 1:** ping `http://127.0.0.1:8000/sap/public/ping`; test user only; one on-premise run at a time.
- [ ] **Step 2:** add a case to the script-runs live suite (`src/__tests__/integration/coverage/scriptRuns.live.test.ts`): one `RunScripts` call with three read scripts on separate keys, each reading one object, answering three ended runs with results; a second case with `scriptRunsParallel: 2` shows the third started after one ended; the same first case through `HandlerScriptRuns` on the compact set; for each SAP variant the ledger checks, a live case or the ledger's documented reason.
- [ ] **Step 3:** run it through the repo's live npm script (`grep -n "live" package.json` for its name; the plain runner refuses a live file); then the full `npm test` once; commit `test(script-runs): RunScripts live`.

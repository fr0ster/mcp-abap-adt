# Script runs on every channel — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One `HandlerExporterOptions.scriptRuns` option serves `RunScript` / `StopScript` /
`GetScriptRun` on `getHandlerEntries()`, `registerOnServer()` and a server given `createRegistry()`,
behind an embedder's strategy (`IScriptTools`) that narrows library tools and may add its own.

**Architecture:** The 26.2.0 `ScriptRun` / `ScriptRunOwner` stay; a run gets a second context
kind, built by the exporter, beside the server's `detachedContext`. Both contexts put one shared
front (embedder routing, the library's exclusions, the strategy, an abort check) before executing
the call as their channel executes a model's call.

**Tech Stack:** TypeScript (strict, `exactOptionalPropertyTypes`), Node 22/24, node:test,
`@modelcontextprotocol/sdk`, zod.

**Spec:** `docs/superpowers/2026-12-04-script-tools-spec.md` (binding; § numbers below are the
spec's). Goal: `docs/superpowers/2026-12-04-script-tools-goal.md`.

## Global Constraints

- No timer, timeout, step limit or memory limit anywhere; per-owner limit stays 16 (spec preamble, §7).
- Text names no consumer; MCP clients may be named (goal).
- Static types first: runtime checks only on values from outside the type system — the embedder's answer (§2.1), SAP answers, a throw.
- Dependencies from the registry only: no `file:` / `link:` / `workspace:` in any released manifest.
- Release 26.3.0; publication order `@mcp-abap-adt/lib` → `@mcp-abap-adt/script-runs` → launchers (§12).
- Refusal and failure words are the spec's §8 tables and §1 / §6 constants, verbatim; no existing words change (§8.1 L5).
- The two intended changes of §12 (the package reader follows the request signal; the abort check before the handler) are the only behaviour changes on 26.2.0 paths; identity checking stays exactly 26.2.0's (§6.2) — no new identity check anywhere.
- Never `git stash`. Never push.
- Unit tests: `npm run test:build` then `node tools/run-tests.mjs --concurrency 1 .test-build/tree/<path>.test.js`; live: `npm run test:coverage-family -- <src/…live.test.ts>`; never `node --test` directly.
- Before each commit: `npm run build`, `npm run lint:check`, `npm run test:check` green.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`.

## Review Focus

Failure modes a person would hit that the spec's tests do not yet pin — each gets a test in its task:

1. An embedder's `freshConnection` hands out pooled connections: one already owned by another run must be refused, not shared (Task 5, `factory returning a connection another run owns`).
2. An embedder tool that itself starts a run for the same caller: the nested reservation counts toward 16 and the outer call completes (Task 10, `embedder tool starting a run`).
3. `StopScript` after a script took a lock on an exporter path: the lock's session is logged off, the lock gone in SAP (Task 7, `stop after a lock releases its session`).
4. One SAP user reaching one system through a lib-built connection on one path and an injected one on another gets two owner keys (`["http",url,client]` vs `["http",url,""]`): a run is not found across them — pin the behaviour, document it (Task 10, `owner keys differ by connection kind`).
5. `RunScript`'s `[read-only]` tag is decided at construction: a strategy whose `embedderTools` is set later must not leave the tag claiming read-only (Task 7, `scope read from the strategy as captured at construction`; §2.3 capture holds).

---

### Task 1: The contract, its default and the embedder answer check

**Files:**
- Create: `src/lib/scriptRuns/scriptTools.ts`, `src/lib/readSafely.ts`
- Modify: `src/lib/adtHeaders/withAdtHeaders.ts` (import the extracted `readSafely`), `src/lib/scriptRuns/index.ts`, `src/embeddable/index.ts` (and the `@mcp-abap-adt/lib/embeddable` / `@mcp-abap-adt/core` export lists beside `IScriptRuns`)
- Test: `src/__tests__/unit/scriptRuns/scriptTools.test.ts`

**Interfaces:**
- Produces (§2.1): `ScriptCaller`, `ScriptToolAnswer` (= `CallAnswer`, re-exported under this name), `ScriptToolCall`, `ScriptToolVerdict`, `IScriptTools`, `EmbedderScriptTool`, `IEmbedderScriptTools`; `defaultScriptTools(): IScriptTools`; `readSafely(read: () => unknown): unknown` (moved, unchanged); `embedderAnswer(tool: string, raw: unknown): ScriptToolAnswer` — the §2.1 check, refusing in `` `the embedder's tool ${tool} answered something that is not a tool answer` ``; `EMBEDDER_TOOL_FAILED_WORDS(tool)` → `` `the embedder's tool ${tool} failed without an answer` ``.

- [ ] **Step 1: failing tests** — `default admits every call`, `default offers no embedder tools`; `embedderAnswer` table: valid `{content:[{type:'text',text:'a'}]}` passes; `isError: true` kept; each malformed recognised field (no `content` array, non-object entry, `type:'image'`, `text: 1`, `isError: false`) → the refusal words with the tool name and `isError: true`; a throwing getter on `content` or an entry field → refusal; a throwing getter on `isError` → accepted, no `isError`; extra keys (top level and entry) holding a function, a `bigint`, a cycle → accepted, keys absent from the result; the result `JSON.stringify`-round-trips equal. `withAdtHeaders` tests unchanged and green.
- [ ] **Step 2:** `npm run test:build && node tools/run-tests.mjs --concurrency 1 .test-build/tree/src/__tests__/unit/scriptRuns/scriptTools.test.js` — FAIL (module missing).
- [ ] **Step 3: implement** the types and functions above in `scriptTools.ts`; move `readSafely` to `src/lib/readSafely.ts` unchanged.
- [ ] **Step 4:** same command — PASS; also `.test-build/tree/src/__tests__/unit/adtHeaders` — PASS.
- [ ] **Step 5: commit** `feat(script-tools): the contract, defaultScriptTools and the embedder answer check`.

### Task 2: Start and source input forms, refusals and start failures

**Files:**
- Modify: `src/lib/scriptRuns/start.ts`, `run.ts`, `port.ts`, `identity.ts`, `src/lib/auth/serverRefusal.ts`
- Test: `src/__tests__/unit/scriptRuns/start.test.ts`, `src/__tests__/unit/scriptRuns/tools.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces (§1, §8):
  - `ScriptRunStartInput` = 26.2.0 form `| { instance; owner; script; context: (run: object) => RunContext; scripted?: ScriptedRun }`; `ScriptedRun = { readonly caller: ScriptCaller; readonly admit: IScriptTools['admit']; readonly embedder?: { readonly names: ReadonlyMap<string, EmbedderScriptTool>; readonly call: IEmbedderScriptTools['call'] } }`.
  - `ScriptRunToolsSource.source()` answers also `{ owner, context, scripted? }`; refusals `{ refused: ScriptOwnerRefusal; words?: typeof NO_RUN_CONNECTION_SOURCE_WORDS }`.
  - `ScriptOwnerRefusal` widened by `'fresh_connection_unavailable' | 'script_tool_name_conflict' | 'script_tools_unavailable'`; `ServerRefusalCode` gains the two new codes with the §8.2 words; overload `new ServerRefusal('fresh_connection_unavailable', NO_RUN_CONNECTION_SOURCE_WORDS)`.
  - `class ScriptStartFailure extends Error { constructor(words: ScriptStartWords) }`; `RunContext.sameUser` unchanged.
  - Constants: `SCRIPT_CONTEXT_UNAVAILABLE_WORDS`, `FRESH_CONNECTION_NOT_NEW_WORDS`, `NO_RUN_CONNECTION_SOURCE_WORDS` — texts from §1, §6.3, §8.2.

- [ ] **Step 1: failing tests** — the context form starts a run with a fake `RunContext`; a builder that throws → `{ state: 'failed', error.message: SCRIPT_CONTEXT_UNAVAILABLE_WORDS }`, the store's record `failed`, nothing left `starting`; `connect()` rejecting with `ScriptStartFailure(FRESH_CONNECTION_NOT_NEW_WORDS)` records those words, any other rejection `FRESH_CONNECTION_UNAVAILABLE_WORDS`; `sameUser` `false` keeps the 26.2.0 words; the port throws `ServerRefusal('fresh_connection_unavailable', NO_RUN_CONNECTION_SOURCE_WORDS)` for a refusal with words and the canonical words without; every 26.2.0 start test unchanged and green.
- [ ] **Step 2:** run both files — FAIL.
- [ ] **Step 3: implement**; the 26.2.0 snapshot form keeps calling `detachedContext`.
- [ ] **Step 4:** PASS; `.test-build/tree/src/__tests__/unit/scriptRuns` all PASS.
- [ ] **Step 5: commit** `feat(script-runs): a run built from a context, specific start failures and the new refusals`.

### Task 3: The shared front — routing, exclusions, the strategy, the abort check

**Files:**
- Create: `src/lib/scriptRuns/front.ts`
- Test: `src/__tests__/unit/scriptRuns/front.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `captureScriptTools(tools: IScriptTools, caller: ScriptCaller, map: ReadonlyMap<string, { entry: Pick<HandlerEntry,'connectionless'|'scriptExcluded'>; readOnly: boolean }>, signal: AbortSignal): Promise<ScriptedRun | { refused: 'script_tool_name_conflict' | 'script_tools_unavailable' }>` — §2.3 / §5 at start (one `list()`, names against the map, empty / repeated names, a throw; an abort throws `RequestAbortedError`, a late answer ignored).
  - `scriptedDispatch(scripted, map, name, args, signal, execute: (signal) => Promise<ScriptToolAnswer>, options: { notOfferedWords: boolean }): Promise<ScriptToolAnswer>` — §4.0 steps 1–5 in order, words from §8.3.

- [ ] **Step 1: failing tests** — `list() invoked exactly once`; conflict with a map name (a script tool and an excluded tool included) → `script_tool_name_conflict`; `''` / repeated / throwing `list` → `script_tools_unavailable`; abort during `list` → `RequestAbortedError`; an embedder name → captured `call` with `{ signal, caller }`, `admit` never asked, answer through `embedderAnswer`, a throw → `EMBEDDER_TOOL_FAILED_WORDS`, its text absent from answer and logger; unknown name → `` `${tool} is not a tool of this channel; nothing was sent` `` when `notOfferedWords`, else delegated to `execute` (26.2.0 behaviour); an excluded tool, `state_handle`, `background` → 26.2.0 words and **the strategy is never consulted**; refusal → `` `${tool} cannot be called from this script: ${words}; nothing was sent` ``; a throwing `admit` → `` `the admission of ${tool} could not decide; nothing was sent` ``, `execute` not called; a stop during a pending `admit` → `execute` not called; `admit` sees caller, converted args, `readOnly`; replacing `admit` on the strategy after capture changes nothing, a change of state `admit` reads is seen.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: commit** `feat(script-tools): one front for every run context`.

### Task 4: `wrapEntry` — one answer conversion, the request signal, the last check (§12's two changes)

**Files:**
- Modify: `src/lib/toolResult.ts` (`plainToolAnswer`), `src/lib/handlers/base/BaseHandlerGroup.ts` (use it), `src/lib/handlers/HandlerExporter.ts` (`wrapEntry`)
- Test: `src/__tests__/unit/exporterWrapEntrySignal.test.ts`

**Interfaces:**
- Produces: `plainToolAnswer(settled: { result: ToolResultLike } | { thrown: unknown }): ScriptToolAnswer` (§4.1 M5); an internal `wrapEntry(entry, invoke?: (call, context, args) => Promise<ToolResultLike>)` — `invoke` runs where `original` ran, after the last abort check.

- [ ] **Step 1: failing tests** — the package reader receives `currentRequestSignal()` inside a scope, a never-aborting signal outside; an entry called inside an aborted scope ends `The request was cancelled.` before its handler (the handler spy not called), outside any scope it runs as today; a stop while the system-context resolver is pending, and while an access check is pending → handler never invoked; `registerOnServer` answers unchanged (existing `exporterRegistryOnServer` tests green).
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: commit** `feat(exporter): one answer conversion; wrapped entries follow the request signal`.

### Task 5: The run's connections — the run-scoped factory

**Files:**
- Modify: `src/lib/packageSessions.ts` (extract the shared acquisition)
- Create: `src/lib/scriptRuns/runConnections.ts`
- Test: `src/__tests__/unit/scriptRuns/runConnections.test.ts`, `src/__tests__/unit/packageSessions.test.ts`

**Interfaces:**
- Produces:
  - `acquireFreshConnection(from, logger, obtain: () => Promise<IAbapConnection>, born?)` — §6.3's steps (latches, kind of `from`, `own()`, `bornOrEnded`, `connectedOrClosed`, late arrival closed); `openFreshConnection` uses it unchanged in behaviour.
  - `runConnectionSource(run: object, from: IAbapConnection, factory?: (from) => Promise<IAbapConnection>, logger): { open(): Promise<IAbapConnection>; attach(own: IAbapConnection): void; drop(): void }` — the run-scoped source, never registered on `from`.

- [ ] **Step 1: failing tests** — first connection from the factory of another user → 26.2.0 `script_owner_mismatch` words, nothing more compared (another system or client with the same user starts; a replacement is not checked — `detachedContext.take` unchanged); factory returning `from` → `FRESH_CONNECTION_NOT_NEW_WORDS`, `from` untouched (no `disconnect`); **factory returning a connection another run owns** → the same words (Review Focus 1); stop while the factory is pending → the late connection closed; a lock session opened from the run's main connection comes from the run-scoped factory and `from` has no registered factory; `openFreshConnection` tests unchanged and green.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; `.test-build/tree/src/__tests__/unit/scriptRuns` PASS.
- [ ] **Step 5: commit** `feat(script-runs): the run-scoped connection source`.

### Task 6: The exporter's run context and caller

**Files:**
- Create: `src/lib/scriptRuns/exporterContext.ts`
- Test: `src/__tests__/unit/scriptRuns/exporterContext.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `exporterCaller(connection): Promise<{ owner: ScriptRunOwnerKey; caller: ScriptCaller } | { refused: ScriptOwnerRefusal; words?: … }>` — §6.1 exporter rows (lib-built: `adtSystemKey` + client; else `["http", <URL>, ""]`, client `''`; no URL → `script_runs_unavailable`, no stated-system fallback; no user / `404` → `script_owner_unknown`; another failure thrown as it came).
  - `exporterRunContext(input: { entries: ReadonlyMap<string, HandlerEntry /* wrapped */>; scripted: ScriptedRun; source: ReturnType<typeof runConnectionSource>; exporter: { logger; strategies; systemType } }): (run: object) => RunContext` — §4.1: main connection (Task 5 take), `InstanceState` with `NO_IDLE_BOUND`, run `HeldLocks`, `runAsOwner(run)`, active-tool key, `runWithRequestSignal(signal)`, `scriptedDispatch` with `notOfferedWords: true`, long reads by `isLongTool(name) && isLongRead(name, args)` through `runLongCall` with `throwIfRequestAborted(signal)` in its callback, answers by `plainToolAnswer`.

- [ ] **Step 1: failing tests** — caller rows above; a schema refusal and `system_type_required` reach the script in `plainToolAnswer`'s words, never `DISPATCH_FAILED_WORDS`; a long read opens its own run-owned connection and logs it off; a stop while that connection is acquired → handler never invoked, connection logged off; `HandlerGet` `UNIT_TEST` and `ACTIVATION_STATUS` execute on the main connection without `runLongCall`; the access checks still refuse an admitted call; a SAP session ending replaces the main connection on the next call and the run goes on.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: commit** `feat(exporter): a run's context without a server`.

### Task 7: `HandlerExporterOptions.scriptRuns` and `getHandlerEntries()`

**Files:**
- Modify: `src/lib/handlers/HandlerExporter.ts`, `src/lib/handlers/groups/ScriptRunHandlersGroup.ts` (scope argument reused)
- Test: `src/__tests__/unit/exporterScriptRuns.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 6.
- Produces: `HandlerExporterOptions.scriptRuns?: { owner: ScriptRunOwner; tools: IScriptTools; freshConnection?: (from: IAbapConnection) => Promise<IAbapConnection> } | undefined` (§3); the three full-name entries in `getHandlerEntries()` whose `call` builds the `scriptRuns` port from `context.connection` (caller, owner key, the context form, `script_tools_unavailable` / conflict, `fresh_connection_unavailable` with `NO_RUN_CONNECTION_SOURCE_WORDS` before reservation when neither a sibling record nor `freshConnection`); start signal `currentRequestSignal()` else never-aborting (§4.4); the map = the handed-out entries (§4.0); scope `reads` only when every mapped tool is read-only and `embedderTools` is absent.

- [ ] **Step 1: failing tests** — without `scriptRuns` no script entry; with it exactly `RunScript`, `StopScript`, `GetScriptRun`; a denied `RunScript` removes only it; `[read-only]` rule, and **scope read from the strategy as captured at construction** (Review Focus 5); a script searching and reading through the entries returns its result; another caller's handle → `script_run_not_available`; no stated principal asked; **stop after a lock releases its session** (Review Focus 3: the lock session's `disconnect` observed); `killAll()` ends the run `host_shutdown`; no `session_closed` path exists.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: commit** `feat(exporter): scriptRuns — the script tools on getHandlerEntries`.

### Task 8: `registerOnServer()` serves them

**Files:**
- Modify: `src/lib/handlers/HandlerExporter.ts` (`registerScriptTools`, the map recorded at registration)
- Test: `src/__tests__/unit/exporterRegistryOnServer.test.ts` (extend), `src/__tests__/unit/exporterScriptRunsOnServer.test.ts`

**Interfaces:**
- Produces: `registerOnServer(server, provider)` unchanged in signature; with `scriptRuns` it registers the three after the other tools through `registerScriptTools` (not `registerOneTool`), each run in `runWithRequestSignal(extra.signal, …)`; map = the tools that registration listed (`listedTool` for the exporter's kind).

- [ ] **Step 1: failing tests** (an in-process MCP client) — setting only `scriptRuns` lists the three; `createRegistry().registerAllTools()` lists none; a duplicate name → the three removed (`RegisteredTool.remove()`), throws `a script tool could not be registered: the server already has a tool of its name`, the others stay; a tool the exporter's kind does not list is not dispatched (`not a tool of this channel`); the provider is asked for the three tools' calls, never for a script's call; an abort of the client's request while `list()` is pending → `The request was cancelled.`, nothing reserved; a run started via `getHandlerEntries()` is read and stopped here.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: commit** `feat(exporter): registerOnServer serves the script tools`.

### Task 9: A server given the exporter's registry; the deprecated option

**Files:**
- Modify: `src/lib/handlers/registry/*` (`IHandlersRegistry.scriptRunConfiguration?()`), `HandlerExporter.ts` (`ExportedRegistry`), `src/embeddable/BaseMcpServer.ts` (`scriptRunStrategy` option; `scriptRunSource` produces `scripted` with the §6.1 server caller; `withScriptRunTools` no fallback when a configuration is present), `src/lib/scriptRuns/dispatcher.ts` (the front before `admitAndExecute`, `notOfferedWords` only with a strategy), `src/embeddable/EmbeddableMcpServer.ts` (module-level `createDefaultRegistry`, configuration read before `super()`, precedence, warn line, `@deprecated` JSDoc)
- Test: `src/__tests__/unit/scriptRuns/embedder.test.ts` (extend), `src/__tests__/unit/scriptRuns/serverStrategy.test.ts`

**Interfaces:**
- Produces: `scriptRunConfiguration?(): { owner: ScriptRunOwner; tools: IScriptTools } | undefined`; `BaseMcpServer` option `scriptRunStrategy?: IScriptTools | undefined`; warn words `scriptRuns is deprecated and not read: the registry carries the script runs of its HandlerExporter`.

- [ ] **Step 1: failing tests** — an exporter registry's strategy refuses on the server; an embedder tool is reachable (the 26.2.0 "registry's own tools" limit lifted); caller on an injected connection = SAP user, owner key = principal; injected with no URL and a stated `system` keeps its owner and gets a caller; both given → the registry's owner used, the warn line once; both given and the three denied → none listed, no fallback; the deprecated option alone → 26.2.0 tests unchanged and green; without `handlersRegistry` the default registry is built before `super()` and is the one registered; the principal still keys the owner.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; `.test-build/tree/src/__tests__/unit/scriptRuns` and `server-runtime` script-run tests PASS.
- [ ] **Step 5: commit** `feat(server): the exporter's script runs on a server; scriptRuns deprecated`.

### Task 10: Parity and cross-path lifecycle

**Files:**
- Test: `src/__tests__/unit/scriptRuns/channelParity.test.ts`

- [ ] **Step 1: tests** — one table of script calls (allowed, unknown, excluded, refused by the strategy, refused by an access check, an embedder tool, an embedder `isError` answer) answers the same on the three paths, except the unknown name on the 26.2.0 server path; `defaultScriptTools()` verdicts hold on all three; **embedder tool starting a run** (Review Focus 2: the nested reservation counts, the outer call answers); **owner keys differ by connection kind** (Review Focus 4: a run started over a lib-built connection is `script_run_not_available` over an injected one of the same URL and user); a SAP session ending does not end a run on any path; `killAll()` reaches runs of every path.
- [ ] **Step 2:** run — fix only the task that owns a failing row (no new behaviour here); PASS.
- [ ] **Step 3: commit** `test(script-tools): parity across the three channels`.

### Task 11: Docs

**Files:**
- Modify: `docs/user-guide/SCRIPT_RUNS.md`, `src/embeddable/docs/ARCHITECTURE.md`, `docs/architecture/HANDLER_EXPORTER.md`, `docs/architecture/ARCHITECTURE.md`, `docs/user-guide/ACCESS_RESTRICTIONS.md`, `docs/user-guide/HANDLERS_MANAGEMENT.md`, `README.md` (embedder section), `CHANGELOG.md` (`[26.3.0]`, dated, the two intended changes listed as such, a migration note from `EmbeddableMcpServer.scriptRuns`)

- [ ] **Step 1:** write what §11 lists — including: the factory's contract as a documented expectation, the library checking only 26.2.0's first SAP user, an authorization failure answered as it comes; no stated-system fallback on the exporter paths; one technical user = one owner per system and client; owner keys differ by connection kind (Review Focus 4); the shutdown is the host's (`killAll()`); a SAP session ending is not a run's end. No consumer named.
- [ ] **Step 2:** `npm run test:build && node tools/run-tests.mjs --concurrency 1 .test-build/tree/src/__tests__/unit/descriptions` and any docs guard tests — PASS.
- [ ] **Step 3: commit** `docs(26.3.0): script runs on every channel — user guide, embedder, access, architecture, README, CHANGELOG`.

### Task 12: Live tests (written here, run by the controller)

**Files:**
- Create: `src/__tests__/integration/coverage/scriptTools.live.test.ts`

- [ ] **Step 1:** per path (`getHandlerEntries()` directly, `registerOnServer()` behind an in-process MCP client, `EmbeddableMcpServer` with `createRegistry()`), on the on-premise and the cloud test systems: a script that searches a package, reads two classes' outlines and returns their method counts; a script that also calls an embedder tool; a strategy refusing a write tool; on premise, a write under a lock the script takes and releases. A suite skips with its reason in its title where its system is not configured.
- [ ] **Step 2:** `npm run test:check` green; hand the run to the controller: `npm run test:coverage-family -- src/__tests__/integration/coverage/scriptTools.live.test.ts`.
- [ ] **Step 3: commit** `test(script-tools): live on both systems`.

### Task 13: Release 26.3.0 and the working documents leave

**Files:**
- Modify: every `package.json` that says `26.2.0` (root and each package, internal ranges `^26.3.0`), `server*.json`, `docker/Dockerfile.inspect.*`, `package-lock.json` (regenerated by `npm install`, never hand-edited)
- Delete: `docs/superpowers/2026-12-04-script-tools-{goal,spec,plan}.md`
- Create: `docs/superpowers/PR-NOTES-script-tools.md` only if items remain open (moved into the PR description before the release, then deleted)

- [ ] **Step 1:** bump; `git grep -n '26\.2\.0' -- ':!CHANGELOG.md' ':!docs'` answers nothing; the lockfile has no `"link": true` but the workspace siblings and no `file:`.
- [ ] **Step 2:** `npm run build`, `npm run lint:check`, `npm run test:check`, `npm test` — PASS.
- [ ] **Step 3: commit** `chore(release): 26.3.0`; then `docs: the script-tools goal, spec and plan leave — implemented`.

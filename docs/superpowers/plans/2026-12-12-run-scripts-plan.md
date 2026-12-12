# RunScripts and a configurable readOnlyHint — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One synchronous tool call runs several scripts in parallel (queued at the session's run limit), and `readOnlyHint` becomes a configurable annotation with an honest default.

**Architecture:** The process's `ScriptRunOwner` gains a per-session FIFO queue: a start refused at the store's limit waits until a run of its session ends, then reserves again. `RunScripts` / `HandlerScriptRuns` resolve every script, start each through that queue in input order, and answer when all ended. `readOnlyHint` is a field of a tool definition (set on the read-only run definitions) that an operator's pattern list replaces; every `registerStructuredTool` site passes it as `annotations`.

**Tech Stack:** TypeScript, zod, `@modelcontextprotocol/sdk`, node:test (`npm run test:build` + `node tools/run-tests.mjs --concurrency 1 <files>`).

**Spec:** `docs/superpowers/specs/2026-12-12-run-scripts-design.md`

## Global Constraints

- No regex in production code; no `any`; no `as` casts to dodge types; no timers or TTLs; no limits of our own.
- Static types first; runtime checks only for data from outside the type system (tool arguments, config).
- `RunScript` keeps its answer at the limit (`script_run_limit`); only `RunScripts`' runs queue.
- The store contract `IScriptRuns` does not change.
- A script cannot call `RunScripts` / `HandlerScriptRuns` (excluded from scripts).
- No time bounds in tests or runners; low memory: targeted test files only, the full `npm test` once at the end.
- zsh does not split words: use `bash -c` for file lists.
- Never `git stash`, never `--no-verify`, never commit `.superpowers/`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`.
- Docs consumer-agnostic (no named consumer of lib); clients (Codex, Claude Code, Cline, Gemini CLI) may be named in the client table.

## Review Focus

1. A place freed by a single `RunScript` (not a `RunScripts` run) wakes the queue head — the queue listens to every run of the session, not only its own.
2. A queued start woken but refused again (another `RunScript` took the place first) stays at the head, not the tail.
3. Cancelling while a run is between "place reserved" and "started" leaves no orphan run: it is stopped, never left running unanswered.
4. Two `RunScripts` calls in one session share one FIFO: the second call's first run does not overtake the first call's queued runs.
5. The session ending while runs are queued answers them `not_started`, with no promise left pending.

---

### Task 1: The owner's per-session queue

**Files:**
- Modify: `src/lib/scriptRuns/owner.ts` (new method, queue state), `src/lib/scriptRuns/start.ts` only if a hook for "a run of key K ended, its place freed" is missing
- Test: `src/__tests__/unit/scriptRuns/queuedStart.test.ts` (use `runHarness.ts`)

**Interfaces:**
- Produces: `ScriptRunOwner.startQueued(input: ScriptRunStartInput, signal: AbortSignal): Promise<StartAnswer | QueuedRefusal>` where `type QueuedRefusal = { readonly refused: 'shutdown' } | { readonly notStarted: 'cancelled' | 'shutdown' | 'session_ended' }`; exported from `scriptRuns/index.ts`.
- Behaviour: calls `startScriptRun`; on `{ refused: 'script_run_limit' }` the caller waits in the FIFO of `input.runs.key`; it is woken when a run of that key ends **after the store's `finish` settled** (the place is free only then), and reserves again; refused again → it stays at the head. An abort of `signal`, the host shutdown, or the session's end takes a waiter out and answers `notStarted`.

- [ ] **Step 1: Write failing tests** in `queuedStart.test.ts`, a store with limit 1:
  - `a start past the limit waits and starts when the running run ends` — second `startQueued` is pending until the first run ends, then answers a `StartAnswer` with a new handle.
  - `waiters start in FIFO order` — three queued; ending runs one by one starts them in call order.
  - `a place freed by a plain start's run wakes the head` (Review Focus 1).
  - `a woken waiter refused again keeps the head` (Review Focus 2): the place is taken by a `start()` between wake and reserve; the waiter starts on the next end, before a later waiter.
  - `an abort takes the waiter out` → `{ notStarted: 'cancelled' }`, store shows no extra reservation.
  - `the session's end answers its waiters` → `{ notStarted: 'session_ended' }` (Review Focus 5); the shutdown → `{ notStarted: 'shutdown' }`.
- [ ] **Step 2: Run** `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 .test-build/__tests__/unit/scriptRuns/queuedStart.test.js'` — expect FAIL (`startQueued` missing).
- [ ] **Step 3: Implement `startQueued`** in `owner.ts`: a `Map<SessionKey, Waiter[]>`; wake on the end of any held run of the key (hook where `kept` / the run's terminal record settles); the end-session path (`cutBy` / the session end the owner already handles) and the shutdown registry answer and clear the key's waiters. No timer.
- [ ] **Step 4: Run** the same command — PASS; then the existing `start.test.js`, `stateMachine.test.js`, `cleanup.test.js` — still PASS.
- [ ] **Step 5: Prove load-bearing:** break FIFO (push to front) and the after-finish wake (wake before finish) one at a time; each turns a test red; revert.
- [ ] **Step 6: Commit** `feat(script-runs): a start past the session's limit waits for a place`.

### Task 2: The port and the RunScripts answer

**Files:**
- Modify: `src/lib/scriptRuns/port.ts` (`ScriptRunTools.startQueued`), `src/lib/scriptRuns/answers.ts`
- Test: `src/__tests__/unit/scriptRuns/runScripts.test.ts`

**Interfaces:**
- Consumes: Task 1's `startQueued`.
- Produces: `ScriptRunTools.startQueued(script: string, args: JsonObject | undefined, signal: AbortSignal): Promise<StartAnswer | QueuedRefusal>`; `answerScriptsStarted(context: HandlerContext, source: { runs: readonly RunScriptsItem[] }): Promise<ScriptRunToolAnswer | FailureAnswer>` with `type RunScriptsItem = { script?: string; script_uri?: string; args?: JsonObject }` (exactly one of `script`, `script_uri`, checked by the schema).
- Answer: `{ runs: [ … ] }` in input order; each item is `runDocument(handle, ended)` for a started run, or `{ state: 'not_started', reason: 'cancelled' | 'shutdown' | 'session_ended' }`.

- [ ] **Step 1: Write failing tests:**
  - `runs start in parallel` — three scripts each awaiting a shared gate: all three are running before the gate opens.
  - `the answer keeps input order` — runs ending in reverse order answer in input order.
  - `one failure keeps the rest` — run 2 throws; runs 1 and 3 answer their results, run 2 `failed`.
  - `past the limit the rest queue` — limit 2, three runs: no refusal, the third starts after one ends, all three answered.
  - `an unreadable script_uri refuses the whole call` — `resource_not_available` naming item index `1`; the store shows no reservation.
  - `cancelling stops the started and dequeues the rest` — limit 1, abort while run 1 runs: run 1 `stopped`, runs 2–3 `not_started` `cancelled` (Review Focus 3: also abort at the moment a reservation just succeeded → that run ends `stopped`, none left running).
  - `two calls share one queue` (Review Focus 4).
- [ ] **Step 2: Run** the file — FAIL.
- [ ] **Step 3: Implement:** resolve every script first (`readScript`), then start item by item in input order through `startQueued` (the next item is asked only once the previous got a place or was answered), collect each `ended()`, await all. The request's signal comes from the handler's context (`currentRequestSignal()` / the signal the port already receives); on abort: stop every started, not ended run through the port's `stop`, and the queued answer `not_started`.
- [ ] **Step 4: Run** — PASS. Break "resolve first" (resolve lazily) → the unreadable-uri test goes red; revert.
- [ ] **Step 5: Commit** `feat(script-runs): several runs in one call, answered when all ended`.

### Task 3: The tools RunScripts and HandlerScriptRuns

**Files:**
- Create: `src/handlers/script_run/handleRunScripts.ts`, `src/lib/compact/scriptRuns/handleHandlerScriptRuns.ts`
- Modify: `src/lib/handlers/groups/ScriptRunHandlersGroup.ts`, `src/lib/compact/scriptRuns/group.ts`, `src/lib/scriptRuns/tools.ts` (`SCRIPT_RUN_TOOL_NAMES` + `'RunScripts'`, `'HandlerScriptRuns'`; `startsScriptRun` true for both), `tools/tool-search.json` (an entry each), the tool-count/listing pins the existing tests keep (find with `grep -rn "HandlerScriptRun" src/__tests__`)
- Test: `src/__tests__/unit/scriptRuns/tools.test.ts` (extend), `src/__tests__/unit/scriptRuns/eligibility.test.ts` (extend)

**Interfaces:**
- Consumes: Task 2's `answerScriptsStarted`, `RUN_SCRIPT_SCHEMA`'s item fields.
- Produces: `RUN_SCRIPTS_SCHEMA = z.object({ runs: z.array(item).min(1) })`, item = RunScript's `script` / `script_uri` / `args` (same describe texts, same exactly-one refine), no `wait`; `TOOL_DEFINITION` / `READ_ONLY_TOOL_DEFINITION` for both tools, read-only variants tagged `read-only` as RunScript's are.
- Description (core): purpose "Runs several JavaScript programs in parallel in QuickJS, each with its own sessions of the MCP tools, and answers once all have ended." plus the notes RunScript carries, plus: "Runs past the session's limit of runs wait for a place, in order; none is refused for it. Cancelling the call stops its runs." Compact via `compactOf`.

- [ ] **Step 1: Write failing tests:** both tools listed wherever `RunScript` / `HandlerScriptRun` are (every set with an owner, `reads` scope included); both excluded from scripts (`mcp.call('RunScripts', …)` refused as `RunScript` is); `runs: []` refused by the schema; an item with both `script` and `script_uri` refused; the parallelCalls note present (`startsScriptRun`); tiny's model ceiling (`toolAccess`) includes both.
- [ ] **Step 2: Run** the files — FAIL.
- [ ] **Step 3: Implement** the definitions and handlers (each calls `answerScriptsStarted`), add them to both groups with `createsState: true` and `connectionless: true` as RunScript's entry has, the names to `tools.ts`, the tool-search entries (keywords `run scripts`, `parallel`, `several scripts`; semantic sentence from the purpose).
- [ ] **Step 4: Run** the touched test files and the tool-search / description suites (`grep -rln "tool-search" .test-build/__tests__` for the list) — PASS.
- [ ] **Step 5: Commit** `feat(script-runs): RunScripts and HandlerScriptRuns`.

### Task 4: readOnlyHint — definition default, operator list, registration

**Files:**
- Modify: the tool definition type (`src/lib/handlers/interfaces.ts`: `readOnlyHint?: true`), the read-only definitions of `RunScript`, `RunScripts`, `HandlerScriptRun`, `HandlerScriptRuns` (`readOnlyHint: true`), `src/lib/structuredAnswers/registration.ts` (`annotations?: { readOnlyHint: true }` in `config`, passed to `server.registerTool`), the three call sites (`BaseHandlerGroup.ts:198`, `BaseMcpServer.ts:2754`, `HandlerExporter.ts:1523`), `src/lib/config/IServerConfig.ts` and a new `src/lib/config/readOnlyHint.ts`, the exporter and embeddable options
- Test: `src/__tests__/unit/annotations/readOnlyHint.test.ts`

**Interfaces:**
- Produces: `parseReadOnlyHintList(raw: string): readonly ToolPattern[]` (same tool-name pattern syntax as deny lists: exact name, `prefix*`, `*`; a value pattern `Tool.VALUE` refused with an error naming it); `readOnlyHintOf(definition, list: readonly ToolPattern[] | undefined): boolean` — `list === undefined` → `definition.readOnlyHint === true`; otherwise whether a pattern matches the name; an empty list → `false`.
- Config: CLI `--read-only-hint-actions`, env `MCP_READ_ONLY_HINT_ACTIONS`, YAML `annotations.read-only-hint` (list or comma string, as `script-only-actions` takes); lib option `toolAnnotations?: { readOnlyHint?: readonly string[] }` on `HandlerExporter` and the embeddable server options, parsed once at construction.

- [ ] **Step 1: Write failing tests:** default per set — `RunScript`/`RunScripts` annotated in core-ro, `HandlerScriptRun`/`HandlerScriptRuns` in compact-ro, none in core / compact (read from `tools/list` of a real `McpServer` over an in-memory transport); an empty list → no tool annotated in core-ro; `GetClass,Run*` → those annotated in core, nothing else; `HandlerGet.CLASS` refused at parse; CLI, env and YAML give the same list; the exporter option gives the same list; tools without a match carry no `annotations` key.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the parse (plain character code, reuse the deny-list tool-pattern matcher), the field, the three registration sites.
- [ ] **Step 4: Run** — PASS; break the empty-list rule (treat as undefined) → its test red; revert.
- [ ] **Step 5: Commit** `feat(annotations): readOnlyHint from the definition or the operator's list`.

### Task 5: Docs and CHANGELOG

**Files:**
- Modify: `docs/user-guide/SCRIPT_RUNS.md`, the configuration reference that lists `--script-only-actions` (find with `grep -rln "script-only-actions" docs README.md`), `src/embeddable/docs/ARCHITECTURE.md` (the lib option), `CHANGELOG.md` (Unreleased → Added)

- [ ] **Step 1:** SCRIPT_RUNS.md: RunScripts / HandlerScriptRuns — input, answer, queue at the limit (FIFO, no refusal, no timer, the wait that ends only by cancel / `StopScript` / session end), cancelling, when to prefer it over several `RunScript` calls.
- [ ] **Step 2:** a "Parallel calls by client" table: Codex (`readOnlyHint`, or `supports_parallel_tool_calls` in `config.toml` for the write sets), Claude Code (`readOnlyHint` only), Cline (`maxParallelToolCalls`), Gemini CLI (always parallel).
- [ ] **Step 3:** read-only-hint config examples (YAML, CLI, env, lib option) and the warning: a writing tool in the list drops approval prompts in some clients and lets Claude Code retry it after a disconnect.
- [ ] **Step 4:** CHANGELOG Added: the two tools, the queue, the setting, the lib option.
- [ ] **Step 5: Commit** `docs: RunScripts and readOnlyHint`.

### Task 6: Live check (controller runs it)

- [ ] **Step 1:** ping `http://127.0.0.1:8000/sap/public/ping`; test user only; one on-premise run at a time.
- [ ] **Step 2:** a live test beside `src/__tests__/integration/coverage/scriptRuns.live.test.ts`: one `RunScripts` call with three read scripts on separate keys (each reads one object), answering three ended runs with results; a second case, only where the live host's store takes a run limit (check the test helper that builds it), with the limit at 2 shows the third run queued then answered; otherwise the queue stays covered by Tasks 1–2.
- [ ] **Step 3:** run it; full `npm test` once; commit `test(script-runs): RunScripts live`.

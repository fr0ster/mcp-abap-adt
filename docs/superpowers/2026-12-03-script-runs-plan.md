# Script runs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A model hands a JavaScript script to `RunScript`; it runs in a QuickJS child process and
reaches only the session's tools through `mcp.call`, admitted exactly as a model's call;
`GetScriptRun` / `StopScript` read and stop it by handle.

**Architecture:** A run is a background run of its own kind with a detached execution context
(own connection, state, held locks, dispatcher) owned by `ScriptRunOwner`; a child process runs
QuickJS with a job pump and a one-message-at-a-time IPC; every script call runs through one
admission-and-execution function extracted from `BaseMcpServer`, shared with the model's call.

**Tech Stack:** TypeScript, Node 22/24, `child_process.fork`, `quickjs-emscripten-core` +
`@jitl/quickjs-wasmfile-release-sync` 0.32.0, zod, node:test.

**Spec:** `docs/superpowers/2026-12-03-script-runs-spec.md` (goal:
`docs/superpowers/2026-12-02-script-runs-goal.md`). The spec is binding; section numbers below
are the spec's.

## Global Constraints

- No timeout, no step limit, no memory limit anywhere; no timer of the server's (spec §0, §3.3).
- Limit `16` runs per owner, counting reserved, starting, running and kept (§5.1).
- Owner = `{ system, client, user }`, `user` the SAP user the connection authenticates as
  (`src/lib/systemInformation.ts` `user`, from SAP's answer), never a stated responsible;
  embedder: the injected connection's system, client `''`, the embedder-stated principal (§5.1).
- The handle is an identifier: every get/stop/discard checks the owner first; unknown and
  foreign answer the same `script_run_not_available` (§5.1).
- Exact refusal/state codes: `script_runs_unavailable`, `script_owner_unknown`,
  `script_run_limit`, `script_run_not_available`, `script_run_discard_failed`,
  `fresh_connection_unavailable`, `script_runner_unavailable`, `script_owner_mismatch`; states
  `starting|running|finished|failed|stopped`; `stopped_by` `stop|session_closed|host_shutdown`
  (§2, §4).
- QuickJS pinned exactly `0.32.0` (`quickjs-emscripten-core`, `@jitl/quickjs-wasmfile-release-sync`),
  only in `@mcp-abap-adt/script-runs`; `@mcp-abap-adt/lib` has no QuickJS dependency (§3.6).
- Fork: `execArgv` explicit (permission flags + resolved read grant, nothing inherited), `env: {}`,
  `cwd` the runner package dir, `stdio: ['ignore','ignore','ignore','ipc']`, `serialization: 'json'`
  (§3.2).
- One JSON rule for every crossing value; an unrepresentable value is an error naming its path
  (`$.items[3].size`); top-level `undefined` result = finished without `result` (§3.4).
- `mcp.call` resolves to the tool's MCP result as it is, never rejects for `isError`; calls
  serialised, one in flight (§3.4).
- Registry-only dependencies; publication order lib → script-runs → launchers (§3.6).
- Tests: `npm run test:build` then `node tools/run-tests.mjs --concurrency 1 <.test-build/tree/…test.js>`;
  live: `npm run test:coverage-family -- <src/…test.ts>`; never `node --test` directly; never
  `git stash`.
- Docs and descriptions name no consumer (consumer-agnostic rule).

## Review Focus

- A script whose result contains a `Date` or a class instance with `toJSON`: converted per
  JSON.stringify, not refused (Task 2 test `toJSON honoured`).
- A script that never awaits and loops `while(true){}` before its first call: `StopScript` ends it
  and the child is gone (Task 6 test `stop a computing script`).
- Two `RunScript` calls racing at 15 kept runs: exactly one reserves (Task 1 test
  `concurrent reserve at the limit`).
- An HTTP instance evicted mid-run: the script's next `mcp.call` still answers (Task 6 test
  `dispatch after eviction`).
- A model on a session whose deny list removes `UpdateClass` writes a script calling it: refused
  exactly as the model would be (Task 4 parity table row `denied tool`).

---

### Task 1: The contract and the in-memory store

**Files:**
- Create: `src/lib/scriptRuns/contract.ts` (`IScriptRuns`, types), `src/lib/scriptRuns/index.ts`;
  export from `@mcp-abap-adt/lib/embeddable` beside `IBackgroundRuns`
- Create: package `script-runs/` (layout of `background-runs-memory/`: package.json
  `@mcp-abap-adt/script-runs` 26.1.0 for now, tsconfig, `src/index.ts`,
  `src/InMemoryScriptRuns.ts`); wire it into the root build/lint/test scripts and `prebuild`
  like `background-runs-memory`
- Test: `script-runs/src/__tests__/InMemoryScriptRuns.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface ScriptRunOwnerKey { system: string; client: string; user: string }
  type ScriptRunState = 'starting'|'running'|'finished'|'failed'|'stopped';
  interface ScriptRunAnswer { state: ScriptRunState; started_at: string; ended_at?: string;
    stopped_by?: 'stop'|'session_closed'|'host_shutdown'; result?: unknown;
    error?: { message: string; stack?: string }; calls: number; log: string[];
    cleanup_failures?: string[]; store_failure?: string }
  interface IScriptRuns {
    reserve(owner: ScriptRunOwnerKey, startedAt: string): Awaitable<{ handle: string } | { refused: 'limit'; limit: number }>;
    begin(handle: string): Awaitable<void>;          // starting → running
    release(handle: string): Awaitable<void>;        // drop a reservation that never committed (not used after begin)
    finish(handle: string, answer: ScriptRunAnswer): Awaitable<'kept'|'refused'>;
    get(handle: string, owner: ScriptRunOwnerKey): Awaitable<ScriptRunAnswer | undefined>;
    list(owner: ScriptRunOwnerKey): Awaitable<{ handle: string; state: ScriptRunState; started_at: string; ended_at?: string }[]>;
    discard(handle: string, owner: ScriptRunOwnerKey): Awaitable<'discarded'|'not-available'|'refused'>;
  }
  const SCRIPT_RUNS_PER_OWNER = 16;
  class InMemoryScriptRuns implements IScriptRuns { constructor(options?: { prefix?: string }) }
  ```
- [ ] **Step 1: Failing tests** — `reserve` returns a 32-hex handle after the prefix; the 17th
  reserve of one owner is `{ refused: 'limit', limit: 16 }` counting reserved, running and kept;
  **`concurrent reserve at the limit`** (15 kept, two reserves in one tick → exactly one handle);
  another owner's handle reads `undefined` / `not-available` everywhere; `list` per owner;
  `discard` accepts any state; `finish` of a reserved and of a running run; kept after `finish`
  until `discard`.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: Run, pass; `npm run build`,
  `lint:check`, `test:check`.**
- [ ] **Step 5: Commit** — `feat(script-runs): the contract and the in-memory store`.

### Task 2: The runner (child side)

**Files:**
- Create: `script-runs/src/runner/{runner.ts, pump.ts, json.ts, wire.ts, parentCheck.ts}`; add the
  two QuickJS dependencies pinned `0.32.0` to `script-runs/package.json`
- Test: `script-runs/src/__tests__/runner.test.ts` (forks the built runner with a test parent
  speaking the wire)

**Interfaces:**
- Produces: the runner module path `require.resolve('@mcp-abap-adt/script-runs/runner')`
  (an `exports` entry); wire types in `script-runs/src/runner/wire.ts`:
  `ParentToChild = { type:'start'; script: string } | { type:'answer'; id: number; result: McpResult }`,
  `ChildToParent = { type:'ready' } | { type:'call'; id; name; args; log: string[] } |
  { type:'done'; result?: unknown; log } | { type:'failed'; error: { message; stack? }; log }`;
  `toJsonValue(value, path = '$'): JsonValue | { error: string }` (the one JSON rule, implemented
  over guest handles, not via QuickJS dumping).
- [ ] **Step 1: Failing tests** (§3.3–3.5, §9 Runner): JSON result; throw → `failed` with
  message and stack; `undefined` result → `done` without `result`; each unrepresentable kind
  (nested `undefined`, function, symbol, bigint, NaN, ±Infinity, cycle) → error naming the path;
  **`toJSON honoured`** (`Date` → ISO string); `console.log` lines arrive with the next `call` and
  with `done`; `mcp.call` resolves an `isError` result without throwing; a top-level promise
  settled while jobs are queued ends the run; a pending-forever promise sends nothing more; a
  malformed parent message → `failed` with fixed words; `require`, `process`, `setTimeout`,
  `import()` are not reachable; a second `call` is not sent while one is in flight (unawaited
  calls queue in order); the parent's death ends the child while waiting (`disconnect`) and while
  computing (interrupt handler + `ppid` / `kill(pid,0)` on Windows).
- [ ] **Step 2: Run, fail. Step 3: Implement** — evaluate the body as an async function, pump
  `executePendingJobs(1)` and inspect the top-level promise after evaluation and after each job;
  `mcp.call` via `context.newPromise()`; dispose every handle; the interrupt handler only checks
  the parent. **Step 4: Run, pass.**
- [ ] **Step 5: Commit** — `feat(script-runs): the QuickJS runner`.

### Task 3: The launch

**Files:**
- Create: `script-runs/src/launch.ts`
- Test: `script-runs/src/__tests__/launch.test.ts`

**Interfaces:**
- Produces: `launchRunner(): ChildProcess` and `launchConfiguration(): { modulePath: string;
  execArgv: string[]; options: ForkOptions }` — the permission flag chosen by
  `process.allowedNodeEnvironmentFlags` (`--permission`, else `--experimental-permission`), the
  read grant as `--allow-fs-read=<dir>` for each directory `require.resolve` finds for the runner
  package, `quickjs-emscripten-core`, `@jitl/quickjs-wasmfile-release-sync` (its `.wasm`) and their
  dependencies; nothing else in `execArgv`.
- [ ] **Step 1: Failing tests** — the exact configuration (§3.2); `execArgv` never contains the
  parent's flags (run the test with `--inspect`-free and with an injected parent flag); a real
  launch runs a script under the flags and the child cannot write a file, fork or start a worker.
- [ ] **Steps 2–4: fail, implement, pass. Step 5: Commit** — `feat(script-runs): the child's launch`.

### Task 4: One admission-and-execution boundary

**Files:**
- Create: `src/embeddable/admission/admitAndExecute.ts`
- Modify: `src/embeddable/BaseMcpServer.ts` — `registerHandlers`, `runCall`, `wrappedHandler`,
  `trackCall`, the raw-request seam call site — to run through it; behaviour unchanged
- Test: `src/__tests__/unit/scriptRuns/admissionParity.test.ts`; the whole existing suite

**Interfaces:**
- Produces:
  ```ts
  interface CallSite { /* every dependency of spec §6.1 pieces 1–6, taken explicitly:
    entries (session tool set), access checks, abapGit restrictions, system type, search
    strategies, logger, state, heldLocks, connection source, request context, active-tool
    registration (instance's or run's), signal */ }
  function admitAndExecute(site: CallSite, name: string, rawArgs: unknown): Promise<McpResult>;
  ```
  The instance builds its `CallSite`; Task 6 builds the run's.
- [ ] **Step 1: Failing parity test** — a table of calls through the model's path and through
  `admitAndExecute` with the instance's site answer byte-identical: allowed, not offered,
  **`denied tool`**, bad arguments, raw abapGit refusal, disallowed package, disallowed request,
  foreign lock handle.
- [ ] **Step 2: Run, fail. Step 3: Extract** pieces 1–6 of spec §6.1 in their existing order into
  `admitAndExecute`; `runCall` becomes its caller; the SDK's validation may stay in front.
  **Step 4: Parity passes and the full `npm test` is unchanged (same counts, 0 fail).**
- [ ] **Step 5: Commit** — `refactor(server): one admission-and-execution function`.

### Task 5: Eligibility

**Files:**
- Modify: `src/lib/handlers/interfaces.ts` (`HandlerEntry.scriptExcluded?: 'session'|'batch'|'envelope'|'debugger'|'background_runs'|'script'`),
  the entries of the session, batch/envelope, debugger, background-run groups
- Create: `src/lib/scriptRuns/eligibility.ts` (`scriptEligible(entry): boolean`)
- Test: `src/__tests__/unit/scriptRuns/eligibility.test.ts`

- [ ] **Step 1: Failing test** — a committed table classifies every registered tool of every set
  and variant (full, `-ro`, compact, compact `-ro`; onprem, cloud) as admitted or its exclusion
  reason; a tool missing from the table fails; `connectionless` entries excluded.
- [ ] **Steps 2–4. Step 5: Commit** — `feat(script-runs): which tools a script may call`.

### Task 6: The run — owner, start, state machine, cleanup

**Files:**
- Create: `src/lib/scriptRuns/{owner.ts (ScriptRunOwner), start.ts, run.ts, dispatcher.ts, identity.ts}`
- Modify: `src/lib/ownedConnections.ts` (a connection stays in the owned set until its logoff
  completed — spec §11), `src/lib/instanceClose.ts` (`cutScriptRuns` beside `cutBackgroundRuns`),
  the shutdown sequence (kill every owned child at its start, beside `logOffAtOnce`, and again in
  forced shutdown)
- Test: `src/__tests__/unit/scriptRuns/{start,stateMachine,cleanup,identity,dispatcher}.test.ts`
  (fake runner child where a real one is not needed; a real fork for the kill cases)

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  ```ts
  function resolveScriptOwner(site): Promise<ScriptRunOwnerKey | { refused: 'script_runs_unavailable'|'script_owner_unknown' }>;
  class ScriptRunOwner { start(input): Promise<StartAnswer>; get(handle, owner); list(owner);
    stop(handle, owner, by): Promise<StopAnswer>; cutBy(instance, by); killAll(): void }
  type StartAnswer = { handle: string; state: 'running'|'stopped'|'failed'; started_at: string; error?: {...} };
  ```
- [ ] **Step 1: Failing tests** (§5.1–5.6, §7, §9 Lifecycle/Owner): the owner is SAP's reported
  user, a header-stated responsible changes nothing; unknown user refused before reserve;
  `script_owner_mismatch` when the run connection's user differs; start order (reserve → context
  → connection → fork → ready → begin → start) and no script code before `begin`; a stop while
  `begin` is pending wins, no `start` sent; init failures (runner missing, early exit, owner
  mismatch) recorded `failed` and logged off; a never-ready start listed `starting` and ended by
  stop, session close and shutdown; **`stop a computing script`**; stop in `running` and in
  `finishing` with a call in flight (result kept beside `stopped`); stop racing completion; a
  second stop joins; child crash → `failed`; the in-flight call completes before cleanup on a
  normal end, a later call is not started; cleanup order and `cleanup_failures` for an
  unconfirmed exit and an incomplete logoff, the child staying owned and killed at shutdown;
  `finish` refused → answered from the owner with `store_failure`, then discardable; refused
  discard leaves the run readable; the connection latch refuses a connection asked after it; a
  lock session opened by the script logged off at the end; session-ending close cuts runs on
  stdio / SSE / embedder with `stopped_by: 'session_closed'`; **`dispatch after eviction`**; the
  dispatcher refuses excluded tools and `state_handle` / `background` arguments and runs long
  tools in the call; the run's state is `NO_IDLE_BOUND`.
- [ ] **Steps 2–4. Step 5: Commit** — one or a few focused commits, `feat(script-runs): …`.

### Task 7: The tools

**Files:**
- Create: `src/handlers/script_run/{handleRunScript.ts, handleStopScript.ts, handleGetScriptRun.ts}`,
  a `ScriptRunHandlersGroup` and the compact `HandlerScriptRun|Stop|Get` entries
- Modify: `src/lib/toolSet.ts` (all four sets, registered only with a store), descriptions
  (spec §8, the description rules), tool-search entries, the pinned tool lists and fixtures
- Test: `src/__tests__/unit/scriptRuns/tools.test.ts` and the surface / parity / descriptions tests

- [ ] **Step 1: Failing tests** — answer shapes of spec §2.1–2.3 and §4 exactly; refusals with
  nothing reserved; without a store the tools are not listed; in `-ro` sets the tools are
  `[read-only]` and a script reaches only read tools; descriptions pass the functional rules.
- [ ] **Steps 2–4 (`npm test` full). Step 5: Commit** — `feat(script-runs): RunScript, StopScript, GetScriptRun`.

### Task 8: Hosts and packaging

**Files:**
- Modify: the stdio, SSE, HTTP launchers in `server-runtime/` (create `InMemoryScriptRuns`, pass
  it and the runner launcher; share across SSE/HTTP instances), `EmbeddableMcpServer` options
  (`scriptRuns?`, `scriptRunPrincipal?` — the embedder-stated principal), launcher package deps on
  `@mcp-abap-adt/script-runs`
- Create: `tools/` or CI step: pack lib + script-runs + one launcher, clean-install in a temp dir
  on Node 22 and 24, run a script under the permission flags
- Test: `server-runtime/src/__tests__/scriptRunsWiring.test.ts`; CI workflow pinned in
  `workflowInventory.test.ts`

- [ ] **Steps 1–4** (each launcher serves the tools with a store; an embedder without one does
  not; the embedder's principal is the owner's user). **Step 5: Commit** — `feat(script-runs): hosts`.

### Task 9: Live coverage

**Files:**
- Create: `src/__tests__/integration/coverage/scriptRuns.live.test.ts`; cases in
  `tests/test-config.yaml.template`

- [ ] **Step 1:** spec §9 Live: a script that searches a package, reads two classes' outlines and
  returns their method counts; a script that writes under a lock it takes and releases (its own
  objects, cleaned up). **Step 2:** run on E19 (tunnel ping 200 first, one run at a time) and on
  the trial. **Step 3: Commit** — `test(script-runs): live`.

### Task 10: Docs and release

**Files:**
- Create: `docs/user-guide/SCRIPT_RUNS.md` (spec §10 list)
- Modify: ACCESS_RESTRICTIONS, ARCHITECTURE, AVAILABLE_TOOLS (regenerated), README, CHANGELOG
  `[26.2.0]`; version bump of every manifest (as commit `ce594315c` did) plus
  `@mcp-abap-adt/script-runs` at 26.2.0; delete this PR's goal, spec and plan once implemented
- [ ] **Steps:** docs against the code as built; bump; gate (`build`, `lint:check`, `test:check`,
  `npm test`); commit `docs(26.2.0): …` and `chore(release): 26.2.0 — …`.

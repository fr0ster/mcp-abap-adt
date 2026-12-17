# MCP Tasks Shim Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve MCP protocol 2026-07-28 with the `io.modelcontextprotocol/tasks` extension on stdio and Streamable
HTTP, on `@modelcontextprotocol/sdk` 1.32.x, so that `RunScript` / `HandlerScriptRun` run as tasks for a client that
asks, and remove HTTP+SSE.

**Architecture:**
- **lib** gets the wire constants and meta readers (`src/lib/protocol/modern.ts`), a task view over the script-run
  owner (`src/lib/scriptRuns/tasks.ts`), one new owner operation (`cancel`: stop, never discard), a per-call task flag
  (`src/lib/requestTask.ts`), and three `BaseMcpServer` methods the shim calls: `discovery()`, `scriptRunTasks()`,
  `setRequestEra()`.
- **server-runtime** gets one `Transport` decorator, `ModernEraShim` (`server-runtime/src/protocol/`). On stdio it
  sits between the instance and `BoundedStdioServerTransport` and pins the era by the first request. On Streamable
  HTTP a modern POST is classified before the pool, checked against the binding's headers, and served through a
  per-POST exchange transport wrapped by the shim; `tasks/*` are answered by the route from the instance the pool
  recorded for the task.
- The 1.32 server stays the only dispatcher of every other request; the shim stamps its answers.

**Tech Stack:** TypeScript 6, `@modelcontextprotocol/sdk` 1.32.1, express (HTTP), node:test.

**Spec:** `docs/superpowers/specs/2026-12-15-mcp-tasks-shim-design.md` (Tasks 1–8, 14); Tasks 9–13 implement
`docs/superpowers/specs/2026-12-15-prompt-catalog-design.md`, whose §6 (owner's decisions) overrides its earlier
sections. The tasks-shim spec's §7 (owner's decisions) overrides every
earlier section. Read it whole before your task. The wire evidence it cites is the bench report
`results/20261215-tasks-and-subagents-probe.md` and `scripts/tasks2-probe.mjs` (`v1shim`) in the private bench
repository `mcp-abap-adt-bench`, beside this checkout.

## Global Constraints

- **No regular expressions in production code.** Header values, sentinels and tool names are read by plain code.
- **Types:** no `any`, no `as` that dodges a type (`as const` is fine). Static types first. A runtime check only where
  the compiler cannot see the value: a raw JSON-RPC message, request headers, a request body, `_meta`.
- **No timers, no TTLs, no limits of our own.** `ttlMs: null` on every task; nothing in the shim or the route counts
  time. The idle bound of HTTP long sessions is the existing one.
- **State behind explicit handles.** The task id is the script run's handle: opaque, at least 128 random bits, minted
  by the store's `reserve`, held by the host's `ScriptRunOwner` (no module global). On HTTP a task id is checked by its long session alone, like `state_handle` (spec §7.2): an unknown task and another session's task answer the same `-32602`
  `Failed to retrieve task: Task not found`. The list tool is `GetScriptRun` without a handle (compact
  `HandlerScriptGet`). No TTL.
- **Registry-only dependencies.** No new third-party dependency. lib stays `26.5.14` in development; server-runtime
  needs the new lib API, so at the 26.6.0 release lib is published first and every floor raised to `^26.6.0`. Not
  this plan's work; the PR description states it.
- **No SAP system names, no bench paths, no client names in model-facing text** (tool and parameter descriptions,
  instructions, guides). User docs may name clients where they configure them (as `CLIENT_CONFIGURATION.md` does).
- **Wire values, exact:**
  - modern version `2026-07-28`; `supportedVersions: ["2026-07-28"]`;
  - `_meta` keys `io.modelcontextprotocol/protocolVersion`, `io.modelcontextprotocol/clientCapabilities`,
    `io.modelcontextprotocol/serverInfo`; extension id `io.modelcontextprotocol/tasks`;
  - `resultType: "complete"` on every modern result, `"task"` on a task answer;
  - `ttlMs: 0`, `cacheScope: "private"` on `server/discover`, `tools/list`, `prompts/list`, `resources/list`,
    `resources/templates/list`, `resources/read`;
  - task answer `{ resultType: "task", taskId, status: "working", createdAt, lastUpdatedAt, ttlMs: null,
    pollIntervalMs: 10000 }`;
  - `-32022` `Unsupported protocol version: <requested>` with `data: { supported: ["2026-07-28"], requested }`;
  - `-32601` for `subscriptions/listen` and for `server/discover` on a legacy connection;
  - `-32020` (HeaderMismatch) on HTTP `400` for a binding header fault.
- **Statuses (§7.7):** `starting` / `running` → `working`; `finished` / `failed` → `completed` with `result`;
  `stopped` (any `stopped_by`) → `cancelled`. The task status `failed` is never used.
- **Only `RunScript` and `HandlerScriptRun` become tasks (§7.3),** only on the modern era, only when the request's
  `_meta` client capabilities name the extension, never with an explicit `wait: false` (§7.6), never for a script's
  own `RunScript`. `RunScripts` / `HandlerScriptRuns` and `IScriptRuns` are unchanged. No `execution.taskSupport` in
  `tools/list` (§7.9).
- **Launcher option (§7.8):** `--protocol` / `MCP_PROTOCOL` / YAML `protocol`, values `auto` (default) and `legacy`.
  `legacy` installs no shim: every message is 26.5's. `server/discover` is refused: on stdio `-32601`; on HTTP the
  SDK's own answer to a POST carrying `MCP-Protocol-Version: 2026-07-28` (its `400`, asserted in Task 3 Step 1).
- **Tests run low-memory:**
  `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`.
  Per task: compile (`npm run build`), the affected suites, a live proof. The full suite and every CI
  static step run once, in Task 14.
- **Every rule mutated once:** for each new rule, break it, watch its test go red, restore it. Say which in the
  commit message body.
- **Commits:** small and focused, trailers:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`. Never `git stash`, never `--no-verify`,
  never commit `.superpowers/`. Leave no background process running; never wait with pgrep/until loops.
- **Docs go with the task that changes the behaviour.** CHANGELOG `[Unreleased]` entries are dated (2026-12-15 or the
  day of the commit, owner), nothing about the past is rewritten.

## Review Focus

1. **A legacy client sees nothing new.** After `initialize`, every byte stdio writes is what 26.5 writes, including a
   `RunScript` call whose `_meta` happens to name the tasks extension (it blocks). Task 1 pins byte equality; Task 2
   adds the extension case.
2. **A Tasks client with `structuredContent` on.** `tasks/get`'s `result` must equal the blocking call's result in
   both `--structured-content` modes, not only the text. Task 2 adds the test in both modes.
3. **A task whose run is discarded or whose session ended.** `StopScript` of an ended task's handle, then `tasks/get`:
   `-32602`, on stdio and HTTP; on HTTP after `SessionClose` too, and the route is gone. Tasks 2 and 3 add the tests.
4. **A server without script runs** (no owner, or a set without `RunScript`). `server/discover` does not advertise
   the extension and `tasks/get` answers `-32602`; `tools/call` of any tool still works on the modern era. Task 2 adds
   the test.
5. **The embedder paths stay blocking.** `HandlerExporter`'s `RunScript` with the extension in `_meta` blocks as
   today (no shim there), and a script's own `RunScript` inside a task run blocks. Task 2 adds both tests.

---

## File Structure

**lib (`src/`):**
- Create `src/lib/protocol/modern.ts`: wire constants, `ProtocolEra`, `claimedVersion`, `namesTasksExtension`,
  `TASK_TOOLS`, the task marker, `ServerDiscovery`. Exported from `@mcp-abap-adt/lib/embeddable`.
- Create `src/lib/requestTask.ts`: the per-call task flag (an `AsyncLocalStorage`, as `requestSignal.ts`).
- Create `src/lib/scriptRuns/tasks.ts`: `taskStatusOf`, `ScriptRunTaskView`, `ScriptRunTasks`, `scriptRunTasks()`.
- Modify `src/lib/scriptRuns/owner.ts`: `cancel()`; `onDiscard()` (Task 3).
- Modify `src/lib/scriptRuns/answers.ts`: `answerScriptStarted` starts a task run when the flag is set.
- Modify `src/embeddable/BaseMcpServer.ts`: `setRequestEra`, `discovery`, `scriptRunTasks`, `servesScriptTasks`; the
  run tool's registered callback sets the task flag.
- Modify `src/lib/config/authParameters.ts`: `PROTOCOL_ROW`.

**server-runtime (`server-runtime/src/`):**
- Create `protocol/wire.ts`: builds every shim answer (discover, stamping, task answers, errors).
- Create `protocol/ModernEraShim.ts`: the `Transport` decorator.
- Create `protocol/index.ts`; export `./protocol` only if an embedder needs it (it does not in this plan: keep it
  internal).
- Modify `stdio/StdioServer.ts`, `stdio/launcher.ts`, `stdio/config/coreParameters.ts`: the shim and `--protocol`.
- Create `http/modernRoute.ts`: classification, binding header checks, `Mcp-Name` decoding, `ExchangeTransport`.
- Modify `http/StreamableHttpServer.ts`, `http/InstancePool.ts`, `http/launcher.ts`, `http/config/httpParameters.ts`.

---

### Task 1: The shim core on stdio, discovery and `--protocol`

**Files:**
- Create: `src/lib/protocol/modern.ts`, `server-runtime/src/protocol/wire.ts`,
  `server-runtime/src/protocol/ModernEraShim.ts`, `server-runtime/src/protocol/index.ts`
- Modify: `src/embeddable/BaseMcpServer.ts`, `src/embeddable/index.ts`, `src/lib/config/authParameters.ts`,
  `src/lib/config/index.ts`, `src/lib/config/README.md`, `server-runtime/src/stdio/StdioServer.ts`,
  `server-runtime/src/stdio/launcher.ts`, `server-runtime/src/stdio/config/coreParameters.ts`,
  `server-runtime/src/http/config/httpParameters.ts` (the row only; HTTP behaviour is Task 3),
  `server-runtime/src/sse/config/sseParameters.ts` (row added so the tables stay equal until Task 4 deletes it)
- Test: `src/__tests__/unit/protocol/modernMeta.test.ts`, `src/__tests__/unit/embeddable/discovery.test.ts`,
  `server-runtime/src/protocol/__tests__/modernEraShim.test.ts`,
  `server-runtime/src/protocol/__tests__/shimSources.test.ts`,
  `server-runtime/src/__tests__/platform/modernEraStdio.test.ts`, the existing parameter-table tests

**Interfaces:**
- Produces (lib, `src/lib/protocol/modern.ts`, re-exported from `@mcp-abap-adt/lib/embeddable`):
  ```ts
  export const MODERN_PROTOCOL_VERSION = '2026-07-28';
  export const PROTOCOL_VERSION_META = 'io.modelcontextprotocol/protocolVersion';
  export const CLIENT_CAPABILITIES_META = 'io.modelcontextprotocol/clientCapabilities';
  export const SERVER_INFO_META = 'io.modelcontextprotocol/serverInfo';
  export const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks';
  export type ProtocolEra = 'legacy' | 'modern';
  export type ProtocolOption = 'auto' | 'legacy';
  /** params._meta[PROTOCOL_VERSION_META] when it is a string; read with readSafely. */
  export function claimedVersion(params: unknown): string | undefined;
  /** Whether meta[CLIENT_CAPABILITIES_META].extensions[TASKS_EXTENSION] is present; read with readSafely. */
  export function namesTasksExtension(meta: unknown): boolean;
  export interface ServerDiscovery {
    readonly serverInfo: Implementation;          // SDK type
    readonly instructions: string | undefined;
    readonly capabilities: ServerCapabilities;    // SDK type, as the legacy initialize answers it
  }
  ```
- Produces (`BaseMcpServer`, public):
  - `discovery(): ServerDiscovery` — built from what the instance registered (name, version, description,
    `instructionsFor`, and the capabilities the SDK set for its tools, prompts and resources), never by reading SDK
    privates.
  - `setRequestEra(era: ProtocolEra): void` — the era of the request now served (stdio: the pinned one; HTTP: the
    POST's). Default `'legacy'`.
- Produces (server-runtime, `protocol/ModernEraShim.ts`):
  ```ts
  export interface ShimTarget {
    discovery(): ServerDiscovery;
    setRequestEra(era: ProtocolEra): void;
    /** Task 2 adds: scriptRunTasks(): ScriptRunTasks | undefined; servesScriptTasks(): boolean; */
  }
  export interface ModernEraShimOptions {
    /** 'first-request': stdio, pinned by the first request; 'modern': an HTTP modern POST. */
    readonly era: 'first-request' | 'modern';
    readonly target: ShimTarget;
  }
  export class ModernEraShim implements Transport {
    constructor(inner: Transport, options: ModernEraShimOptions);
  }
  ```
- Produces (`protocol/wire.ts`): `discoverResult(discovery: ServerDiscovery, tasks: boolean): Result`,
  `stampedResult(method: string, result: Result): Result`, `CACHEABLE_METHODS: ReadonlySet<string>` (the five),
  `unsupportedVersionError(requested: string): JSONRPCError['error']`, `methodNotFoundError(method: string)`.
- Produces (`authParameters.ts`): `PROTOCOL_ROW: Parameter` — key `protocol`, cli `--protocol`, env `MCP_PROTOCOL`,
  yaml `protocol`, kind `enum`, values `['auto', 'legacy']`, default `auto`, section `PROTOCOL`, help: "Which MCP
  protocol eras the server answers: auto serves the 2026-07-28 era to a client that asks for it and every earlier one
  as before; legacy serves only the eras before 2026-07-28 (server/discover is refused)."
- Produces (`StdioServerOptions`): `protocol?: ProtocolOption | undefined` (absent: `auto`).

- [ ] **Step 1: Write the lib tests.**
  `modernMeta.test.ts`: `claimedVersion({ _meta: { [PROTOCOL_VERSION_META]: '2026-07-28' } }) === '2026-07-28'`;
  `undefined` for no params, a non-object `_meta`, a number version, a throwing getter on `_meta`;
  `namesTasksExtension({ [CLIENT_CAPABILITIES_META]: { extensions: { [TASKS_EXTENSION]: {} } } }) === true`; `false`
  for `{}` capabilities, `extensions: []`, a Proxy whose `get` throws.
  `discovery.test.ts`: for core, compact, prompts off, and native resources on and off (`TestMcpServer`), connect an
  SDK `Client` over `InMemoryTransport.createLinkedPair()`, take the legacy `initialize` answer, and assert
  `deepEqual(server.discovery().capabilities, client.getServerCapabilities())`,
  `server.discovery().instructions === client.getInstructions()`,
  `deepEqual(server.discovery().serverInfo, client.getServerVersion())`.
- [ ] **Step 2: Run them; expect FAIL** (module and method missing).
- [ ] **Step 3: Implement `modern.ts`, the re-exports and `BaseMcpServer.discovery()` / `setRequestEra()`.**
  `discovery()` records the capabilities as the SDK sets them when the instance registers tools, prompts and
  resources (the drift is caught by Step 1's equality test).
- [ ] **Step 4: Run the lib tests; expect PASS.**
- [ ] **Step 5: Commit** `feat(protocol): the 2026-07-28 wire constants and the instance's discovery`.
- [ ] **Step 6: Write the shim tests** (`modernEraShim.test.ts`): a `StdioServer` without destinations
  (inspection-only) or a `TestMcpServer`, its transport an `InMemoryTransport` pair wrapped by
  `new ModernEraShim(serverSide, { era: 'first-request', target: server })`; the client side sends raw JSON-RPC.
  - `initialize pins legacy, byte-identical`: the same request sequence (initialize, initialized, tools/list,
    prompts/list, a tool call answered by an inspection-only refusal, `server/discover`) against a shimmed and an
    unshimmed instance; `JSON.stringify` of every received message equal, pairwise; the `server/discover` answer is
    `-32601` in both.
  - `server/discover pins modern`: its result is
    `{ resultType: 'complete', supportedVersions: ['2026-07-28'], capabilities: { ...discovery().capabilities,
    extensions: {} }, instructions, ttlMs: 0, cacheScope: 'private', _meta: { [SERVER_INFO_META]: serverInfo } }`
    (the extension appears in Task 2); a later `initialize` is passed to the SDK unchanged, the era stays modern.
  - `a modern _meta claim pins modern`: first request `tools/list` with `_meta[PROTOCOL_VERSION_META] = '2026-07-28'`
    → result has `resultType: 'complete'`, `ttlMs: 0`, `cacheScope: 'private'`.
  - `another version is -32022`: a first request claiming `'2027-01-01'` → error `code: -32022`,
    `data: { supported: ['2026-07-28'], requested: '2027-01-01' }`; same after a modern pin.
  - `stamping`: on modern, `resultType: 'complete'` on `tools/list`, `tools/call`, `prompts/list`, `prompts/get`,
    `resources/list`, `resources/templates/list`, `resources/read`; `ttlMs` / `cacheScope` on exactly the five
    cacheable methods and absent on `tools/call` and `prompts/get`; an error answer carries neither.
  - `subscriptions/listen is -32601`, and the next request is answered.
  - `server notifications dropped on modern`: the instance sends a notification (`server.server.notification(...)`
    from the test) → the client receives none; on legacy the same notification arrives.
  - `a stray notification is passed`: `notifications/roots/list_changed` from the client on modern → no answer, the
    next request answered.
  - `setRequestEra`: a spy target records `'modern'` once at a modern pin, `'legacy'` at an `initialize` pin.
  - `unclaimed first request`: `tools/list` without `_meta` → passed unchanged (no `resultType`), nothing pinned; a
    following `server/discover` pins modern.
- [ ] **Step 7: Write `shimSources.test.ts`:** reads every `.ts` under `server-runtime/src/protocol/` (not
  `__tests__`) and `server-runtime/src/http/modernRoute.ts` (absent until Task 3: the test lists it and skips a file
  that does not exist yet, then Task 3 makes it required) and asserts only that no `setTimeout`, `setInterval` or
  `setImmediate` appears. The regex and `as` rules are already enforced repo-wide (`noRegexOverInput.test.ts`, Biome,
  `staticTypes.test.ts`) and are not repeated here.
- [ ] **Step 8: Run both; expect FAIL.**
- [ ] **Step 9: Implement `wire.ts` and `ModernEraShim`.** The shim keeps the era (`undefined` until pinned), a map
  request id → method for modern requests passed to the SDK, and decorates `send`: on modern it stamps responses to
  recorded ids, and drops messages with a `method` and no `id`; otherwise it calls `inner.send` with the same object.
  `onmessage` / `onclose` / `onerror` are accessor pairs over stored fields, as `SdkTransport` does.
- [ ] **Step 10: Wire stdio.** `StdioServer.start(destination, transport)` wraps the transport in the shim unless
  `protocol === 'legacy'`; the bounded transport stays the inner one, so its frame cap measures the stamped frame.
  Add `PROTOCOL_ROW` to the core, HTTP and SSE parameter tables and to lib's config README; the stdio launcher passes
  `config.protocol` to `StdioServer`.
- [ ] **Step 11: Write `modernEraStdio.test.ts`** (a child process: the core stdio binary in inspection-only mode, as
  the existing platform launcher tests start one): modern `server/discover` then `tools/list` stamped; a second child
  with `--protocol legacy` answers `server/discover` `-32601`; a third with `MCP_PROTOCOL=legacy` likewise.
- [ ] **Step 12: Run** `modernMeta`, `discovery`, `modernEraShim`, `shimSources`, `modernEraStdio`, the parameter-table
  tests (`grep -l SQL_LINE_BREAK_ROW` under `src/__tests__` and `server-runtime/src/**/__tests__` names them) and
  `server-runtime/src/stdio/__tests__/boundedStdioTransport.test.ts`; **expect PASS**. `npm run build` clean.
- [ ] **Step 13: Mutate:** drop the `initialize` pin (legacy test red), drop the stamp on `resources/read` (stamping
  red), let a notification through on modern (drop test red). Restore.
- [ ] **Step 14: Docs:** `docs/user-guide/CLI_OPTIONS.md` (`--protocol`), CHANGELOG `[Unreleased]` "Added" entry:
  the 2026-07-28 era on stdio, what the shim answers, `--protocol legacy`.
- [ ] **Step 15: Commits:** `feat(server-runtime): the 2026-07-28 shim on stdio`, then
  `feat(config): --protocol auto|legacy`, then `docs: the 2026-07-28 era and --protocol`.
- [ ] **Step 16: Live proof.** Install the build into the bench as its HARNESS.md "Prerequisites" says, then one
  stdio run each of Claude, Codex and agy on `--server core` with `cases/typed-script-probe.json` and `--no-explain`:
  the server's wire log shows `server/discover` answered and `2026-07-28` used, and each case completes as its
  earlier runs did. Report the run directories.

### Task 2: A script run as a task

**Files:**
- Create: `src/lib/requestTask.ts`, `src/lib/scriptRuns/tasks.ts`
- Modify: `src/lib/scriptRuns/owner.ts`, `src/lib/scriptRuns/answers.ts`, `src/lib/protocol/modern.ts`,
  `src/embeddable/BaseMcpServer.ts`, `src/lib/scriptRuns/index.ts`, `src/lib/toolResult.ts` (`plainToolAnswer`
  keeps `_meta`), `src/embeddable/admission/admitAndExecute.ts` (`CallAnswer` gains `_meta`),
  `server-runtime/src/protocol/wire.ts`, `server-runtime/src/protocol/ModernEraShim.ts`
- Test: `src/__tests__/unit/scriptRuns/ownerCancel.test.ts`, `src/__tests__/unit/scriptRuns/scriptRunTasks.test.ts`,
  `src/__tests__/unit/scriptRuns/taskStart.test.ts`, `server-runtime/src/protocol/__tests__/shimTasks.test.ts`,
  extend `server-runtime/src/__tests__/platform/modernEraStdio.test.ts`

**Interfaces:**
- Consumes: Task 1's `ModernEraShim`, `ShimTarget`, `namesTasksExtension`, `setRequestEra`.
- Produces (lib):
  ```ts
  // src/lib/protocol/modern.ts
  export const TASK_TOOLS: ReadonlySet<string>;            // 'RunScript', 'HandlerScriptRun'
  export const SCRIPT_TASK_MARKER = 'mcp-abap-adt/script-task';
  export interface ScriptTaskMarker { readonly handle: string; readonly started_at: string }
  export const TASK_POLL_INTERVAL_MS = 10_000;
  // src/lib/requestTask.ts
  export function runAsTaskRequest<T>(fn: () => T): T;
  export function taskRequested(): boolean;
  // src/lib/scriptRuns/owner.ts
  ScriptRunOwner.cancel(handle: string, runs: SessionScriptRuns): Promise<'stopped' | 'ended' | 'not-available'>;
  // src/lib/scriptRuns/tasks.ts
  export type ScriptTaskStatus = 'working' | 'completed' | 'cancelled';
  export function taskStatusOf(state: ScriptRunState): ScriptTaskStatus;
  export interface ScriptRunTaskView {
    readonly status: ScriptTaskStatus;
    readonly createdAt: string;        // started_at
    readonly lastUpdatedAt: string;    // ended_at, else started_at
    readonly result?: CallToolResult;  // only when completed: the blocking call's result
  }
  export interface ScriptRunTasks {
    get(taskId: string): Promise<ScriptRunTaskView | undefined>;
    cancel(taskId: string): Promise<'cancelled' | 'unchanged' | undefined>;  // undefined: not available
  }
  export function scriptRunTasks(options: {
    readonly owner: ScriptRunOwner;
    readonly runs: SessionScriptRuns;
    readonly render: (answer: ScriptRunToolAnswer) => CallToolResult;
  }): ScriptRunTasks;
  // BaseMcpServer (public)
  scriptRunTasks(): ScriptRunTasks | undefined;   // undefined: no owner, or no live session key
  servesScriptTasks(): boolean;                    // a TASK_TOOLS member is registered on the model's view
  // src/lib/scriptRuns/answers.ts: the one helper both paths use, so the blocking answer and a task's result are
  // the same document
  export function runAnswer(handle: string, answer: ScriptRunEnded): ScriptRunToolAnswer;  // json(runDocument(handle, answer))
  ```
  The marker travels as an optional `_meta` on three answer types, none of which carries it today:
  `ScriptRunToolAnswer` (`answers.ts`), `ToolResultLike` / `plainToolAnswer` (`toolResult.ts`, which today rebuilds
  the answer from `content`, `isError` and `structuredContent` only) and `CallAnswer` (`admitAndExecute.ts`), so it
  reaches the SDK result. `wrappedHandler`'s `extra` type is widened to carry the request's `_meta`.
- Produces (server-runtime): `ShimTarget` gains `scriptRunTasks()` and `servesScriptTasks()`;
  `ModernEraShimOptions` gains `onTaskCreated?: (taskId: string) => void` (used by Task 3);
  `wire.ts` gains `taskCreatedResult(marker: ScriptTaskMarker): Result`,
  `taskGetResult(taskId: string, view: ScriptRunTaskView): Result`, `TASK_NOT_FOUND` (`-32602`,
  `Failed to retrieve task: Task not found`), `markerOf(result: Result): ScriptTaskMarker | undefined` (runtime-read),
  `withoutMarker(result: Result): Result`.

- [ ] **Step 1: Write `ownerCancel.test.ts`** (`runHarness.ts`: `fakeRunner`, `FakeChild`, `RecordingStore`):
  `cancel of a running run stops it with stopped_by 'stop' and answers 'stopped'` (its sub-runs stopped, its cleanup
  ran: the fake connection's logoff recorded); `cancel of an ended run answers 'ended' and the store still holds it`
  (`store.get` deep-equals before and after); `cancel of an unknown handle and of another session's run answer
  'not-available'`; `cancel of a reserved, not yet held run stops it as it is held`.
- [ ] **Step 2: Write `scriptRunTasks.test.ts`:** `taskStatusOf` over all five states (`starting`/`running` →
  `working`, `finished`/`failed` → `completed`, `stopped` → `cancelled`); `get` of a finished run →
  `{ status: 'completed', createdAt: started_at, lastUpdatedAt: ended_at, result: render(runAnswer(...)) }`;
  of a failed script → `completed` with its run document; of a running run → `working`, `lastUpdatedAt === createdAt`,
  no `result`; of a stopped run → `cancelled`, no `result`; unknown and foreign handles → `undefined`; `cancel` maps
  the owner's answers to `'cancelled' | 'unchanged' | undefined`.
- [ ] **Step 3: Write `taskStart.test.ts`** (a `TestMcpServer` with an owner, a fake runner, an SDK client):
  - `with the flag, RunScript starts as wait:false and its answer carries the marker`:
    `_meta[SCRIPT_TASK_MARKER]` deep-equals `{ handle, started_at }` of the started run, `content` is the start
    document; `GetScriptRun` without a handle lists the run; an SDK `Client` over `InMemoryTransport` receives the
    marker in `result._meta` (the marker survives `CallAnswer`, `plainToolAnswer` and `ScriptRunToolAnswer`).
  - `without the flag, RunScript blocks` (today's answer, no `_meta`).
  - `wait:false keeps the handle answer` (flag set, no marker).
  - `a start that already ended answers the blocking result` (the fake child fails at once: run document, no marker).
  - `a script's own RunScript inside a task run blocks` (no marker on the sub-run, the parent's answer has one).
  - `HandlerExporter's RunScript never becomes a task` (the exporter path, `_meta` naming the extension: blocks).
  - `RunScripts and HandlerScriptRuns never become tasks`.
  - `the flag needs the modern era`: `setRequestEra('legacy')` and `_meta` naming the extension → blocks.
- [ ] **Step 4: Run them; expect FAIL.**
- [ ] **Step 5: Implement.**
  - `owner.cancel`: as `stop`'s lookup (held, kept, awaiting hold), but an ended run answers `'ended'` and is never
    discarded.
  - `requestTask.ts`: its own `AsyncLocalStorage<true>`.
  - `BaseMcpServer`'s registered callback (`wrappedHandler`): for a `TASK_TOOLS` name, when the request era is
    `'modern'` and `namesTasksExtension(extra._meta)`, run `executeValidated` inside `runAsTaskRequest`.
  - `answers.ts`: export `runAnswer(handle, answer)` (= `json(runDocument(handle, answer))`; `json` stays private);
    the blocking path and `scriptRunTasks` both call it, none re-implements it.
  - `answerScriptStarted`: outside a script, when `taskRequested()` and `wait` is absent or `true`, start with no
    cancel signal (as `wait: false`); a `running` start answers `json(startDocument)` with
    `_meta: { [SCRIPT_TASK_MARKER]: { handle, started_at } }`; a start already `stopped` / `failed` answers
    `runAnswer(handle, await started.ended())`.
  - `ScriptRunToolAnswer`, `ToolResultLike` / `plainToolAnswer` and `CallAnswer` carry the optional `_meta` through
    unchanged (the admission path calls `plainToolAnswer` at `admitAndExecute.ts`, so a dropped field is the marker
    lost).
  - `scriptRunTasks()` binds `sessionScriptRuns({ store, keys, key: this.sessionKey })` and renders with
    `mcpToolAnswer(answer, this.structuredContent)`. Both methods count as a call for the idle bound
    (`this.state.callStarted()` / `callEnded()` around the store read).
- [ ] **Step 6: Run Steps 1–3; expect PASS.** Commit
  `feat(script-runs): stop without discard, the task view, a run started as a task`.
- [ ] **Step 7: Write `shimTasks.test.ts`** (shim over a `TestMcpServer` with an owner; raw JSON-RPC client; meta
  helper `meta(withTasks)` as in the bench self-check):
  - `discover advertises the extension only where a task tool is served`: `capabilities.extensions` is
    `{ 'io.modelcontextprotocol/tasks': {} }` with an owner, `{}` without one and on a set without `RunScript`; on
    those two servers a modern `tools/call` of another tool still answers, and `tasks/get` is `-32602`.
  - `a legacy RunScript naming the extension blocks`: after `initialize`, a `RunScript` whose `_meta` names the
    extension answers the run document, byte-equal to the same call without it.
  - `tools/call → task`: `{ resultType: 'task', taskId, status: 'working', createdAt, lastUpdatedAt: createdAt,
    ttlMs: null, pollIntervalMs: 10000 }`, `taskId` equals the run's handle; no `_meta` key of ours anywhere in the
    output (`JSON.stringify` of every message has no `mcp-abap-adt/script-task`).
  - `the marker is stripped on every other answer`: a modern call without the extension and a legacy call never
    carry it even if the handler adds one (a test tool returning the marker).
  - `tasks/get per state`: `working` while the fake child runs; after it finishes `status: 'completed'`,
    `resultType: 'complete'`, and `result` deep-equals the `tools/call` result of the same script run blocking, in
    both `--structured-content` modes; a failed script → `completed` with its run document; after `tasks/cancel` →
    `cancelled`.
  - `tasks/cancel`: running → `{ resultType: 'complete' }` and the run is `stopped` with `stopped_by: 'stop'`;
    ended → same ack and `GetScriptRun` still reads it.
  - `tasks/update` → `{ resultType: 'complete' }` on the caller's task.
  - `not found, alike`: unknown id, an id of another instance's session (two instances on one owner), a missing or
    non-string `taskId`, and a task discarded by `StopScript` → each `{ code: -32602, message: 'Failed to retrieve
    task: Task not found' }`, `JSON.stringify` of the errors equal.
  - `tasks/* on a legacy connection` → passed to the SDK (`-32601`).
  - `notifications/cancelled for the answered call is ignored`: the run keeps running.
  - `access follows the starting tool (§7.5)`: an access strategy that admits `RunScript` and refuses `GetScriptRun`
    and `StopScript`: `tasks/get` and `tasks/cancel` still work.
  - `stdin's close stops the task's run` (`host_shutdown` via the owner's shutdown path, as `shutdown.test.ts`
    drives it).
- [ ] **Step 8: Run; expect FAIL. Implement** the shim side: record a modern `tools/call` id as task-eligible when its
  name is in `TASK_TOOLS` and `namesTasksExtension(params._meta)`; on its response with a marker answer
  `taskCreatedResult` and call `onTaskCreated`; strip the marker from every other response; answer `tasks/get`,
  `tasks/cancel`, `tasks/update` from `target.scriptRunTasks()`; add the extension to `server/discover` when
  `target.servesScriptTasks()`.
- [ ] **Step 9: Extend `modernEraStdio.test.ts`** with the port of the bench self-check (`tasks2-selfcheck.py`):
  discover, a task, `tasks/get` until `completed` (its `result` the run document), an unknown id `-32602`, the same
  call without the extension blocking, and legacy `initialize` blocking. A run needs a connection identity, so the
  child's destination points at the ADT stand-in (`src/__tests__/helpers/adtStandIn.ts`), as an existing platform test
  that starts a script run does; if none starts one in a child, the case runs in-process (shim + `StdioServer` over a
  stream pair) and its `describe` title says so.
- [ ] **Step 10: Run** the Task 1 and Task 2 suites plus `src/__tests__/unit/scriptRuns/` (all) and
  `server-runtime/src/__tests__/platform/scriptRunsWiring.test.ts`; **expect PASS**. `npm run build` clean.
- [ ] **Step 11: Mutate:** answer a task without the extension; let the marker through; map `stopped` to `completed`;
  answer a foreign task. Each red, restored.
- [ ] **Step 12: Docs:** `docs/user-guide/SCRIPT_RUNS.md` (a section "A run as a task": when, statuses, cancel, the
  list tool, no TTL); CHANGELOG entry. Commit `feat(server-runtime): RunScript and HandlerScriptRun as tasks on
  stdio`, then `docs: script runs as tasks`.
- [ ] **Step 13: Live proof** (bench, stdio, SAP): Claude on `--server core` and `--server compact` with a long
  `RunScript` (the case `cases/tasks-and-subagents-probe.json` adapted by the bench owner, or a case whose script
  reads long enough to pass Claude's `MCP_TOOL_TIMEOUT` of 60 s): the JSON-RPC log shows the task answer, `tasks/get`
  every 10 s, 0 model requests after the turn end, and the result reported. A `tasks/cancel` run leaves no SAP
  session (`ListLeftoverSessions` / the server's logoff lines).

### Task 3: The Streamable HTTP binding

**Files:**
- Create: `server-runtime/src/http/modernRoute.ts`
- Modify: `server-runtime/src/http/StreamableHttpServer.ts`, `server-runtime/src/http/InstancePool.ts`,
  `server-runtime/src/http/launcher.ts`, `src/lib/scriptRuns/owner.ts` (`onDiscard`)
- Test: `server-runtime/src/http/__tests__/modernBinding.test.ts`, `server-runtime/src/http/__tests__/modernTasks.test.ts`,
  `server-runtime/src/http/__tests__/InstancePool.test.ts`
  (extend), `server-runtime/src/__tests__/platform/modernEraHttp.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2 (`ModernEraShim` with `era: 'modern'` and `onTaskCreated`, `ShimTarget`, wire builders).
- Produces:
  ```ts
  // modernRoute.ts
  export type PostEra =
    | { readonly era: 'legacy' }
    | { readonly era: 'modern'; readonly method: string; readonly isRequest: boolean }
    | { readonly era: 'refused'; readonly status: 400; readonly error: JSONRPCError['error'] };
  export function postEraOf(body: JsonValue | undefined): PostEra;
  export function bindingFault(headers: RequestHeaders, method: string, params: JsonValue | undefined):
    JSONRPCError['error'] | undefined;
  export function decodeMcpName(value: string): string | undefined;   // plain or =?base64?…?=
  export class ExchangeTransport implements Transport {
    constructor(message: JSONRPCMessage);
    /** The one response to the message (a request), or undefined for a notification once delivered. */
    answered(): Promise<JSONRPCMessage | undefined>;
  }
  // InstancePool
  recordTask(taskId: string, instance: T): void;
  taskInstance(taskId: string): T | undefined;
  dropTask(taskId: string): void;
  // ScriptRunOwner
  onDiscard(listener: (handle: string) => void): () => void;
  // StreamableHttpServerOptions
  protocol?: ProtocolOption | undefined;
  // PerRequestServerApi (StreamableHttpServer.ts) is extended with the members of Task 1-2's ShimTarget the shim
  // calls (discovery, setRequestEra, scriptRunTasks, servesScriptTasks) and the close the exchange needs, so the
  // pool's instances can be handed to ModernEraShim without a cast.
  ```
- Binding rules (from SEP-2243 and SEP-2663 as `@modelcontextprotocol/server` 2.5.0 implements them; re-read the
  2026-07-28 Streamable HTTP binding page before Step 1 and record any difference in the commit message):
  - a body is modern when its method is `server/discover` or it claims any version in
    `_meta[PROTOCOL_VERSION_META]` (`claimedVersion` is a string); a claim of a version other than `2026-07-28` is
    answered `-32022` in band (HTTP 200) **before** `bindingFault` looks at `MCP-Protocol-Version`, so a 2027 claim
    never gets `400 -32020` (`PostEra` gains the in-band arm: `{ era: 'unsupported'; requested: string }`); anything
    else is legacy and served exactly as today;
  - an array body that holds a modern element → `400`, `-32600` `batches are not served on the 2026-07-28 era`;
  - a modern request needs `MCP-Protocol-Version: 2026-07-28` (absent or different → `400` `-32020`), `Mcp-Method`
    equal to the body method (→ `400` `-32020`), and `Mcp-Name` equal to `params.name` (`tools/call`, `prompts/get`),
    `params.uri` (`resources/read`) or `params.taskId` (`tasks/get`, `tasks/update`, `tasks/cancel`), after
    `decodeMcpName` (absent while the body has the field, undecodable, or different → `400` `-32020`); the words are
    fixed per fault and echo no header or body value; notifications are exempt;
  - `GET` and every other non-POST method → `405` (as today).

- [ ] **Step 1: Write `modernBinding.test.ts`** (`StreamableHttpServer` on an ephemeral port, `fetch`):
  - `server/discover` without any `x-sap-*` header → `200`, the Task 1 result shape; with `--protocol legacy`
    (option `protocol: 'legacy'`) → served as today (the SDK transport refuses the 2026 header: assert today's status
    and body, byte-equal to a 26.5-style request's).
  - `server/discover` equals a legacy `initialize` on the same server: `instructions`, `capabilities` and
    `serverInfo` deep-equal; with a script-run owner configured the extension is present (so the routing server's
    discovery is not used as it is built without owner, providers and set kind: see Step 5).
  - a body claiming `'2027-01-01'` (with or without `MCP-Protocol-Version`) → `200`, `-32022`,
    `data: { supported: ['2026-07-28'], requested: '2027-01-01' }`, never `-32020`.
  - each binding fault above → `400`, `code: -32020`, and the words contain neither the header value nor the body
    value sent (send a unique marker string in both).
  - `Mcp-Name` sentinel: `=?base64?<base64 of the tool name>?=` accepted; `=?base64?!!?=` → `-32020`.
  - a modern batch → `400` `-32600`; `GET` → `405`.
  - modern `tools/list` and a modern `tools/call` of an inspection refusal answer with `resultType` and the cache
    fields as on stdio; a legacy `initialize` + `tools/list` POST pair is answered byte-for-byte as before (compare to
    a server with `protocol: 'legacy'`).
  - a modern notification POST → `202`, empty body.
- [ ] **Step 2: Extend `InstancePool.test.ts`:** `taskInstance` answers the recorded instance by task id alone;
  `undefined` for an unknown id; after `dropTask`; after the instance
  leaves the pool (session close, idle stop, eviction, shutdown) every route of it is gone.
- [ ] **Step 3: Write `modernTasks.test.ts`** (a long session with a fake runner owner):
  - `SessionOpen`, then a modern `RunScript` with the extension and `x-mcp-state-handle` → task answer; `tasks/get`
    POSTs with the same `x-sap-*` headers and `Mcp-Name: <taskId>`, no state handle → `working` then `completed`
    with the blocking result.
  - a `RunScript` with the extension outside a long session → `long_session_required` answered as today, no task.
  - `tasks/get` with an unknown task id and with the id of a closed session → the same `-32602` (`JSON.stringify`
    equal).
  - the task id is a bearer handle: one poll with different `x-sap-*` headers than the starting call and one with
    none both read the task (`working`/`completed`), by the long session alone.
  - a modern then a legacy `RunScript` with the extension in `_meta` on one long session: the legacy call blocks and
    carries no marker (the era is set on every POST, not once).
  - two modern tool calls in one long session both answer (the exchange transport is closed after each answer).
  - `StopScript` discarding the ended run → `tasks/get` `-32602` and `taskInstance` is `undefined`
    (`onDiscard` dropped the route).
  - `SessionClose` → `-32602`; the route is gone.
  - `tasks/cancel` stops the run (`stopped_by: 'stop'`); `tasks/update` acks.
  - a `tasks/get` resets the idle bound: with the fake clock of `longSessionIdle.test.ts`, polls every 10 minutes keep
    the session alive past 30 minutes without a tool call; without them it ends.
  - a `tasks/get` is answered while a blocking tool call of the same long session is in flight (it does not take the
    instance's turn).
- [ ] **Step 4: Run Steps 1–3; expect FAIL.**
- [ ] **Step 5: Implement.**
  - `createRequestHandler`: when `protocol` is `auto`, `postEraOf(body)` first. `legacy` → today's path untouched.
    `refused` → its status and JSON-RPC error. `modern` → `bindingFault`, then:
    - `server/discover` → answered from a fresh per-request instance built like the call instances
      (`createPerRequestServer()`, not pooled, closed after the answer), or from the routing server given the same
      options (owner, resource providers, tool-set kind); never from the routing server as it is built today, whose
      discovery differs from an instance's `initialize`;
    - `tasks/*` → `pool.taskInstance(params.taskId)`, then the instance's
      `scriptRunTasks()` through the same wire builders; not found → `TASK_NOT_FOUND`, HTTP 200;
    - any other message → `pool.serve` as today (`refuseDestinationHeader`, `headerContext`, `handleFrom`,
      `useConnectionContext`, `useRequestHandle`) inside `runWithRequestContext(requestContextFromHeaders(req.headers),
      …)` as the legacy path runs, then `setRequestEra('modern')`,
      `server.connect(new ModernEraShim(new ExchangeTransport(body), { era: 'modern', target: server,
      onTaskCreated: (id) => pool.recordTask(id, server) }))`, check `res.destroyed` before writing, and write
      `answered()` as `application/json` (a notification: `202`). In a `finally`, close the shimmed exchange
      transport after the answer (1.32's `Protocol.connect` throws "Already connected" while a transport is set, so
      the next POST to a long-session instance would fail) and await `server.idle()`, as the legacy path does. The
      shim forwards `close()` and `onclose` to the inner transport for this.
    - every legacy POST calls `setRequestEra('legacy')` before serving, as `useRequestHandle` is set on every
      request: a long-session instance is reused across POSTs and must not keep a previous POST's era.

    The modern POST does not go through `StreamableHTTPServerTransport`: 1.32's transport refuses the required
    `MCP-Protocol-Version: 2026-07-28` header (`validateProtocolVersion` against its list ending at `2025-11-25`), and
    the modern binding has no stream to serve.
  - `ScriptRunOwner.onDiscard` fires after a successful discard; `StreamableHttpServer` subscribes once at
    construction (`dropTask`), and `InstancePool.drop` drops the instance's routes.
  - The HTTP launcher passes `config.protocol`.
- [ ] **Step 6: Write `modernEraHttp.test.ts`:** the HTTP binary as a child on port `0` (as `ephemeralPort.test.ts`),
  the self-check port over HTTP: discover, a task, polls until `completed`, an unknown id, a call without the extension
  blocking, legacy blocking. Same skip rule as Task 2 Step 9.
- [ ] **Step 7: Run** the new suites, `server-runtime/src/http/__tests__/` (all) and `src/__tests__/unit/scriptRuns/`;
  **expect PASS**. `npm run build` clean.
- [ ] **Step 8: Mutate:** skip `Mcp-Name`; keep a route after `SessionClose`; route
  `tasks/get` through the instance's turn. Each red, restored.
- [ ] **Step 9: Docs:** `docs/user-guide/CLIENT_CONFIGURATION.md` (HTTP: the 2026-07-28 era, the headers a client
  sends, tasks need a long session, the task id is the run's handle), `docs/architecture/` page of the HTTP
  transport, `SECURITY.md` (a task id reaches its run like `state_handle` reaches its session: keeping it is the deployer's), CHANGELOG entry. Commits:
  `feat(http): the 2026-07-28 binding`, `feat(http): tasks routed by id, checked by the long session`, `docs: …`.
- [ ] **Step 10: Live proof:** Claude over HTTP (the bench needs an HTTP server entry for `mcp-abap-adt-http`; the
  bench owner adds it) with a long `RunScript` in a long session: the task answer, polls, result reported; Codex over
  HTTP: the subagent case on the modern era.

### Task 4: Remove HTTP+SSE from the code, packages and checks

**Files:**
- Delete: `sse/`, `sse-ro/`, `compact-sse/`, `compact-sse-ro/`, `server-sse.json`, `server-sse-ro.json`,
  `server-compact-sse.json`, `server-compact-sse-ro.json`, `server-runtime/src/sse/` (with its `__tests__`),
  `server-runtime/src/__tests__/platform/sse/`
- Modify: `src/lib/config/authParameters.ts` (the refusal words `SSE_ELSEWHERE`, `TLS_ELSEWHERE`,
  `SSE_OPTIONS_REMOVED`, which point users to the removed `mcp-abap-adt-sse`: reworded so a `--sse-*` option is
  refused with "SSE was removed in 26.6.0; use mcp-abap-adt-http"; used by `coreParameters.ts` and
  `httpParameters.ts`), `src/lib/toolSet.ts`, `tools/generate-tools-docs.js` (the generator's SSE variants, so the
  generated pages stop naming them), `src/__tests__/helpers/batchModePage.ts`, `server-runtime/package.json` (the `./sse`, `./sse/server` exports and `typesVersions`, the description),
  root `package.json` (`lint`, `lint:check`, `prebuild`, `build` lists), `tools/release-dirs.json`,
  `tools/node-test-placed.json`, `tools/connection-ends.json`, `tools/batch-handlers.json`, `tools/separate-runs.json`,
  `tools/long-handlers.json`, `tools/low-to-compact.json`, `tools/tool-search.json` (each SSE entry),
  `scripts/ci/check-images.mjs` (the four SSE variants and the `GET /sse` check), `docker/` (`Dockerfile` variant,
  `docker-compose.yml` `sse` profile, `.env.example`, `README.md`), `package-lock.json` (regenerated by
  `npm install --ignore-scripts`, never edited by hand), every test that names an SSE case
- Reword (behaviour unchanged): comments naming SSE as a host in `src/embeddable/BaseMcpServer.ts`,
  `src/lib/state/idleBound.ts`, `src/lib/state/sessionKeys.ts`, `src/lib/state/InstanceState.ts`,
  `src/lib/httpTransport/*`, `src/embeddable/docs/*`, `responsible-rules/src` → "stdio and Streamable HTTP"
- Regenerated, never hand-edited: `docs/user-guide/AVAILABLE_TOOLS*.md` and `compact/docs/AVAILABLE_TOOLS.md`
  ("Generated from the tool definitions"; their lines naming `-sse` go with the generator's fix; the pin test fails
  on a hand edit).
- Not touched: `.github/workflows/**` (the repository's rule: only a `ci/*` branch with the owner's approval changes
  it). The stale words in `ci.yml` ("twelve variants", "HTTP and SSE also the health endpoint") are listed for the
  owner in the PR description.

**Interfaces:**
- Consumes: nothing new. Produces: nothing new; `@mcp-abap-adt/server-runtime/sse` no longer resolves.

- [ ] **Step 1: Inventory.** Run
  `git grep -ilw -e sse -e SseServer -e sse-ro -e compact-sse -e server-sent -- ':!docs' ':!CHANGELOG.md'
  ':!**/MIGRATION-*.md' ':!docs/superpowers'` (the plain case-insensitive `sse` matches about 1900 files: "processes",
  "classes"; the word form gives about 300) and
  write the list into the commit message of Step 3, each path with its action (delete, edit, reword).
- [ ] **Step 2: Update the guards first:** in `src/__tests__/unit/packageEntryPoints.test.ts`,
  `releaseMetadata.test.ts`, `binSmoke.test.ts`, `installMatrix.test.ts`, `toolSetParity.test.ts`,
  `servedTools.test.ts`, `fixtureRenderings`, `dependencyRule` (and every other hit of Step 1 under `src/__tests__`),
  drop the SSE rows only. The one assertion `no package, bin, export or registry file names sse` lives in
  `releaseMetadata.test.ts` alone (the release directory list has no `sse`, `sse-ro`, `compact-sse`,
  `compact-sse-ro`; no `server-*sse*.json` exists; no `server-runtime` export key contains `sse`); the other tests
  do not repeat it. Add a case for the reworded `--sse-*` refusal in the parameter tests.
- [ ] **Step 3: Run those tests; expect FAIL** (the packages still exist).
- [ ] **Step 4: Delete and edit** as listed under Files. Drop the SSE cases of `scriptRunsWiring`,
  `readBufferLaunchers`, `resourceLaunchers`, `secondCopy`, `launchersLeaveEnv` and the other platform/launcher tests.
- [ ] **Step 5: Run** `npm install --ignore-scripts` (lockfile regenerated; then check it for `"link": true` outside
  the workspace siblings and for any package not resolved from the registry), `npm run build`, the tool-docs generator (its output committed: the
  four generated pages change only by the SSE lines), `npm run lint:check`,
  the tests of Step 2, `server-runtime/src/__tests__/platform/` (all), and `npm run test:install`; **expect PASS**.
  `git grep -ilw -e sse -e SseServer -e sse-ro -e compact-sse -e server-sent -- ':!docs' ':!CHANGELOG.md'
  ':!**/MIGRATION-*.md' ':!docs/superpowers' ':!.github'` lists nothing but the reworded refusal words and the guard
  test: check each.
- [ ] **Step 6: Commits** (one per kind): `refactor: remove the SSE packages and bins`,
  `refactor(server-runtime): remove the SSE server`, `chore: drop SSE from the build, tools lists, docker and image
  checks`, `test: drop the SSE cases`, `docs(code): stdio and Streamable HTTP are the hosts`.
- [ ] **Step 7: Live proof:** build the Docker images with `node scripts/ci/check-images.mjs` locally (Docker first):
  every remaining variant passes.

### Task 5: SSE removal in the docs, the migration note, the deprecation step

**Files:**
- Create: `docs/MIGRATION-26.6.md`
- Modify: `README.md`, `docs/user-guide/CLI_OPTIONS.md` (the four SSE bins out), `docs/user-guide/CLIENT_CONFIGURATION.md`
  (the SSE section out), the install guides under `docs/installation/`, `docs/architecture/*`, `docs/deployment/*`
  (release steps that list SSE packages), `docs/development/tests/*`, `CLAUDE.md` ("The idle bound applies to HTTP and
  SSE only" → "to Streamable HTTP only"), `server/src/index.ts` and `compact/src/index.ts` headers, `CHANGELOG.md`
- Not touched: the past `docs/MIGRATION-*.md`, and the generated `docs/user-guide/AVAILABLE_TOOLS*.md` and
  `compact/docs/AVAILABLE_TOOLS.md` (Task 4 regenerates them; a hand edit is overwritten and fails the pin).

- [ ] **Step 1: Write the migration note** with the spec's §5 "Migration note" content exactly: the four bin pairs
  (`mcp-abap-adt-sse` → `mcp-abap-adt-http` (`@mcp-abap-adt/http`), `-sse-ro` → `-http-ro`, `compact-sse` →
  `compact-http`, `compact-sse-ro` → `compact-http-ro`; the tool sets are the same); one `POST` path, default `/mcp/stream/http` (the code's
  value, not the spec's `/mcp`), default port 3000 (the old pair `GET /sse` + `POST /messages`, port 3001) — verify both defaults against
  `StreamableHttpServer` and the HTTP launcher before writing them and use what the code says; `x-sap-*` on every
  request; state kept by a long session (`SessionOpen` / compact `HandlerSession open`, `state_handle` or
  `x-mcp-state-handle`, same idle bound); embedders use `/http` or host `BaseMcpServer` on their own transport. Add a
  section for the 2026-07-28 era (`--protocol legacy` to keep 26.5's wire) and for tasks.
- [ ] **Step 2: Sweep the docs:** `git grep -ilw -e sse -e SseServer -e sse-ro -e compact-sse -e server-sent --
  docs README.md CLAUDE.md` minus the migration files and the generated `AVAILABLE_TOOLS*.md`; every hit removed or reworded; a link to `MIGRATION-26.6.md` from README's transports section.
- [ ] **Step 3: Check:** run the tests under `src/__tests__/static` that Task 4's inventory named (they read the
  docs); **expect PASS**. `git status` shows no change to `docs/user-guide/AVAILABLE_TOOLS*.md` or `compact/docs/AVAILABLE_TOOLS.md`
  (generated files are not hand-edited here).
- [ ] **Step 4: CHANGELOG:** a "Removed" entry (HTTP+SSE, the four packages and bins, the registry files,
  `server-runtime/sse`), pointing to the migration note; dated.
- [ ] **Step 5: Commit** `docs: HTTP+SSE removed; migration to Streamable HTTP`.
- [ ] **Step 6: List the owner's deprecation step** in the PR description (the owner publishes; nothing here runs it):
  ```bash
  npm deprecate @mcp-abap-adt/sse "Removed in 26.6.0: use @mcp-abap-adt/http (mcp-abap-adt-http). See docs/MIGRATION-26.6.md"
  ```
  and the same for the packages of `sse-ro`, `compact-sse`, `compact-sse-ro`, each pointing to its HTTP twin. Read
  each package's exact npm name from its deleted `package.json` (`git show HEAD~N:<dir>/package.json`) and the
  registry (`npm view <name> name`) before listing it.

### Task 6: Descriptions and the scripts guide name the task route

**Files:**
- Modify: `src/lib/description/notes.ts` (a new note, used by `RunScript` / `HandlerScriptRun` only; `scriptLongRun`
  stays as it is, because `RunScripts` shares it), `src/handlers/script_run/handleRunScript.ts` (the note and the
  `wait` description), `guides/src/hint.ts` (the task sentence added for the single-run tool only,
  `runToolsOf(view).one`, not into `answersWhenEnded`'s text that reaches `RunScripts`),
  `docs/user-guide/CLIENT_CONFIGURATION.md` ("Long script runs"), `docs/user-guide/GUIDES_AND_LIBRARY.md` if it
  quotes the hint, and the regenerated `docs/user-guide/AVAILABLE_TOOLS*.md` and `compact/docs/AVAILABLE_TOOLS.md`
  (generated, never hand-edited)
- Test: `guides/src/__tests__/guides.test.ts` (or the test that pins the hint text), the description tests that pin
  `scriptLongRun`, `src/__tests__/unit/toolDescriptionsCarryNoLiterals.test.ts`

- [ ] **Step 1: Write the failing assertions.** The run tools' description (core `RunScript`, compact
  `HandlerScriptRun`) and the scripts hint contain: "Where the client asks for background tasks, a run started
  without wait: false comes back as a task the client follows; otherwise the call waits." (exact text; every eligible
  call becomes a task, not only a long one; the `wait` field's description says the same for its absent/true case). No description or hint names a client (assert none of
  `Claude`, `Codex`, `agy`, `Antigravity`, `Gemini`, `Cursor` appears in any tool description or guide text). The
  `RunScripts` / `HandlerScriptRuns` texts and the hint's text for them do not get the sentence (assert `RunScripts`'s
  description is unchanged).
- [ ] **Step 2: Run; expect FAIL. Implement** the texts. Regenerate the tool pages with the repository's doc generator (the four
  generated files named above, as commit `f7e540862` did).
- [ ] **Step 3: Run** the affected description, guide and literal tests; **expect PASS**. `npm run build` clean.
- [ ] **Step 4: Docs:** `CLIENT_CONFIGURATION.md` "Long script runs": a client that supports MCP Tasks gets a long
  `RunScript` as a background task (which client versions and settings, from the bench report's "What the guides must
  tell users", Claude Code part), the subagent route for the others (kept), the table kept. CHANGELOG entry.
- [ ] **Step 5: Commits:** `feat(descriptions): the run tools name the task route`, `docs: long runs as tasks in
  client configuration`.
- [ ] **Step 6: Live proof:** one Claude run (stdio) on the long case: the model's text after the task answer shows
  it treated the call as a background task (the turn ends, the result is reported after the task notification).

### Task 7: Analytics prompts per use case, with a client argument

Owner, 2026-12-15. One MCP prompt per analytics use case, whose text tells the agent how to launch the long run for
the client it is.

**Files:**
- Modify: `src/lib/prompts/register.ts`, `src/lib/prompts/served.ts` (the new prompts, registered like the existing
  ones), `src/lib/prompts/completion.ts` (completion of `client`), the prompts page of the user guide and
  `CHANGELOG.md`
- Create: `src/lib/prompts/analytics.ts` (the seven prompt definitions and the four launch paragraphs)
- Test: `src/__tests__/unit/prompts/analyticsPrompts.test.ts`
- Read first: the typed headers (`@input`, `@output`) of `script-library/scripts/analytics/core/` and
  `script-library/scripts/analytics/compact/`: `corpus`, `impact`, `development`, `call-graph`, `dependency-graph`,
  `excerpt`, `classes`; the probe report
  `/home/okyslytsia/prj/mcp-abap-adt-bench/results/20261215-tasks-and-subagents-probe.md`.

- [ ] **Step 1: Write the failing tests** (`analyticsPrompts.test.ts`), each asserting exact values:
  - Core lists exactly seven new prompts named `analytics-corpus`, `analytics-impact`, `analytics-development`,
    `analytics-call-graph`, `analytics-dependency-graph`, `analytics-excerpt`, `analytics-classes`; compact lists the
    same seven. Each prompt's arguments are exactly the script's `@input` fields (name, required flag, description
    taken from the header) plus `client` (required, description names the four values).
  - `client` completion: `completion/complete` for argument `client` with prefix `""` answers `claude`, `codex`,
    `antigravity`, `other`; prefix `c` answers `claude`, `codex`; prefix `z` answers `[]`.
  - Core texts name the run tool `RunScript`, compact texts `HandlerScriptRun`, and each names the script's URI.
  - Per use case the four texts (`client` = `claude`, `codex`, `antigravity`, `other`) are identical outside one
    paragraph: remove the launch paragraph (marked in the source by one constant per client) and the four remainders
    are byte-equal. The launch paragraphs: `claude` runs the call as an MCP task (the run tool called once; the
    client follows the task; the model reports when the result arrives); `codex` hands the run to a subagent (Codex
    `[agents] enabled = true`, the server's `tool_timeout_sec` above the run time) and goes on; `antigravity` hands
    it to a subagent (`invoke_subagent`, `timeoutSeconds` above the run time); `other` makes one waiting call, with
    the work split into runs that fit the client's per-tool limit.
  - Every text, in all four, asks the agent to read the stored resources from the run's index (ListResources,
    ReadResource) and to state why it does each step.
  - An unknown `client` value is refused with the prompt arguments' own error (the existing prompts' wording).
  - Access narrowing: with the run tool denied (core `RunScript`, compact `HandlerScriptRun`), the seven prompts are
    not listed and `prompts/get` answers not found, as the existing prompts do for a denied tool (follow
    `served.ts`'s check); with it allowed they are listed.
  - Naming: no text names a consumer or embedder application; client names appear only in the launch paragraphs
    and the `client` description.
- [ ] **Step 2: Run; expect FAIL. Implement** the definitions in `analytics.ts`, register them in `register.ts` and
  `served.ts`, add the `client` completion.
- [ ] **Step 3: Mutate each rule once:** drop one launch paragraph, change a prompt's run tool, let a denied tool
  keep its prompt, add a client value to completion; each makes its test red; restore.
- [ ] **Step 4: Docs:** the prompts page of the user guide (each prompt, its arguments, the four client values and
  what each changes), `CHANGELOG.md` entry with the date.
- [ ] **Step 5: Commit:** `feat(prompts): analytics prompts per use case with a client argument`.

### Task 8: `--guides on|off`

Owner, 2026-12-15, for the matrix's guides-off arm.

**Files:**
- Modify: `src/lib/config/authParameters.ts` (a `GUIDES_ROW` beside `SCRIPT_LIBRARY_ROW`, its parse, the README row
  and the `CLI_OPTIONS` row), every binary's option table (the same places `--script-library` is listed in each
  binary), the server instructions and tool descriptions that point to guides, the guide tool and guide resource
  registration, the config README, `CLI_OPTIONS` documentation and `CHANGELOG.md`
- Test: the tests that pin `--script-library` (mirror them), `src/__tests__/unit/guidesSwitch.test.ts`

- [ ] **Step 1: Write the failing tests:**
  - Parsing mirrors `--script-library` exactly: CLI `--guides on|off`, env `MCP_GUIDES`, YAML `guides.enabled`,
    default on; precedence and invalid-value answers equal to the `--script-library` ones (copy its cases, change
    the names).
  - Every binary's table lists `--guides` (the test that walks the binaries' tables for `--script-library` walks it
    for `--guides` too).
  - Off: `tools/list` has no guide tool, `resources/list` no guide resource, reading a guide URI is not found, and no
    server instructions text and no tool description names a guide (assert absence of the guide tool names, the
    guide URI scheme and the word `guide` in the instructions and in every description).
  - On: the instructions, the tool and resource lists and the descriptions are byte-identical to the current
    output (compare with a recording taken before the change, committed as a fixture).
- [ ] **Step 2: Run; expect FAIL. Implement** by mirroring `SCRIPT_LIBRARY_ROW`.
- [ ] **Step 3: Mutate each rule once:** a guide tool left in the list when off, a guide resource left, a pointer left
  in the instructions, a pointer left in one description, the default flipped; each makes its test red; restore.
- [ ] **Step 4: Docs:** `CLI_OPTIONS`, the config README row, `CHANGELOG.md` entry with the date.
- [ ] **Step 5: Commit:** `feat(config): --guides on|off`.

### Prompt catalog (Tasks 9–13)

Owner, 2026-12-15. **Spec:** `docs/superpowers/specs/2026-12-15-prompt-catalog-design.md`; its §6 (owner's decisions)
overrides every earlier section — read it whole before any of these tasks. Order and why: the requirement links and
header tags (9) come first, since every later task gates on them; the composing scripts (10) before the catalog (11),
because the analytics scripts rows require them to exist; tiny's texts (12) are page steps the catalog renders; the
cross-product test and the regenerated docs (13) close over all of it. Task 7's `client` launch paragraphs and the
subagent / long-session rules (`LAUNCH_PARAGRAPHS`, `launchParagraph`, `SUBAGENT_SESSION`, `READ_PARAGRAPH`,
`EXPLAIN_PARAGRAPH` in `src/lib/prompts/analytics.ts` at HEAD) are kept word for word and reused, never rewritten.

Rules for all five: a prompt or a route is decided only by `renderPage` over a `ProviderView` (no second evaluator,
no hand-written route table); no tool name is written in lib's prompt code that `guides/src/pageTools.ts` already
names; no regex; CHANGELOG entries dated; the Task 7 CHANGELOG entry stays as written (a new entry states what changed).

### Task 9: Requirement links, the system kind and the header tags

**Files:**
- Modify: `src/lib/resources/providerView.ts` (`systemKind`), `src/embeddable/BaseMcpServer.ts` and
  `HandlerExporter`'s view builders (pass the stated kind), `src/lib/resources/providers.ts` (`prompts?`, its types),
  `src/embeddable/index.ts` (exports), `guides/src/pages.ts` (three links, the caller), `guides/src/pageTools.ts`
  (`compactPart`), `script-library/src/header.ts` (`@kind`, `@calls` value, `@runs`), `script-library/src/catalog.ts`
  (`visible`), every compact script header that calls a dispatching tool for one value (`script-library/scripts/*/compact/*.js`:
  the workaround ones `HandlerCreate CLASS`, `HandlerUpdate CLASS`, `HandlerLock CLASS`, `HandlerActivate CLASS`,
  `HandlerProfileRun CLASS`, `HandlerDelete CLASS`; the analytics ones the values their code sends, read from each
  script's `mcp.call` sites), every workaround header (`@kind onprem`, core and compact), `script-library/src/shipped.ts`
  (regenerated by `npm run library:generate`), `script-library/README.md` (the tags)
- Test: `guides/src/__tests__/promptLinks.test.ts` (new), `script-library/src/__tests__/header.test.ts`,
  `script-library/src/__tests__/provider.test.ts`, `src/__tests__/unit/resources/providerView.test.ts`

**Interfaces:**
- Produces (lib):
  ```ts
  // providerView.ts — ProviderView and ProviderViewInput gain:
  readonly systemKind: AbapSystemKind | undefined;   // the stated kind; undefined where none is stated
  // providers.ts
  export interface PromptKit {
    readonly view: ProviderView;
    readonly stateHandle: boolean;                    // PromptSource.stateHandle
    readonly clients: typeof ANALYTICS_CLIENTS;
    readonly clientArgument: () => PromptArgumentsSchema[string];   // closedRequiredArgument(CLIENT_WORDS, ANALYTICS_CLIENTS)
    readonly launchParagraph: (client: AnalyticsClient) => string;  // launchParagraph(client, stateHandle)
    readonly readParagraph: string;                   // READ_PARAGRAPH
    readonly explainParagraph: string;                // EXPLAIN_PARAGRAPH
    readonly refuse: (words: string) => never;        // throws promptRefusal(words)
  }
  export interface ProvidedPrompt {
    readonly name: string;
    readonly description: string;
    readonly argsSchema: PromptArgumentsSchema;
    instruction(args: Readonly<Record<string, string | undefined>>): PromptInstruction;
  }
  ResourceProvider.prompts?(kit: PromptKit): readonly ProvidedPrompt[];
  ```
  The `client` value is checked by the kit's helpers (the Task 7 refusal words, unchanged).
- Produces (guides, `pages.ts`):
  ```ts
  ToolNames.compactPart?: string;      // served where the compact tool's `part` enum lists it
  type Link = … | { readonly kind: AbapSystemKind } | { readonly caller: Caller; readonly link: Link };
  Links.caller?: Caller;               // the default caller of a tool link; absent: model or script (guide pages, as today)
  export function servedTool(view: ProviderView, names: ToolNames, caller?: Caller): string | undefined;
  ```
  `{ kind }` is served where `view.systemKind` equals it (undefined kind: unserved). `{ caller, link }` evaluates
  `link` with that caller, whatever `Links.caller` says; never named. A `{ tool }` link is checked against
  `view.modelTools` for `'model'`, `view.scriptTools` for `'script'`, either when no caller is given.
- Produces (script-library, `header.ts`): `LibraryHeader` gains `kind?: AbapSystemKind` (`@kind onprem|cloud`; any
  other value a problem `@kind must be onprem or cloud`), `calls: readonly { tool: string; value?: string }[]` (the
  text after the first space is the value; more than one space a problem `@calls takes a tool and at most one value`),
  `runs: readonly string[]` (`@runs <group>/<name>`, no `/` a problem `@runs names <group>/<name>`).
  `visible(script, view)` additionally requires: `kind` absent or equal to `view.systemKind`; each call's value
  offered by the tool's registered schema (the same `DISPATCH_FIELDS` / `enumOf` check `servedTool` makes — move that
  check to one exported function both packages call, `offersValue(tool: ViewTool, value: string): boolean`, in lib's
  `providerView.ts`); each `runs` script visible (recursively, of the same set) and `uriRunnable(view, 'script')`.

- [ ] **Step 1: Write the failing tests.**
  `providerView.test.ts`: `systemKind` is the input's, `undefined` when absent; `offersValue` true for
  `HandlerCreate` `CLASS` on full compact, false with `HandlerCreate.CLASS` denied.
  `promptLinks.test.ts` (views from `guides/src/__tests__/views.ts`): `{ kind: 'onprem' }` served on onprem only,
  never with no kind; `{ tool: { compact: 'HandlerGet', compactValue: 'PACKAGE', compactPart: 'contents' } }` served on
  compact, unserved when the part is cut from the schema (a view built with `HandlerGet`'s `part` enum without
  `contents`); `{ caller: 'model', link: TRANSPORTS }` unserved on tiny and served on core, `{ caller: 'script', … }`
  served on both; a tool in `Served.scriptOnly` on core: `caller: 'model'` unserved, `'script'` served; a guide page
  rendered with no `Links.caller` is byte-equal to HEAD's rendering for every page and set (recorded before the
  change).
  `header.test.ts`: `@kind onprem` parsed; `@kind lunar` → the problem words; `@calls HandlerCreate CLASS` →
  `{ tool: 'HandlerCreate', value: 'CLASS' }`; `@calls A B C` → the problem words; `@runs analytics/corpus` parsed;
  `@runs corpus` → the problem words.
  `provider.test.ts`: every workaround script is listed and readable on onprem and `resource_not_available` on cloud
  and with no kind; a compact workaround script is hidden with `HandlerCreate.CLASS` denied (its catalog does not name
  it, a run of its URI answers `resource_not_available`); a header with `@runs analytics/corpus` (a test fixture) is
  hidden at `nestingDepth: 0` and where `corpus.js` is hidden.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** the view field (the kind from `statedEnvironment(this.statedSystemType())` in
  `BaseMcpServer.providerView()`, the exporter's stated kind on its path), `offersValue`, the links, the header tags
  and `visible`; add the tags to the headers listed under Files; `npm run library:generate`.
- [ ] **Step 4: Run** the four suites, `guides/src/__tests__/` and `script-library/src/__tests__/` (all); **expect
  PASS**. `npm run build` clean.
- [ ] **Step 5: Mutate:** drop the kind check in `visible` (provider test red), drop the value check (red), treat an
  undefined kind as served (red). Restore.
- [ ] **Step 6: Docs:** `script-library/README.md` (`@kind`, `@calls <tool> <value>`, `@runs`),
  `docs/user-guide/GUIDES_AND_LIBRARY.md` (what hides a script), CHANGELOG entry (the 2026-12-13 rule "the catalog
  checks tools only" is superseded: say so). Commits: `feat(guides): kind, caller and part links`,
  `feat(library): @kind, @calls values and @runs hide what cannot run`, `docs: …`.

### Task 10: The composing analytics scripts

**Files:**
- Create the composing scripts for report explanation, change impact, usage listing and development
  documentation under `script-library/scripts/analytics/{core,compact}/`.
- Modify: `script-library/scripts/analytics/USE.md` (a section per composing script, a composition section naming
  what each runs), `script-library/src/shipped.ts` (regenerated)
- Test: `script-library/src/__tests__/analyticsUseCases.test.ts` (new; QuickJS runs as `analytics.test.ts` drives
  them, the fake tools of its fixtures), `script-library/src/__tests__/headersComplete.test.ts` (covers them by
  construction)

**Interfaces:**
- Consumes: Task 9's `@runs`, `@calls` values.
- Produces: four scripts per set, each with a typed header (`@script`, `@description`, `@input`, `@output`), its
  `@calls` (the run tool — `RunScript` / `HandlerScriptRun` — and `ReadResource`, `WriteResource`), `@runs` and
  `@group analytics`. Each runs the analytics scripts by URI, one level down, passes each one's URIs to the next and
  returns `{ stored_in, resources, next, … }` in the other analytics scripts' shape (`next`: the excerpt run with its
  `index` filled, and the reads):
  | Script | `@input` (members copied, words included, from the named script's header) | Runs, in order |
  |---|---|---|
  | report explanation | corpus's `root` (required) | corpus (`root`), call-graph and dependency-graph (`index`) |
  | `change-impact` | corpus's `root` (required); impact's `depth` | corpus (`root`), impact (`index`, `depth`) |
  | usage listing | impact's `targets` (required) | impact (`targets`, `depth: 1`) |
  | development documentation | development's `packages`, `transports` (`anyOf`, one required) | development, corpus (`development`), call-graph and dependency-graph (`index`) |
  The output names each URI it got (`index_uri`, `overview_uri`, `graph_uri`s, `development_uri`) and the counts of
  the runs it made; no source text.

- [ ] **Step 1: Write the failing tests** (`analyticsUseCases.test.ts`), per script and per set: the runs it makes
  are exactly the table's, in order, with the URIs of the previous answers (assert the `script_uri` and `args` of each
  recorded run call); its answer validates against its `@output`; a failed inner run ends the script with that run's
  error named (`error.script` the inner URI); with `nestingDepth: 0` the script is not listed and its catalog
  section and composition section are absent (Task 9's `@runs`); the compact development documentation answer carries no
  default transports (compact reads no version history: assert `transports` absent from the development run's args).
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Write the scripts and the `USE.md` sections;** `npm run library:generate`.
- [ ] **Step 4: Run** `script-library/src/__tests__/` (all); **expect PASS**. `npm run build` clean.
- [ ] **Step 5: Mutate:** swap the order of two runs in one script (red); drop one `@runs` line (the nesting test red).
  Restore.
- [ ] **Step 6: Live proof** (bench stand-in or SAP, one run per set): report explanation script on the bench's report case
  through `RunScript` / `HandlerScriptRun`: one run, the inner runs in its run tree, the URIs readable. Report the run
  directory.
- [ ] **Step 7: Docs and commit:** `script-library/README.md` script list, CHANGELOG entry;
  `feat(library): one composing script per analytics use case`.

### Task 11: The catalog — rows, provided prompts, operations kept

**Files:**
- Create: `guides/src/prompts.ts` (the table and its renderer), `guides/src/__tests__/promptCatalog.test.ts`
- Modify: `guides/src/useCases.ts` (the page `where-used` renamed usage listing: name, and every link to it),
  `guides/src/provider.ts` (`prompts(kit)`), `guides/src/index.ts`, `src/embeddable/BaseMcpServer.ts`
  (`listPromptsOfServedScripts` → `listProvidedPrompts`), `src/lib/prompts/analytics.ts` (keeps only the client words,
  launch, read and explain paragraphs; `ANALYTICS_USE_CASES`, `PARTIAL_ROUTES`, `RouteTool`, `PartialRoute`,
  `familyOf`, `ANALYTICS_PARTIAL_USE`, `SCRIPT_ONLY_WORDS`, `ROUTES_HEADLINE`, `analyticsPrompts` deleted),
  `src/lib/prompts/prompts.ts`, `src/lib/prompts/types.ts` (`PromptName` the nine operations only;
  `AnalyticsScript`, `AnalyticsPromptName`, `PromptSource.servedScripts` removed), `src/lib/prompts/source.ts`,
  `src/lib/prompts/register.ts` (registers `ProvidedPrompt`s beside the operations), the guide tests and fixtures
  that name `where-used` (`tests/fixtures/guides/guides-on.json` regenerated — the one name changes, nothing else)
- Test: `promptCatalog.test.ts`, `src/__tests__/unit/prompts/analyticsPrompts.test.ts` (rewritten for the
  per-script prompts as provided prompts), `src/__tests__/unit/prompts/promptRegistration.test.ts`,
  `src/__tests__/unit/guidesSwitch.test.ts`

**Interfaces:**
- Consumes: Task 9 (`PromptKit`, `ProvidedPrompt`, links, `Links.caller`), Task 10 (the four scripts).
- Produces (`guides/src/prompts.ts`):
  ```ts
  export type PromptSubgroup = 'tools' | 'scripts';
  export interface PromptArgument {
    readonly name: string;
    readonly description: string;        // the row's own words
    readonly required: boolean;
    readonly json: boolean;              // written as JSON, else a string
    readonly needs?: readonly Link[];    // dropped where unserved
  }
  export interface PromptRow {
    readonly page: string;               // a USE_CASES or WORKAROUNDS name
    readonly group: UseCaseGroup | 'workaround';
    readonly subgroup: PromptSubgroup;
    readonly sets: readonly ('core' | 'compact' | 'tiny')[];
    readonly requires?: readonly Link[];
    /** Scripts rows: the one library script the prompt launches (`<group>/<name>`). */
    readonly script?: string;
    readonly arguments: readonly PromptArgument[];
  }
  export const PROMPT_ROWS: readonly PromptRow[];
  /** The per-script rows (decision 3): one per analytics library script, its arguments its header's `@input`. */
  export const SCRIPT_PROMPTS: readonly string[];   // 'corpus', 'impact', 'development', 'call-graph', 'dependency-graph', 'excerpt', 'classes'
  export function providedPrompts(links: Links, kit: PromptKit): readonly ProvidedPrompt[];
  ```
- Names: tools rows `<group>-<page>`, scripts rows `<group>-<page>-script`, per-script `analytics-<script>`.
- The rows (spec §6.1): tools — the 10 use cases and the 8 workarounds, `sets: ['core', 'compact']`; scripts — the 4
  analytics use cases (`script` the Task 10 script, `requires: [{ nestedRuns: true }]`) and the 5 workarounds with a
  script (`logs`, `texts`, `field-catalog`, `transport-keys`, `version-history`; `script` the page's first library
  script, the others named in the text through the page's own links), `sets: ['core', 'compact', 'tiny']`; the
  workaround rows `customizing`, `logs`, `texts`, `field-catalog`, `transport-keys`, `version-history` carry
  `requires: [{ kind: 'onprem' }]` in both subgroups (decision 4). No development or support scripts row, none for
  `helper-class`, `run-sequence`, `customizing` (decision 8).
- Rendering: a row is evaluated with `Links.caller` `'model'` for a tools row and `'script'` for a scripts row; a
  scripts row additionally needs `uriRunnable(view, 'model')` and its `{ script }` served. The text is the page's
  rendering (`renderPage`) under the headline `The <use case title>, for <args as JSON>.`; a scripts prompt adds one
  step, the run of its script (`script_uri`, `args`), and the notes `kit.launchParagraph(client)`,
  `kit.readParagraph`, `kit.explainParagraph` (Task 7's order); a tools prompt the note `kit.explainParagraph` only
  and no `client` argument. A scripts prompt's arguments are `client` first (required), then the row's, required
  before optional.
- Arguments (the row's own words; a member a script answers — `index`, `development`, `name`, `take`, `format` — is
  never an argument of a tools prompt):
  | Use case | Tools prompt | Scripts prompt |
  |---|---|---|
  | report explanation | `program` (required) | `root` (required, corpus's words) |
  | change-impact | `object` (required), `object_type` (required) | `root` (required), `depth` |
  | usage listing | `object` (required), `object_type` (required), `part` (a method or routine) | `targets` (required, JSON) |
  | development documentation | `package` or `transport` (one required, refused `<prompt>: give package or transport.`) | `packages` / `transports` (JSON) |
  | development, support, workaround rows | the page's subject, one argument each, named in the row (`object`, `dump_id`, …) and described in the row | — |
  Implementer: write each development/support/workaround row's argument from its page's first step; the review
  checks each against the page.
- **The deferred minor (Task 7 review):** with the two-route prompt gone (decision 6) the partial-only per-script
  prompt no longer exists; its rule moves here: a tools prompt's argument that shares a name with an analytics
  script's `@input` member (`root`, `package`/`packages`, `targets`, `depth`) carries the plain-tool route's own
  description, never the header's. Pinned by a test below.

- [ ] **Step 1: Write the failing tests** (`promptCatalog.test.ts`, views from `views.ts`, the library provider):
  - `the table is the guides'`: every row's `page` exists, its `group` is the page's (`workaround` for a workaround),
    every `script` and every `{ script }` it names exists in the library for each set in `sets`; names unique; no row
    named `where-used` or clashing with an operation prompt (`create`, …, `where_used`, `transport`).
  - `full core onprem with the library lists` exactly the 18 tools and 16 scripts names of spec §6.1; full compact
    the same names; tiny the 16 scripts names and no tools name; core-ro and compact-ro no `workaround-*`; cloud no
    `workaround-{customizing,logs,texts,field-catalog,transport-keys,version-history}*`; `nestingDepth: 0` none of
    the four `analytics-*-script` use-case prompts and still the seven per-script prompts.
  - `a tools prompt names model tools only`: on core with `ListTransports` script-only, `analytics-change-impact`'s
    text does not name `ListTransports`.
  - `a scripts prompt launches one run`: report explanation script prompt's instruction has exactly one step, the
    run tool with the report explanation script URI; its notes are Task 7's paragraphs for
    each `client`, byte-equal to `launchParagraph(client, stateHandle)` etc.
  - `the four client texts differ only in the launch paragraph` (Task 7's rule, kept for every scripts prompt and
    every per-script prompt).
  - `per-script prompts`: the seven names, `client` first, then each script's `@input` members (name, required,
    description from the header), on core and compact; not listed with the library off or the run tool denied.
  - `plain words for plain arguments` (the deferred minor): no tools prompt's argument description equals any
    analytics script's `@input` member description; no tools prompt has an argument named `index`, `development`,
    `name`, `take` or `format`.
  `promptRegistration.test.ts`: `registerAbapPrompts` (no provider) lists the nine operation prompts only;
  `BaseMcpServer` with the guides provider lists the operations then the provided ones; `guidesSwitch.test.ts`: with
  `--guides off` only the nine operation prompts (decision 10).
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** the rename (`where-used` → usage listing, page and links; nothing else of the page
  changes), `prompts.ts`, the provider's `prompts(kit)`, the lib side (`listProvidedPrompts` builds the kit from the
  instance's view and `PromptSource.stateHandle`, re-registers once the view exists as today, after lib's operation
  prompts), and the deletions in `analytics.ts`, `types.ts`, `source.ts`, `prompts.ts`.
- [ ] **Step 4: Run** the suites above, `src/__tests__/unit/prompts/` (all), `guides/src/__tests__/` (all),
  `WRITE_LISTED_PROMPTS=1` for `promptListing.test.ts` with the diff read (the analytics rows replaced by the catalog's
  per set and kind; the operations unchanged); **expect PASS**. `npm run build` clean.
- [ ] **Step 5: Mutate:** drop `{ kind: 'onprem' }` from the `logs` tools row (cloud listing red); evaluate a tools
  row with no caller (the script-only test red); copy `impact`'s `depth` description into `analytics-change-impact`
  (the plain-words test red); register the provided prompts with the guides off (red). Restore.
- [ ] **Step 6: Commits:** `refactor(guides): the where-used use case is usage listing`,
  `feat(prompts): the catalog — a prompt per use case and subgroup, from the guides`,
  `refactor(prompts): lib keeps the operation prompts and the launch words`.

### Task 12: Tiny's follow-ups as a script of the model's own

**Files:**
- Modify: `guides/src/useCases.ts` (the analytics pages' follow-up steps)
- Test: `guides/src/__tests__/pages.test.ts`, `guides/src/__tests__/promptCatalog.test.ts`

**Interfaces:**
- Consumes: Task 9's `{ caller }` link; Task 11's scripts rows.
- Produces: for each analytics follow-up step that needs a tool — report explanation's selection texts and field lists,
  `change-impact`'s open transports and its source search, the source search for usage listing — a twin step:
  `needs: [{ caller: 'script', link: X }]`, `unless: [{ caller: 'model', link: X }]`, text "…: make these calls inside
  a script of your own (the scripts guide shows how) and return only what the answer needs." with the original
  step's subject; the original step gets `needs`/`see` with `{ caller: 'model', link: X }`. On core and compact (the
  model holds X) the page renders as before; on tiny, and wherever X is script-only, the twin.

- [ ] **Step 1: Write the failing tests:** on tiny, `analytics-change-impact-script`'s text holds the twin of the
  transports step naming `ListTransports` as a script's call and no step telling the model to call it; on core it is
  byte-equal to Task 11's rendering; every guide page on every set of `TOOL_SETS` with no prompt (the guide resource
  itself) is byte-equal to the Task 11 rendering except on tiny and script-only narrowings, where only the twins differ.
- [ ] **Step 2: Run; expect FAIL. Step 3: Write the steps. Step 4: Run** `guides/src/__tests__/` (all); **expect
  PASS**.
- [ ] **Step 5: Mutate:** drop one `unless` (core shows both steps: red). Restore.
- [ ] **Step 6: Commit** `feat(guides): tiny's follow-ups as a script of the model's own`.

### Task 13: Nothing switched off is shown — the cross product, and the docs

**Files:**
- Create: `src/__tests__/unit/prompts/promptCatalogMatrix.test.ts`
- Modify: `tests/fixtures/tools/listed-prompts.json` (regenerated), `docs/user-guide/PROMPTS.md` (regenerated by
  `npm run docs:tools`), `docs/user-guide/GUIDES_AND_LIBRARY.md` (the catalog: subgroups, names, what hides a row),
  `CHANGELOG.md`

- [ ] **Step 1: Write the matrix test.** Axes: every set of `TOOL_SETS` × narrowing (none; each tool any row links,
  denied one at a time; each compact value a row links, denied; each such tool script-only; data tools off; the `-ro`
  sets are already in `TOOL_SETS`) × system kind (`onprem`, `cloud`, none) × library (served, absent) × guides
  (provider registered, absent) × `nestingDepth` 0 / 1 × `sessionKeys` 1 / 2 × `client` (the four values) × transport
  (`stateHandle` false / true). For each listed prompt and each `prompts/get` with valid arguments:
  - every tool name in the text and steps is served to the subgroup's caller (model for tools prompts and for a scripts
    prompt's run step; script for a twin step), with its compact value and part;
  - every `mcp-abap://library/…` URI in the text is visible (`library.read(uri, view)` defined);
  - every `mcp-abap://guide/…` URI is served by the guides provider in that view;
  - a row whose requirement is unserved is not listed, and `prompts/get` of it answers not found;
  - with the guides absent only the nine operation prompts are listed; on `legacy` none.
  Plus `everything on is shown`: full core and full compact, onprem, library and guides on, `nestingDepth` 1 → every
  row of their set (spec §6.1 counts); tiny likewise for its 16. The combinations are walked, not sampled; the test
  builds each view once per (set, narrowing, kind, library, nesting, keys) and reuses it across `client` and transport.
- [ ] **Step 2: Run; expect PASS** (Tasks 9–12 built it). It must be load-bearing: **mutate** — remove `{ kind:
  'onprem' }` from one row, a `@kind` from one header, the `nestedRuns` requirement from one scripts row, one `@calls`
  value — each makes it red; restore.
- [ ] **Step 3: Regenerate** `listed-prompts.json` (`WRITE_LISTED_PROMPTS=1`, its diff read: per set and kind the
  operations, then the catalog's rows) and `PROMPTS.md` (`npm run docs:tools`); `git diff --stat` touches no other
  generated page.
- [ ] **Step 4: Docs:** `GUIDES_AND_LIBRARY.md` (the catalog tree: set → subgroup → group → use case; the names; the
  operations group; what hides a row), CHANGELOG entry (the catalog; the seven per-script prompts lose their partial
  route; `where-used` → usage listing; lib's `PromptSource.servedScripts`, `AnalyticsScript`, `AnalyticsPromptName`
  removed, `ResourceProvider.prompts`, `ProviderView.systemKind` added; without the guides only the operation
  prompts).
- [ ] **Step 5: Commits:** `test(prompts): nothing switched off is shown, over every set and switch`,
  `docs: the prompt catalog`.
- [ ] **Step 6: Live proof:** one Claude run on core and one Codex run on compact (stdio, SAP), each started by
  `prompts/get` of report explanation script prompt with its `client`: one run of report explanation script, the stored
  resources read, the answer given. Report the run directories.

### Task 14: Proof and the release gate

**Files:** none of the product; bench results and bench steps in the bench repository
(`/home/okyslytsia/prj/mcp-abap-adt-bench`; local commits, never pushed).

- [ ] **Step 1: Full suite and CI static steps once:** `npm test` (save the full log), `npm run lint:check`,
  `npm run build` on a clean tree (`git status` clean after it), `npm run test:install`, `npm audit
  --audit-level=moderate`, and every other static step `ci.yml`'s `static-checks` job runs (read the job's steps and
  run each command). Fix any failure in the task it belongs to (new commit, same PR).
- [ ] **Step 2: Bench install** of this build (HARNESS.md "Prerequisites"; record branch and commit in `BUILD.json`).
- [ ] **Step 3: Live runs on SAP** (one at a time; the tunnel pinged first):
  - Claude Code, stdio and HTTP: a long `RunScript` and a long `HandlerScriptRun` run as tasks; 0 model requests
    while they run; the result reported; a cancelled task leaves no SAP session.
  - Codex and agy: the subagent case on the modern era (stdio).
  - Claude with `MCP_PROTOCOL_NEGOTIATION=legacy`: still works (blocking).
  - A sweep on the modern era: the bench's tool sweep (or one run of the matrix case per server: core, compact,
    tiny, and their `-ro` twins) proves every tool still answers.
- [ ] **Step 4: Investigate the forced close.** Bench core and compact runs end with exit 1 "Not finished at the
  forced close: the logoffs" (seen since Task 1). Reproduce on one core and one compact run, find which side leaves
  the logoffs unfinished (this server's shutdown, or the bench harness's close), fix the cause on the side it belongs
  to (a product fix is a commit with a test in this PR; a harness fix a local bench commit), and show a run that
  ends exit 0. Before matrix 2.
- [ ] **Step 5: Bench steps** (local commits in the bench repository, never pushed): a run option
  `--start prompt:<name>` that starts the case by the named prompt (`prompts/get` with the agent's `client` value:
  `claude`, `codex`, `antigravity` for agy) instead of the plain case prompt; passing `--guides off` through to the
  server's command line; both recorded in each run's metadata so a report row names its arm.
- [ ] **Step 6: Release gate (owner's), matrix 2.** The base matrix is unchanged: core, tiny, compact and arc-1, every
  agent on the modern era, every tool working, results no worse than 26.5. It gets two more comparisons besides
  arc-1:
  - **Use-case prompt vs plain request:** the same case started once by the use-case scripts prompt of Task 11
    (`prompts/get` with the agent's `client` value: report explanation script prompt for `rfbila00-discovery`; for
    `enhancement-graph` the use case its case file names, recorded in the run metadata) and once by the plain case
    prompt.
  - **Guides on vs off:** the same case with `--guides off`.
  Both arms run on the core and compact servers, cases `rfbila00-discovery` and `enhancement-graph`, agents `codex`,
  `claude`, `agy`, 2 repetitions each. The report tables add, per arm: requests, input and output tokens, tokens
  while a long run works, script-vs-hand reads, superfluous calls, guide reads, checklist score (blind). Results
  committed in the bench repository.
- [ ] **Step 7: Before the PR:** delete `docs/superpowers/specs/2026-12-15-mcp-tasks-shim-design.md`,
  `docs/superpowers/specs/2026-12-15-prompt-catalog-design.md` and this plan (commit `docs: the tasks-shim and
  prompt-catalog specs and the plan leave — implemented`); the PR description carries the release order
  (lib first, floors to `^26.6.0`), the `npm deprecate` lines of Task 5, and the `ci.yml` wording for a `ci/*` change.

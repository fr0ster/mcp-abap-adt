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

**Spec:** `docs/superpowers/specs/2026-12-15-mcp-tasks-shim-design.md`. Its §7 (owner's decisions) overrides every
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
  static step run once, in Task 9.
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

### Task 9: Proof and the release gate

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
  - **Use-case prompt vs plain request:** the same case started once by the analytics prompt (with the agent's
    `client` value) and once by the plain case prompt.
  - **Guides on vs off:** the same case with `--guides off`.
  Both arms run on the core and compact servers, cases `rfbila00-discovery` and `enhancement-graph`, agents `codex`,
  `claude`, `agy`, 2 repetitions each. The report tables add, per arm: requests, input and output tokens, tokens
  while a long run works, script-vs-hand reads, superfluous calls, guide reads, checklist score (blind). Results
  committed in the bench repository.
- [ ] **Step 7: Before the PR:** delete `docs/superpowers/specs/2026-12-15-mcp-tasks-shim-design.md` and this plan
  (commit `docs: the tasks-shim spec and plan leave — implemented`); the PR description carries the release order
  (lib first, floors to `^26.6.0`), the `npm deprecate` lines of Task 5, and the `ci.yml` wording for a `ci/*` change.

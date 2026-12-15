# MCP Tasks through a 2026-07-28 shim — design (26.6.0)

Owner's decisions (2026-12-15):
- 26.6.0 serves MCP Tasks on `@modelcontextprotocol/sdk` 1.32.x, through a shim that speaks protocol 2026-07-28 with the
  `io.modelcontextprotocol/tasks` extension, on **stdio and Streamable HTTP**.
- `RunScript`, `RunScripts` (core) and `HandlerScriptRun`, `HandlerScriptRuns` (compact) run as tasks.
- **HTTP+SSE is removed.**
- The SDK v2 migration stays after 26.6.0.

Evidence: bench `results/20261215-tasks-and-subagents-probe.md` (Part A: the wire contract; the 1.32.1 `v1shim`, which
Claude ran a full task through on stdio) and `scripts/tasks2-probe.mjs`. This document is deleted before merge.

## 1. Where the shim sits, and how the era is chosen

- **One shim, a `Transport` decorator in `server-runtime`.** It sees every message in and out of an instance.
  - **stdio:** it sits between the instance's `connect` and `BoundedStdioServerTransport`
    (`StdioServer.stdioTransport()`). The bounded transport stays outermost, so the frame cap measures the rewritten
    frame.
  - **Streamable HTTP:** it wraps the per-POST `SdkTransport(StreamableHTTPServerTransport)` in
    `StreamableHttpServer`.
- **stdio pins the era per connection, by its first request.**
  - `initialize` pins **legacy**. From then on every message passes unchanged, byte for byte what 26.5 sends.
  - `server/discover`, or any request whose `_meta["io.modelcontextprotocol/protocolVersion"]` is `2026-07-28`, pins
    **modern**.
  - A modern-era request naming another version is answered `-32022` with the supported list.
  - A `server/discover` after a legacy pin is answered `-32601`, as today.

  This is the versioning page's dual-era table, and what `serveStdio` does in SDK 2.x.
- **HTTP decides the era per POST**, because there is no connection to pin:
  - `server/discover`, or the modern `_meta` protocol version, is modern;
  - anything else is legacy and is served exactly as today (`initialize`, the `MCP-Protocol-Version` header, stateless
    per-POST instances).

  On the modern era the route also applies the binding before the pool:
  - the `Mcp-Method` header must equal the body's method, and `Mcp-Name` must equal the tool, resource or prompt name;
    a missing or different header gets `400` in fixed words;
  - a JSON-RPC batch gets `400`;
  - `GET` gets `405` (there is no stream);
  - `server/discover` is answered without `x-sap-*` headers, as `ping` is today.

  The HTTP binding was not measured in the probe. Its rules are read from the spec text before implementation and
  proven live (§6).

## 2. What the shim does for every modern-era request

The probe proved it: once `server/discover` answers, Codex and agy go modern too. So the shim serves every modern
request, not only tasks.

- **`server/discover`** is answered by the shim from what the instance already states:
  - its name, version and description, under `_meta["io.modelcontextprotocol/serverInfo"]`;
  - its `instructions` (`instructionsFor`);
  - the capabilities the SDK server registered, plus `extensions: { "io.modelcontextprotocol/tasks": {} }`;
  - `supportedVersions: ["2026-07-28"]`, `ttlMs: 0` and `cacheScope: "private"`.
- **Every other request goes to the 1.32 server unchanged.** The probe showed that its `Protocol` serves `tools/list`
  and `tools/call` without `initialize`. Nothing in `src` reads client capabilities, `clientInfo` or the protocol
  version (checked). On the way out the shim adds:
  - `resultType: "complete"` to every result;
  - `ttlMs: 0` and `cacheScope: "private"` to `tools/list`, `prompts/list`, `resources/list`,
    `resources/templates/list` and `resources/read`. The answers depend on the destination and the user, and resources
    change.
- **Notifications.**
  - `subscriptions/listen` is answered `-32601`, as measured; Claude, Codex and agy went on.
  - The server sends no notification of its own (checked): tools and prompts are registered and removed before
    `connect`, and nothing logs, reports progress or sends `listChanged` after it. The shim still drops any server
    notification on the modern era, because one may travel only on a listen stream.
  - The removed methods (`ping`, `logging/setLevel`) never arrive.
  - A stray legacy notification (agy's `roots/list_changed`) is passed on and ignored, as measured.
- **The session model does not change.**
  - **stdio:** one process serves one client. Its instance, its session key (`LiveSessionKeys`, drawn at the
    instance's start), its SAP sessions and its long-session state live as long as the process, whichever era is
    pinned. There was never an `Mcp-Session-Id` on stdio.
  - **HTTP:** it is already sessionless: no `sessionIdGenerator`, one instance per POST. State across calls is the
    long session (`SessionOpen` → `state_handle`, routed by the pool, idle bound). The 2026-07-28 binding fits it as
    it is.

## 3. Task = script run

- **The task id is the run's handle.** It is already opaque, at least 128 random bits, minted by the store's
  `reserve`, and kept by the host's `ScriptRunOwner` (no module global). **The task store is the owner and its
  `IScriptRuns`.** There is no second store.
- **`RunScripts` / `HandlerScriptRuns` need a call record.** Their runs are call-local today: they have no handle and
  `get` / `list` / `stop` do not see them. As a task, such a call gets one **call record** in the same owner and
  store:
  - its handle comes from the same `reserve`, and it counts against the same session limit;
  - its terminal answer is the call's blocking result;
  - `GetScriptRun` lists and reads it;
  - `StopScript` stops its scope, and so every item.

  This extends the `IScriptRuns` contract (question 3).
- **`tools/call` → task.** The run starts exactly as a `wait: false` run starts: reserved, held and committed before
  the answer, so the task is durably created first. The answer is
  `{ resultType: "task", taskId: handle, status: "working", createdAt: started_at, lastUpdatedAt, ttlMs: null,
  pollIntervalMs: 10000 }`.
  - A refused start creates no task, and the call answers as today. Refusals are: the run limit, the shutdown, a bad
    source, and on HTTP a call outside a long session (`long_session_required`).
  - A start that already ended (`stopped` / `failed`) answers today's blocking result.
- **`tasks/get`** reads the run with `owner.get(handle, runs)`, under the caller's session store, as `GetScriptRun`
  does.
  - `starting` / `running` → `working`.
  - `finished` / `failed` → `completed`, and `result` is exactly the `tools/call` result the blocking call would have
    given (`runDocument`). A script's failure is a run state, which today's call answers as a result, so the task
    status `failed` is not used.
  - Stopped by `stop` → `cancelled`.
  - `lastUpdatedAt` is `ended_at`, else `started_at`.
- **`tasks/cancel`** stops a run that is not terminal, as `StopScript` does (`stopped_by: 'stop'`): its sub-runs too,
  and its cleanup logs off its connections. On an ended task it changes and discards nothing. That is one new owner
  operation: stop, never discard.
- **`tasks/update`** gets an empty ack on the caller's own task and changes nothing, because no tool asks for input.
- **Routing and authorization.** An unknown task and another caller's task get the same `-32602` "Task not found".
  - **stdio:** every `tasks/*` is asked under the process's one session key, through the owner's existing check. The
    caller is the process's one client, on its launcher-fixed destination and SAP user.
  - **HTTP:** a run lives in a long session's instance, but Claude's `tasks/get` carries only `taskId`. So the host
    routes the task:
    - when a task is created, the pool records `taskId → that instance`. Routing a handle to its instance is the
      host's job;
    - every `tasks/*` POST is routed by it, and is then asked under that instance's session key;
    - the route is dropped when the run's record is discarded or the session ends.

    Today a `state_handle` is a bearer (`InstancePool`: "keeping it safe is the deployer's"). A task id would be the
    same, which the MCP rule "possession is not authorization" does not allow. So the request's `x-sap-*` caller must
    also be compared with the run's recorded caller: system, client and SAP user. How to do that without a SAP round
    trip on every 10 s poll is question 2.
  - The access verdict that admitted the starting tool covers reading and cancelling its task. No separate
    `GetScriptRun` / `StopScript` verdict is asked (question 5).
- **No TTL and no timer.** `ttlMs` is `null`, and a task ends with its run.
  - A task's answer stays, like a `wait: false` run's, until `StopScript` discards it, the session ends (stdio: the
    process; HTTP: `SessionClose`, the existing idle bound, the shutdown) or the process exits.
  - On HTTP a `tasks/*` call counts as a call for the idle bound.
  - The per-session limit counts executing runs (question 4).
  - `GetScriptRun` without a handle is the list tool that finds tasks again.
- **Client disconnect.**
  - stdio: closing stdin ends the process, and the shutdown stops every run and its task. Claude does not wait for
    tasks after its input closes (documented).
  - HTTP: a task does not depend on any HTTP connection, and lives as long as its long session.
  - A `notifications/cancelled` for a `tools/call` already answered as a task is ignored. The task started without
    the call's signal, as `wait: false` does.

## 4. Which tools, and when a call becomes a task

- **Only `RunScript`, `RunScripts`, `HandlerScriptRun` and `HandlerScriptRuns`**, and only on the modern era when the
  request's `_meta` clientCapabilities name `io.modelcontextprotocol/tasks`. Everything else keeps today's blocking
  call: every other tool, every legacy request, and Codex and agy, which never name the extension. Within those four
  tools:
  - a `RunScript` with an explicit `wait: false` keeps its handle answer (question 6);
  - a script's own `RunScript` is never a task.
- **How.** The 1.32 server validates a tool result as a `CallToolResult`, so the handler cannot answer the flat task
  shape itself:
  - the host tells the instance the era of the request, as it tells `useRequestHandle`;
  - `answerScriptStarted` / `answerScriptsStarted` read the extension from `extra._meta`, checked at run time because
    it comes from outside the type system;
  - they start the run as `wait: false` and answer a normal result that carries a server-private marker with the
    handle;
  - the shim rewrites only the response to a request id it recorded as modern and task-eligible, and strips the
    marker. A marker on any other response is stripped and never forwarded.
- **On the modern era, `tools/list` gives the four tools `execution: { taskSupport: "optional" }`.** It is a hint:
  the probe needed none (question 9). Their descriptions say that a long run may come back as a background task.
- **Background runs stay as they are in 26.6.0:** `RuntimeRunClass`, `RuntimeRunProgram`, abapGit, and the listed long
  reads.

## 5. Removing HTTP+SSE

**What it touches** (inventory read from the repository):
- **Packages and bins:**
  - `sse/` (`@mcp-abap-adt/sse`, bin `mcp-abap-adt-sse`) and `sse-ro/` (`mcp-abap-adt-sse-ro`);
  - `compact-sse/` (`mcp-abap-adt-compact-sse`) and `compact-sse-ro/` (`mcp-abap-adt-compact-sse-ro`);
  - their MCP registry files `server-sse.json`, `server-sse-ro.json`, `server-compact-sse.json` and
    `server-compact-sse-ro.json` (`mcpName io.github.fr0ster/mcp-abap-adt-*-sse*`).
- **server-runtime:** `src/sse/` (`SseServer.ts`, `launcher.ts`, `server.ts`, `config/sseParameters.ts`, `__tests__/`),
  the `./sse` and `./sse/server` exports and typesVersions in `server-runtime/package.json`, and its package
  description.
- **Root:**
  - `package.json`: the `lint`, `lint:check`, `prebuild` and `build` lists;
  - `tools/release-dirs.json` and the other `tools/*.json` lists that name SSE (`connection-ends`, `node-test-placed`,
    …);
  - the `ci.yml` / `release.yml` jobs, which also cover the SSE health endpoint;
  - `docker/` (`Dockerfile` variant, the `docker-compose.yml` `sse` profile on 3001, `.env.example`, `README.md`).
- **lib:** no SSE code, but comments and docs name SSE as a host: `BaseMcpServer`, `idleBound.ts`, `sessionKeys.ts`,
  `InstanceState`, `httpTransport/*` and `embeddable/docs`. They are reworded to "stdio and Streamable HTTP", and the
  behaviour stays.
- **Tests:**
  - `server-runtime/src/sse/__tests__/*` and `server-runtime/src/__tests__/platform/sse/` are deleted;
  - the SSE cases in the platform and launcher tests are dropped (`scriptRunsWiring`, `readBufferLaunchers`,
    `resourceLaunchers`, `secondCopy`, `launchersLeaveEnv`, …);
  - so are the SSE cases in `src/__tests__` (`binSmoke`, `installMatrix`, `packageEntryPoints`, `releaseMetadata`,
    `toolSetParity`, `servedTools`, `fixtureRenderings`, `dependencyRule`, …).
- **Docs** (about 100 files mention SSE): README, `docs/user-guide/CLI_OPTIONS.md` (four bins), `CLIENT_CONFIGURATION`,
  the install guides, `docs/architecture/*`, `CLAUDE.md`, `server/src/index.ts` and `compact/src/index.ts` headers.
  Past `MIGRATION-*.md` files stay as history.
- **npm:** the four published packages are `npm deprecate`d with a pointer to their HTTP twin. Nothing more is
  published for them.

**Migration note (for the release's `MIGRATION` doc):**
- Run the Streamable HTTP twin instead:
  - `mcp-abap-adt-sse` → `mcp-abap-adt-http` (`@mcp-abap-adt/http`);
  - `-sse-ro` → `-http-ro`;
  - `compact-sse` → `compact-http`;
  - `compact-sse-ro` → `compact-http-ro`.

  The tool sets are the same.
- The client points at the HTTP endpoint: one `POST` path, default `/mcp`, default port 3000. The old SSE pair was
  `GET /sse` + `POST /messages`, default port 3001.
- The same `x-sap-*` headers now travel on every request, instead of once on the `GET` that opened the stream.
- State that SSE kept for the life of one stream (locks, a batch, a debug session, runs) is kept by a long session on
  HTTP: `SessionOpen` (compact `HandlerSession open`), then its `state_handle` on each call or in
  `x-mcp-state-handle`. The idle bound is the same.
- Embedders that imported `@mcp-abap-adt/server-runtime/sse` use `/http`, or host `BaseMcpServer` on their own
  transport.

## 6. Tests and proof

- **Unit, at the shim boundary:** an in-memory transport pair, with the 1.32 server behind it.
  - Era: stdio pinning; HTTP per POST; `initialize` → legacy byte-identical; `-32022`; `server/discover` after legacy
    → `-32601`.
  - Stamping: `resultType` on every modern result; the cache fields on exactly the five methods; none on legacy;
    `subscriptions/listen` → `-32601`; notifications dropped.
  - Tasks:
    - a task only with the extension, the four tools, and not with `wait: false`;
    - the marker never leaves the shim;
    - `tasks/get` per run state, and its `result` equal to the blocking result;
    - an unknown, a foreign and a wrong-caller task all get the same `-32602`;
    - cancel on a running and on an ended task; the update ack;
    - RunScripts call records: list, get, stop and the limit.
  - HTTP binding: missing or wrong `Mcp-Method` / `Mcp-Name`; a batch; `GET` → `405`; `tasks/get` routed by task id
    to the long session; the route dropped at discard and at session end.
  - Source checks: no timer and no regex in the shim.

  Every rule is mutated once, to prove its test goes red.
- **Integration (no SAP):**
  - stdio as a child process, and HTTP on an ephemeral port, each driven by a raw JSON-RPC client in both eras (a port
    of `tasks2-selfcheck.py`): discover, a task, polls until `completed`, an unknown id, a call without the extension
    blocking, and legacy blocking;
  - the existing HTTP suites stay green on legacy.
- **Live, through the bench, on this build:**
  - Claude Code, over stdio and over HTTP: a long `RunScript` and one `RunScripts` on SAP run as tasks, with 0 model
    requests while they run, and the result is reported. A cancelled task leaves no SAP session.
  - Codex and agy: the subagent case on the modern era.
  - Claude with `MCP_PROTOCOL_NEGOTIATION=legacy`: still works.
  - **The release gate is matrix 2 with arc-1 on this build:** every agent on the modern era, every tool still
    working, and results no worse than 26.5.

## 7. Open questions for the owner

1. Does the HTTP+SSE removal need a major version (27.0.0), or does it ship in 26.6.0?
2. On HTTP, how is a `tasks/*` caller checked against the run's caller? Options: a SAP `systeminformation` call per
   poll (a cost every 10 s), a credential fingerprint the host keeps from the starting request, or the task id as a
   bearer like `state_handle` today.
3. A RunScripts task needs a call record in the `IScriptRuns` contract, which changes embedders' stores and
   `@mcp-abap-adt/script-runs`. Accept, or make only `RunScript` / `HandlerScriptRun` tasks in 26.6.0?
4. Completed task answers stay until `StopScript`, the session's end or the process's end, and the limit counts only
   executing runs. Accept, or drop an answer once a `tasks/get` delivered it `completed`?
5. `tasks/get` and `tasks/cancel` follow the starting tool's access verdict, not the verdicts of `GetScriptRun` and
   `StopScript`. Confirm.
6. An explicit `wait: false` from a Tasks client keeps the handle answer, not a task. Confirm.
7. A cancelled or stopped run reports `cancelled`. A failed script reports `completed` with its run document, never
   `failed`. Confirm.
8. The modern era switches every dual-era client, for every tool. Should there be a launcher option
   (`--protocol legacy`) that refuses `server/discover`?
9. `execution.taskSupport: "optional"` comes from ext-tasks' client code and is unverified against the 2026-07-28
   schema. Add it, or leave `tools/list` as measured? The cache fields stay `ttlMs: 0` / `private`.

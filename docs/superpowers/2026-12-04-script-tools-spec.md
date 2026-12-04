# Spec: script runs on every channel an embedder serves, its own tools included

Goal: [2026-12-04-script-tools-goal.md](2026-12-04-script-tools-goal.md). This spec answers to it.
Release: mcp-abap-adt **26.3.0** (§12).

Everything 26.2.0 states for a run holds unchanged unless a section below says otherwise: the
runner, the wire, the JSON rule, the state machine, one call in flight, the stop winning before
cleanup, the run's own connections and locks, the record, the per-owner limit (16), no timeout, no
step limit, no memory limit. Nothing below adds a clock.

## 1. Approach

A run is the same `ScriptRun` under the same process owner (`ScriptRunOwner`, built by
`@mcp-abap-adt/script-runs`' `scriptRunOwner()`). What differs per channel is only the run's
**context** — the `RunContext` a run is built with (`connect`, `sameUser`, `dispatch`,
`dispose`, `src/lib/scriptRuns/run.ts`):

- **the server's context** (`detachedContext`, 26.2.0): a `BaseMcpServer` snapshot, every call
  through `admitAndExecute`;
- **the exporter's context** (new): built by `HandlerExporter` without a server, every library
  call through the exporter's own wrapped entry (`wrapEntry`), on a connection the run owns.

Both contexts put the same two steps in front of execution: **the library's exclusions**
(`scriptEligible`, the `state_handle` / `background` refusals — 26.2.0 §6.2, unchanged) and then
**the embedder's strategy** (§2). And both route a name the strategy's embedder part lists to the
embedder (§5). The start takes the run's context builder in place of the server's snapshot; the
server path passes today's `detachedContext`, so its behaviour does not change.

## 2. The contract

In `@mcp-abap-adt/lib` (`src/lib/scriptRuns/scriptTools.ts`), exported from
`@mcp-abap-adt/lib/embeddable` and `@mcp-abap-adt/core` beside `IScriptRuns`:

```ts
/** Who runs the script: the SAP user the run's connection authenticates as. */
interface ScriptCaller { readonly system: string; readonly client: string; readonly user: string }

interface ScriptToolCall {
  readonly name: string;          // a library tool of this channel, script-eligible
  readonly args: JsonValue;       // as the script sent them, after the JSON rule
  readonly readOnly: boolean;     // the tool changes nothing (`readOnlyToolNames`)
  readonly caller: ScriptCaller;
}

type ScriptToolVerdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly words: string };

interface IScriptTools {
  /** Whether a script may call this library tool. */
  admit(call: ScriptToolCall, options: { signal: AbortSignal }): Awaitable<ScriptToolVerdict>;
  /** The embedder's own tools, reachable from a script; absent: none. */
  readonly embedderTools?: IEmbedderScriptTools | undefined;
}

interface EmbedderScriptTool { readonly name: string; readonly inputSchema: JsonObject }

interface IEmbedderScriptTools {
  /** The embedder's tools this caller's script may call; asked once, at the run's start. */
  list(caller: ScriptCaller, options: { signal: AbortSignal }): Awaitable<readonly EmbedderScriptTool[]>;
  /** Runs one call; the answer is an MCP tool result. */
  call(
    name: string,
    args: JsonValue,
    options: { signal: AbortSignal; caller: ScriptCaller },
  ): Awaitable<CallToolResult>;
}
```

- **A strategy only narrows.** `admit` is asked only for a library tool the channel serves and
  the library's exclusions already let through; an `allowed` verdict never lifts an exclusion, a
  denied action, an access check or a schema — those run as §4 states whatever the strategy says.
- `admit` is asked for every call, in the call (no caching by the library); `signal` aborts when
  the run is stopped. A throw or rejection refuses the call (fail closed, §8).
- `words` are the embedder's own; the library passes them to the script as they are (§8).
- The caller is fixed at the run's start and is the run's own connection's SAP user (§6), so a
  strategy decides per SAP user without trusting anything stated.

**The default**, `defaultScriptTools()`: admits every call that reaches it and offers no embedder
tools. It is "the exporter's own rules" because those rules are already applied by the library on
every path before and after `admit` — the entries of the channel (an unknown name is not
offered), the denied actions (a denied tool is not in the set), the eligibility table, the
`state_handle` / `background` refusals, and the access checks at execution — so the default adds
no rule of its own and an embedder composes its own over it:
`{ admit: (call, o) => mine(call) ?? defaultScriptTools().admit(call, o), embedderTools }`.

## 3. Configuration: one place

`HandlerExporterOptions` gains:

```ts
scriptRuns?: {
  readonly owner: ScriptRunOwner;      // the process's, from scriptRunOwner()
  readonly tools: IScriptTools;        // the strategy; required — no strategy, no script tools
  readonly freshConnection?: ((from: IAbapConnection) => Promise<IAbapConnection>) | undefined;
} | undefined;
```

- Absent: no path of the exporter offers a script tool, as today.
- Given: `getHandlerEntries()`, `registerOnServer()` and `createRegistry()` each carry
  **`RunScript`, `StopScript`, `GetScriptRun`** — the full names, because the exporter serves the
  full set only (it has no compact groups; the compact names stay with the compact sets).
  `RunScript` is `[read-only]` (scope `reads`) when every other tool of the exporter's set is
  read-only **and** the strategy has no `embedderTools`; otherwise scope `all`. `GetScriptRun` and
  `StopScript` are `[read-only]` as everywhere.
- `deniedActions` apply to the three as to any tool: a denied `RunScript` removes only it, and
  `GetScriptRun` / `StopScript` stay to read and end the caller's runs started elsewhere.
- `freshConnection` is the exporter paths' way to open a run's own connection (§6.2); on a server
  given `createRegistry()` the server's own `freshConnection` applies, as every other exporter
  option yields to the hosting server's on that path.

## 4. The three paths

What a script's call meets on a channel is **what a model's call meets on that channel**, plus
the library's exclusions and the strategy. Order on every path, for a name the script calls:

1. the embedder's tools listed at the start (§5) → the embedder's `call`; nothing below;
2. not a library tool of the channel → refused `not offered` (§8);
3. the exclusions (`scriptEligible`, `state_handle` / `background`) → refused, 26.2.0 words;
4. `tools.admit(...)` → refused with the strategy's words;
5. execution as the channel executes a model's call.

### 4.1 `getHandlerEntries()`

The three entries are handed out wrapped as every entry is. Their `call(context, args)` resolves
the caller on `context.connection` (§6.1) and works on the exporter's owner. A run's library
calls execute through **the same wrapped entry** the exporter hands out (`wrapEntry`: the schema
on the exporter's kind, `system_type_required` / `system_type_conflict`, the stated scope with the
resolver and rules, the exporter's access checks before the handler, the exporter's strategies
and logger), with a `HandlerContext` the run builds: its main connection (taken as 26.2.0 §5.6
takes it — the kind checked on every take, replaced when SAP ended its session, the held locks
then gone), an `InstanceState` with `NO_IDLE_BOUND`, the run's `HeldLocks`
(`routedByStateHandle: false`), every call under `runAsOwner(run)` and registered with the
run's active-tool key. The failure of a throw is read as the exporter path reads it today; no
`readFailure` of a server exists there.

### 4.2 `registerOnServer(server, connectionProvider)`

The three tools are registered with the others. Each call of one asks the provider as any call
does and resolves the caller on what it returned (§6.1). A run's calls execute as in 4.1 — the
same wrapped entries, the run's own context; the provider is asked only at the call that starts,
reads or stops a run, never for a script's call.

### 4.3 `createRegistry()` handed to a server

The registry carries the three tools and the exporter's `scriptRuns` (owner and strategy); a
`BaseMcpServer` given it serves the tools with that owner and that strategy. Execution is the
server's (`admitAndExecute` in the run's detached context, 26.2.0 §6) with steps 1–4 in front;
the server's tool set, access checks, abapGit admission and failure reader apply as for its model.
`registerAllTools` of that registry on a plain `McpServer` keeps no runs (no connection provider):
it registers no script tool.

## 5. The embedder's tools

- **At the start**, after the caller is resolved and before anything is reserved, `list(caller)`
  is asked once (with the starting call's signal). Its names are the run's for its whole life:
  routing never asks again.
- **A name that is also a library tool's** on the channel — any tool the channel serves, the
  three script tools and the excluded ones included — **refuses the start**
  (`script_tool_name_conflict`, nothing reserved). So does an empty or repeated name, or a `list`
  that throws (`script_tools_unavailable`). The words name no tool and carry nothing of the
  embedder's error.
- **A call**: `call(name, args, { signal, caller })`, `args` after the JSON rule; one call in
  flight per run, as for every call; `StopScript` (and every other stop) aborts `signal`, and a
  late answer is ignored. The library neither validates `args` against `inputSchema` nor reads
  the embedder's tool for policy: admission of an embedder tool is the embedder's own, in `call`.
  `admit` is not asked for it.
- **The embedder checks its own calls.** The one who runs a call checks it: the embedder validates
  `args` against its tool's schema and decides; the library does not validate them. **Errors must
  be understandable to the script:** a refusal or a failure of the embedder's is answered as an
  MCP result with `isError: true` and the embedder's own words (the contract says so, the docs
  show it), and reaches the script as it is.
- **The answer** goes to the script as the MCP result it is, after the JSON rule (a value it
  refuses: the call's answer is `isError` naming the path, §8). A `call` that throws or rejects
  instead of answering is answered `isError` in fixed words naming the tool
  (`the embedder's tool <name> failed without an answer`); the thrown text reaches neither the
  script nor a log line — an embedder that wants its words to reach the script answers them.
- **Other systems.** An embedder tool may reach other systems on connections and authority of its
  own: that is the embedder's matter; the library hands it only the caller and the signal.
- **The server channel** (4.3): this is how a script reaches a tool a registry registers itself
  in `registerAllTools` or one the embedder registered on the server — the limit 26.2.0 states
  ("a registry's own tools … no script reaches them") is lifted for an embedder whose strategy
  lists and runs them; without `embedderTools` it stands.
- Out of scope, as the goal says: a tool of another MCP server is reached only by an embedder
  that implements `embedderTools` over its own client.

## 6. Caller, owner and the run's connection

### 6.1 The caller

On every path the caller handed to the strategy is `{ system, client, user }` of the **starting
call's connection**, `user` the SAP user it authenticates as (`sapUserOf`, `systeminformation`):

- a connection lib built (`createAbapConnection`, a sibling record exists): `system` its
  destination's key (`adtSystemKey`), `client` its client;
- any other: `system` `["http", <base URL>, ""]` (`getBaseUrl`), `client` `''`; no URL →
  `script_runs_unavailable`;
- no SAP user → `script_owner_unknown`.

Both refusals come before anything is reserved, as in 26.2.0.

### 6.2 The run's own connection (exporter paths)

Opened from the starting call's connection, under `runAsOwner(run)`:

- a connection lib built: `openFreshConnection`, as the server's runs do — nothing to give;
- any other: the exporter's `scriptRuns.freshConnection(from)`, which must return a connection of
  the same SAP user; the returned one becomes the run's and is registered as its own source of
  fresh connections (bound to it), so a lock session or long read the script opens comes from the
  same factory and is the run's.
- **The minimum the embedder gives** is therefore: a lib-built connection, or `freshConnection`.
  With neither, `RunScript` is refused **before the reservation** (`fresh_connection_unavailable`,
  decidable without sending anything); a factory that throws after the reservation is the failed
  run 26.2.0 states, with the same words.
- Once the run's connection logged on, its SAP user is compared with the caller's
  (`script_owner_mismatch`, 26.2.0); an embedder's factory that hands another user's connection
  fails the start there.

### 6.3 The owner key

- **Exporter paths:** the owner key is the caller (§6.1). No stated principal: none is asked.
  Embedder users who share one SAP user share its runs: an embedder that reaches the ABAP system
  as one technical user has one owner of runs per system and client (documented, as 26.2.0 says
  for sessions).
- **`EmbeddableMcpServer`**: the owner key stays 26.2.0's — on an injected connection the system,
  client `''` and `scriptRunPrincipal` (required there, else `script_owner_unknown`); a built
  connection's SAP user. The strategy's caller is still the SAP identity of §6.1 (on an injected
  connection, the SAP user read at the start, the one the run's connection is compared with). Two
  things, kept apart: the principal decides **whose handle** a run is; the SAP user decides **what
  the strategy admits**.
- **Possession of a handle is not authorization** on every path: `GetScriptRun` and `StopScript`
  resolve the caller on the call's connection first and compare it with the run's owner; an
  unknown handle and another caller's answer `script_run_not_available`. On the exporter paths
  this costs one `systeminformation` read per call of the two tools.

## 7. Lifecycle

| End | `EmbeddableMcpServer` | `getHandlerEntries()` / `registerOnServer()` |
|---|---|---|
| result, `StopScript` | as 26.2.0 | as 26.2.0 |
| session-ending close | `cutScriptRuns`, `session_closed` | **none**: the runs are bound to no session |
| HTTP eviction | does not end a run | n/a |
| host shutdown | `owner.killAll()` / `installShutdownSequence({ scriptRuns: owner })` | the same — the host's |
| SAP ends the run's session | answered per call (26.2.0 §5.6) | the same |

- On the exporter paths there is no MCP session the library sees (a provider and a context per
  call), and the owner rules make the handle, not a session, the state's name: a run started there
  is found again by `GetScriptRun` from any channel of the same owner and ends by its result,
  `StopScript`, the backend, or the host's shutdown. Its start key (`instance`) is the exporter;
  no close latches it, so `session_closed` never occurs there.
- `killAll()` is idempotent and reaches every run of the owner, whichever path started it. The
  docs say an embedder serving the exporter paths must call it (or hand the owner to lib's
  shutdown sequence) at its process's end.
- A list tool (`GetScriptRun` without a handle) and the per-owner limit apply unchanged.

## 8. Refusals and failures, in fixed words

Before anything is reserved (`RunScript` refused):

| Code | Words |
|---|---|
| `script_runs_unavailable` | 26.2.0's (no system can be named for the connection) |
| `script_owner_unknown` | 26.2.0's |
| `fresh_connection_unavailable` | `the run cannot open a connection of its own: the connection is not one the library built and no freshConnection was given; nothing was started` |
| `script_tool_name_conflict` | `the embedder's tools name a tool this channel serves; the run did not start` |
| `script_tools_unavailable` | `the embedder's tools could not be listed, or a name is empty or repeated; the run did not start` |
| (a call's answer, no code) | `the embedder's tool <name> failed without an answer` — its `call` threw or rejected |
| `script_run_limit`, shutdown | 26.2.0's |

A script's call, answered `isError` (the run goes on):

| Case | Words |
|---|---|
| not offered | `<tool> is not a tool of this channel; nothing was sent` |
| excluded / `state_handle` / `background` | 26.2.0's (`scriptExcludedWords`, `scriptArgumentWords`) |
| strategy refused | `<tool> cannot be called from this script: <words>; nothing was sent` |
| strategy threw | `the admission of <tool> could not decide; nothing was sent` |
| embedder tool threw | `the embedder's tool <tool> ended without an answer` |
| embedder answer not JSON | `the embedder's tool <tool> answered a value JSON cannot represent at <path>` |

`<tool>` is the name the script called (its own text); `<words>` the strategy's. No error's
message, cause or stack reaches a word or a log line.

## 9. Deprecation

- `EmbeddableMcpServerBaseOptions.scriptRuns` (and `EmbedderScriptRuns`) are `@deprecated`: they
  keep working exactly as in 26.2.0 (no strategy is asked, no embedder tools); the JSDoc and the
  docs point to `HandlerExporterOptions.scriptRuns`. `scriptRunPrincipal` is not deprecated.
- **Precedence when both are given:** a registry from an exporter with `scriptRuns` decides — its
  owner and its strategy are used, and the server's `scriptRuns` is not read (its `tools` /
  `scope` were already ignored beside a registry that carries the script tools). One `warn` line
  at construction, fixed words: `scriptRuns is deprecated and not read: the registry carries the
  script runs of its HandlerExporter`. `scriptRunPrincipal` applies on both.
- `BaseMcpServer`'s `scriptRunOwner` / `scriptRunTools` (the launchers') are unchanged and not
  deprecated; the launchers keep serving the shipped sets as in 26.2.0, with no strategy.

## 10. Tests

**Unit** (node mocks, no SAP):

- the contract: an `allowed: false` verdict reaches the script as its words and sends nothing (the
  mock connection records no request); a throwing `admit` refuses; `admit` sees the caller, the
  converted args and `readOnly`; an `allowed` verdict on an excluded tool, `RunScript`,
  `state_handle` or `background` is still refused; the access checks still refuse an admitted call;
- `defaultScriptTools()`: the eligibility table's verdicts hold on all three paths;
- the embedder's tools: routed by name, never `admit`; one call in flight; `StopScript` aborts the
  signal and a late answer is ignored; the JSON rule on the answer (path named); a throw answers
  the fixed words and its text is nowhere (logger and answer scanned); a name conflict, an empty or
  repeated name and a throwing `list` refuse the start with nothing reserved (the store records no
  reservation);
- configuration: without `scriptRuns` no path carries a script tool; with it each path carries
  exactly the three full names; the `[read-only]` rule of §3; a denied `RunScript`;
- caller and owner: the caller is the SAP user, not a stated responsible or header; another
  caller's handle answers `script_run_not_available` on each path; `fresh_connection_unavailable`
  before the reservation; a lib-built connection needs no factory; a factory returning another
  user's connection fails `script_owner_mismatch`; a lock session the script opens comes from the
  bound factory and is logged off at the run's end;
- lifecycle: no `session_closed` on the exporter paths; `killAll()` ends their runs
  (`host_shutdown`); a run started via `getHandlerEntries()` is read and stopped via
  `registerOnServer()` of the same owner;
- `EmbeddableMcpServer`: an exporter registry's strategy is applied; the deprecated option alone
  behaves as 26.2.0 (existing tests unchanged); both given → the registry's owner is used and the
  warn line is written once; the principal still keys the owner;
- **parity**: one table of script calls (allowed, unknown, excluded, refused by the strategy,
  refused by an access check, an embedder tool) answers the same on the three paths.

**Live**, on the on-premise and the cloud test systems, each path (`getHandlerEntries()` called
directly, `registerOnServer()` behind an in-process MCP client, `EmbeddableMcpServer` with
`createRegistry()`): a script that searches a package, reads two classes' outlines and returns
their method counts; a script that also calls an embedder tool; a strategy refusing a write tool;
on premise, a write under a lock the script takes and releases. A suite skips with its reason in
its title where its system is not configured.

## 11. Docs

- `docs/user-guide/SCRIPT_RUNS.md`: the channels; the strategy's refusals as a script sees them;
  the embedder's tools; the refusals of §8; runs on the exporter paths end by result, stop or the
  host's shutdown, never by a session's close.
- `src/embeddable/docs/ARCHITECTURE.md`: `HandlerExporterOptions.scriptRuns` with an example;
  `IScriptTools`, `defaultScriptTools()`, `IEmbedderScriptTools`; caller vs owner key (§6.3); the
  minimum to give (§6.2); the shutdown is the host's; the deprecated server option, the precedence
  and a migration note (what an embedder on the 26.2.0 option writes now); the lifted limit of the
  registry's own tools.
- `docs/architecture/HANDLER_EXPORTER.md`, `docs/architecture/ARCHITECTURE.md` (script runs: two
  run contexts, one owner), `docs/user-guide/ACCESS_RESTRICTIONS.md` (a strategy only narrows),
  `docs/user-guide/HANDLERS_MANAGEMENT.md` where it lists the exporter's options, README's
  embedder section, CHANGELOG [26.3.0], and the JSDoc of every option touched.

## 12. Compatibility and release

- **Unchanged for existing embedders:** an exporter without `scriptRuns` hands out exactly what
  it does today; `EmbeddableMcpServer` with the 26.2.0 option behaves as before (deprecated only);
  the launchers and every shipped set are untouched; no tool, argument, answer or refusal code of
  26.2.0 changes; exported types keep their fields (the start's context builder is an added form
  beside the snapshot).
- **Release: 26.3.0.** New public API — an exporter option, a contract and its default, the
  exporter paths' script tools — and a deprecation are semver-minor; 26.2.1 would announce a fix
  where there is none. One release of the repository's packages in dependency order
  (`@mcp-abap-adt/lib`, then `@mcp-abap-adt/script-runs`, then the launchers), every range
  resolving on the registry before tagging; `@mcp-abap-adt/script-runs` changes only its
  dependency on lib.

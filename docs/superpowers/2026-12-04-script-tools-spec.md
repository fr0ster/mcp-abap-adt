# Spec: script runs on every channel an embedder serves, its own tools included

Goal: [2026-12-04-script-tools-goal.md](2026-12-04-script-tools-goal.md). This spec answers to it.
Release: mcp-abap-adt **26.3.0** (§12).

Everything 26.2.0 states for a run holds unchanged unless a section below says otherwise: the
runner, the wire, the JSON rule, the state machine, one call in flight, the stop winning before
cleanup, the run's own connections and locks, the record, the per-owner limit (16), no timeout, no
step limit, no memory limit. Nothing below adds a clock, and the runner wire does not change.

## 1. Approach

A run is the same `ScriptRun` under the same process owner (`ScriptRunOwner`, built by
`@mcp-abap-adt/script-runs`' `scriptRunOwner()`). What differs per channel is only the run's
**context** — the `RunContext` a run is built with (`connect`, `sameUser`, `dispatch`,
`dispose`, `src/lib/scriptRuns/run.ts`):

- **the server's context** (`detachedContext`, 26.2.0): a `BaseMcpServer` snapshot, every library
  call through `admitAndExecute`;
- **the exporter's context** (new): built by `HandlerExporter` without a server, every library
  call through the exporter's own wrapped entry (`wrapEntry`), on a connection the run owns.

Both contexts put the same two steps in front of execution: **the library's exclusions**
(`scriptEligible`, the `state_handle` / `background` refusals — 26.2.0 §6.2, unchanged) and then
**the embedder's strategy** (§2). Both route a name the strategy's embedder part listed to the
embedder (§5).

**The start's input forms** (`src/lib/scriptRuns/start.ts`, `port.ts`), both kept:

- `ScriptRunStartInput` keeps `{ instance, owner, script, snapshot }` (26.2.0; the start builds
  `detachedContext(snapshot, run)` as today) and gains the form `{ instance, owner, script,
  context, scripted? }`, `context: (run: object) => RunContext` a builder called once the run is
  held. `scripted` is the run's strategy part (§2.3): the strategy's `admit` and the embedder's
  executor and names as captured at the start, and the caller. Absent on the 26.2.0 form.
- `ScriptRunToolsSource.source()` answers either `{ owner, snapshot }` (26.2.0) or `{ owner,
  context, scripted? }`; `scriptRunTools().start()` forwards whichever form it got.
- **A builder that throws** is a failed start after the reservation, recorded with its step
  (`script_context_unavailable: the run's context could not be built; no script code ran`), its
  connections swept as for any failed start; no reserved run is left behind.
- **Specific start-failure words** (M8): `RunContext` keeps its members; two answers widen, both
  optional to use, so the 26.2.0 context compiles and behaves as before:
  - `connect()` may reject with a `ScriptStartFailure` — a lib class, built only with one of the
    words constants of `run.ts` — and the start records those words; any other rejection is
    recorded as `FRESH_CONNECTION_UNAVAILABLE_WORDS`, as today;
  - `sameUser()` answers `boolean | { readonly mismatch: ScriptMismatchWords }`: `true` goes on,
    `false` is 26.2.0's `SCRIPT_OWNER_MISMATCH_WORDS`, a `mismatch` records its words (the
    system/client form, §6.2); a rejection stays `SCRIPT_OWNER_UNREADABLE_WORDS`.

## 2. The contract

In `@mcp-abap-adt/lib` (`src/lib/scriptRuns/scriptTools.ts`), exported from
`@mcp-abap-adt/lib/embeddable` and `@mcp-abap-adt/core` beside `IScriptRuns`.

### 2.1 Types

```ts
/** Who runs the script: the SAP identity of the starting call's connection (§6). */
interface ScriptCaller { readonly system: string; readonly client: string; readonly user: string }

/** A tool's answer to a script: what every library tool gives a script (`CallAnswer`). */
type ScriptToolAnswer = {
  content: { type: 'text'; text: string }[];
  isError?: true;
};

interface ScriptToolCall {
  readonly name: string;          // a library tool of this path's map (§4.0), script-eligible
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
  /** Runs one call: checks it, executes it, answers it — a refusal or failure as `isError`. */
  call(
    name: string,
    args: JsonValue,
    options: { signal: AbortSignal; caller: ScriptCaller },
  ): Awaitable<ScriptToolAnswer>;
}
```

`ScriptToolAnswer` is the existing `CallAnswer` (`src/embeddable/admission/admitAndExecute.ts`)
exported under the contract's name — the same type a library tool's answer has once normalized,
the type `RunContext.dispatch` returns and the wire carries. An embedder whose tool produces richer
MCP content (images, resources, structured content) renders it to text entries itself; the
library carries only text.

**The embedder's answer is checked at run time** (H8): it comes from code outside the library's
type system (an embedder in plain JavaScript included), and it is about to cross the runner wire
under the JSON rule. The library never forwards it raw: it reads it through `readSafely` (a
throwing getter or a Proxy reads as absent) — today a private helper of
`src/lib/adtHeaders/withAdtHeaders.ts`, extracted to a shared module (`src/lib/readSafely.ts`) that
both use — and builds a fresh answer from **the recognised fields only**: `content` (each entry's
`type` and `text`) and `isError`.

- **A recognised field that is malformed refuses** the answer: no `content` array, an entry that
  is not an object, a `type` other than `'text'`, a `text` that is not a string, an `isError` that
  is neither absent nor `true`. A recognised field that cannot be read (a throwing getter, a
  Proxy) reads as **absent**, as `readSafely` reads everywhere in the repository: an unreadable
  `content` or entry field therefore refuses (a required field absent), an unreadable `isError`
  reads as absent (no error). A constructed hostile object is not in scope; the check is about
  what an embedder's code returns, not about defending against it. The call answers `isError` in
  fixed words naming the tool (§8.3), and the run goes on.
- **Every other field is dropped** — top-level keys and an entry's keys alike — unread beyond
  their names, so **it takes no part in the JSON check**: an answer that is valid in its recognised
  fields and carries an extra key holding a function, a `bigint` or a cycle is accepted, without
  that key.

The fresh answer holds only strings and `true` in plain arrays and objects, so it is
representable under the JSON rule by construction; nothing else is checked against the rule.

### 2.2 Rules

- **A strategy only narrows.** `admit` is asked only for a name in the path's library-tool map
  (§4.0) that the library's exclusions let through: **for an excluded tool the strategy is never
  consulted**. An `allowed` verdict lifts no denied action, access check, schema or kind check —
  those run at execution (§4) whatever the strategy says.
- `admit` is asked for every call, in the call (no caching); its `signal` is the call's (§4.4),
  aborted when the run is stopped. A throw or rejection refuses the call (fail closed, §8.3).
- `words` are the embedder's; the library puts them verbatim inside its fixed sentence (§8.3).
- The caller is fixed at the run's start, and every connection the run uses is checked against
  it (§6.2), so a strategy decides per SAP identity without trusting anything stated.

### 2.3 What a run captures at its start

The strategy object is read **once**, at the start: its `admit` and its `embedderTools` (and that
part's `call`) are captured as method references with their receivers and used for the run's
whole life, so replacing a method or the `embedderTools` property later changes no running run.
**That is the whole guarantee** (L4): what those methods read — their receiver's fields, their
closures, the embedder's policy state — is the embedder's and may evolve; `admit` is asked per call
precisely so that it can. Of `list()`'s answer the run keeps each tool's
`name` (for routing) and `inputSchema` (metadata only: the library neither validates arguments
against it nor shows it to the script). No script API is added: a script calls an embedder tool
with `mcp.call(name, args)` like any other.

### 2.4 The default

`defaultScriptTools()`: admits every call that reaches it and offers no embedder tools. It is
"the exporter's own rules" because those rules are applied by the library on every path before and
after `admit` — the path's map (an unknown name is not offered; a denied or unlisted tool is not in
it), the eligibility table, the `state_handle` / `background` refusals, and the access checks at
execution — so the default adds no rule of its own, and an embedder composes over it:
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
- Given: `getHandlerEntries()` hands out **`RunScript`, `StopScript`, `GetScriptRun`**,
  `registerOnServer()` registers them (§4.2) and `createRegistry()` carries them with the
  configuration (§4.3) — this option is the one place: nothing else is set on any path. Full names, because the exporter serves the full set only (it has no
  compact groups; the compact names stay with the compact sets).
- `RunScript` is `[read-only]` (scope `reads`) when every tool of the path's map (§4.0) is
  read-only **and** the strategy has no `embedderTools`; otherwise scope `all`. On
  `createRegistry()` the scope is decided from the registry's entries before a server lists them
  (a server's listing only removes tools, so `reads` there is never wrong; `all` may be
  conservative). `GetScriptRun` and `StopScript` are `[read-only]` everywhere.
- `deniedActions` apply to the three as to any tool: a denied `RunScript` removes only it, and
  `GetScriptRun` / `StopScript` stay to read and end the caller's runs started elsewhere.
- `freshConnection` is the exporter paths' way to open a run's own connections (§6.3); on a server
  given `createRegistry()` the server's own `freshConnection` applies, as every other exporter
  option yields to the hosting server's on that path.

## 4. The three paths

What a script's call meets on a channel is **what a model's call meets on that channel**, plus
the library's exclusions and the strategy.

### 4.0 One library-tool map per path

Each path has **one authoritative map** of its library tools, by name — exactly the tools that
path hands out or lists, after the denied actions, the variant's availability and the
registration's exclusions:

| Path | The map |
|---|---|
| `getHandlerEntries()` | exactly the entries it hands out (denied removed, long tools in the call), as handed out — no further filtering; a tool the exporter's kind does not serve is refused by its own entry (`argumentsRefusalOf`, `system_type_required`), as it is to a model |
| `registerOnServer()` | exactly the tools that registration listed on the server (`listedTool` for the exporter's kind), recorded at registration |
| a server (`createRegistry()` or the 26.2.0 option) | the session's `siteTools` as registered (26.2.0) |

Dispatch, the name-conflict check (§5), the `[read-only]` scope (§3) and `admit` all use that
map. The three script tools are in it (and excluded from scripts by their metadata).

**Order** on every path, for a name the script calls:

1. a name the run captured from `list()` (§2.3) → the embedder's `call`; nothing below;
2. not in the map → refused `not offered` (§8.3);
3. the exclusions (`scriptEligible`, `state_handle` / `background`) → refused, 26.2.0 words; the
   strategy is not consulted;
4. the captured `admit(...)` → refused with the strategy's words;
5. an abort check (`throwIfRequestAborted` on the call's signal) — a stop that came during
   `admit` ends here, nothing sent;
6. execution as the path executes a model's call.

### 4.1 `getHandlerEntries()`

The three entries are handed out wrapped as every entry is. Their `call(context, args)` resolves
the caller on `context.connection` (§6.1) and works on the exporter's owner. A run's library
calls execute through **the same wrapped entry** the exporter hands out (`wrapEntry`: the schema
on the exporter's kind, `system_type_required` / `system_type_conflict`, the stated scope with the
resolver and rules, the exporter's access checks before the handler, the exporter's strategies
and logger), with a `HandlerContext` the run builds: its main connection (taken as 26.2.0 §5.6
takes it — the kind checked on every take; replaced when SAP ended its session, the held locks then
gone, the replacement checked as §6.2 states), an `InstanceState` with `NO_IDLE_BOUND`, the run's
`HeldLocks` (`routedByStateHandle: false`), every call under `runAsOwner(run)`, registered with the
run's active-tool key, and run in the call's signal scope (§4.4).

**The last step before the handler** (H9): `wrapEntry` gains one internal seam, used by every
caller of a wrapped entry — after the schema, the stated scope's resolution (`inStatedScope`, the
resolver and rules) and the access checks have settled, and immediately before the original
handler is invoked, it checks the request signal in scope (`throwIfRequestAborted` on
`currentRequestSignal()`; none in scope, nothing to check — a model's direct call as today). A
stop during the resolution or a pending access check therefore never invokes the handler.

**Long reads** (H10): the exporter's run context routes a call by **the complete predicate the
server's run site uses** (`admitAndExecute`, and `BaseHandlerGroup.registerToolOnServer`):
`isLongTool(name) && isLongRead(name, args)` (`src/lib/longTools.ts`). A listed tool's **run
modes** — the cases `isLongRead` answers `false` for (`NOT_A_READ`: `HandlerGet`'s `UNIT_TEST`,
`CDS_UNIT_TEST`, `ACTIVATION_STATUS`, `ACTIVATION_RESULTS`, the draft read, and whatever that table
lists) — are not long reads: they keep the ordinary execution in the call, on the run's main
connection, as on the server. A long read is routed through **`runLongCall`**
(`src/lib/longCall.ts`, the one implementation every registration path already uses). At the
seam above, the run context hands `wrapEntry` the invocation `(call, context, args) =>
runLongCall({ name, connection: <the run's main connection>, logger, run: (own) => {
throwIfRequestAborted(signal); return call({ …context, connection: own }, args) } })`. **The
request signal is checked inside that callback, immediately before the handler** (H11): the
connection acquisition `runLongCall` awaits first is one more asynchronous step after `wrapEntry`'s
own check, so a stop during it never invokes the handler; the acquired connection is then logged
off by `runLongCall`'s `finally`, as on any end. The read gets a connection of its own, opened from the run's main
connection (`openFreshConnection` — its sibling record, or the run-scoped source of §6.3), opened
under `runAsOwner(run)` so it is the run's, stateless, and logged off after the answer. This holds
on both exporter paths; on `getHandlerEntries()` it is a deliberate difference from a model's
direct call there, which runs the entry on the connection the embedder gave — a run always reads
long on a connection of its own, as on the server.

**Failure conversion** (M5): the exporter's run context answers with the plain registration's
conversion — extracted from `BaseHandlerGroup.registerOneTool` into one function,
`plainToolAnswer` (`src/lib/toolResult.ts`): a result through `normalizeToolContent`, `isError`
kept; a rejection through `return_error` — so a schema refusal, `system_type_required` or an
access refusal reaches the script in the words a model on `registerOnServer` gets, never
`DISPATCH_FAILED_WORDS`. `registerOnServer` uses the same function, so the two paths cannot drift.

### 4.2 `registerOnServer(server, connectionProvider)`

- **Decided by the exporter's option alone** (H7): with `scriptRuns` the three are registered;
  without it the registration is exactly today's. The signature does not change.
- **A dedicated registration** (`registerScriptTools`), after the other tools: the three are not
  registered through `BaseHandlerGroup.registerOneTool`, which keeps skipping script tools, so
  `createRegistry().registerAllTools(mcpServer)` keeps omitting them.
- **Listing:** each with its full name and its definition (RunScript's scope from the map, §3);
  a denied one is not registered.
- **Duplicates:** a name the server already has makes the SDK's `registerTool` throw;
  `registerOnServer` then removes the script tools it registered in that step (`RegisteredTool.remove()`)
  and throws `a script tool could not be registered: the server already has a tool of its name`.
  The other tools stay registered, as a duplicate among them behaves today.
- Each call of one of the three asks the provider as any call does and resolves the caller on what
  it returned (§6.1). A run's calls execute as in 4.1 — the same wrapped entries, the run's own
  context; the provider is asked only at the call that starts, reads or stops a run, never for a
  script's call.

### 4.3 `createRegistry()` handed to a server

- **The capability:** `IHandlersRegistry` gains an optional member
  `scriptRunConfiguration?(): { owner: ScriptRunOwner; tools: IScriptTools } | undefined`;
  `ExportedRegistry` implements it from the exporter's `scriptRuns` (`undefined` without them).
- **Read once, before the base constructor** (M6): `EmbeddableMcpServer` has its registry in its
  options before it calls `super()` (`options.handlersRegistry`, else the default registry it
  builds — built first, then used for both). The default is built today by the instance method
  `createDefaultRegistry`, which cannot run through `this` before `super()` and reads no instance
  state; it becomes a **module-level helper** (`createDefaultRegistry(exposition, logger,
  readOnlyDedupStrategy)` in `EmbeddableMcpServer.ts`, not exported), called before `super()`; the
  registry it returns is the one `registerHandlers` receives. Its constructor reads
  `registry.scriptRunConfiguration?.()` there, once, and hands the base constructor
  `scriptRunOwner` and a new base option `scriptRunStrategy` from it — in place of what the
  deprecated `scriptRuns` would give (§9). `BaseMcpServer` itself reads no registry in its
  constructor; it only gains `scriptRunStrategy?: IScriptTools` beside `scriptRunOwner`, fixed
  before `registerHandlers(registry)` runs. A host subclassing `BaseMcpServer` directly passes the
  two itself. A configuration present decides the instance's owner and strategy. The
  instance's script-tool decision rests on **the configuration's presence, not on the tools'**: a
  registry with a configuration whose three tools were all denied lists none, and
  `withScriptRunTools` adds nothing — no legacy statement restores a denied tool.
- Execution is the server's (`admitAndExecute` in the run's detached context, 26.2.0 §6) with
  steps 1–5 of §4.0 in front; the server's tool set, access checks, abapGit admission and failure
  reader apply as for its model.
- `registerAllTools` of that registry on a plain `McpServer` keeps no runs (no connection
  provider): it registers no script tool.

### 4.4 The call's signal (H5)

The signal `ScriptRun` aborts at a stop (its in-flight controller) is the call's request signal:

- the exporter's context runs steps 4–6 inside `runWithRequestSignal(signal, …)`, so `admit`, the
  access checks and the handler all see it;
- `wrapEntry`'s package reader takes the request signal in scope (`currentRequestSignal()`)
  instead of a fresh `AbortController`'s; outside a request scope (a model's direct call on
  `getHandlerEntries()`) it stays a signal that never aborts, as today;
- the abort checks: after `admit` settles (step 5), after the connection is taken, and inside
  `wrapEntry` immediately before the original handler (§4.1, after the resolution and the access
  checks). A stop during a pending `admit`, a pending resolution or a pending access check runs no
  handler; a SAP request already sent completes or fails in SAP and its late answer is ignored
  (26.2.0).

**The starting call's signal** (M9) — what `list()`, the caller's resolution and the factory see
before the run exists:

| Path | Signal |
|---|---|
| a server | the call's request signal, as 26.2.0 |
| `registerOnServer()` | the SDK's request signal of the call (`extra.signal`); the dedicated registration runs the three tools in `runWithRequestSignal(extra.signal, …)` |
| `getHandlerEntries()` | `currentRequestSignal()` when the embedder called the entry inside a request scope; otherwise a signal that never aborts — the library cannot cancel a direct call it was not given a signal for |

An abort while `list()` (or the caller's resolution) is pending ends the start at once with
`RequestAbortedError` — the path's answer to an aborted request, `The request was cancelled.` —
nothing reserved; a late `list()` answer is ignored.

## 5. The embedder's tools

- **At the start**, after the caller is resolved and before anything is reserved, `list(caller)`
  is asked **once**, with the starting call's signal (§4.4); §2.3 states what is kept.
- **A name that is also in the path's map** (§4.0) — the three script tools and the excluded
  tools included — **refuses the start** (`script_tool_name_conflict`, nothing reserved). So do an
  empty or repeated name and a `list` that throws (`script_tools_unavailable`). The words name no
  tool and carry nothing of the embedder's error.
- **A call**: the captured `call(name, args, { signal, caller })`, `args` after the JSON rule; one
  call in flight per run; every stop aborts `signal`, and a late answer is ignored. `admit` is not
  asked for it. Its answer is checked as §2.1 states before it is sent to the script.
- **The embedder checks its own calls.** The one who runs a call checks it: the embedder
  validates `args` against its tool's schema and decides; the library does not. **Errors must be
  understandable to the script:** a refusal or a failure of the embedder's is answered with
  `isError: true` and the embedder's own words (the contract says so, the docs show it), and
  reaches the script as it is; the run goes on.
- A `call` that throws or rejects instead of answering is answered `isError` in fixed words naming
  the tool (§8.3); the thrown text reaches neither the script nor a log line — an embedder that
  wants its words to reach the script answers them.
- **Other systems.** An embedder tool may reach other systems on connections and authority of its
  own: that is the embedder's matter; the library hands it only the caller and the signal.
- **The server channel** (4.3): this is how a script reaches a tool a registry registers itself
  in `registerAllTools` or one the embedder registered on the server — the limit 26.2.0 states
  ("a registry's own tools … no script reaches them") is lifted for an embedder whose strategy
  lists and runs them; without `embedderTools` it stands.
- Out of scope, as the goal says: a tool of another MCP server is reached only by an embedder
  that implements `embedderTools` over its own client.

## 6. Caller, owner and the run's connections

### 6.1 The caller and the owner key, per path

The **caller** is read from the starting call's connection; the **owner key** names whose handle
a run is. Normalisation everywhere: a URL trimmed and its trailing slashes removed
(`withoutTrailingSlashes`), the key `["http", <URL>, ""]`; a client trimmed; the user as SAP names
it (`sapUserOf`, upper case).

| Path, connection | Caller `system` | `client` | `user` | Owner key |
|---|---|---|---|---|
| exporter paths, a connection lib built (a sibling record) | its destination key (`adtSystemKey`) | its settings' client | SAP's (`sapUserOf`) | the caller |
| exporter paths, any other | `["http", URL, ""]` from `getBaseUrl()` | `''` | SAP's | the caller |
| server, a connection it built (`connectionContext.kind` built) | the destination target | its client | SAP's | the caller (26.2.0) |
| server, an injected connection — lib-built or not, classified by `kind`, as 26.2.0 | `systemKeyOf`: its URL, else the stated `system` | `''` | SAP's | system, `''`, `scriptRunPrincipal` (26.2.0) |

Failures, all before anything is reserved: no system (`getBaseUrl()` throws or answers none, and
no stated system) → `script_runs_unavailable`. **The exporter paths have no stated-system
fallback** (the owner's decision): a connection the library did not build and whose URL cannot be
read is refused `script_runs_unavailable` there — documented; SAP names no user
or does not serve `systeminformation` (`404`) → `script_owner_unknown`; any other failure of the
read (a credential failure) is the call's answer as the path answers a thrown failure, nothing
reserved; on the server, no `scriptRunPrincipal` on an injected connection →
`script_owner_unknown` (26.2.0).

- **Exporter paths:** no stated principal is asked. An embedder that reaches the ABAP system as
  one technical user has one owner of runs per system and client: its users share them
  (documented, as 26.2.0 says for sessions).
- **The server:** the principal decides **whose handle** a run is; the SAP identity decides **what
  the strategy admits**. Kept apart.
- **Possession of a handle is not authorization** on every path: `GetScriptRun` and `StopScript`
  resolve the owner key on the call's connection first and compare it with the run's; an unknown
  handle and another caller's answer `script_run_not_available`. On the exporter paths this costs
  one `systeminformation` read per call of the two tools.

### 6.2 Identity on every connection the run uses

**The embedder's guarantee:** every connection its factory returns authenticates as the caller's
SAP user on the caller's system and client. **What the library verifies**, on the run's first
connection **and on every replacement** of its main connection (the take / replace path, both run
contexts — the server's `detachedContext.take` gains the same check):

- the SAP user (`sapUserOf`), always;
- the system key, where it is determinable for the new connection by the rule the caller's was
  made by (a lib-built connection's destination key; a URL key when both answer a URL);
- the client, only for a lib-built connection (its settings).

Where only the user is determinable — an injected server connection keyed by a stated system, a
connection whose URL cannot be read — the check is **username-only**, and the docs say so.
Connections the run opens beside its main one (lock sessions, long reads) come from the same
source (§6.3) and are **not** identity-checked (the owner's decision): the factory's contract makes
them the embedder's guarantee — or the sibling record's, for a lib-built connection, which carries
the same settings and credential. The docs say so.

- **First connection:** a different user fails the start `script_owner_mismatch` (26.2.0 words); a
  different system or client fails it with
  `script_owner_mismatch: the run's own connection reaches another system or client than the one it was started on`;
  an unreadable user fails it as 26.2.0 does (fail closed).
- **A replacement** that differs or cannot be read: the connection is logged off and not kept, the
  call is answered `isError` (`the run's connection could not be renewed as the run's user on its system; nothing was sent`),
  and the run goes on — its next call takes a connection again.

### 6.3 The run's own connections on the exporter paths

- **A connection lib built:** `openFreshConnection` from the starting connection, as the server's
  runs do — nothing to give.
- **Any other:** the exporter's `freshConnection(from)`, **bound to the run** — a run-scoped
  source, never registered on `from` or on any connection the run does not own; `from` is the
  starting call's connection, an identity reference only, never sent on by the run after the
  start. The run's own connections (its main one and its replacements) carry this source, so a
  lock session or a long read the script opens comes from the same factory; it is dropped at the
  run's cleanup.
- **One acquisition** for what the factory returns — the steps `openFreshConnection` applies to a
  host factory's connection, shared, not copied: the shutdown latch (`refuseIfClosed`) and the
  run's connection latch checked before the factory is called; the kind of `from` propagated to
  the new connection; `own()` under the run; initialization (`bornOrEnded`); connect, closed when
  that fails (`connectedOrClosed`). A connection that arrives after a stop (the run latched while
  the factory was pending) is closed at once and never used.
- **A new object:** the factory must return a connection of its own. The starting connection
  itself (`from`), or any connection already owned, is refused — the start fails
  `fresh_connection_unavailable: the connection factory returned a connection that is not a new one`,
  and the returned object is left untouched (it is not the run's to close).
- **The minimum the embedder gives:** a lib-built connection, or `freshConnection`. With neither,
  `RunScript` is refused **before the reservation** (`fresh_connection_unavailable`, decidable
  without sending anything). A factory that throws after the reservation is the failed start
  26.2.0 states, with its words.

## 7. Lifecycle

| End of a run | `EmbeddableMcpServer` | `getHandlerEntries()` / `registerOnServer()` |
|---|---|---|
| its result, `StopScript` | as 26.2.0 | as 26.2.0 |
| session-ending close | `cutScriptRuns`, `session_closed` | **none**: the runs are bound to no session |
| HTTP eviction | does not end a run | n/a |
| host shutdown | `owner.killAll()` / `installShutdownSequence({ scriptRuns: owner })` | the same — the host's |

- **A SAP session ending is not an end of the run.** The run's main connection is replaced on its
  next call (checked, §6.2), the locks held in the ended session are gone, and SAP's answer reaches
  the script as it reaches a model (26.2.0 §5.6). No new terminal reason exists.
- On the exporter paths there is no MCP session the library sees (a provider and a context per
  call); the handle, not a session, names the state. A run started there is found again by
  `GetScriptRun` from any channel of the same owner and ends by its result, `StopScript` or the
  host's shutdown. Its start key (`instance`) is the exporter; no close latches it, so
  `session_closed` never occurs there.
- `killAll()` is idempotent and reaches every run of the owner, whichever path started it. The
  docs say an embedder serving the exporter paths must call it (or hand the owner to lib's
  shutdown sequence) at its process's end.
- The list (`GetScriptRun` without a handle) and the per-owner limit apply unchanged.

## 8. Refusals and failures

### 8.1 Representation

- **Refused before the reservation** (`RunScript` answered as a refusal, nothing kept): the source
  answers `{ refused: code }` — `ScriptOwnerRefusal` widens to the new codes — and the port throws
  `ServerRefusal(code)`, as 26.2.0 does; each new code joins `ServerRefusalCode` with its fixed
  words, rendered as every `ServerRefusal` is on that path (the server's refusal answer; on the
  exporter paths `plainToolAnswer`). `StartRefusal` (`script_run_limit`, shutdown) is unchanged.
- **Path-specific words for an existing code** (L5): `fresh_connection_unavailable` keeps its
  canonical words everywhere it is thrown today. The exporter paths' words are a constant
  (`NO_RUN_CONNECTION_SOURCE_WORDS`) admitted by one more typed `ServerRefusal` overload — the
  pattern `background_runs_unavailable` already uses (`(code, typeof BACKGROUND_RUNS_NO_SYSTEM_WORDS)`):
  `new ServerRefusal('fresh_connection_unavailable', NO_RUN_CONNECTION_SOURCE_WORDS)`. The source
  answers `{ refused: 'fresh_connection_unavailable', words: NO_RUN_CONNECTION_SOURCE_WORDS }` (the
  `words` member optional, typed to that constant), and the port passes them on; a refusal without
  `words` is built as today.
- **A failed start** (after the reservation): a words constant beside 26.2.0's (`run.ts`), the run
  recorded `failed` and answered `{ handle, state: 'failed', started_at, error }`.
- **A script call refused or failed:** an `isError` `ScriptToolAnswer` with text only, no code —
  as `scriptExcludedWords` is today; the run goes on.

### 8.2 Before the reservation (`ServerRefusal`)

| Code | Words |
|---|---|
| `script_runs_unavailable` | 26.2.0's |
| `script_owner_unknown` | 26.2.0's |
| `fresh_connection_unavailable` (existing code, its canonical words unchanged; these only on the exporter paths, L5) | `the run cannot open a connection of its own: the connection is not one the library built and no freshConnection was given; nothing was started` |
| `script_tool_name_conflict` (new) | `the embedder's tools name a tool this channel serves; the run did not start` |
| `script_tools_unavailable` (new) | `the embedder's tools could not be listed, or a name is empty or repeated; the run did not start` |

### 8.3 In a script's call (`isError`, the run goes on)

| Case | Words |
|---|---|
| not in the map — **only on the paths configured by an exporter's `scriptRuns`**; the 26.2.0 server path answers an unknown name as it does today | `<tool> is not a tool of this channel; nothing was sent` |
| excluded / `state_handle` / `background` | 26.2.0's (`scriptExcludedWords`, `scriptArgumentWords`) |
| the strategy refused | `<tool> cannot be called from this script: <words>; nothing was sent` |
| the strategy threw | `the admission of <tool> could not decide; nothing was sent` |
| the embedder's tool threw | `the embedder's tool <tool> failed without an answer` |
| the embedder's answer is not a tool answer (§2.1) | `the embedder's tool <tool> answered something that is not a tool answer` |
| a replacement connection failed its check | §6.2's words |

`<tool>` is the name the script called (its own text); `<words>` the strategy's, verbatim inside
the sentence. No error's message, cause or stack reaches a word or a log line. Failed starts add
`script_context_unavailable` (§1) and the system/client form of `script_owner_mismatch` and the
not-a-new-connection form of `fresh_connection_unavailable` (§6).

## 9. Deprecation and precedence

- `EmbeddableMcpServerBaseOptions.scriptRuns` (and `EmbedderScriptRuns`) are `@deprecated`: they
  keep working as in 26.2.0 (no strategy is asked, no embedder tools), with the intended changes of §12; the JSDoc and the
  docs point to `HandlerExporterOptions.scriptRuns`. `scriptRunPrincipal` is not deprecated.
- **Precedence**, decided in the `EmbeddableMcpServer` constructor before `super()` (§4.3): a
  registry whose `scriptRunConfiguration()` answers a configuration decides — its owner and
  strategy go to the base constructor; the deprecated option's owner, `tools` and `scope` are not
  passed on. When the deprecated option was also given, one `warn` line at construction, fixed
  words: `scriptRuns is deprecated and not read: the registry carries the script runs of its HandlerExporter`.
  `scriptRunPrincipal` applies on both.
- `BaseMcpServer`'s `scriptRunOwner` / `scriptRunTools` (the launchers') are unchanged and not
  deprecated; the launchers keep serving the shipped sets as in 26.2.0, with no strategy.

## 10. Tests

**Unit** (node mocks, no SAP):

- **contract:** an `allowed: false` verdict reaches the script inside the fixed sentence and sends
  nothing (the mock connection records no request); a throwing `admit` refuses, and neither a
  refusal nor a throw reaches execution, the thrown text absent from answers and logs; `admit`
  sees the caller, the converted args and `readOnly`; **for an excluded tool, `RunScript`,
  `state_handle` or `background` the strategy is never consulted**; the access checks still
  refuse an admitted call; replacing `admit` or `embedderTools` on the strategy object after the start changes nothing for a running run, while a change of the state `admit` reads is seen by the next call;
- **`defaultScriptTools()`:** the eligibility table's verdicts hold on all three paths;
- **embedder tools:** routed by name, `admit` never asked; `list()` invoked exactly once however
  many embedder calls the script makes; one call in flight; a stop aborts the signal and a late
  answer is ignored; an `isError: true` answer keeps its words and the run goes on; a throw answers
  the fixed words and its text is nowhere (logger and answer scanned); a name conflict, an empty or
  repeated name and a throwing `list` refuse with nothing reserved (the store records no
  reservation); an answer flows through the runner wire to the script unchanged (`ScriptToolAnswer`
  end to end through a real child);
- **maps and registration:** a tool the exporter's kind does not list is not dispatched on
  `registerOnServer`; **setting only `HandlerExporterOptions.scriptRuns` enables the three on all
  three paths** (`getHandlerEntries()`, `registerOnServer()`, a server given `createRegistry()`),
  while `createRegistry().registerAllTools()` still registers none; a duplicate name removes the
  three and throws; without `scriptRuns` no path carries a script tool; the `[read-only]` rule of
  §3; a denied `RunScript`;
- **embedder answers:** each malformed recognised field — no `content` array, a non-object entry,
  a non-text `type`, a non-string `text`, `isError: false`, a throwing getter on `content` or on
  an entry's field — answers the fixed words naming the tool, the run going on, nothing raw
  forwarded; a throwing getter on `isError` reads as absent (the answer accepted, no error); an otherwise valid answer with extra keys (top level and in an entry) holding a
  function, a `bigint` and a cycle is accepted, the keys absent from what the script receives;
  `readSafely` is the one shared helper (the ADT-header path's tests unchanged);
- **signal:** a stop during a pending asynchronous `admit`, during the system-context resolution
  and during a pending access check — the original handler is never invoked in any of the three;
  the access-check package reader and the handler see the call's signal; an abort while `list()`
  is pending answers `RequestAbortedError` with nothing reserved, on each path's signal source;
- **long reads:** a listed long read in a run, on each exporter path, opens its own run-owned
  connection through `runLongCall` (from the lib-built record or the run-scoped factory) and logs it
  off after the answer; a stop while that connection is being acquired never invokes the handler,
  and the connection is logged off; `HandlerGet` with `UNIT_TEST` and with `ACTIVATION_STATUS` in
  a run executes in the call on the run's main connection, no `runLongCall`, as on the server;
- **construction:** `EmbeddableMcpServer` without `handlersRegistry` builds the default registry
  before `super()` and registers that same registry; its script-run configuration (none: the
  default registry carries none) is read once;
- **conversion:** a schema refusal and `system_type_required` reach the script in
  `plainToolAnswer`'s words, never `DISPATCH_FAILED_WORDS`;
- **caller and owner:** the caller is the SAP identity, not a stated responsible or header; an
  injected server connection with no URL and a stated system keeps its owner and gets a caller
  (username-only checks); another caller's handle answers `script_run_not_available` on each
  path; `fresh_connection_unavailable` before the reservation; a lib-built connection needs no
  factory;
- **connections:** a factory returning the starting connection is refused and that connection
  untouched, never owned by the run; a factory returning another user's — or, where determinable,
  another system's or client's — connection fails `script_owner_mismatch`; a replacement of the
  main connection that differs is logged off and the call refused, the run going on; a stop while
  the factory is pending closes the late connection; a lock session the script opens comes from
  the run-scoped factory (never registered on `from`) and is logged off at the run's end; a
  context builder that throws records a failed start, nothing left reserved; the system/client
  form of `script_owner_mismatch` and the not-a-new-connection form of
  `fresh_connection_unavailable` reach the failed start's `error` with their own words (through
  `ScriptStartFailure` / `mismatch`), not the generic ones; the exporter paths' refusal words for
  `fresh_connection_unavailable` leave its canonical words unchanged where 26.2.0 throws it;
- **lifecycle:** no `session_closed` on the exporter paths; a SAP session ending does not end the
  run; `killAll()` ends their runs (`host_shutdown`); a run started via `getHandlerEntries()` is
  read and stopped via `registerOnServer()` of the same owner;
- **server:** an exporter registry's strategy is applied; the deprecated option alone behaves as
  26.2.0 (existing tests unchanged); both given → the registry's owner is used and the warn line is
  written once; both given and the three script tools denied → none listed, no legacy fallback;
  the principal still keys the owner;
- **parity:** one table of script calls (allowed, unknown, excluded, refused by the strategy,
  refused by an access check, an embedder tool) answers the same on the three paths, except the
  unknown name on the 26.2.0 server path (§8.3).

**Live**, on the on-premise and the cloud test systems, each path (`getHandlerEntries()` called
directly, `registerOnServer()` behind an in-process MCP client, `EmbeddableMcpServer` with
`createRegistry()`): a script that searches a package, reads two classes' outlines and returns
their method counts; a script that also calls an embedder tool; a strategy refusing a write tool;
on premise, a write under a lock the script takes and releases. A suite skips with its reason in
its title where its system is not configured.

## 11. Docs

- `docs/user-guide/SCRIPT_RUNS.md`: the channels; the strategy's refusals as a script sees them;
  the embedder's tools and their `isError` answers; the words of §8; runs on the exporter paths end
  by result, stop or the host's shutdown, never by a session's close; a SAP session ending is not
  the run's end.
- `src/embeddable/docs/ARCHITECTURE.md`: `HandlerExporterOptions.scriptRuns` with an example;
  `IScriptTools`, `defaultScriptTools()`, `IEmbedderScriptTools`, `ScriptToolAnswer` (richer
  content rendered to text, the answer's run-time check); `registerOnServer` serving the three
  when `scriptRuns` is given; caller vs owner key per path (§6.1), no stated-system fallback on the
  exporter paths;
  the factory's identity guarantee and what the library verifies (§6.2), username-only where
  nothing more is determinable, the lock-session and long-read connections the embedder's
  guarantee; the minimum to give (§6.3); the shutdown is the host's; the
  deprecated server option, the precedence and a migration note (what an embedder on the 26.2.0
  option writes now); the lifted limit of the registry's own tools.
- `docs/architecture/HANDLER_EXPORTER.md`, `docs/architecture/ARCHITECTURE.md` (script runs: two
  run contexts, one owner), `docs/user-guide/ACCESS_RESTRICTIONS.md` (a strategy only narrows),
  `docs/user-guide/HANDLERS_MANAGEMENT.md` where it lists the exporter's options, README's
  embedder section, CHANGELOG [26.3.0], and the JSDoc of every option touched.

## 12. Compatibility and release

- **Unchanged for existing embedders:** an exporter without `scriptRuns` hands out and registers
  exactly what it does today; `EmbeddableMcpServer` with the 26.2.0 option behaves as before
  (deprecated only) except for the intended changes below; the launchers and every shipped set are
  untouched; no tool, argument or refusal code of 26.2.0 changes, and no existing refusal's words;
  exported types keep their fields (the start's context form and the source's are added beside the
  snapshot form; `RunContext`'s answers, `ScriptOwnerRefusal` and `ServerRefusalCode` only widen).
- **Intended changes of 26.3.0 on the 26.2.0 paths** (the owner's decision; in the CHANGELOG as
  such, not as "nothing changes"):
  1. **a replacement of a run's main connection is identity-checked** (§6.2), on the server path
     too — a replacement that is another user, or where determinable another system or client, is
     logged off and the call refused in the §6.2 words, where 26.2.0 used it;
  2. **a run's first connection is checked for its system and client too** where they are
     determinable (§6.2) — a start 26.2.0 let through with the same user on another system or
     client now fails `script_owner_mismatch` in the system/client words;
  3. **`wrapEntry`'s package reader follows the request signal in scope** (§4.4), and **`wrapEntry`
     checks it before the handler** (§4.1) — an entry called inside an aborted request scope now
     ends `The request was cancelled.` before its handler, where 26.2.0 ran it.
  Where the connection keeps its identity and nothing is aborted, no answer changes.
- **Release: 26.3.0.** New public API — an exporter option, a contract and its default, the
  exporter paths' script tools — the hardenings above and a deprecation are semver-minor. One
  release of the repository's packages in dependency order (`@mcp-abap-adt/lib`, then
  `@mcp-abap-adt/script-runs`, then the launchers), every range resolving on the registry before
  tagging; `@mcp-abap-adt/script-runs` changes only its dependency on lib.

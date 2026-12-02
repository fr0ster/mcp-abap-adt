# Spec: a model's script over the tools it is allowed

Goal: [2026-12-02-script-runs-goal.md](2026-12-02-script-runs-goal.md). This spec answers to it.
Release: mcp-abap-adt **26.2.0** (new tools, a minor).

No timeout, no step limit and no memory limit anywhere in this design (the owner's rule): every
mechanism below works without a clock.

## 1. Approach

A script run is a background run of its own kind. At start it reserves a place in the store,
opens its own SAP connection from the starting session's settings (`openFreshConnection`, as a
code run does) and starts a child process running the script in QuickJS. The script's tool calls
come back to the server over IPC and run through **the same admission-and-execution function a
model's call runs through** (§6), inside a **detached execution context** the run owns (§5.3):
its dispatcher, its admission snapshot, its request context, its state and its connections. An
HTTP instance's eviction does not touch that context; the end of the starting session does.

Chosen over running in the instance's long session, which exists only on Streamable HTTP today
and would first have to be built into stdio, SSE and embedders.

## 2. Tools

Three tools in every set (full, full `-ro`, compact, compact `-ro`), on every transport, onprem
and cloud, **when the host gave a script-runs store** (§5.1); without one they are not
registered. Full names: `RunScript`, `StopScript`, `GetScriptRun`; compact names:
`HandlerScriptRun`, `HandlerScriptStop`, `HandlerScriptGet`. In the `-ro` sets they are read-only
tools: the script there reaches only the read tools the set offers.

### 2.1 `RunScript`

Arguments: `script` (string, required) — the program's body, run as an async function; its
`return` value is the result.

Answer once the run is committed and the script handed to the child (§5.2):
`{ handle, state: 'running', started_at }`; a run stopped while it was starting (§5.4) answers
`{ handle, state: 'stopped', started_at }`. Refused, with everything the start took released:

- **before anything is reserved**, when the caller cannot be established (§5.1):
  `script_runs_unavailable` (no system: an injected connection with neither URL nor stated
  system) or `system_user_unknown` (no user);
- `script_run_limit` — the caller's limit, decided by the reservation, before any run-owned
  connection is opened or any process started;
- `fresh_connection_unavailable` — as background runs;
- `script_runner_unavailable` — the child did not start or exited before reporting ready (the
  runner module not found, QuickJS failed to initialise).

### 2.2 `GetScriptRun`

Arguments: `handle` (optional).

- With `handle`: the run's answer (§4). Another caller's or an unknown handle:
  `script_run_not_available`.
- Without: `{ runs: [{ handle, state, started_at, ended_at? }] }`, the caller's runs, `starting`
  ones included.

### 2.3 `StopScript`

Arguments: `handle` (required). **A stop wins at every phase before cleanup** (§5.4). Answers,
exactly:

- a `starting`, `running` or `finishing` run: it is stopped and, once its cleanup completed and
  its record was kept, the call answers `{ handle, state: 'stopped' }`;
- a run already stopping (a second stop, a session close, the shutdown): the call joins the
  first and answers the same document;
- a run in cleanup after its script ended (§5.4): the call waits for that end and answers
  `{ handle, state: 'finished' | 'failed' }`; nothing is discarded;
- an ended run: its record is discarded and the handle forgotten — `{ handle, state:
  'discarded' }`;
- unknown or another caller's: `script_run_not_available`.

## 3. The script's environment

### 3.1 Trust boundary

The guest is model-written code. **The trusted computing base is QuickJS, its WASM build and the
runner's host bindings** (`mcp.call`, `console.log`, the job pump, the JSON conversion): the
guest has no other host API, and an escape from QuickJS is an escape. **Node's permission model
is supplementary**, not a sandbox — Node documents it as protection against accidental behaviour
of trusted code. It is added where the running Node has it (`--permission` from 22.13 / 24,
`--experimental-permission` before): no file-system writes, no child processes, no workers, no
addons, and file-system reads only on the read grant (§3.2). Node before 25 cannot deny the child
network; the guest has none either way. `engines` is unchanged.

### 3.2 The child's launch

`child_process.fork` of the runner module with an explicit configuration, nothing inherited:

- `execArgv` set explicitly to the permission flags and the read grant, nothing else (never the
  parent's — no `--inspect`, no loader, no `--require`);
- **the read grant** (N9): the directories of the runner package and of its QuickJS packages and
  their dependencies **as `require.resolve` finds them** in the parent when the server starts —
  `@mcp-abap-adt/script-runs`, `quickjs-emscripten-core`,
  `@jitl/quickjs-wasmfile-release-sync` (its `.wasm` file included) and what they depend on —
  each granted by its resolved directory, so a hoisted or nested npm layout is granted where it
  actually is; no fixed layout is assumed;
- `env: {}`; `cwd` fixed to the runner package's directory;
- `stdio: ['ignore', 'ignore', 'ignore', 'ipc']` — never the parent's stdout, which a stdio MCP
  server owns for its protocol; a runner fault reaches the parent as an IPC message or as the
  child's exit;
- `serialization: 'json'`.

**What crosses** (N17): the runner protocol carries the script text in and data messages out
(§3.4). **No host credential, connection configuration or privileged host object** is part of
it. The script's text and the authorised tool results it receives are whatever the model and the
tools put in them; the boundary makes no claim about their content.

### 3.3 The job pump (M1, N10)

The runner evaluates the body as an async function and drives QuickJS itself:

1. evaluate, then run pending jobs **one at a time** (`executePendingJobs(1)`), reading the
   top-level promise's state after each;
2. the moment it is settled, the run ends — whatever jobs are still queued; they are dropped with
   the context: fulfilled → `done`, rejected → `failed`, the value converted (§3.4);
3. after every tool answer: resolve that call's deferred, dispose it, and pump as in 1;
4. a top-level promise that stays pending with nothing queued and no call in flight keeps the run
   `running` until it is stopped; nothing detects it, no timer.

Running one job per call is scheduling, not a limit: the pump runs every job there is until the
promise settles. No QuickJS memory limit, no instruction limit. QuickJS's interrupt handler
serves one purpose only, the parent check (§5.5). A fault of the runner itself (a QuickJS
exception outside the guest, a malformed message from the parent) sends `failed` with fixed
words and exits.

### 3.4 The one JSON rule, `mcp.call` and the wire (M6, N13, N1)

**One rule converts every value that crosses**, the arguments of a call and the script's
result: JSON.stringify then JSON.parse semantics (a `toJSON` is honoured, as JSON.stringify does —
a `Date` becomes its ISO string), and **every value JSON cannot represent as it is** — `undefined`
inside an object or array, a function, a symbol, a `bigint`, `NaN` or `±Infinity`, a cycle — **is
an error naming its path** (`$.items[3].size`), never silently dropped or changed. A top-level
`undefined` result is the one exception: the run finishes without `result`. Log lines are
strings.

The three kinds of failure stay apart:

- **a guest conversion error** — `mcp.call` rejects with a `TypeError` naming the path, nothing
  sent; a result that does not convert fails the run with an error naming the path;
- **a tool's refusal or failure** — an `isError` MCP result, which `mcp.call` resolves to;
- **a malformed IPC message** (below) — the run ends `failed` with fixed words.

`mcp.call(name, args)` returns a QuickJS promise (`context.newPromise()`). It **resolves to the
tool's MCP result as it is** — `{ content, isError?, structuredContent? }` as the admission
function answers it, every content entry included — and never rejects for `isError`. Calls are
serialised per run: one tool call at a time, in the order the script makes them.

**`console.log`** (N1): each argument a string as it is, any other by the JSON rule (one it
refuses written as `String(value)`), joined by spaces into one line. The lines are **buffered in
the child and sent with the next `call` and with the end** (`done` / `failed`), so they travel
under the one-message-at-a-time flow and add no message of their own. Their number is not
limited (the owner's rule); their memory is the host's, shared. Lines logged after the last call
of a run that is stopped are lost with the child; the docs say so.

**Wire messages**, JSON data only (no functions, no prototypes), validated on arrival in both
directions as data from outside the type system; a malformed one ends the run `failed`:

- parent → child: `start { script }`, `answer { id, result }` (`result` the MCP result above);
- child → parent: `ready`, `call { id, name, args, log }`, `done { result?, log }`,
  `failed { error: { message, stack }, log }` (`log` an array of strings).

`id` is the run's call counter; the parent accepts a `call` only when none is in flight. One
message is in flight per run at a time in each direction: that is the run's flow control.

### 3.5 Nothing else

No `require` / `import`, no timers, no host globals.

### 3.6 Packages (M7)

- **`@mcp-abap-adt/lib`**: the `IScriptRuns` contract, the three tools, the dispatcher, the
  shared admission-and-execution function, `ScriptRunOwner`. No QuickJS dependency.
- **`@mcp-abap-adt/script-runs`** (new, like `background-runs-memory`): the runner module,
  QuickJS — **pinned exactly**: `quickjs-emscripten-core` and
  `@jitl/quickjs-wasmfile-release-sync`, both `0.32.0` — and the in-memory store
  `InMemoryScriptRuns`. It depends on `@mcp-abap-adt/lib` for the contract.
- **The launcher packages** depend on `@mcp-abap-adt/script-runs`; an embedder installs it only to
  offer scripts.
- **Publication order**, one release: `@mcp-abap-adt/lib`, then `@mcp-abap-adt/script-runs`, then
  the launcher packages. Before tagging, every range of every package in the release resolves on
  the registry (no `file:` / `link:` / `workspace:`).
- The read grant is verified in CI on **Node 22 and 24** against a clean install from packed
  tarballs (§9): the runner starts, loads its WASM and runs a script under the permission flags.

## 4. The answer (`GetScriptRun` with a handle)

A JSON document the tool forms:

```json
{
  "handle": "…",
  "state": "starting | running | finished | failed | stopped",
  "stopped_by": "stop | session_closed | host_shutdown",
  "started_at": "…",
  "ended_at": "…",
  "result": <what the script returned, as JSON>,
  "error": { "message": "…", "stack": "…" },
  "calls": <number of tool calls made>,
  "log": ["…"],
  "cleanup_failures": ["…"],
  "store_failure": "…"
}
```

- `result` when the script returned a value (`undefined` finishes without one) — kept also when
  a stop overtook a script that had already returned (`finishing`, §5.4); `error` when the script
  threw, the result did not convert, the child ended without `done` / `failed` (a crash, a kill
  from outside, the WASM heap exhausted — fixed words naming its exit code or signal), or a
  message was malformed (fixed words).
- `stopped_by` only when `stopped`; `ended_at` once ended.
- `cleanup_failures` only when a cleanup step failed (§5.4), fixed words per step.
- `store_failure` only when the store refused the terminal record (§5.4), fixed words.
- While starting or running: `state`, `started_at`, `calls` so far and `log` as received so far,
  read from the run's owner.

## 5. The run

### 5.1 Store, owner, limit (H2, N3, M8)

- **Store:** `IScriptRuns` — `reserve`, `begin`, `release`, `finish`, `get`, `list`, `discard` —
  with `InMemoryScriptRuns` in `@mcp-abap-adt/script-runs` (handles: the host's prefix + 128
  random bits). `discard` accepts a run in any state for its owner (unlike
  `InMemoryBackgroundRuns`, which refuses a running one), so a run whose terminal record the store
  refused can still be discarded (§5.4). Launchers create one and pass it to their instances
  (shared across the SSE / HTTP instances of a process); an embedder passes its own or none (then
  the tools are not registered).
- **Process-local stores only.** A store shared across replicas is out of scope for the first
  release (live progress, an owner that disappeared and reconciliation would need their own
  contract).
- **Owner = the background-run caller** (`backgroundCaller`): `{ system, client, user }` — the
  system's key and client from the session's resolved destination, the user its system
  information names, else the stated responsible, else the login. **Embedders:** the injected
  connection's system (its URL, else the system the host states) and the user the embedder
  states, client `''`. The tuple is exactly as trustworthy as the host's resolution of the
  session — the same identity background runs are kept under; authenticating the MCP client is
  the host's, before any instance serves it. Whoever resolves to the same tuple shares the runs:
  a shared technical user shares them, as it shares its SAP authority. **When the system or the
  user cannot be established, `RunScript` is refused before anything is reserved**
  (`script_runs_unavailable`, `system_user_unknown`, §2.1). Resolving the caller may ask the
  starting instance's connection for system information, as for background runs (N14); no
  run-owned connection and no child exist before the reservation.
- **The handle is an identifier, never authorization.** Every get, stop and discard resolves the
  caller first and compares it with the run's owner — the owner record's or the store's — before
  anything else, as `backgroundRuns/port.ts` does; an unknown handle, another caller's and a
  non-handle get the same refusal and nothing else happens.
- **Limit:** `16` per caller, counting reserved, starting, running and kept runs.

### 5.2 Start and the commit boundary (H4, N5)

1. Resolve the caller (refusals: §2.1); `reserve(caller)` atomically takes a place or refuses
   `script_run_limit`. The run exists in `ScriptRunOwner` from here, as `starting`, owner of its
   connections (`runAsOwner(run, …)`), listed by `GetScriptRun`.
2. Register with `activeTools` (a shutdown already begun refuses here).
3. Build the run's detached context (§5.3); open the run's main connection.
4. Fork the child (§3.2); wait for `ready`.
5. **`begin(handle, started_at)`** — the store records the run as running. **This is the commit
   boundary:** no script code has run before it.
6. Send `start`; answer the handle.

A failure in steps 2–5 is a failed start: the child is killed if started, every connection the
run owns logged off, the reservation `release`d, the refusal answered, and the run never existed
— nothing of the script ran, so no SAP effect belongs to it. From step 6 on, every end is a
terminal event of a run that exists (§5.4).

**A start that never reports ready** (N15) waits without a timer. It is listed as `starting` with
its handle; a `StopScript` of that handle, the session-ending close or the shutdown ends it as a
stop (§5.4), and `RunScript` then answers `{ handle, state: 'stopped' }`.

### 5.3 The detached execution context (H8)

Built at start, owned by the run, referencing nothing of the starting instance afterwards:

- the **dispatcher**: the shared admission-and-execution function (§6.1) bound to this context;
- the **admission snapshot** — the eligible tool entries (§6.2) as the session registered them,
  the access-check strategy and lists, the read-only tools, the abapGit restrictions, the system
  type, the search strategies, the logger — fixed at server start, so the snapshot equals them;
- the **request context** of the starting call: system context, responsible, language;
- an **`InstanceState` created with `NO_IDLE_BOUND`** and the run's own `HeldLocks`
  (`routedByStateHandle: false`);
- the run as **connection owner** in `ownedConnections` (§5.6).

A Streamable HTTP eviction disposes the instance and its owned connections; the run's are not the
instance's, so the run goes on and its later calls dispatch as before. The **session-ending
close** (`closeInstance`: stdio's transport close, an SSE stream, an embedder's transport close
or own close) cuts the runs that instance started — `cutScriptRuns` beside `cutBackgroundRuns` —
each a stop with `stopped_by: 'session_closed'`.

### 5.4 One state machine (H7, N6, N7, N8)

Phases: `starting` (reserved, initialising) → `running` (committed) → `finishing` (the script
settled; the call in flight, if any, is still settling) → **cleanup** → recorded as `finished`,
`failed` or `stopped`.

- **A stop wins at every phase before cleanup.** A `StopScript`, the session-ending close or the
  host's shutdown in `starting`, `running` or `finishing` moves the run to `stopping`, which ends
  `stopped` with its `stopped_by`. In `finishing` the script's result or error is kept in the
  answer beside `state: 'stopped'`. The first stop decides `stopped_by`; later ones join.
- **Otherwise the script's end decides:** `finishing` enters cleanup when the in-flight call
  settled (§7), and the run ends `finished` (`done`) or `failed` (`failed`, a conversion error).
  The child's unexpected exit or a malformed message enters cleanup at once, `failed`.
- **Entering cleanup is the single winner's**: from then on the terminal state is fixed; later
  events join (a stop answers the decided state, §2.3) and change nothing.
- **Two latches:**
  1. **the call latch** — at the end of the script (entering `finishing`) or at a stop: no new
     call is admitted; a `call` arriving after it is dropped unanswered;
  2. **the connection latch** — `latch(run)`, at a stop synchronously in the same tick, before
     anything else of the stop; otherwise on entering cleanup: `refuseIfClosed` refuses every new
     connection for the run, so nothing opened later escapes the sweep.
- **Stopping:** the child is killed at once (`SIGKILL`), both latches close, the in-flight call's
  signal aborts — cut where the admission function can cut it; a SAP request already sent
  completes or fails in SAP, and its late answer is ignored.
- **Cleanup**, in order: (a) the child confirmed exited — its `exit` event, after a kill if still
  alive; a kill that fails is a cleanup failure and its exit is not awaited; (b) every connection
  the run owns logged off — the set taken with `ownedConnections(run)` before the sweep, then
  `closeOwnedConnections(run)`, and **each one's outcome tracked with `logoffCompleted`** (N16):
  one that did not complete is a cleanup failure (`closeOwnedConnections` itself reports none);
  (c) the run's state and held locks disposed. A handler still running after (c) finds its session
  ended and its state let go; its answer is ignored and the record does not wait for it.
- **Record — one source of truth:** the owner holds the run from reservation until the store has
  its terminal record; while it holds it, `GetScriptRun` (list and get) answers from the owner,
  after the owner check. `finish(handle, answer)` is then asked once (no retry):
  - kept → the owner lets the run go; the store answers from then on;
  - refused → the owner keeps the run, listed as ended with `store_failure` noted; **no second
    record** is made anywhere. `StopScript` on it discards: the owner drops it and asks the
    store's `discard` (which accepts any state); a store that refuses that too keeps its slot
    counted — the store's failure is the store's — and the discard answers that failure in fixed
    words.

### 5.5 The child always ends (H3, N4)

| Case | Mechanism | Guarantee |
|---|---|---|
| Completion | the runner exits after `done` / `failed`; the parent confirms the exit | all platforms |
| `StopScript` | `SIGKILL` from the parent | all platforms |
| Session-ending close | `SIGKILL` from the parent (`cutScriptRuns`) | all platforms |
| Host shutdown | the shutdown sequence asks `ScriptRunOwner` to kill every child it owns (`SIGKILL`), synchronously at its start, beside `logOffAtOnce`; `forceClose` reaches the run's connections too | all platforms |
| Forced shutdown | the same kill again, idempotent | all platforms |
| Parent dies unexpectedly | the child ends itself (below) | Linux, macOS; Windows best effort |

**When the parent dies**, the child notices in whichever state it is in:

- **waiting** (a call in flight, or nothing to run): the IPC channel's `disconnect` event ends it;
- **computing** in QuickJS: the interrupt handler checks the parent and exits — no timer;
- **in the runner's own host code** (a conversion, building a message): finite work with no loop
  of the guest's; it returns to one of the two states above.

The parent check: on **Linux and macOS** `process.ppid` is read live and differs from the one
recorded at start once the child is re-parented → exit. On **Windows** processes are not
re-parented, so the runner probes the recorded parent PID (`process.kill(pid, 0)`) and exits when
no such process exists; a recycled PID can keep a computing orphan alive — **best effort**,
stated in the goal and the docs. Both behaviours are checked in CI on each platform (§9).

A dead parent's SAP sessions end at SAP's own session timeout, not ours.

### 5.6 Connections the run owns (H6, M3)

- From the reservation, everything the run does runs under `runAsOwner(run, …)`: every
  connection opened on its behalf — the main one, fresh ones, package lock sessions over RFC, long
  reads' — is the run's, and the connection latch (§5.4) refuses new ones before the sweep.
- The run's **main connection behaves as an instance's main connection**: stateless until a
  handler needs a stateful session (a lock), stateful while it holds one; locks taken on it are in
  the run's `HeldLocks`.
- **A lost SAP session** is answered to the script as to a model: the same failure reader, the
  same lost-session answer; a lock held on the lost session is gone, and a call under its handle
  is refused as for a model.

## 6. The dispatcher

### 6.1 One admission-and-execution boundary (H1, N2)

The admission boundary of a model's call today is wider than `runCall`. **One shared function
covers all of it, in its existing order**, and both paths run it — the model's call enters it
with the raw arguments the seam receives, the script's dispatcher with the converted arguments.
The SDK's own validation may stay in front of the model's call; the function's parse is the
authoritative one for both. The pieces, with where they live today (`BaseMcpServer.ts` unless
named):

1. **The session's tool set**: the registry with the deny lists applied (the launcher's set,
   `src/lib/toolSet.ts`), then `registerHandlers` (2234–2300): no background-run tools without a
   store, the long tools in the call (`longToolInTheCall`, 2302), the environment's narrowing
   (`listedTool`, 2304; `src/lib/listedTool.ts:80`), the access-check argument map
   (`checkedArgumentsOf`, 2318).
2. **The raw-request seam** (`installToolRequestSeam`, 927–940;
   `src/lib/abapGit/toolRequestSeam.ts:68–78`): `rawAbapGitRefusal`
   (`src/lib/abapGit/admission.ts:260`) on the arguments as they came.
3. **Argument validation** against the registered schema — the narrowed schema with the
   `state_handle` declaration (`withStateHandle`, 2741–2746) and the envelope surface
   (`envelopeSurfaceOf`, 2752–2768), as `registerTool` (2823) registers it.
4. **The wrapper** (`trackCall`, 3784: the active-tool registration, the shutdown refusal, the
   call-started mark, `runAsOwner`, the request signal) and `wrappedHandler` (2770–2805): the
   envelope reservation of `ExecuteReadEnvelope`, `envelopeArgsOf`
   (`src/lib/batch/envelopeTools.ts:447`), `withoutStateHandle`.
5. **The `runCall` body** (2319–2731): envelope admission, the connectionless branch, batch end /
   nothing to end, held-lock ownership (`heldLockOf`), the long tool's `background` refusal, the
   background decision, the connection and main flow (stale connection retaken),
   `systemBeforeTool`, abapGit admission, the access checks with the package reader, the handler
   context, the request-signal / destination / known-system / call-transport scopes, the abort
   check, the failure reader (`runWithAdtFailureReader`) and `refusalAnswer` (2938).
6. **The entry's own call**: the variant schema (`defineTool`,
   `src/lib/handlers/interfaces.ts`).

Every dependency is taken from an explicit call-site context: the instance builds its own, the
run's detached context is the other (its `trackCall` equivalent registers with the run's owner,
not the instance). The run has no envelope and no batch, so those steps run and find nothing
open. **The script dispatcher adds only its exclusions** (§6.2); the two paths cannot differ in
anything that decides admission, and a parity test proves it (§9).

### 6.2 Eligibility from tool metadata (M4, N11)

A tool is callable from a script when it is in the session's tool set (6.1 step 1) and its
entry's metadata does not exclude it. **Excluded:**

- `connectionless` entries (either form);
- entries whose purpose is a `state_handle`-routed session: the long session, the batch /
  envelope tools (`communicationBatch` and the envelope's), the debugger;
- the background-run tools;
- the three script tools.

The exclusions beyond `connectionless` are a new `HandlerEntry` field (`scriptExcluded`, naming
its reason). Compact actions follow their tool. **Future tools are admitted unless their metadata
excludes them**; the `HandlerEntry` contract states that a new entry decides its script
eligibility, and a test classifies every registered tool of every set explicitly — a tool with
no decision in it fails the test (§9). On an admitted tool, a `state_handle` or `background`
argument is refused (not stripped); the listed long tools run in the call, with the in-the-call
schema.

### 6.3 Authorization in time (M5, N12)

Two authorities, apart:

- **Host authorization** — the tool set, the deny lists, the access lists and restrictions — is
  fixed when the server starts. The run's snapshot equals it and holds for the run's life;
  changing it takes a restart today, which ends the runs, so no revocation path is needed. The
  run keeps the authority it was started with until it ends.
- **SAP authorization** is SAP's, on every call: the per-call checks of 6.1 run at call time, and
  an expired or revoked credential is SAP's answer, handed to the script as it is.

### 6.4 The answer

The shared function's MCP result goes back to the child as it is (§3.4).

## 7. Return and unawaited calls (M2)

The script's end (its top-level promise settled) closes the call latch; the run enters cleanup
**after the in-flight tool call settles** (its SAP effect is real and counted), unless a stop
comes first (§5.4). A call made after the end, or an unawaited call not yet started at it, is
**not started**; its promise never settles, because the guest is gone. Unawaited calls are
otherwise allowed: they queue and run in order.

## 8. Descriptions

`RunScript`: runs a JavaScript program in which the session's tools are callable by name with
arguments as each tool's schema states them (`mcp.call(name, args)`, resolving to the tool's
result), except the connectionless tools, the session-bound tools (long session, batch,
debugger), the background-run tools and the script tools; answers a handle. `GetScriptRun` reads
a run's state and result, or lists the caller's runs; `StopScript` stops a run or discards an
ended one. Functional words only (the description rules).

## 9. Tests

- **Admission:** parity — a table of calls (allowed, not offered, denied, each excluded kind,
  bad arguments, raw abapGit refusals, a disallowed package / request, a foreign lock handle, a
  `state_handle` / `background` argument) answers the same through the model's path and the
  script's; each refusal before any request; the eligibility table classifies every registered
  tool of every set, and a tool missing from it fails; serialised calls; the handler's context
  is the run's (connection, held locks, `NO_IDLE_BOUND` state).
- **Runner:** JSON result, throw, `undefined` result, the JSON rule (each unrepresentable kind,
  nested, its path named; `toJSON`), `console.log` lines delivered with the next call and with
  the end, `mcp.call` resolving an `isError` result, a promise settled while jobs are still
  queued ends the run, a pending-forever promise stays running, an infinite loop stopped by
  `StopScript`, no `require` / `process` / timers reachable, the exact launch configuration
  (`execArgv` with the resolved read grant, empty env, `cwd`, stdio, serialisation), a malformed
  message in either direction.
- **Install:** on Node 22 and 24, a clean install from packed tarballs runs a script under the
  permission flags.
- **Lifecycle:** init failure (runner missing, QuickJS init, child exits before `ready`)
  releases the reservation and logs off; a child that never reports ready is listed `starting`
  and ended by stop, session close and shutdown; concurrent starts at the limit; stop in each
  phase (`starting`, `running`, `finishing` with a call in flight); stop racing completion; a
  second stop; child crash → `failed`; host shutdown and forced shutdown kill every child; the
  parent killed while the child computes and while it waits (Linux, macOS, Windows CI); a logoff
  that does not complete recorded in `cleanup_failures`; a store refusing `finish` (the run
  answered from the owner with `store_failure`, then discarded); session-ending close cuts a run
  on stdio / SSE / embedder; HTTP eviction does not, and a call dispatched after the eviction
  still runs; a lock session opened by the script logged off at the run's end; a connection asked
  after the connection latch is refused.
- **Store:** the limit counts reserved, starting, running and kept; the owner check before every
  get / stop / discard; list; discard in any state; kept after end.
- **Live (onprem, cloud):** a script that searches a package, reads two classes' outlines and
  returns their method counts; a script that writes under a lock it takes and releases.

## 10. Docs

`docs/user-guide/SCRIPT_RUNS.md` (the three tools, `mcp.call`, the JSON rule, the answer, the
lifetime, the trust boundary, the limits that are not there and what that costs the host, log
lines lost at a stop, the Windows best-effort orphan case), ACCESS_RESTRICTIONS (one admission
boundary; authority fixed at start), ARCHITECTURE, AVAILABLE_TOOLS, README, CHANGELOG [26.2.0].

## 11. Left to the builder

File layout inside the packages, how the runner module is located after build, the exact refusal
and failure words, and test layout.

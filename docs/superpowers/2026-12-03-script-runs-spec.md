# Spec: a model's script over the tools it is allowed

Goal: [2026-12-02-script-runs-goal.md](2026-12-02-script-runs-goal.md). This spec answers to it.
Release: mcp-abap-adt **26.2.0** (new tools, a minor).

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

Answer once the child is ready and the script handed to it: `{ handle, state: 'running',
started_at }`. Refused, with everything the start took released (§5.2):

- `script_run_limit` — the caller's limit, decided by the reservation, **before any connection
  is opened or process started**;
- `fresh_connection_unavailable` — as background runs;
- `script_runner_unavailable` — the child did not start or did not report ready (the runner
  module not found, QuickJS failed to initialise, the child exited first);
- `script_runs_unavailable` — reachable only when the tools are registered but the caller cannot
  be determined (`backgroundCaller`'s refusals: an injected connection with no system, a user
  that cannot be determined); the words say which.

### 2.2 `GetScriptRun`

Arguments: `handle` (optional).

- With `handle`: the run's answer (§4). Another caller's or an unknown handle:
  `script_run_not_available`.
- Without: `{ runs: [{ handle, state, started_at, ended_at? }] }`, the caller's runs.

### 2.3 `StopScript`

Arguments: `handle` (required). Answers, exactly:

- a **running** run: it is stopped (§5.4) and, once its cleanup completed and its answer was
  recorded, answers `{ handle, state: 'stopped' }`; the run is kept as `stopped`,
  `stopped_by: 'stop'`;
- a run **already stopping** (a second stop, or a session close under way): the call joins the
  first and answers the same document;
- a run **finishing** (its script settled first): the stop waits for that end and answers
  `{ handle, state: 'finished' | 'failed' }`; nothing is discarded, the result stays readable;
- an **ended** run: its answer is discarded and the handle forgotten — `{ handle, state:
  'discarded' }`;
- unknown or another caller's: `script_run_not_available`.

## 3. The script's environment

### 3.1 Trust boundary

The guest is model-written code. **The trusted computing base is QuickJS, its WASM build and the
runner's host bindings** (`mcp.call`, `console.log`, the job pump): the guest has no other host
API, and an escape from QuickJS is an escape. **Node's permission model is supplementary**, not a
sandbox — Node documents it as protection against accidental behaviour of trusted code. It is
added where the running Node has it (`--permission` from 22.13 / 24, `--experimental-permission`
before): file-system reads granted only to the runner's own package directory, no writes, no
child processes, no workers, no addons. Node before 25 cannot deny the child network; the guest
has none either way. `engines` is unchanged.

### 3.2 The child's launch

`child_process.fork` of the runner module with an explicit configuration, nothing inherited:

- `execArgv` set explicitly to the permission flags and nothing else (never the parent's — no
  `--inspect`, no loader, no `--require`);
- `env: {}`; `cwd` fixed to the runner's package directory;
- `stdio: ['ignore', 'ignore', 'ignore', 'ipc']` — never the parent's stdout, which a stdio MCP
  server owns for its protocol; a runner fault reaches the parent as an IPC message or as the
  child's exit;
- `serialization: 'json'`.

Into the child goes only the script text; out of it come only the data messages of §3.4. No
secret, credential, URL, connection setting or tool definition crosses.

### 3.3 The job pump (M1)

The runner evaluates the body as an async function and drives QuickJS itself:

1. evaluate, then `executePendingJobs()` until none are left;
2. after every tool answer: resolve that call's deferred, dispose it, `executePendingJobs()`
   again;
3. after each pump, read the top-level promise's state: fulfilled → `done`, rejected → `failed`;
   the result is converted (§4) and sent, every handle disposed, the child exits;
4. a top-level promise that stays pending — no call in flight, nothing left to run — keeps the
   run `running` until it is stopped; nothing detects it, no timer.

No QuickJS memory limit, no instruction limit. QuickJS's interrupt handler serves one purpose
only, the parent check (§5.5). A fault of the runner itself (a QuickJS exception outside the
guest, a malformed message from the parent) sends `failed` with fixed words and exits.

### 3.4 `mcp.call` and the wire (M6)

`mcp.call(name, args)` returns a QuickJS promise (`context.newPromise()`):

- `args` must be JSON-serialisable; it is converted by JSON semantics in the guest (no functions,
  no prototypes, no cycles), and a value that does not convert rejects the promise with a
  `TypeError` before anything is sent;
- it **resolves to the tool's MCP result as it is** — `{ content, isError?, structuredContent? }`
  as the admission function answers it, every content entry included; it never rejects for
  `isError` (a refusal is an `isError` result too);
- calls are serialised per run: one tool call at a time, in the order the script makes them —
  that is the IPC's flow control.

Wire messages, JSON data only (no functions, no prototypes), validated on arrival in both
directions as data from outside the type system — a malformed one ends the run `failed`:

- parent → child: `start { script }`, `answer { id, result }` (`result` the MCP result above);
- child → parent: `ready`, `call { id, name, args }`, `log { line }` (a string),
  `done { result? }` (the JSON value, absent for `undefined`), `failed { error: { message, stack } }`.

`id` is the run's call counter; the parent accepts a `call` only when none is in flight.

### 3.5 Nothing else

No `require` / `import`, no timers, no host globals; `console.log` sends each line to the parent,
which keeps it in the run's `log` (§4), so a stopped run keeps the lines logged before its stop.

### 3.6 Packages (M7)

- **`@mcp-abap-adt/lib`**: the `IScriptRuns` contract, the three tools, the dispatcher, the
  extracted admission-and-execution function, `ScriptRunOwner`. No QuickJS dependency.
- **`@mcp-abap-adt/script-runs`** (new, like `background-runs-memory`): the runner module,
  QuickJS — **pinned exactly**: `quickjs-emscripten-core` and
  `@jitl/quickjs-wasmfile-release-sync`, both `0.32.0` — and the in-memory store
  `InMemoryScriptRuns`. It depends on `@mcp-abap-adt/lib` for the contract.
- **The launcher packages** depend on `@mcp-abap-adt/script-runs`; an embedder installs it only to
  offer scripts.
- **Publication order**, one release: `@mcp-abap-adt/lib`, then `@mcp-abap-adt/script-runs`, then
  the launcher packages. Before tagging, every range of every package in the release resolves on
  the registry (no `file:` / `link:` / `workspace:`).
- The installed layout is checked under the permission flags on every supported Node version
  (§9): the runner finds its QuickJS WASM inside its read grant.

## 4. The answer (`GetScriptRun` with a handle)

A JSON document the tool forms:

```json
{
  "handle": "…",
  "state": "running | finished | failed | stopped",
  "stopped_by": "stop | session_closed | host_shutdown",
  "started_at": "…",
  "ended_at": "…",
  "result": <what the script returned, as JSON>,
  "error": { "message": "…", "stack": "…" },
  "calls": <number of tool calls made>,
  "log": ["…"],
  "cleanup_failures": ["…"]
}
```

- `result` only when `finished` and the script returned a value (`undefined` — a script that only
  writes — finishes without `result`); a returned value that is not JSON (a function, a cycle, a
  symbol) fails the run with an error saying so.
- `error` only when `failed`: a thrown value or a QuickJS error, its message and stack as QuickJS
  states them; a child that ended without `done` / `failed` (a crash, a kill from outside, the
  WASM heap exhausted) is `failed` with fixed words naming its exit code or signal; a malformed
  message is `failed` with fixed words.
- `stopped_by` only when `stopped`; `ended_at` once ended.
- `cleanup_failures` only when a cleanup step failed (§5.4), fixed words per step.
- While running: `state`, `started_at`, `calls` and `log` so far, read from the run's in-process
  owner.

## 5. The run

### 5.1 Store, ownership, limit (H2, M8)

- **Store:** `IScriptRuns` — `reserve`, `begin`, `release`, `finish`, `get`, `list`, `discard` —
  with `InMemoryScriptRuns` in `@mcp-abap-adt/script-runs` (handles: the host's prefix + 128
  random bits). Launchers create one and pass it to their instances (shared across the SSE /
  HTTP instances of a process, as the background-run store is); an embedder passes its own or
  none (then the tools are not registered).
- **Process-local stores only.** The first release supports stores whose runs live in the process
  that started them; a store shared across replicas is out of scope (live progress, an owner
  that disappeared and reconciliation would need their own contract).
- **Owner = the background-run caller convention**: `{ system, client, user }` as
  `backgroundCaller` computes it — the system's key, the client, and the user its parameters
  name, else the stated responsible, else the login. For an injected connection (embedder): the
  connection's URL (else the system its host states), client `''`, and the embedder's stated
  user. Whoever resolves to the same triple shares the runs: a shared technical user shares
  them, as it shares its SAP authority.
- **The handle is an identifier, never authorization.** Every get, stop and discard resolves the
  caller first and asks the store for the caller's run, as `backgroundRuns/port.ts` does; an
  unknown handle, another caller's and a non-handle get the same refusal and nothing else
  happens.
- **Limit:** `16` per caller, counting **reserved, running and kept** runs.

### 5.2 Start (H4)

1. Resolve the caller; `reserve(caller)` atomically takes a place or refuses `script_run_limit` —
   nothing opened yet. Concurrent starts each hold their reservation while they initialise.
2. Register with `ScriptRunOwner` and `activeTools` (a shutdown already begun refuses here).
3. Build the run's detached context (§5.3); open the run's main connection as its owner.
4. Fork the child (§3.2), wait for `ready`, send `start`.
5. `begin(handle, started_at)` turns the reservation into a running run; answer the handle.

Any failure from step 2 on: kill the child if started, log off every connection the run owns,
`release` the reservation, answer the refusal. The run then never existed.

### 5.3 The detached execution context (H8)

Built at start, owned by the run, referencing nothing of the starting instance afterwards:

- the **dispatcher**: the extracted admission-and-execution function (§6) bound to this context;
- the **admission snapshot**: the eligible tool entries (§6.2), their narrowed / variant schemas,
  the access-check strategy, the read-only tools, the abapGit restrictions, the system type, the
  search strategies, the logger — all fixed at server start, so the snapshot equals them;
- the **request context** of the starting call: system context, responsible, language;
- an **`InstanceState` created with `NO_IDLE_BOUND`** (H5) and the run's own `HeldLocks`
  (`routedByStateHandle: false`);
- the run as **connection owner** in `ownedConnections` (§5.6).

A Streamable HTTP eviction disposes the instance and its owned connections; the run's are not the
instance's, so the run goes on and its later calls dispatch as before. The **session-ending
close** (`closeInstance`: stdio's transport close, an SSE stream, an embedder's transport close
or own close) cuts the runs that instance started — `cutScriptRuns` beside `cutBackgroundRuns` —
each ending `stopped`, `stopped_by: 'session_closed'`.

### 5.4 One finalization state machine (H7)

States: `reserved → starting → running → finishing | stopping → finished | failed | stopped`.

- **Terminal events:** the script's `done` / `failed`; a malformed message; the child's
  unexpected exit; `StopScript`; the session-ending close; the host's shutdown. The **first
  event latches** the run synchronously (the parent is single-threaded): `done` / `failed` /
  malformed / exit lead to `finishing`, the others to `stopping`. Every later event joins or is
  ignored; it never changes the terminal state or result.
- **From the latch no new call is admitted:** a `call` arriving after it is dropped unanswered.
- **Finishing:** the call in flight, if any, settles first (§7); it is counted, its answer not
  handed on.
- **Stopping:** the child is killed at once (`SIGKILL`) and the in-flight call's signal aborts —
  cut where the admission function can cut it; a SAP request already sent completes or fails in
  SAP, and its late answer is ignored.
- **Cleanup**, the same for both, in order: the child confirmed exited (its `exit` event; killed
  first if still alive); `latch(run)` and every connection the run owns logged off
  (`closeOwnedConnections(run)`, awaited to each logoff's answer, as the instance close does);
  the state and held locks disposed.
- **Record:** `finish(handle, answer)` with the terminal state, `stopped_by` and any
  `cleanup_failures` (a child not confirmed exited, a logoff whose transport failed). Only then
  does a stop answer and the owner deregister the run.
- **Store retention failure:** logged in fixed words; the owner keeps the terminal answer in
  memory and answers `GetScriptRun` from it until it is discarded or the process ends.

### 5.5 The child always ends (H3)

| Case | Mechanism |
|---|---|
| Completion | the runner exits after `done` / `failed`; the parent confirms the exit |
| `StopScript` | `SIGKILL` from the parent |
| Session-ending close | `SIGKILL` from the parent (`cutScriptRuns`) |
| Host shutdown | the shutdown sequence asks `ScriptRunOwner` to kill every child it owns (`SIGKILL`), synchronously at its start, beside `logOffAtOnce`; the run's connections are reached by `forceClose` too |
| Forced shutdown | the same kill again, idempotent |
| Parent dies unexpectedly | the child ends itself: while idle (awaiting an answer) the IPC channel's `disconnect` ends it; while computing, QuickJS's interrupt handler checks the parent and exits — no timer |

**The parent check** in the interrupt handler, per platform:

- **Linux, macOS:** `process.ppid` is read live; a dead parent's child is re-parented, so
  `process.ppid` differs from the one recorded at start → exit.
- **Windows:** processes are not re-parented, so `process.ppid` is expected **not** to change; the
  runner instead probes the recorded parent PID with `process.kill(pid, 0)` and exits when no
  such process exists. Both expectations are checked by a test on the Windows CI runner (§9): the
  parent is killed while the child runs `while (true)`, and the child must be gone. Residual risk,
  stated in the docs: a recycled parent PID on Windows keeps a computing orphan alive until it is
  ended by hand.

A dead parent's SAP sessions end at SAP's own session timeout, not ours.

### 5.6 Connections the run owns (H6, M3)

- Every dispatched call runs under `runAsOwner(run, …)`, so every connection a handler opens on
  the run's behalf — the main one, fresh ones, package lock sessions over RFC, long reads' — is
  the run's. After `latch(run)`, `refuseIfClosed` refuses anything new; cleanup logs off all of
  them.
- The run's **main connection behaves as an instance's main connection**: stateless until a
  handler needs a stateful session (a lock), stateful while it holds one, as for an instance;
  locks taken on it are in the run's `HeldLocks`.
- **A lost SAP session** is answered to the script as to a model: the same failure reader, the
  same lost-session answer; a lock held on the lost session is gone, and a call under its handle
  is refused as for a model.

## 6. The dispatcher

### 6.1 One admission-and-execution path (H1)

The body of `BaseMcpServer.runCall` is extracted into one function used by **both** the model's
call and the script's dispatcher, every dependency taken from an explicit call-site context (the
instance builds its own; the run's detached context is the other). It carries every check
`runCall` does today:

- environment-specific registration (only the entries `registerHandlers` registers for the
  environment);
- variant schema validation;
- the access checks (`accessChecks.check(accessCallOf(…))`, the package reader);
- abapGit admission;
- held-lock ownership (`heldLockOf` against the context's `HeldLocks`);
- envelope admission and open-batch admission;
- system-information resolution (`systemBeforeTool`);
- the request signal scope and the abort checks (`runWithRequestSignal`,
  `throwIfRequestAborted`);
- the failure-reader scope (`runWithAdtFailureReader`, `refusalAnswer`);
- the transport request context (`runWithCallTransport`) and the destination / known-system
  context.

The run's context has no envelope and no batch, so those checks run and find nothing open.
**The script dispatcher adds only its exclusions** (§6.2) and the run's context; there is no
second approximation of `runCall`.

### 6.2 Eligibility from tool metadata (M4)

A tool is callable from a script when it is registered in the starting session's set (after its
deny lists) and its entry's metadata does not exclude it. **Excluded:**

- `connectionless` entries (either form);
- entries whose purpose is a `state_handle`-routed session: the long session, the batch /
  envelope tools (`communicationBatch` and the envelope's), the debugger;
- the background-run tools;
- the three script tools.

The exclusions beyond `connectionless` are a new `HandlerEntry` field (`scriptExcluded`, naming
its reason) set on those entries, so the rule is read from metadata, not from names. Compact
actions follow their tool. A future tool is admitted unless its metadata excludes it. On an
admitted tool, a `state_handle` or `background` argument is refused (not stripped); the listed
long tools (`LONG_TOOLS`) run in the call, with the in-the-call schema.

### 6.3 Authorization in time (M5)

The tool set and the deny lists are fixed at server start, so the snapshot taken at run start
equals them. The per-call checks (access checks, abapGit admission, held locks) run at call time,
on every call. Expired or revoked SAP credentials are SAP's answer, handed to the script as it
is.

### 6.4 The answer

The admission function's MCP result goes back to the child as it is (§3.4).

## 7. Return and unawaited calls (M2)

The run ends when the top-level promise settles, **after the in-flight tool call settles** (its
SAP effect is real and counted). A call made after the return, or an unawaited call not yet
started when it settled, is **not started**; its promise never settles, because the guest is
gone. Unawaited calls are otherwise allowed: they queue and run in order.

## 8. Descriptions

`RunScript`: runs a JavaScript program in which the session's tools are callable by name with
arguments as each tool's schema states them (`mcp.call(name, args)`, resolving to the tool's
result), except the session-bound tools (long session, batch, debugger), the background-run tools
and the script tools; answers a handle. `GetScriptRun` reads a run's state and result, or lists
the caller's runs; `StopScript` stops a run or discards an ended one. Functional words only (the
description rules).

## 9. Tests

- **Admission:** both paths call the extracted function (model calls keep passing their suites
  unchanged); the dispatcher refuses a tool not offered, a denied tool, each excluded kind (by
  metadata), bad arguments, a disallowed package / request, a foreign lock handle, a
  `state_handle` / `background` argument — each before any request; serialised calls; the
  handler's context is the run's (connection, held locks, `NO_IDLE_BOUND` state).
- **Runner:** JSON result, throw, non-JSON result, `undefined` result, `console.log`, `mcp.call`
  resolving an `isError` result, non-serialisable arguments, a pending-forever top-level promise
  stays running, an infinite loop stopped by `StopScript` (child gone, run `stopped`), no
  `require` / `process` / timers reachable, the exact launch configuration (`execArgv`, empty
  env, `cwd`, stdio, serialisation), the installed layout under the permission flags on every
  supported Node version, a malformed message in either direction.
- **Lifecycle:** init failure (runner missing, QuickJS init, child exits before `ready`) releases
  the reservation and logs off; concurrent starts at the limit; concurrent start / stop; stop
  racing completion; a second stop; child crash → `failed`; host shutdown and forced shutdown
  kill every child; the parent killed while the child computes and while it waits (Linux, macOS,
  Windows CI); a cleanup failure recorded in `cleanup_failures`; a store retention failure;
  session-ending close cuts a run on stdio / SSE / embedder; HTTP eviction does not, and a call
  dispatched after the eviction still runs; a lock session opened by the script is logged off at
  the run's end.
- **Store:** the limit counts reserved, running and kept; ownership (another caller's handle
  unknown, checked before every get / stop / discard); list; discard; kept after end.
- **Live (onprem, cloud):** a script that searches a package, reads two classes' outlines and
  returns their method counts; a script that writes under a lock it takes and releases.

## 10. Docs

`docs/user-guide/SCRIPT_RUNS.md` (the three tools, `mcp.call`, the answer, the lifetime, the
trust boundary, the limits that are not there and what that costs the host, the Windows orphan
risk), ACCESS_RESTRICTIONS (one admission path), ARCHITECTURE, AVAILABLE_TOOLS, README,
CHANGELOG [26.2.0].

## 11. Left to the builder

File layout inside the packages, how the runner module is located after build, the exact refusal
and failure words, and test layout.

# Spec: a model's script over the tools it is allowed

Goal: [2026-12-02-script-runs-goal.md](2026-12-02-script-runs-goal.md). This spec answers to it.
Release: mcp-abap-adt **26.2.0** (new tools, a minor).

## 1. Approach

A script run is a background run of its own kind: it opens its own SAP connection when it
starts, as a code run does (`startBackgroundRun`, `openFreshConnection`), and lives independently
of the server instance that started it. Its JavaScript runs in a child process (QuickJS); its
tool calls come back to the server over IPC and run through a dispatcher that applies every
check a model's call gets. Chosen over running in the instance's long session, which exists only
on Streamable HTTP today and would first have to be built into stdio, SSE and embedders.

## 2. Tools

Three tools in every set (full, full `-ro`, compact, compact `-ro`), on every transport, onprem
and cloud. Full names: `RunScript`, `StopScript`, `GetScriptRun`; compact names:
`HandlerScriptRun`, `HandlerScriptStop`, `HandlerScriptGet`. In the `-ro` sets they are
read-only tools: the script there reaches only the read tools the set offers.

### 2.1 `RunScript`

Arguments: `script` (string, required) — the program's body, run as an async function; its
`return` value is the result.

Answer at once: `{ handle, state: 'running', started_at }`. Refused before anything starts:
`script_runs_unavailable` (no store, §5), `script_run_limit` (the caller's limit), a fresh
connection not to be had (`fresh_connection_unavailable`, as background runs).

### 2.2 `GetScriptRun`

Arguments: `handle` (optional).

- With `handle`: the run's answer (§4). Another caller's or an unknown handle:
  `script_run_not_available`.
- Without: `{ runs: [{ handle, state, started_at, ended_at? }] }`, the caller's runs.

### 2.3 `StopScript`

Arguments: `handle` (required). A running run: its process is killed (`SIGKILL`) — a running
`while(true)` included — its pending tool call, if any, is cut where the dispatcher can cut it
(the SAP request already sent completes or fails on its own), its connection logged off, and the
run kept as `stopped`. An ended run: its answer is discarded and the handle forgotten. Unknown or
another caller's: `script_run_not_available`.

## 3. The script's environment

- **QuickJS** (`quickjs-emscripten-core` with the release **sync** WASM variant, MIT, registry):
  `mcp.call` is a host function returning a QuickJS promise (`context.newPromise()`), so a script
  writes `await mcp.call(…)`. It runs in a child process started with `child_process.fork` of the
  runner module, `env` emptied. **The isolation is QuickJS's**: the guest has no host API but
  `mcp.call` and `console.log`. Node's permission model is added as defence in depth where the
  running Node has it: the flag chosen by the version (`--permission` from 22.13 / 24,
  `--experimental-permission` before), denying file-system writes, child processes and workers,
  with only the read grant the runner's own files need. Node before 25 cannot deny network to the
  child process; the guest has none either way. `engines` is unchanged. No secret, credential or
  URL is passed to the child.
- **A package of its own: `@mcp-abap-adt/script-runs`** (like `background-runs-memory`): the
  runner module, QuickJS and the in-memory store live there; the launchers depend on it, an
  embedder installs it only to offer scripts. `@mcp-abap-adt/lib` holds the contract, the tools
  and the dispatcher, and no QuickJS dependency.
- **The one host function:** `mcp.call(name, args)` → a promise. It resolves to the tool's answer
  text parsed as JSON when it parses, else the text; it rejects with an `Error` carrying the
  answer (`error.answer`, parsed the same way) when the tool answered `isError`. Calls are
  serialized per run: one tool call at a time, in the order the script makes them.
- **Nothing else:** no `require`/`import`, no timers, no host globals; `console.log` collects
  lines into the run's `log` (§4).

## 4. The answer (`GetScriptRun` with a handle)

A JSON document the tool forms:

```json
{
  "handle": "…",
  "state": "running | finished | failed | stopped",
  "started_at": "…",
  "ended_at": "…",
  "result": <what the script returned, as JSON>,
  "error": { "message": "…", "stack": "…" },
  "calls": <tool calls made>,
  "log": ["…"]
}
```

`result` only when `finished` and the script returned a value (`undefined` — a script that only
writes — finishes without `result`); `error` only when `failed` (a thrown value or a QuickJS
error, its message and stack as QuickJS states them); `ended_at` once ended. A returned value that
is not JSON (a function, a cycle, a symbol) fails the run with an error saying so. `calls` is a
count of the tool calls made. While the run is running, `GetScriptRun` answers `state`,
`started_at` and `calls` so far (read from the run's in-process owner); `log` and the rest come
with the end.

## 5. The store and the run's lifetime

- **Store:** `IScriptRuns`, shaped as `IBackgroundRuns` (`start`, `finish`, `get`, `list`,
  `discard`) plus the stop; an in-memory implementation beside `InMemoryBackgroundRuns` in
  `background-runs-memory` (handles: the host's prefix + 128 random bits; owner = the caller
  `{system, client, user}` as `backgroundCaller` computes it; `16` runs per caller, running plus
  kept). Launchers create one and pass it to their instances (shared across SSE / HTTP instances,
  as the background-run store is); an embedder passes its own or none (then the tools are not
  listed).
- **The stop:** the child process belongs to an in-process owner (`ScriptRunOwner`, beside
  `BackgroundRunOwner`, shared across the SSE / HTTP instances of a process); `StopScript` asks
  it to kill the child, and the store records `stopped`. A stop that reaches a process holding no
  owner for that run (an embedder's store shared across replicas) is refused
  `script_run_running_elsewhere`.
- **Lifetime:** a run ends when its script returns or throws, when it is stopped, when the
  instance that started it closes on stdio / SSE / an embedder's transport close (as background
  runs are cut; such a run ends `stopped` with `stopped_by: 'instance_closed'` and is kept), or
  with the process. A Streamable HTTP instance's eviction does not end it. No
  timer, no step limit, no memory limit of the server's.
- **Kept:** an ended run is kept until `StopScript` discards it or the process ends.

## 6. The dispatcher

Each `mcp.call` runs in the parent:

1. The tool must be one the starting session offers, after its deny lists (the same registry
   `registerHandlers` registered), and not excluded: the three script tools, the session tools,
   the batch / envelope tools, the debugger tools, the background-run tools, and a call's
   `state_handle` / `background` arguments (refused, not stripped).
2. Its arguments are parsed with the tool's (narrowed, variant) schema.
3. The call-time access checks run (`accessChecks.check(accessCallOf(…))`, abapGit admission) as
   for a model's call.
4. The listed long tools (`LONG_TOOLS`) run in the call, on the run's connection, never as
   background reads: the schema the dispatcher parses with is the in-the-call one, without
   `background`.
5. The handler runs with a context built for the run: the run's own connection, its own held
   locks and state (an `InstanceState` per run, disposed when the run ends — so a lock the script
   takes and does not release is released by the run's logoff), the request context of the
   starting call (system context, responsible, language).
6. The answer goes back to the child as is.

No path bypasses 1–3: the dispatcher is the only way a script reaches a tool.

## 7. Descriptions

`RunScript`: runs a JavaScript program in which every other tool of the session is callable by
name, with arguments as that tool's schema states them (`mcp.call(name, args)`), and returns a
handle; `GetScriptRun` reads a run's state and result, or lists the caller's runs; `StopScript`
stops a run or discards an ended one. Functional words only (the description rules).

## 8. Tests

- Unit: the dispatcher refuses a tool not offered, a denied tool, an excluded tool, bad arguments,
  a disallowed package / request — each before any request; serialized calls; the handler's
  context is the run's (connection, held locks).
- Runner: a script returning JSON, throwing, returning a non-JSON value, `console.log`, an
  infinite loop stopped by `StopScript` (the child is gone, the run `stopped`), no `require` /
  `process` / timers reachable, the child started with an empty env and the permission flags.
- Store: limit, ownership (another caller's handle unknown), list, discard, kept after end.
- Lifetime: instance close cuts a run on stdio / SSE; HTTP eviction does not.
- Live (onprem, cloud): a script that searches a package, reads two classes' outlines and returns
  their method counts; a script that writes under a lock it takes and releases.

## 9. Docs

`docs/user-guide/SCRIPT_RUNS.md` (the three tools, `mcp.call`, the answer, the lifetime, the
limits that are not there), ACCESS_RESTRICTIONS (the dispatcher applies every check),
ARCHITECTURE, AVAILABLE_TOOLS, README, CHANGELOG [26.2.0].

## 10. Left to the builder

File layout, the IPC message shapes, how the runner module is located after build, the exact
refusal words, and test layout.

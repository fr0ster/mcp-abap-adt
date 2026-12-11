# Parallel tool calls inside one script run

Owner-approved 2026-12-11.

## Intent

A script decides for itself what runs in sequence and what in parallel. `await mcp.call(a); await mcp.call(b)` stays sequential. `await Promise.all([mcp.call(a), mcp.call(b)])` sends both at once, and each runs on its own SAP session. Today every call of a run is queued and answered one at a time over the run's one connection, so `Promise.all` gives no parallelism.

Owner's decisions (2026-12-11):
- the bound on calls a run executes at once is ours, configurable, default **16**;
- a call past the bound **waits in a queue**, no error;
- **the `RunScript` description states the bound in effect** on that server, so the script's author plans for it.

This is an exception the owner granted to "no limits of our own".

## What changes

### The runner (`script-runs`)

- **The pump** keeps up to `bound` calls in flight instead of one: a map by call id. Calls past the bound stay in the queue, in the order the script made them, and are sent as answers free a place. An answer finds its call by id and may come in any order.
- **The bound** comes in the `start` message from the server, and the wire validates it as a whole number of at least 1.
- **The completion rule is unchanged:** the run settles when nothing is left to run or answer. That now means no call in flight and none queued.

### The server (`src/lib/scriptRuns/run.ts`)

- **Several calls in flight,** keyed by id. Ids must still rise by one per call sent; a call past the bound, or an id out of order, is a malformed message (the run fails, as today).
- **`finishing`** waits for every call in flight.
- **A stop** aborts every call in flight, then follows today's order.

### Connections (`src/lib/scriptRuns/dispatcher.ts`)

- **A pool per run.** A call takes an idle connection or opens a new one from the run's own source (`openFreshConnection` / the exporter's `freshConnection`, as a replacement is opened today). It keeps that connection for itself until it answers, then returns it.
  - The main connection is the pool's first.
  - A connection whose SAP session ended is replaced, as today.
  - No pool size of our own beyond the bound: at most `bound` connections, one per call in flight.
- **A lock belongs to one editor** (owner, 2026-12-11): the call that took it, in its own session. `heldLocks` is kept per pooled connection. A parallel call neither sees nor releases another call's lock, and the end of one session releases only its own locks.
- **Cleanup** logs off every pooled connection, the way it logs off the main one today.
- **Identity:** the connections the pool opens are used as they come, the same as a replacement today. Only the main connection is checked against the starting user (spec §6.2 as it stands).

### Configuration

- **The option:**
  - CLI `--script-parallel-calls=<n>`;
  - environment `MCP_SCRIPT_PARALLEL_CALLS`;
  - YAML `script-runs.parallel-calls`;
  - a whole number of at least 1, default 16. Anything else is refused at startup, in fixed words, as `--resource-max-mb` is.
- **An embedder** passes it as `ScriptRunOwner`'s `parallelCalls`.
- Every binary and transport reads it.

### Descriptions and docs

- **`RunScript` / `HandlerScriptRun`** carry the bound in effect, in one note: "Runs up to N tool calls at once; calls past N wait their turn." The note is built from the owner's bound when the tool set is assembled, the same way `WriteResource` shows the store's scopes.
- **`SCRIPT_RUNS.md`** changes in several places:
  - "a call not awaited is queued and still runs in order" becomes: un-awaited calls run in parallel up to the bound, their order is not kept, and the script orders what it needs with `await`;
  - the option is added;
  - a call's own SAP session is explained: a lock taken in one call is not seen by a parallel call.
- **`CLI_OPTIONS.md` and `YAML_CONFIG.md`** gain the option.

## Approaches considered

1. **(Chosen) A connection per call in flight, from a run pool.** Each parallel call is isolated in its own session, which is safe for tools that lock and write inside one call.
2. **Concurrent requests on one connection.** Rejected: a stateful SAP session is not safe for concurrent requests, an RFC connection is single-threaded, and held locks would mix.
3. **Parallel runs instead of parallel calls.** That already works today, but the owner wants the decision inside the script.

## Testing

- **Unit, fake child:** two un-awaited calls are both in flight before either answers; answers out of order reach the right calls; a call past the bound is sent only when a place frees; the run ends only after every call answered; a stop aborts all in-flight calls.
- **Unit, pool:**
  - two parallel calls get different connections;
  - a returned connection is reused;
  - cleanup logs off every one;
  - a lock taken by one call is held only in that call's session: a parallel call neither sees nor releases it.
- **Runner platform** (real quickjs-wasi): `Promise.all` of three calls with a bound of 2 shows at most two in flight, and every value comes back to its own call.
- **Config:** the option is parsed through CLI, env and YAML; bad values are refused; the description carries the number.
- **Live, on premise:** a script runs `Promise.all` of several reads, and the answers come back.

## Release

This is part of 26.6.0 (MINOR). For a model, the description states the bound. For hand-written code, a script that relied on un-awaited calls running in order must `await`. That goes into the CHANGELOG's migration line.

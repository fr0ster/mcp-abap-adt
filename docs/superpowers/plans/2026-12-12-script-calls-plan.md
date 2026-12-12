# What a script may call — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scripts may run scripts (up to a configured nesting depth) and drive the debugger with the same powers as the model, the debug session owned by the run and cleaned up at its end.

**Architecture:** A script call's context gets script-run ports bound to the parent run (owner, session, snapshot, script view) with a depth; nested starts are refused beyond `scriptNestingDepth`. A parent registers every child — pending or held — and its cleanup stops and joins them before its own debugger cleanup and logoff. The debugger tools become script-eligible; each run has its own `DebuggerInstance` in its per-run state, accepts its own debugger `state_handle`, and its cleanup stops the debugger before the run's connections are logged off.

**Tech Stack:** TypeScript, node:test.

**Spec:** `docs/superpowers/specs/2026-12-12-script-calls-design.md`

## Global Constraints

- Nesting depth: `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth` / lib option `scriptNestingDepth` on `ScriptRunOwnerOptions`; non-negative integer; default `1`; `0` = no script runs a script. A nested start beyond it refuses the **call itself** with `script_nesting_depth` naming the depth in effect (not a batch of failed items), before any script is read.
- From a script: `RunScripts` / `HandlerScriptRuns` and `RunScript` / `HandlerScriptRun` in wait mode. `wait: false` from a script is refused before a saved script is read or anything is reserved. A nested `RunScript` answers the handle-free document (`endedDocument`). `GetScriptRun` / `StopScript` and compact forms stay excluded.
- A sub-run sees its parent's **script view** (never the model's: a tool the model may call but scripts may not stays refused in the child, on tiny too), session and resources; it takes no place of the session's run limit and has no handle; `readScript` of a nested `script_uri` works where the script view allows reading resources; an inline nested script works on a host without a resource store.
- A parent's stop (by the model, the session's end, a cancel) stops its whole tree: children — pending starts included — are registered with the parent before their first await; stopping closes admission; the parent joins every descendant before its own debugger cleanup and logoff.
- Debugger in scripts (owner, 2026-12-12): a script is the user automated — **the same debugger powers as the model**: every debugger tool and parameter the model has (listening for another user, take-over, the IDE ID as the tools resolve it, AMDP), under the usual allow / deny; SAP's answers reach the script as they are. **Ruling (controller):** the debug batch tools (`DebugBatchBegin/End/Answers`, `HandlerDebugBatch`) stay excluded — a script has no batch owner and calls the steps directly; documented, and the spec's batch wording is amended.
- A run's debug session belongs to the run: one `DebuggerInstance` per run in its per-run state; the run's debugger `state_handle` is accepted by follow-up calls of that run only (another run's or a host routing handle stays refused); the model's session on the instance is untouched by a run.
- Cleanup (owner, 2026-12-12): on the run's own end, a cancel or the session's end, the run's debugger is cleaned up fully — the `dispose()` path (AMDP `endWaits`, then stop: stopListener, release the debuggee, delete breakpoints) — **before** the run's sessions end and its connections are logged off, using connections the run still holds (opening one if needed, before the run's connection source latches). **On the host's shutdown nothing extra is done**, as for the model's debugger and for locks: the process logs off everything at once and SAP frees the listener.
- No regex in production code; no `any`; no `as` casts to dodge types; no timers; no time bounds in tests.
- Tests: `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`; before each task's final commit every CI static-check step; the full `npm test` at the end of Tasks 2, 3 and 4.
- Never `git stash`, never `--no-verify`, never commit `.superpowers/`. Trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`.

## Review Focus

1. A script stopped (model / session end / cancel) while its child waits on a debuggee: the child's debugger is cleaned before the parent's connections are logged off.
2. A child start pending (source being read, reservation awaited) when the parent stops: it never starts, or is stopped and joined.
3. Depth counted from the top run across mixed `RunScript` / `RunScripts`; the over-depth refusal is the call's own.
4. Exporter path: parent ports survive the exporter's wrappers; a script's debugger call has a request user without a pre-existing request scope.
5. tiny: the model can start a run; that run is refused a nested start when the script view denies the run tools.

---

### Task 1: The nesting depth setting

**Files:** `src/lib/scriptRuns/parallelCalls.ts` (`DEFAULT_SCRIPT_NESTING_DEPTH = 1`, `isNestingDepth` (0 valid), refusal words), `src/lib/scriptRuns/owner.ts` (`scriptNestingDepth` checked, public readonly), `script-runs/src/host.ts`, `src/lib/config/authParameters.ts` (row like `SCRIPT_RUNS_PARALLEL_ROW`, min-0 parser), `src/lib/config/IServerConfig.ts`, `src/lib/config/index.ts`, the three parameter tables and readers (`server-runtime/src/{stdio,http,sse}/config/*Parameters.ts`), `server-runtime/src/scriptRuns.ts`, the three launchers, `src/embeddable/index.ts` (export the default); tests beside `scriptRunsParallelLaunchers.test.ts` and `publicEntry.test.ts`.

- [ ] Failing tests (default 1; 0 and 3 accepted; -1, 1.5 refused; CLI/env/YAML reach the owner; null YAML = not given) → implement → pass → static checks → commit `feat(script-runs): the nesting depth setting`.

### Task 2: Scripts run scripts

**Files:** `src/lib/scriptRuns/{start,run,owner,port,answers,callRuns,eligibility,exclusions,dispatcher,exporterContext}.ts`, `src/lib/handlers/HandlerExporter.ts` (`withScriptRunPort` must keep the parent ports, the captured strategy and session), `src/embeddable/admission/admitAndExecute.ts`, `src/embeddable/BaseMcpServer.ts` (the script map built from the script view only — not copied from the model's view, ~:2724), `src/lib/access/deniedActions.ts` (~:167, the script-only refusal of exact run-tool entries as the spec requires), `src/lib/handlers/groups/ScriptRunHandlersGroup.ts`, `src/lib/compact/scriptRuns/group.ts`, `src/lib/auth/serverRefusal.ts` (`script_nesting_depth`).

- [ ] Failing tests: depth 0 / 1 / 2 across mixed `RunScript` / `RunScripts` (Review Focus 3), the over-depth refusal is the call's own and names the depth; `wait: false` from a script refused before reading or reserving; a nested `RunScript` answers without a handle; an inline nested script on a host without resources; a nested `script_uri` read where allowed; a child sees the parent's script view (a model-only tool refused); tiny end to end (Review Focus 5); a pending child start when the parent stops (Review Focus 2); a three-level mixed tree stopped by session end and by cancel, every descendant joined before the parent's logoff; the exporter path keeps the parent ports (Review Focus 4, ports half).
- [ ] Implement: eligibility of the start tools for scripts (they are connectionless; admit them explicitly, not via the resource marker) and their port wiring on both dispatch paths; the parent link, depth and script-caller flag on the ports; children registered before the first await, admission closed on stop, joined in the parent's cleanup's first step; the script map from the script view.
- [ ] Pass → static checks → full `npm test` → commit `feat(script-runs): a script runs scripts up to the nesting depth`.

### Task 3: The debugger in a script

**Files:** `src/lib/handlers/groups/DebugHandlersGroup.ts` (`debuggerEntries` script-eligible), `src/lib/compact/debug/group.ts` (:48 eligible; :109 `HandlerDebugBatch` stays excluded), `DebugBatchHandlersGroup.ts` (stays excluded), `src/lib/scriptRuns/exclusions.ts` (the `state_handle` gate accepts the run's own debugger handle only), `src/lib/compact/debug/shared.ts` and `src/lib/debugger/access.ts` (the run's handle checked against the run's state), `src/lib/scriptRuns/dispatcher.ts` (`handlerParts.debugger` → the run's `DebuggerInstance`, created lazily in the run's scope with `createDebuggerInstance(resolveDebuggerIds(), …)`, attached to the run's `runState().state`), `src/lib/scriptRuns/exporterContext.ts` (the same; debugger calls run under the captured caller's request user so `requestUserOf()` answers), `src/lib/scriptRuns/run.ts` (a cleanup step after joining children and before `endSessions` / `closeOwnedConnections`: the run's debugger through its `dispose()` path, on connections the run holds, opening a control connection before the run's source latches when compact `listen` left none; failures recorded as cleanup failures; the state part not disposed again after logoff), `src/lib/debugger/DebugSession.ts` only where needed (compact `end` keeps what automatic cleanup must delete; a refused compact listen owes no stopListener), the eligibility / toolAccess / exclusion tests (core and compact batch exclusions still asserted).

- [ ] Failing tests (debugger port fakes): the debugger tools in the script view, batch ones not; a script's start returns a handle its follow-up wait/step/read/stop accepts; another run's handle refused; the run's `DebuggerInstance` is not the instance's (the model's session survives a run's cleanup); cleanup on finished / failed / stopped / session end / cancel reaches live connections before logoff (Review Focus 1), including compact listen without prior arming and AMDP with an end event pending; a refused listen leaves the incumbent's listener and breakpoints alone; the exporter path's request user (Review Focus 4); shutdown does nothing extra.
- [ ] Implement → pass → static checks → full `npm test` → commit `feat(script-runs): the debugger in a script, owned by the run`.

### Task 4: Docs and CHANGELOG

**Files:** `docs/user-guide/SCRIPT_RUNS.md` (sub-runs, depth, `wait: false` refused, the tree's stop; debugging from a script — the same powers as the model, the run-owned session, its cleanup and the shutdown rule, the batch tools excluded; an example: key 1 listens with breakpoints, key 2 runs the program, steps and reads into a trace resource), `docs/user-guide/ACCESS_RESTRICTIONS.md`, `docs/configuration/YAML_CONFIG.md`, `docs/user-guide/CLI_OPTIONS.md`, `src/embeddable/docs/ARCHITECTURE.md`, `README.md` (~:308), the shared tool description (`src/lib/description/notes.ts` ~:85), tiny's help (`src/lib/toolSet.ts` ~:598), the generated tool lists (`npm run docs:tools`), the spec's batch wording, `CHANGELOG.md` (Added: nesting depth; Changed: what a script may call).

- [ ] Write; check names against the code; docs tests; static checks; full `npm test` → commit `docs: what a script may call`.

### Task 5: Live check (controller)

- [ ] SAP ping; test user; one on-premise run at a time; no other debugger use of the same user meanwhile.
- [ ] (a) The test prepares the probe class (`livePrepare`, as `debugger.live.test.ts`). The script: key 1 `DebugStartListener` with breakpoints (no `run`); key 2 runs the probe through the set's run tool (an actual second-key call); key 1 `DebugWait` until stopped, `DebugStep` once, `DebugGetStack` and `DebugGetVariables` into a trace written with `WriteResource`; returns its URI. Afterwards no listener and no breakpoint of the test user remain. (b) A script runs two sub-scripts with `RunScripts` and returns their results; a third level is refused at depth 1.

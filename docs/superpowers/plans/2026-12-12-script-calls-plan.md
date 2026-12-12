# What a script may call — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scripts may run scripts (up to a configured nesting depth) and drive the debugger, with a debug session owned by the run and cleaned up at its end.

**Architecture:** A script call's context gets script-run ports bound to the parent run's owner, session and snapshot, with a depth; the owner refuses a start beyond `scriptNestingDepth`. A parent's cleanup stops and awaits its children before its own sessions end. The debugger tools leave the script exclusion; each run creates its own `DebuggerInstance` in its per-run state, and the run's cleanup stops it before the run's connections are logged off.

**Tech Stack:** TypeScript, node:test.

**Spec:** `docs/superpowers/specs/2026-12-12-script-calls-design.md`

## Global Constraints

- Nesting depth: `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth` / lib option `scriptNestingDepth` on `ScriptRunOwnerOptions`; non-negative integer; default `1`; `0` = no script runs a script; beyond it the refusal `script_nesting_depth` naming the depth in effect.
- From a script: `RunScripts` / `HandlerScriptRuns` and `RunScript` / `HandlerScriptRun` in wait mode; `wait: false` refused for a script caller (before anything is reserved); `GetScriptRun` / `StopScript` and compact forms stay excluded.
- A sub-run sees its parent's script view, session and resources; it takes no place of the session's run limit and has no handle.
- Cancel / session end / shutdown stop the whole tree; a parent's cleanup stops its children and awaits their end before its own sessions end.
- Debugger tools callable from scripts under allow / deny (core `DebugHandlersGroup` debugger entries and AMDP; compact `HandlerDebugBreakpoints/Session/Step/Maintain`). **Ruling (controller):** the debug batch tools (`DebugBatchBegin/End/Answers`, `HandlerDebugBatch`) stay excluded — a script has no batch owner, and a script calls the steps directly; record it in the docs.
- A run's debug session belongs to the run: one `DebuggerInstance` per run in its per-run state; the model's debug session on the instance is untouched by a run.
- Run cleanup order: stop the run's debugger (stopListener, release the debuggee, delete breakpoints — `DebuggerInstance.stop()`) **before** the run's sessions end and its owned connections are logged off.
- No regex in production code; no `any`; no `as` casts to dodge types; no timers; no time bounds in tests.
- Tests: `bash -c 'npm run test:build && node tools/run-tests.mjs --concurrency 1 <repo-relative .test.ts paths>'`; before each task's final commit, every CI static-check step; the full `npm test` once at the end of Task 3 and of Task 4.
- Never `git stash`, never `--no-verify`, never commit `.superpowers/`. Trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, `Claude-Session: https://claude.ai/code/session_01FAcaVUMbx1tbsPf7eicYCG`.

## Review Focus

1. A script stopped (by the model, the session's end or shutdown) while its sub-run waits on a debuggee: the child's debugger is stopped and its listener gone before the parent's connections are logged off.
2. `RunScript` in wait mode from a script: the parent's stop reaches the child (today it has no scope link).
3. Depth counted from the top run: a sub-run of depth 1 at default depth 1 cannot start another (refused `script_nesting_depth`), even through `RunScripts`.
4. The exporter path: a script's debugger call has a request user (today nothing sets a request context there → `system_user_unknown`).
5. The model's own debug session on the instance survives a run's debugger cleanup (different `DebuggerInstance`).

---

### Task 1: The nesting depth setting

**Files:** `src/lib/scriptRuns/parallelCalls.ts` (`DEFAULT_SCRIPT_NESTING_DEPTH = 1`, `isNestingDepth`, refusal words; 0 valid), `src/lib/scriptRuns/owner.ts` (`ScriptRunOwnerOptions.scriptNestingDepth`, checked, public readonly), `script-runs/src/host.ts`, `src/lib/config/authParameters.ts` (row like `SCRIPT_RUNS_PARALLEL_ROW` with a min-0 parser), `src/lib/config/index.ts`, the three parameter tables and readers (`server-runtime/src/{stdio,http,sse}/config/*Parameters.ts`), `server-runtime/src/scriptRuns.ts` (`LauncherResourceSettings`, `launcherScriptRuns`), the three launchers, `src/embeddable/index.ts` (export the default), tests beside `scriptRunsParallelLaunchers.test.ts` and `publicEntry.test.ts`.

- [ ] Failing tests (default 1; 0 and 3 accepted; -1, 1.5 refused; CLI/env/YAML reach the owner; null YAML = not given) → implement → pass → static checks → commit `feat(script-runs): the nesting depth setting`.

### Task 2: Scripts run scripts

**Files:** `src/lib/scriptRuns/start.ts`, `run.ts`, `owner.ts`, `port.ts`, `answers.ts`, `callRuns.ts` (a `depth` on the start input and on `ScriptRun`; a parent link), `src/lib/scriptRuns/dispatcher.ts` and `src/embeddable/admission/admitAndExecute.ts` (a script call's context gets `scriptRuns` / `scriptRunBatch` ports built with `scriptRunPorts({ owner, instance: parentRun.instance, runs: callScriptRuns(parentRun.runs), source: the parent's snapshot })`, flagged as a script caller with the parent's depth), `src/lib/scriptRuns/exporterContext.ts` (the same on the exporter path), `src/lib/handlers/groups/ScriptRunHandlersGroup.ts` and `src/lib/compact/scriptRuns/group.ts` (RunScript/RunScripts and compact forms no longer `scriptExcluded: 'script'`; GetScriptRun/StopScript and compact forms keep it), `src/lib/auth/serverRefusal.ts` (`script_nesting_depth` words), the eligibility and toolAccess test tables.

- [ ] Failing tests: depth 0 refuses any nested start; depth 1 allows one level and refuses the next, through `RunScript` and `RunScripts` (Review Focus 3); `wait: false` from a script refused with nothing reserved; a sub-run sees the parent's script view (a tool denied for scripts is refused in the child too); a child takes no place of the session's limit and is invisible to `GetScriptRun`; `RunScript` wait-mode child stopped when the parent stops (Review Focus 2); the parent's cleanup stops its children and awaits their end before its own `endSessions` (record order); session end and `killAll` stop the whole tree.
- [ ] Implement: the parent link and depth; the parent's cleanup awaits children (`ScriptRun.cleanup` first step); `RunScript` wait mode in a script registers the child with the parent's stop (a scope or an abort link); refusals before reserving.
- [ ] Pass → static checks → full `npm test` → commit `feat(script-runs): a script runs scripts up to the nesting depth`.

### Task 3: The debugger in a script

**Files:** `src/lib/handlers/groups/DebugHandlersGroup.ts` (`debuggerEntries` no longer excluded), `src/lib/compact/debug/group.ts` (:48 group no longer excluded; :109 `HandlerDebugBatch` stays excluded), `DebugBatchHandlersGroup.ts` unchanged (stays `'debugger'` or becomes `'batch'` — keep excluded), `src/lib/scriptRuns/dispatcher.ts` (`handlerParts.debugger` returns the run's `DebuggerInstance`, created lazily inside the run's scope with `createDebuggerInstance(resolveDebuggerIds(), …)` and attached to the run's `runState().state`), `src/lib/scriptRuns/exporterContext.ts` (`contextOn` the same; the run's calls run with the caller's request user so `requestUserOf()` answers — Review Focus 4), `src/lib/scriptRuns/run.ts` (a cleanup step that runs `DebuggerInstance.stop()` before `context.endSessions` and `closeOwnedConnections(run)`; its failures recorded as cleanup failures), the eligibility / toolAccess / exclusion tests.

- [ ] Failing tests (with the existing debugger port fakes): the debugger tools are in the script view (core and compact, not the batch ones); a script's `DebugStartListener` uses the run's `DebuggerInstance`, not the instance's (Review Focus 5); on each end (finished, failed, stopped, session end, shutdown) the run's debugger is stopped before its connections are logged off — stopListener and breakpoint deletion reach live sessions (Review Focus 1); a script on the exporter path reaches the debugger with a request user.
- [ ] Implement → pass → static checks → full `npm test` → commit `feat(script-runs): the debugger in a script, owned by the run`.

### Task 4: Docs and CHANGELOG

**Files:** `docs/user-guide/SCRIPT_RUNS.md` (sub-runs, depth, `wait: false` refused, the tree's stop; debugging from a script with the example flow, the run-owned session and its cleanup, the batch tools excluded), `docs/user-guide/ACCESS_RESTRICTIONS.md` (the script view now holds the run tools and the debugger), `docs/configuration/YAML_CONFIG.md`, `docs/user-guide/CLI_OPTIONS.md`, `src/embeddable/docs/ARCHITECTURE.md` (the lib option), `CHANGELOG.md` (Unreleased → Added: nesting depth; Changed: what a script may call).

- [ ] Write, check every name against the code, docs tests, static checks, full `npm test` → commit `docs: what a script may call`.

### Task 5: Live check (controller)

- [ ] SAP ping; test user; one on-premise run at a time; serialize with any other debugger use of the same user.
- [ ] Live cases (beside `scriptRuns.live.test.ts` / `debugger.live.test.ts`): (a) a script creates nothing itself — the probe class is prepared by the test (`livePrepare`, as `debugger.live.test.ts` does); the script, on key 0, `DebugStartListener` with a breakpoint and `run: { kind: 'class', name }`, `DebugWait` until stopped, `DebugGetStack` and `DebugGetVariables` into a trace written with `WriteResource`, returns its URI; afterwards no listener and no breakpoint of the test user remain. (b) a script runs two sub-scripts with `RunScripts` and returns their results; a third level is refused at depth 1.

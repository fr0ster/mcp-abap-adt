# What a script may call: scripts and the debugger — design (26.6.0)

## Why

A script has its own pool of keyed connections and its own cleanup, so it can do work that today only the model
can drive: run sub-scripts in parallel and collect their results, and debug a program — open a listener, run the
program on another key, step through it, take a trace, analyse it, close. On tiny the model can reach neither,
so both must be possible from a script. The guides task that follows describes what a script may call.

## 1. A script runs scripts

- **Allowed from a script:** `RunScript` / `HandlerScriptRun` in wait mode. `RunScript` with `wait: false` is refused
  inside a script: a sub-run never outlives its parent. `RunScripts` / `HandlerScriptRuns` (the model's multi-run)
  and `GetScriptRun` / `StopScript` with their compact forms stay out of scripts (owner, 2026-12-12): a script runs
  sub-scripts in parallel itself, with `mcp.call('RunScript', …)` on several session keys.
- **A sub-run is a full run:** its own pool of keyed connections, its own `parallelCalls`, its own cleanup and
  logoff; it sees what its parent sees — the same access decision (the script view), the same session and
  resources. A sub-run started by `RunScript` in a script is outside the session's runs (no handle, no place of the
  session's limit).
- **Nesting depth, configurable:** `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML
  `script-runs.nesting-depth` / lib option `scriptNestingDepth` on the owner of script runs. A non-negative
  integer; **default 1** — a script may run scripts, those may not; **0** — no script runs a script. A call
  beyond the depth is refused with its own refusal (`script_nesting_depth`, naming the depth in effect).
- **Cancelling, the session's end, the host's shutdown** stop the whole tree: a parent stopped stops its
  sub-runs, deepest first, and waits for their cleanup.
- Access: the run tools stay governed as today for the model; for scripts they follow the script view (deny /
  allow / script-only as for any tool), and a set's model ceiling (tiny) does not limit scripts.

## 2. The debugger in a script

- **The debugger's tools become callable from scripts** (core: the debug session, step, breakpoints, variables,
  stack, watchpoint, memory and AMDP tools; compact: their Handler forms), under the usual allow / deny. A script
  is the user automated, so it has the same debugger powers as the model (listening for another user, take-over,
  the IDE ID as the tools resolve it); SAP's answers reach it as they are (owner, 2026-12-12). The debug batch
  tools stay out of scripts: a script has no batch owner and calls the steps directly.
- **A script's debug session belongs to its run**, not to the server instance. The model's debugging on the
  instance is unchanged. A run holds at most what one debugger user holds (one listener per SAP user — SAP's
  rule); a listener already held (an IDE, another run, the model) answers the script with SAP's own answer.
- **Cleanup at the run's end** (finished, failed, stopped, a cancel, the session's end): stop the listener, detach
  from or terminate the debuggee as the debugger's own end does, delete the breakpoints the run set — the same
  steps the debugger's own stop takes for the model's session. **On the host's shutdown nothing extra is done**
  (owner, 2026-12-12): as for the model's debugger and for locks, the process logs off everything at once and SAP
  frees the listener; the run tree is still stopped and joined.
- A typical script: key 1 opens the listener and sets breakpoints; key 2 runs the program; key 1 waits for the
  debuggee, steps, reads variables and the stack into a trace; the script writes the trace to a resource and
  returns its URI; cleanup closes the rest.

## Non-goals

- The debugger for scripts on the `HandlerExporter` path: the exporter serves no debugger to the model today, so its scripts get none (controller ruling, 2026-12-12; a later task if embedders need it).

- Debugging in a sub-run's parent on the child's behalf (each run owns its own debug session).
- New debugger features; only who may call the existing ones.
- Background runs and envelopes in scripts (unchanged: excluded).

## Tests

- Unit: depth 0 / 1 / 2 (allowed and refused with `script_nesting_depth`); `RunScript wait:false` refused in a
  script; a sub-run's access equals its parent's script view; cancel / session end / shutdown stop the whole
  tree, deepest first; the debugger tools listed in the script view; a run's debug session cleaned up on each end
  (finished, failed, stopped, cancel, session end) — listener stopped, breakpoints deleted; on shutdown no debugger
  call beyond the logoffs; the model's debug
  session on the instance unaffected by a run's cleanup.
- Live (on premise, test user): a script sets a breakpoint, runs a program on another key, catches the debuggee,
  reads a variable and the stack into a trace resource, ends; afterwards no listener and no breakpoint of the
  test user remain. A script runs two sub-scripts with `RunScript` on two session keys in parallel and collects their results.

## Docs

`SCRIPT_RUNS.md` (sub-runs, depth, debugging from a script with an example), `ACCESS_RESTRICTIONS.md` (the script
view now includes the debugger and the run tools), config references, CHANGELOG (Changed: what a script may call).

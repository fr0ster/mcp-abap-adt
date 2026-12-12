# RunScripts and a configurable readOnlyHint — design (26.6.0)

## Why

Bench runs showed the model running scripts one by one. Codex runs MCP calls in parallel only for tools with
`readOnlyHint` (or with `supports_parallel_tool_calls` in the user's `config.toml`). Putting `readOnlyHint` on a
writing tool would drop the approval prompt in Codex and VS Code, and Claude Code retries hinted calls after a
disconnect. So:

- parallel script runs come from **one tool call that names several scripts**: the server runs them in parallel;
- `readOnlyHint` goes only where it is true by default, and the operator may widen or switch it off.

## Goals

- `RunScripts` (core) and `HandlerScriptRuns` (compact): one synchronous call runs several scripts in parallel and
  answers when all have ended.
- `readOnlyHint` configurable: a pattern list over tool names, with an honest default.
- Docs: how each client runs calls in parallel (Codex `supports_parallel_tool_calls` for the write sets).

## Non-goals

- Annotations on the other tools (after 26.6.0; the connection handling may change for them).
- A wait or poll tool; a background mode for `RunScripts`.
- Scripts starting scripts (the fallback, not needed now).
- Script signatures (research, not in 26.6.0).

## RunScripts / HandlerScriptRuns

**Input**

```json
{ "runs": [ { "script_uri": "…", "args": { … } }, { "script": "…" } ] }
```

- Each item takes the same fields as `RunScript` (`script` or `script_uri`, exactly one; `args`), no `wait`.
- `runs` has at least one item. There is no limit of the tool's own; the session's run limit decides how many
  run at once (below).

**What happens**

1. **Every script is resolved first** (`script_uri` read). If one cannot be read, the call is refused whole
   (`resource_not_available`, naming the item's index), nothing started.
2. **Runs take places in input order, as `mcp.call` takes its parallel slots.** While the session has a free
   place, the next run takes it and starts. When none is free, the remaining runs wait in a queue (first in, first
   out) until a run of the session ends and frees one. Nothing is refused for the limit, and no timer bounds the
   wait.
3. **Each started run is a full run**, as `RunScript` starts one: its own handle, its own keyed connections
   (`mcp.call(…, { session: n })`), its own `parallelCalls` bound, its own cleanup and logoff.
4. **The call answers once every run has ended**, never by a timer.

**Answer**

```json
{ "runs": [ <GetScriptRun document of run 1>, <… of run 2>, … ] }
```

In input order, each the same document `RunScript` answers with `wait` (state, result or error, calls, log). One
run failing does not stop the others. The records stay readable by handle (`GetScriptRun`) as today.

**Cancelling the call** (the request's abort) stops every run of it that has started and not ended (each ends
`stopped`, as a `StopScript` would end it) and takes its queued runs out of the queue; they answer `not_started`.
The host's shutdown ends the queue the same way.

**Where it is listed:** beside `RunScript` / `HandlerScriptRun`, in every set that serves script runs, under the
same conditions (a host gave an owner of script runs), tiny and tiny-ro included. A script cannot call it
(excluded from scripts, as `RunScript` is). The session's run limit is the host store's and known only from its
refusal, so the description states that runs past it wait for a place, not a number. Access lists treat it as any tool (deny, allow, script-only).

**`RunScript` stays** as it is (single run, `wait`).

### The queue

- **Where it lives:** in the process's owner of script runs, per session key. The owner holds every run of the
  session (a session is exclusive to one server instance), so it knows when a place frees: a run's `finish`.
- **Who waits:** only `RunScripts`' queued runs. `RunScript` keeps its answer at the limit (`script_run_limit`).
- **The store contract does not change:** a queued run asks `reserve` again when a run of its session ends.
- **No deadlock through nesting:** a script cannot call `RunScript` or `RunScripts`, so a run never waits for a place
  its own call holds.
- **A wait that never ends** is possible when the session's places are held by runs that do not end (a
  `RunScript` with `wait: false` running forever): the call then waits until cancelled, `StopScript` ends a run,
  or the session ends. That is the rule (no timers), stated in the description and the docs.

## readOnlyHint

- **Setting.** A pattern list over tool names, with the deny/allow syntax:
  - CLI `--read-only-hint-actions`, env `MCP_READ_ONLY_HINT_ACTIONS`, YAML `annotations.read-only-hint`;
  - an embedder passes the same list as a lib option (`toolAnnotations: { readOnlyHint: [...] }` on the exporter
    and the embeddable server).
- **Default (nothing set):** the run tools of the `-ro` sets — `RunScript`, `RunScripts`, `HandlerScriptRun`,
  `HandlerScriptRuns` in core-ro, compact-ro, tiny-ro (their scripts reach only read tools, so the hint is true).
- **An empty list** switches the hint off everywhere.
- **A tool matched** is registered with `annotations: { readOnlyHint: true }`; nothing else in the annotations
  changes. Patterns name tools only, not values (`HandlerGet.CLASS` is refused at startup as a pattern here).
- **The `[read-only]` tag** in descriptions stays as it is, decided by the set.
- **Docs warn:** adding a writing tool to the list drops the approval prompt in some clients and lets Claude Code
  retry the call after a disconnect.

## Docs

- `docs/user-guide/SCRIPT_RUNS.md`: RunScripts, its answer, the queue at the limit, cancelling; when to use it instead of
  several `RunScript` calls.
- A client table: Codex (`readOnlyHint`, or `supports_parallel_tool_calls` in `config.toml`), Claude Code
  (`readOnlyHint` only), Cline (`maxParallelToolCalls`), Gemini CLI (always parallel).
- Config examples for `read-only-hint` (YAML, CLI, env, embedder).
- CHANGELOG: Added (the tools, the setting, the lib option).

## Tests

- Unit: runs start in parallel (a fake store and tools prove overlap); order of the answer; one failure keeps
  the rest; past the limit the rest queue and start as places free (FIFO), with no refusal; an unreadable
  `script_uri` refuses whole; cancel stops the started and dequeues the rest (`not_started`); shutdown ends the
  queue; excluded from scripts; listed where `RunScript` is.
- readOnlyHint: the default per set; an empty list; a custom list; a value pattern refused; the annotation present
  in `tools/list`.
- Live (on premise, test user): one `RunScripts` call with three library-style read scripts on separate keys,
  answering three ended runs.

## Left to the plan

File placement, the shared start path with `answerScriptStarted`, names of internal helpers.

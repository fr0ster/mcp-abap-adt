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
- `runs` has at least one item; no cap on how many (the transport's frame bounds the request).

### Two levels of parallel scripts

| | Who runs the scripts in parallel | Its bound |
|---|---|---|
| Several `RunScript` calls | the client, call by call | the session's run limit (the host's store, `script_run_limit`) |
| The scripts of one `RunScripts` call | the server, inside the call | the call's own bound (below) |

`RunScripts` is not part of the session's runs: its scripts take no place of the session's limit, are not recorded
in the session's store, have no handle, and `GetScriptRun` / `StopScript` do not see them. Each bound is also apart
from `parallelCalls`, the tool calls in flight inside one script.

**What happens**

1. **Every script is resolved first** (`script_uri` read). If one cannot be read, the call is refused whole and
   nothing starts: the refusal names the item's index and keeps `RunScript`'s reason for that uri (not available,
   wrong kind, store unavailable).
2. **The call runs up to its bound at once.** The first items start; the rest wait in the call's own queue, in
   input order of admission to a place, and each starts when one of the call's scripts ends. The call waits only
   for its own scripts, never for anything outside it, and with no time limit: a script that never ends holds its
   place until the call is cancelled, the session ends or the host shuts down.
3. **Each script is a full run**, as `RunScript` runs one: its own pool of keyed connections
   (`mcp.call(…, { session: n })`), its own `parallelCalls` bound, its own cleanup and logoff at its end.
4. **The call answers once every script has ended.**

**The bound.** `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML `script-runs.parallel`, and a lib option
for embedders beside `parallelCalls` on the owner of script runs; a positive integer, default **16**. The tool's
description states the bound in effect.

**Answer**

```json
{ "runs": [ <run document of item 1>, <… of item 2>, … ] }
```

In input order, each the document `RunScript` answers with `wait` (state, result or error, calls, log), without a
handle. One script failing does not stop the others. An item that fails before its script starts (its connection
source refused) answers `failed` with that refusal; the call still waits for every script that started.

**Cancelling the call** (the client's cancellation of the request) stops every script of it, running or queued.
The protocol sends no answer to a cancelled request, so nothing of the call is readable afterwards. The session's
end and the host's shutdown stop the call's scripts the same way, queued ones included.

On Streamable HTTP a cancellation does not reach the call today: the pool serves one request of a session at a time,
so the cancellation, and even `SessionClose`, wait behind it, and the session's idle bound pauses during the call.
There only the host's shutdown stops a call whose script never ends (as for `RunScript` with `wait` today), and the
docs say so. Routing cancellations over HTTP for every long call is its own task (owner).

**Where it is listed:** beside `RunScript` / `HandlerScriptRun`, in every set that serves script runs, under the
same conditions (a host gave an owner of script runs), tiny and tiny-ro included. A script cannot call it
(excluded from scripts, as `RunScript` is).

**Access control (owner):** `RunScripts` takes `RunScript`'s verdict, and `HandlerScriptRuns` takes
`HandlerScriptRun`'s, unless its own name is listed exactly:
- not named exactly: the base tool's verdict applies, whatever produced it (deny, allow, script-only, a pattern,
  tiny's model ceiling), so a configuration that closes `RunScript` closes `RunScripts` and no upgrade note is needed;
- an exact `deny: RunScripts` closes it alone; an exact `allow: RunScripts` opens it even while `RunScript` is
  closed (the existing rule: an exact allow beats a deny pattern);
- patterns (`Run*`, `*`) reach both alike.

**A long session is required** on Streamable HTTP, as for `RunScript` (`SessionOpen`): the resources its scripts
write live in the session.

**`RunScript` stays** as it is (single run, `wait`, the session's limit).

## readOnlyHint

- **Setting.** A pattern list over tool names, with the deny/allow syntax:
  - CLI `--read-only-hint-actions`, env `MCP_READ_ONLY_HINT_ACTIONS`, YAML `annotations.read-only-hint`;
  - an embedder passes the same list as a lib option (`toolAnnotations: { readOnlyHint: [...] }` on the exporter
    and the embeddable server).
- **Default (nothing set):** the run tools of the `-ro` sets — `RunScript`, `RunScripts`, `HandlerScriptRun`,
  `HandlerScriptRuns` in core-ro, compact-ro, tiny-ro (their scripts reach only read tools, so the hint is true).
- **What "read-only" means here (owner):** the ABAP system only. A script of a `-ro` set may still write and discard
  resources (`WriteResource`, `DiscardResource`), the model's working space; that does not make the hint untrue.
- **An empty list** switches the hint off everywhere: YAML `annotations.read-only-hint: []`, and on the CLI and in
  the environment the value `none` (a blank value counts as not given).
- **A tool matched** is registered with `annotations: { readOnlyHint: true }`; nothing else in the annotations
  changes. Patterns name tools only, not values (`HandlerGet.CLASS` is refused at startup as a pattern here).
- **The `[read-only]` tag** in descriptions stays as it is, decided by the set.
- **Docs warn:** adding a writing tool to the list drops the approval prompt in some clients and lets Claude Code
  retry the call after a disconnect.

## Docs

- `docs/user-guide/SCRIPT_RUNS.md`: RunScripts, its answer, the two levels of parallel scripts and their bounds, cancelling; when to use it instead of
  several `RunScript` calls.
- A client table: Codex (`readOnlyHint`, or `supports_parallel_tool_calls` in `config.toml`), Claude Code
  (`readOnlyHint` only), Cline (`maxParallelToolCalls`), Gemini CLI (always parallel).
- Config examples for `read-only-hint` (YAML, CLI, env, embedder).
- CHANGELOG: Added (the tools, the setting, the lib option).

## Tests

- Unit: runs start in parallel (a fake store and tools prove overlap); order of the answer; one failure keeps
  the rest; past the call's bound the rest wait and start as the call's scripts end, in input order; the
  session's run limit is untouched (a full session still runs a `RunScripts`; `GetScriptRun` lists none of its
  scripts); an unreadable `script_uri` refuses whole with its index; cancel, session end and shutdown stop every
  script of the call; excluded from scripts; listed where `RunScript` is; the bound from CLI, env, YAML and the lib
  option.
- readOnlyHint: the default per set; an empty list; a custom list; a value pattern refused; the annotation present
  in `tools/list`.
- Live (on premise, test user): one `RunScripts` call with three library-style read scripts on separate keys,
  answering three ended runs.

## Left to the plan

File placement, the shared start path with `answerScriptStarted`, names of internal helpers.

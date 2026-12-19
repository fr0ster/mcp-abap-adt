# Handler Sets Management

## Overview

**The binary fixes the tool set** (19.0.0). There is no `--exposition` and no compact `ro` / `rw`:
you choose the tools by the package you install. Four kinds of binary, each on stdio and Streamable
HTTP, each `-ro` binary a package of its own:

| Kind | stdio | Streamable HTTP | Tools |
|---|---|---|---|
| core | `mcp-abap-adt` (`@mcp-abap-adt/core`) | `mcp-abap-adt-http` (`@mcp-abap-adt/http`) | readonly (with system and search), high, debug, background runs, the read envelopes, the debugger batch, script runs; on stdio the leftover-session list and logoff |
| core-ro | `mcp-abap-adt-ro` (`@mcp-abap-adt/core-ro`) | `mcp-abap-adt-http-ro` (`@mcp-abap-adt/http-ro`) | readonly (with system and search), the background runs of the long reads, the read envelopes, script runs over those tools; on stdio the leftover-session list. Nothing that changes the system: no run, trace schedule or logoff |
| compact | `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) | `mcp-abap-adt-compact-http` (`@mcp-abap-adt/compact-http`) | the compact readonly and modify tools, the compact debugger and its batch (`HandlerDebugBatch`), background runs, `HandlerBatch`, script runs; on stdio the leftover-session list and logoff |
| compact-ro | `mcp-abap-adt-compact-ro` (`@mcp-abap-adt/compact-ro`) | `mcp-abap-adt-compact-http-ro` (`@mcp-abap-adt/compact-http-ro`) | the compact tools that change nothing, the background runs of the long reads, `HandlerBatch`, script runs over those tools; on stdio the leftover-session list |

**The tiny binaries** (26.6.0) are two more kinds, on stdio and Streamable HTTP:

| Kind | stdio | Streamable HTTP | The model sees | Scripts reach |
|---|---|---|---|---|
| tiny | `mcp-abap-adt-tiny` (`@mcp-abap-adt/tiny`) | `mcp-abap-adt-tiny-http` (`@mcp-abap-adt/tiny-http`) | the script runs and the resources: `DiscardResource`, `GetScriptRun`, `ListResources`, `ReadResource`, `RunScript`, `RunScripts`, `StopScript`, `WriteResource`, `WriteScript`; over HTTP also `SessionOpen`, `SessionClose` | the script-eligible tools of the core set, under allow and deny |
| tiny-ro | `mcp-abap-adt-tiny-ro` (`@mcp-abap-adt/tiny-ro`) | `mcp-abap-adt-tiny-http-ro` (`@mcp-abap-adt/tiny-http-ro`) | the same | the script-eligible tools of the core-ro set: a script cannot write to SAP |

The model's list is a fixed model ceiling: no allow or deny list adds a tool to it or removes one, and
`--script-only-actions` stops the start; of the prompts, only the prompt catalog's scripts prompts are listed. See
[Access restrictions](ACCESS_RESTRICTIONS.md#the-tiny-binaries) and
[Script runs](SCRIPT_RUNS.md#the-tiny-binaries).

No `-ro` binary carries a debugger or a run of code (each serves the background runs of its long reads, which only read), no binary a resume of a leftover session
(a stdio server takes up the one leftover session of its destination at its start, or, with
`--deferred-logon --restore-session`, at its first tool call), and no http
binary any leftover-session tool: one such server holds the sessions of many users,
so it writes no runtime session file. A
write binary keeps every readonly tool: writing needs reading (a `Get<Type>` both groups serve is
listed once, from the high group, see the dedup below).

Batch mode is the compact binaries', on every transport, `-ro` ones included: one tool,
`HandlerBatch` (`action: 'begin' | 'end' | 'answers'`). The full binaries serve none. In a compact
binary every other tool's description ends with one sentence saying how a call of it behaves in
batch mode: recordable, recordable for the arguments it names, or
run outside batch mode — see
[Batch Mode](BATCH_MODE.md).

The core binaries (`-ro` ones included, every transport) serve the read envelopes in the
`EnvelopeHandlersGroup`: `CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope`,
`ListReadEnvelopes`. Each read an envelope admits declares the optional `envelope_handle` and its
description ends with one sentence about it — see
[Envelopes in the core binaries](BATCH_MODE.md#envelopes-in-the-core-binaries).

Tool counts (the tool sets as registered, by the tests and `fullToolSet` / `fullReadOnlyToolSet`),
on premise, stdio / Streamable HTTP: core 288 / 288 (with the debugger batch's 3,
the read envelopes' 4, `GetSourcePart`, `UpdateSourcePart` and the keyword documentation); core-ro 135 / 136 (each with the 3 background-run tools, the read
envelopes' 4 and the 3 memory snapshot reads); compact 41 / 40 (30 of the 31 +
4 debugger tools + `HandlerDebugBatch` + 3 background-run + `HandlerBatch`); compact-ro 33 / 32
(19 of the 20 + 3 run tools + 4 debugger tools + `HandlerDebugBatch` + 3 background-run + `HandlerBatch`). On cloud, stdio: core 276 (the include writes and the program writes are on
premise only; `GetAbapGitBranchInfo`, `GetAbapGitModifiedObjects` and `GetAbapGitErrorLog` on the cloud only,
`SwitchAbapGitBranch` on premise only), core-ro 135, compact 41, compact-ro 33. Each count is without the data tools:
`--enable-data-tools` adds `GetSqlQuery` and `GetTableContents` to core and core-ro, and
`HandlerGetData` (the 31st, the 20th) to compact and compact-ro; and without the script and resource
tools added by a launcher on Node 22.13 or later. Core and core-ro add `RunScript`, `RunScripts`,
`StopScript` and `GetScriptRun`. Compact and compact-ro add `HandlerScriptRun`, `HandlerScriptRuns`,
`HandlerScriptStop` and `HandlerScriptGet` (`RunScripts` and `HandlerScriptRuns` new in 26.6.0). All four sets add `WriteResource`, `WriteScript`, `ReadResource`, `ListResources` and `DiscardResource` ([Script runs](SCRIPT_RUNS.md#resources-for-scripts); `ListResources` and `DiscardResource` new in 26.5.1, `WriteScript` in 26.5.8).
stdio adds the leftover-session tools — list and logoff in the full sets, the
list alone in the read-only ones; Streamable HTTP
adds the long session instead — `SessionOpen` and `SessionClose` in the full sets, `HandlerSession`
in the compact ones — and declares an optional `state_handle` argument on every tool
([`@mcp-abap-adt/http`](../../http/README.md#held-state-and-the-long-session)).

## Handler Sets

### Available Sets

1. **readonly** - Read-only operations (safe, recommended for production)
   - Programs, classes, functions (read)
   - Tables and structures (schema only)
   - Search operations
   - Package and interface queries
   - Type information

2. **high** - High-level write operations
   - Object creation
   - Object modification through ADT
   - Package creation, update (`UpdatePackage`) and deletion (`DeletePackage`)
   - Transport operations

3. **low** - gone from `mcp-abap-adt` and `-http` in 19.0.0. `--exposition=…,low`
   stops the start, as every `--exposition` does, with this sentence: *"the low set is gone from mcp-abap-adt / -http; use
   mcp-abap-adt-compact (or -compact-http)"*. Its single-step operations —
   lock, a write under the lock you hold, unlock, check, validate, activate, the node and
   object structure reads — are compact's: see [MIGRATION-19.0](../MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries)
   for the tool-by-tool table.

4. **compact** - Compact facade operations — served by their own commands, `mcp-abap-adt-compact`
   (`@mcp-abap-adt/compact`, every tool below and four debugger tools: `HandlerDebugBreakpoints`,
   `HandlerDebugSession`, `HandlerDebugStep`, `HandlerDebugMaintain`) and `mcp-abap-adt-compact-ro`
   (`@mcp-abap-adt/compact-ro`, those that change nothing: the reads, the system-wide reads,
   checks and validations, the unit-test status and result reads, the profiler list and view,
   the dump list and view, the service-binding type list and the abapGit reads).
   - `HandlerValidate`
   - `HandlerActivate`
   - `HandlerLock`
   - `HandlerCheckRun`
   - `HandlerDeletionCheck`
   - `HandlerUnitTestRun`, `HandlerUnitTestStatus`, `HandlerUnitTestResult`
   - `HandlerCdsUnitTestStatus`, `HandlerCdsUnitTestResult`
   - `HandlerProfileSchedule`, `HandlerProfileRun`, `HandlerProfileList`, `HandlerProfileView`
   - `HandlerDumpList`, `HandlerDumpView`
   - `HandlerServiceBindingListTypes`, `HandlerServiceBindingValidate`
   - `HandlerTransport` — every transport write by `action`: `create_request`, `create_task`, `add_object`, `remove_object`, `move_objects`, `sort_and_compress`
   - `HandlerCreate`
   - `HandlerGet` — includes `part: "enhancements"` for the active enhancement bindings of a program, include, class or function group.
   - `HandlerGetPartial` — a structure summary, filtered or paged index, and selected source elements. See [Source Parts](SOURCE_PARTS.md).
   - `HandlerRepository` and `HandlerVersionHistory` — repository navigation and historical versions in the read-only tool group. See [Compact repository reads](COMPACT_REPOSITORY_READS.md).
   - `HandlerSystem` — the system-wide reads and the ATC run by `action`: `search_source`, `search_object`, `where_used`, `package_tree`, `transports`, `atc_run`, `atc_status`, `atc_findings`, `atc_results`, `atc_result`, `keyword_documentation`, each one full tool's call (`SearchSource`, `SearchObject`, `GetWhereUsed`, `GetPackageTree`, `ListTransports`, `RunATC`, `GetATCRunStatus`, `GetATCFindings`, `ListATCResults`, `GetATCResult`, `GetAbapKeywordDocumentation`) with its arguments; an ATC run's objects are given as `atc_objects`
   - `HandlerGetData` (a data tool: served only with `--enable-data-tools`)
   - `HandlerAbapGitGet` (the abapGit reads), `HandlerAbapGit` (link, unlink, pull, push, branch switch and branch info) — see [abapGit](../../README.md#abapgit-the-git-loop-on-a-package)
   - `HandlerUpdate`
   - `HandlerUpdatePartial` — a part of a class, interface, program, include, function group include or function module changed by a unified diff, under the lock `HandlerLock` took (`FUNCTION_INCLUDE` for a function group's include). See [Source Parts](SOURCE_PARTS.md#compact-handlerupdatepartial).
   - `HandlerDelete`
   - Contract:
     - CRUD via `HandlerCreate|Get|Update|Delete` + required `object_type`
     - `HandlerGet` also takes `part` — `source`, `metadata`,
       `urls`, `contents`, `action_log` (a transport's), or `enhancements` ([below](#enhancements-in-compact)); without it, the object itself: its source, or its
       metadata for a type with no source (PACKAGE, DOMAIN, DATA_ELEMENT,
       TABLE_TYPE, ENHANCEMENT_SPOT, MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE). `metadata` routes to the reader that returns the object's metadata
       document, for the object types that have one; `urls` answers the service,
       `$metadata` and browser preview URLs and exists for a service binding
       alone; `contents` lists a package's members, one line each (`package_names`: several packages, one entry each, read together in ADT batch envelopes). A part an object type does not offer is refused by name and the
       refusal says which parts it does offer — never substituted with another.
     - Lifecycle via `HandlerValidate|Activate|Lock|CheckRun|DeletionCheck` (`HandlerLock` `action: lock | unlock`)
     - Runtime/tests/service-binding/transport via dedicated compact handlers
   - Source of truth for compact route coverage:
     - `src/lib/compact/compactMatrix.ts`
     - the compact facade is its own package now: its page is generated by
       `@mcp-abap-adt/compact` (`compact/docs/AVAILABLE_TOOLS.md`)
   - Current action coverage:
     - `UNIT_TEST`: `run`, `status`, `result`
     - `CDS_UNIT_TEST`: `status`, `result`
     - `SERVICE_BINDING`: `list_types`, `validate`
     - `TRANSPORT`: a request or a task created, an object added, removed or moved, a task sorted and compressed, and read through `HandlerGet` (the objects of a request or task, each with its `position`; its header, part `metadata`; its action log, part `action_log`)
     - `CLASS` / `PROGRAM`: profiling, `HandlerProfileSchedule` then `HandlerProfileRun`
     - `RUNTIME_PROFILE`: `viewProfiles`, `viewProfile`
     - `RUNTIME_DUMP`: `viewDumps`, `viewDump`

5. **debug** - The debugger: always in `mcp-abap-adt` and `-http`; no `-ro` binary serves a
   debug-session tool
   - ABAP: `DebugStartListener`, `DebugTakeOverListener`, `DebugWait`, `DebugStop`,
     breakpoints, stack, variables, watchpoints, steps, termination, settings, memory
   - AMDP: `AmdpDebugStart`, `AmdpDebugWait`, `AmdpDebugStep`, `AmdpDebugGetTable`,
     `AmdpDebugSetBreakpoints`, `AmdpDebugCancel`, `AmdpDebugStop`
   - Memory snapshots: `MemorySnapshotList`, `MemorySnapshotGet`, `MemorySnapshotDelta` — reads of
     what the system holds, outside any debug session, so the `-ro` binaries serve them too
   - In user mode a breakpoint or a listener catches **every request of the request
     user** (the connected SAP user unless another is named). Install a `-ro` binary where
     that must not be possible.
   - Sessions, handles, the SAP ids and what ends a session: [Debugger](DEBUGGER.md)

6. **search** - In every core and core-ro binary
   - Object search
   - Code search

7. **system** - In every core and core-ro binary, beside the read-only group
   - Where-used analysis (GetWhereUsed)
   - Type information (GetTypeInfo)
   - Object info (GetObjectInfo)
   - ABAP AST and semantic analysis
   - System symbols
   - Session management
   - SQL queries
   - Inactive objects
   - Transactions
   - ATC runs and their findings (`RunATC`, `GetATCRunStatus`, `GetATCFindings`), and the
     stored ATC results (`ListATCResults`, `GetATCResult`), in the core and core-ro binaries
   - Class and program runs (`RuntimeRunClass`, `RuntimeRunProgram`) and the profiler trace
     parameters they run under (`RuntimeCreateProfilerTraceParameters`), in
     `RuntimeRunHandlersGroup`, and beside them their background runs: `GetBackgroundRun`,
     `ListBackgroundRuns`, `DiscardBackgroundRun`
     ([Background runs](README.md#background-runs-of-a-class-or-a-program)) — all in the core
     binaries only: the code a run executes can change data, and a read-only binary changes
     nothing in the system. Compact serves `HandlerBackgroundRunGet`,
     `HandlerBackgroundRunList` and `HandlerBackgroundRunDiscard` beside `HandlerProfileRun`, in
     the compact write binaries

8. **leftover sessions** - In every stdio binary (compact too), in no http one
   - `ListLeftoverSessions` in every stdio binary, `LogoffLeftoverSession` in the full ones only:
     a logoff releases every lock the session holds, which changes the system. Compact:
     `HandlerLeftoverSessionList` in every compact stdio binary, `HandlerLeftoverSessionLogoff` in
     `mcp-abap-adt-compact` only
   - The SAP sessions a killed server process left open, listed or logged off by the user; they
     act only on the caller's own sessions. No tool resumes one: a stdio server takes up the one
     leftover session of its destination at its start (with `--deferred-logon`, only with
     `--restore-session`, at its first tool call)
   - [Leftover SAP sessions](README.md#leftover-sap-sessions-of-a-killed-process)

## Usage

Install the package whose binary serves the tools you want; the binary takes no flag for it.

```bash
# readonly, high, debug, background runs (and the leftover sessions on stdio)
npm install -g @mcp-abap-adt/core
mcp-abap-adt --env-path=.env --system-type=<onprem|cloud>

# the readonly tools alone (with system and search)
npm install -g @mcp-abap-adt/core-ro
mcp-abap-adt-ro --env-path=.env --system-type=<onprem|cloud>

# the compact tools; and those that change nothing
npm install -g @mcp-abap-adt/compact @mcp-abap-adt/compact-ro
mcp-abap-adt-compact --env-path=.env --system-type=<onprem|cloud>
mcp-abap-adt-compact-ro --env-path=.env --system-type=<onprem|cloud>
```

#### `--exposition` is gone

`--exposition` (either spelling) and the config file's `exposition` stop the start, before
anything is read, with one sentence per word, naming the binary of the same transport that serves
what the word asked for (here as stdio names them; `-http` names its own):

| Word | The sentence |
|---|---|
| `readonly` | `--exposition is gone (19.0.0): the binary fixes its tool set, so remove it; the readonly tools alone (with system and search) are served by` `` `mcp-abap-adt-ro` (`@mcp-abap-adt/core-ro`) `` |
| `high` | `…; the high tools are served, beside the readonly ones, by` `` `mcp-abap-adt` (`@mcp-abap-adt/core`) `` |
| `debug` (core family) | `…; the debugger is always served by` `` `mcp-abap-adt` (`@mcp-abap-adt/core`) ``, `and by no -ro binary` |
| `debug` (compact family) | `…; the compact debugger is always served by` `` `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) ``, `and by no -ro binary` |
| `ro` | `…; the compact tools that change nothing are served by` `` `mcp-abap-adt-compact-ro` (`@mcp-abap-adt/compact-ro`) `` |
| `rw` | `…; all compact tools are served by` `` `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) `` |
| `compact` | `…; the compact tools are served by` `` `mcp-abap-adt-compact` (…) ``, `those that change nothing by` `` `mcp-abap-adt-compact-ro` (…) `` |
| `low` (core family) | `the low set is gone from mcp-abap-adt / -http; use mcp-abap-adt-compact (or -compact-http)` (verbatim) |
| `low` (compact family) | `…; the low set is gone from mcp-abap-adt / -http, and this binary serves its analogue, the compact tools` |
| anything else, or none | `…;` `` `mcp-abap-adt` (…) `` `serves readonly, high and debug,` `` `mcp-abap-adt-ro` (…) `` `the readonly tools alone` (compact: the compact pair) |

With several words, the one asking for the most answers: `low`, `compact`, `high`, `rw`, `debug`,
`readonly`, `ro`, in that order (`--exposition=readonly,high` names the write binary). From the
config file the form is `exposition (config file)`.

The binaries duplicate no tool: the full ones carry no low tool and no compact `Handler*` tool,
the compact ones none of the full set's high tools; only read-only reads may appear in both
(pinned by `src/__tests__/unit/toolSet.test.ts`).

#### Readonly / high-level dedup

**The same tool in two groups.** Some tools are a copy in both `readonly` and `high` — the same name, schema and handler, because the operation only reads: the object reads `Get<Type>` (one per type, `part: source | metadata` where the type has a source) and `GetUnitTestResult`. The rule:

- `readonly` alone (the `-ro` binaries) → the tool comes from `readonly`.
- `readonly` + `high` (the core binaries) → the tool appears **once**, from `high`.

`ReadOnlyHandlersGroup` enforces this itself, whatever dedup strategy is passed — a strategy decides about differently named tools, and one server cannot register two tools under one name. The launcher and `HandlerExporter` both hand the group the names of the exposed high tools.

### Prompts

With `--tool-prompts=on` (off by default since 26.6.0) each binary lists up to nine operation
prompts beside its tools, built from the tools the binary lists
(after applying the tool policy): a prompt lists the `object_type` values whose tools are all registered,
and a prompt with none left is not listed. The read-only binaries list `get`, `where_used` and
`transport` (compact-ro: `get`, `check`, `where_used`, `transport`); the write binaries list all
nine. On `BaseMcpServer` they need `toolPrompts: true`; `prompts: false` lists no prompt at all. See
[PROMPTS.md](PROMPTS.md).

### Config File

A config file (`--conf`) states no tools: its `exposition` key stops the start with the sentence
of its word, as the flag does. Remove it, and install the binary you want instead.

## Generating Handler Documentation

### Generate Full List

```bash
npm run docs:tools
```

This generates:
- `docs/user-guide/AVAILABLE_TOOLS.md` (with the Debug group, which `mcp-abap-adt` and `-http` serve)
- `docs/user-guide/AVAILABLE_TOOLS_READONLY.md` (exactly what `mcp-abap-adt-ro` and `-http-ro` serve, from `fullReadOnlyToolSet`)
- `docs/user-guide/AVAILABLE_TOOLS_HIGH.md`
- `compact/docs/AVAILABLE_TOOLS.md` (generated by the compact package)

With:
- All available handlers
- Parameters and types
- Usage examples
- Category grouping

## Manual Inspection

List handlers by set:

```bash
# ReadOnly handlers
ls -la src/handlers/*/readonly/

# High-level handlers  
ls -la src/handlers/*/high/

# Debug handlers
ls -la src/handlers/debugger/debug/
```

## Handler Set Details

### ReadOnly Handlers Location

```
src/handlers/
├── class/readonly/
├── function/readonly/
├── package/readonly/
├── program/readonly/
├── system/readonly/
├── table/readonly/
└── transport/readonly/
```

### High-Level Handlers Location

```
src/handlers/
├── class/high/
├── function/high/
├── package/high/
├── program/high/
└── transport/high/
```

### Message classes in compact

On onprem and cloud, `object_type: "MESSAGE_CLASS"` names a message class and
`object_type: "MESSAGE_CLASS_MESSAGE"` one message of it. Both take
`message_class_name`; a message also takes `msgno`, as SAP writes it (`"001"`).
Each call sends the requests of its core tool and answers as that tool does.

| Tool | `MESSAGE_CLASS` | `MESSAGE_CLASS_MESSAGE` |
| --- | --- | --- |
| `HandlerGet` | The active class document, with every message (`GetMessageClass`). `part` may be left out: the type has `metadata` alone. | One active message: its number, text, self-explanatory and long-text flags, last changer and change time (`GetMessageClassMessage`); `detail` `full` adds the element, `raw` answers the class document. |
| `HandlerCreate` | `package_name`, optional `description` and `master_language` (`CreateMessageClass`). | `msgtext`, optional `self_explanatory` and `description`, in an existing class (`CreateMessageClassMessage`); a number the class already holds is refused. |
| `HandlerUpdate` | The class's `description` (`UpdateMessageClass`). | `msgtext`, optional `self_explanatory` and `description`; a number the class lacks is created (`UpdateMessageClassMessage`). |
| `HandlerDelete` | The class with all its messages, after the deletion check (`DeleteMessageClass`). | One message; the class and its other messages stay (`DeleteMessageClassMessage`). A number the class does not hold is an error, and nothing is written. |
| `HandlerDeletionCheck` | Whether the class can be deleted (`object_name`); nothing is changed. | — (a message has no deletion check) |

`transport_request` is needed for a transportable class. The writes take and
release their own locks, so `lock_handle` is refused and `HandlerLock` offers
neither type. `HandlerUpdate` and `HandlerDelete` refuse by name, for every object
type, an argument they do not declare and one that belongs to another type;
access restrictions change nothing in that. An explicit `false` asks for
nothing and passes. `msgno` is the three digits: `"1"` is refused. When a write
landed and an unlock is refused after it, the answer is the write's, with a
`cleanup` note naming the lock that may be left. A message's long text is not read or
written: the read answers only whether there is one.

```json
{
  "object_type": "MESSAGE_CLASS_MESSAGE",
  "message_class_name": "ZORDERS",
  "msgno": "001",
  "msgtext": "Order &1 is already closed",
  "self_explanatory": true
}
```

### What stays under `low/`

`src/handlers/*/low/` holds no registered tool since 19.0.0. What is left there is
implementation: the single-object activations and checks the high tools delegate to, the
writes under a held lock behind compact's `HandlerUpdate` with `lock_handle`, and the
`common/low` dispatchers behind compact's lifecycle tools.

### Debug Handlers Location

```
src/handlers/
└── debugger/debug/    # ABAP, AMDP and memory snapshot tools
```

They are thin over `src/lib/debugger/` (the debug sessions) and `src/lib/state/`
(the instance state that holds them between tool calls and mints the
`state_handle`), published as `@mcp-abap-adt/lib/debugger` and
`@mcp-abap-adt/lib/state`. The compact verbs live in `src/lib/compact/debug/`, served by
the compact tool set of `@mcp-abap-adt/lib/tool-set` on every transport.

## Security Recommendations

1. **Production**: install a `-ro` binary (`mcp-abap-adt-ro`, `mcp-abap-adt-compact-ro`, or
   its `-http` sibling): nothing in them changes the system — no high tool, no run
   of a class or a program, no trace schedule, no debugger, no leftover-session logoff, no
   background run. The ATC run and its readers are served
2. **Development**: `mcp-abap-adt` (readonly, high and the debugger)
3. **Single-step work** (lock, write under the lock, unlock): the compact command — and
   keep a lock short: releasing what `HandlerLock` took is the caller's job
4. **Debugging**: the debugger is in every core and compact write binary. A breakpoint
   catches every request of the request user, and a `state_handle` gives whoever holds it that debug session — see [Debugger](DEBUGGER.md) and [Security](../../SECURITY.md)

5. **Narrower still**: the start-time access restrictions take tools, values, packages,
   requests and tables away from any binary — see [Access restrictions](ACCESS_RESTRICTIONS.md)

### Access restrictions for an embedder

- `registryOf(toolSet, transport, served, denied, policy)` (`@mcp-abap-adt/lib/tool-set`) and
  `withoutDenied(groups, denied, policy)` (`@mcp-abap-adt/lib`) leave denied tools out and narrow a
  compact tool's values; `parseDeniedEntry(text, row)`, `parseAllowedEntry(text, row)` and `parseScriptOnlyEntry` parse the rules. A group that is not a
  `BaseHandlerGroup` is the embedder's and is returned as it is: the lists, the ceiling and
  `toolAccess(…).may` reach only `BaseHandlerGroup` tools, and restricting the embedder's own
  groups is the embedder's. The registry `registryOf` builds keeps the decision: a group added
  with `addHandlerGroup` goes through the model's and the script's view as the set's groups did,
  and `registerTool(server, entry)` registers the entry given, but refuses a tool the decision
  narrowed unless the entry is the registry's own.
- `HandlerExporter` applies `deniedActions`, `allowedActions` and `defaultAction` to every entry,
  registration and registry it hands out. It also takes `scriptOnlyActions` (tools hidden from the
  model and callable from scripts; parse entries with `parseScriptOnlyEntry`) and `modelCeiling`
  (lib only: the model's tools by name, whatever the lists say). The model view is what it hands
  out and registers; the script view is what a run's map holds. `toolAccess(denied, policy,
  options)` answers both questions ([Script-only actions](ACCESS_RESTRICTIONS.md#script-only-actions)). `accessChecks` applies the call-time restrictions. It also takes `scriptRuns` (26.3.0),
  which adds `RunScript`, `RunScripts` (26.6.0), `StopScript` and `GetScriptRun` to every path it serves, with the same tool policy as the other tools but beside a script-only list, where only an exact deny or a stated `defaultAction: 'deny'` closes them. `RunScripts` follows `RunScript`'s verdict, unless an entry names the plural and not its base: an exact `deny: RunScripts` or a deny pattern matching only the plural closes it alone, and an exact `allow: RunScripts` opens it while `RunScript` is closed ([The script-run tools](ACCESS_RESTRICTIONS.md#the-script-run-tools), [Script runs](SCRIPT_RUNS.md#channels-an-embedder-serves));
  without it no path carries a script tool.
- `BaseMcpServer` takes `accessChecks` (`IAccessChecks`): checked once per
  call before the call's connection is taken, on the server's own path (`registerHandlers`),
  on a group registered on a plain `McpServer` (from `HandlerContext.accessChecks`), and on the
  exporter's entries. A registry that registers its own tools is its own.
- Two strategies ship: `listedAccessChecks(lists)` (names and prefixes, and one read: a package
  create's given `super_package`) and `packageTreeAccessChecks(lists)` (also `ZFOO/**`). Both
  read through the `IPackageReader` they are handed (one package metadata read per step, on the
  call's connection); a reader that throws refuses the call `package_tree_unreadable`. The
  server's own reader throws unless SAP's document names the package read. A reader an embedder
  gives must throw for a missing, empty or mismatched document: a resolved `undefined` reads as
  a top-level package — a create's parent counts as read, and a subtree walk ends there, refused
  `package_not_allowed` when no allowed root was reached.
  `accessChecksFor(lists)` picks the one the launchers use. An embedder may give its own.
- Handlers an embedder takes into its own hands — parsing the exported entries' arguments
  itself, a registry of its own — are its own.

## Implementation

Handler sets are a `ToolSet` (`@mcp-abap-adt/lib/tool-set`, [src/lib/toolSet.ts](../../src/lib/toolSet.ts)),
the one input of each binary's launcher (`main({ toolSet, program, version })`):

- `fullToolSet` — `mcp-abap-adt`, `mcp-abap-adt-http`. Its groups
  (`expositionGroups(['readonly', 'high', 'debug'])`, [src/lib/handlers/registry/expositionRegistry.ts](../../src/lib/handlers/registry/expositionRegistry.ts)):
  the non-readonly groups first (`high`, `debug`), so their tool names feed the readonly
  dedup; then `readonly` with `SystemHandlersGroup`; with `high` the run tools
  (`RuntimeRunHandlersGroup`) and the background-run tools; then search and, on stdio, every
  leftover-session tool. A set's `groups(context, transport)` builds the
  leftover-session group for `'stdio'` only.
- `fullReadOnlyToolSet` — `mcp-abap-adt-ro`, `-http-ro`: `readonly`, `system`,
  search, and on stdio the leftover-session list (`LeftoverSessionListHandlersGroup`).
- `compactToolSetOf({ readOnly, data, modify })` — `mcp-abap-adt-compact`, `-compact-http`,
  with the two halves' entry builders: both halves, the four `HandlerDebug*`
  tools, the background-run tools, on stdio every leftover-session tool; no search.
- `compactReadOnlyToolSetOf({ readOnly, data })` — `mcp-abap-adt-compact-ro`, `-compact-http-ro`:
  the read-only half (`@mcp-abap-adt/compact-readonly-entries`), on stdio the
  leftover-session list.

Each set's `expositionRemoved(transport)` is the removed `--exposition` of its launcher's table,
its `toolsHelp(transport)` the TOOLS section of `--help`, and `backgroundRuns` whether the launcher
hands the server a background-run store.

```typescript
import { fullReadOnlyToolSet, registryOf } from '@mcp-abap-adt/lib/tool-set';

// The transport it serves, and whether the data tools are served (off by default).
const registry = registryOf(fullReadOnlyToolSet, 'stdio', { dataTools: false }); // a CompositeHandlersRegistry
```

### The variant a plain registration lists

A registry registered on a plain SDK `McpServer` (`registry.registerAllTools(mcpServer)`, for
example from `HandlerExporter` in `@mcp-abap-adt/lib/handlers`) lists the variant its groups state
(`systemType` of their `HandlerContext`, `HandlerExporter`'s `systemType` option), by the same rule
as a server instance: the variant's tool set, its descriptions and schemas, and search `_meta`
naming only the members it offers; its calls run on that variant. `SAP_SYSTEM_TYPE` is not read
there, for the listing or for a call. With no `systemType` stated, every definition is listed as it is; a tool stated per variant is refused
`system_type_required` before anything is sent, and a tool listed alike on every variant runs on the
connection's recorded kind (the factory's record) or declared kind (`declareSystemKind`), whatever
`SAP_SYSTEM_TYPE` says. The kind a registration was listed for is the one kind of its calls: a
provided context (`registerHandlersOnCall`, `registerOnServer`) stating another kind — or any kind,
where the registration was listed for none — is refused `system_type_conflict`, never run on its kind. The binaries read `SAP_SYSTEM_TYPE` once, at
construction, when no `systemType` option is given: one kind for the server's life. A connection
recorded or declared for another kind than the one stated is refused `system_type_conflict`. Groups that state different variants are refused when they are
registered, before anything is registered — a variant stated beside none as well; the error names
each group and what it states (`none` for a group that states none).

## Adding New Handlers

To add handlers to a specific set:

1. Create handler file in appropriate directory:
   - `src/handlers/<domain>/readonly/` for read operations
   - `src/handlers/<domain>/high/` for safe writes

2. Export `TOOL_DEFINITION`, its `inputSchema` a zod object (the arguments' type and their check):
   ```typescript
   import * as z from 'zod';

   export const TOOL_DEFINITION = {
     name: 'MyOperation',
     description: 'Handler description',
     inputSchema: z.object({
       object_name: z.string().describe('The object to read.'),
     }),
   } as const;
   ```

3. Export handler function, taking the call's context and the schema's output:
   ```typescript
   export async function handleMyOperation(
     context: HandlerContext,
     args: z.output<typeof TOOL_DEFINITION.inputSchema>,
   ) {
     // implementation
   }
   ```

4. Add its entry, `defineTool(TOOL_DEFINITION, handleMyOperation)`, to the appropriate group:
   - `src/lib/handlers/groups/ReadOnlyHandlersGroup.ts`
   - `src/lib/handlers/groups/HighLevelHandlersGroup.ts`

5. Regenerate docs:
   ```bash
   npm run docs:tools
   ```

## Readonly dedup strategies

`ReadOnlyHandlersGroup` takes an optional `IReadOnlyDedupStrategy` (its third constructor argument, after the context and the names the overriding groups expose) to let consumers decide how readonly handlers are deduped against other groups (e.g. HighLevel, LowLevel, Compact) when multiple are exposed at the same time.

```ts
import { ReadOnlyHandlersGroup } from '@mcp-abap-adt/lib/handlers';

// Default: NoDedupStrategy. A tool both groups serve under one name
// (Get<Type>, GetUnitTestResult) is listed once, from high, whatever the strategy.
const readOnly = new ReadOnlyHandlersGroup(context, overridingToolNames, strategy);
```

**Shipped implementation** (importable from `@mcp-abap-adt/lib/handlers` or `@mcp-abap-adt/lib/embeddable`):

| Strategy | Behavior |
|---|---|
| `NoDedupStrategy` (default) | Excludes nothing further — the readonly group as it is. A tool with the same *name* as one of an exposed group is exposed once, from that group (see [Readonly / high-level dedup](#readonly--high-level-dedup)). |

**Custom strategies**: implement `IReadOnlyDedupStrategy` for role-based or domain-specific rules:

```ts
import type {
  HandlerEntry,
  IReadOnlyDedupStrategy,
} from '@mcp-abap-adt/lib/handlers';

class RoleAwareDedup implements IReadOnlyDedupStrategy {
  constructor(private readonly role: 'viewer' | 'editor') {}
  shouldExclude(entry: HandlerEntry, overriding: ReadonlySet<string>): boolean {
    if (this.role === 'viewer') return false; // expose readonly as-is
    // editor: hide the readonly listings when the high group is exposed
    const n = entry.toolDefinition.name;
    return n.startsWith('List') && overriding.size > 0;
  }
}
```

The launcher passes no strategy: one tool per operation comes from the same-name rule alone.

### Enhancements in Compact

Use `HandlerGet` with `part: "enhancements"` for one active program, include,
class or function group. Give the object type and its name, or give `objects`
with the type and name of each host. Use `include_nested: true` to read the
enhancements of a program's or function group's includes, and `max_includes`
to limit the walk. The count must be a nonnegative integer and requires
`include_nested: true`. A direct include read uses SAP's main-program context
unless `program` supplies an explicit override. Each nested include uses
the main program that listed it, so a shared include can return a separate
result for each program in a batch. For a function group's main program
(`SAPL<group>`), migrate a Compact call to `object_type: "FUNCTION_GROUP"` and
give the group name. The function-group read grant covers this call. Core
continues to accept the program alias.

A single host at the default detail returns the implementation names, anchor
IDs, switch states and URIs supplied by SAP. `source_uri` points into the
implementation and `position_uri` points into the enhanced object. Use
`detail: "full"` for the Core result including the implementation source, or
`detail: "raw"` for the underlying ADT replies. Nested and multi-object calls
also use the Core read and formatting path. At terse detail the structured
answer carries the same text in `answer.data.text`. An explicit `detail`
selects the result format. Without it, `detailed: true` selects full detail.
Core and Compact report invalid ADT success bodies as errors at every detail
level. An empty ADT enhancements document still reports zero enhancements.
For a list or nested walk, look for the failed object or include in the answer.

Use `object_type: "ENHANCEMENT_IMPLEMENTATION"`, `enhancement_name` and
`part: "source"` to read a source-code plug-in by name. Use
`object_type: "ENHANCEMENT_SPOT"`, `enhancement_spot` and `part: "metadata"`
to read an enhancement spot and its BAdI definitions, when SAP exposes them.
Either named read accepts `object_name` in place of the typed name. When both
are supplied, they must agree. Both reads support `background: true` and
`version: "active"`. They accept explicit `detail: "terse"` and refuse other
detail levels. The options `detailed`, `include_nested`, `max_includes`,
and `objects` are for `part: "enhancements"`. The `program` override applies
to include hosts in that part. A named implementation read requires only the
implementation name. An empty implementation-source body returns an error
saying that the name may not exist.

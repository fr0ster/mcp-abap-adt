# Handler Sets Management

## Overview

Two choices decide the tools a server serves: the **binary** gives the family and the transport, and the **set** says
whether development objects may be changed. What the model sees of the set is the **profile**'s, and an administrator's
lists narrow it: [Three layers](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions). There is no
`--exposition`.

| Family | stdio | Streamable HTTP |
|---|---|---|
| core: one tool per object type and operation | `mcp-abap-adt` (`@mcp-abap-adt/core`) | `mcp-abap-adt-http` (`@mcp-abap-adt/http`) |
| compact: one tool per operation, the object type in the arguments | `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) | `mcp-abap-adt-compact-http` (`@mcp-abap-adt/compact-http`) |

| Family | `--set ro` (default) | `--set rw` adds |
|---|---|---|
| core | readonly (with system and search), the debugger and its batch, the class, program and unit-test runs, background runs, the read envelopes, script runs; on stdio the leftover-session list and logoff | high: create, change, activate, delete and transport development objects |
| compact | the compact tools that change no development object (with the repository reads, the version history and the ATC run), the unit-test and profile runs, the compact debugger with its batch (`HandlerDebug`), background runs, `HandlerBatch`, script runs; on stdio the leftover-session list and logoff | the compact create, update, delete, lock, activate, transport (`HandlerTransport`) and abapGit writes |

`rw` keeps every tool of `ro`: writing needs reading (a `Get<Type>` both groups serve is listed once, from the high
group, see the dedup below). No set resumes a leftover session: a stdio server takes up the one leftover session of its
destination at its start, or, with `--deferred-logon --restore-session`, at its first tool call. No http binary serves a
leftover-session tool: one such server holds the sessions of many users, so it writes no runtime session file.

Under the default profile, `tiny`, the model is listed the script, resource and guide tools and reaches the rest of the
set from a script ([The profile `tiny`](ACCESS_RESTRICTIONS.md#the-profile-tiny)). `--profile full` lists every tool of
the set.

Batch mode is the compact binaries', on every transport and in both sets: one tool,
`HandlerBatch` (`action: 'begin' | 'end' | 'answers'`). The full binaries serve none. In a compact
binary every other tool's description ends with one sentence saying how a call of it behaves in
batch mode: recordable, recordable for the arguments it names, or
run outside batch mode. It names only the object types and actions this server lists for the tool,
under the profile and the restrictions in force — see
[Batch Mode](BATCH_MODE.md).

The core binaries (both sets, every transport) serve the read envelopes in the
`EnvelopeHandlersGroup`: `CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope`,
`ListReadEnvelopes`. Each read an envelope admits declares the optional `envelope_handle` and its
description ends with one sentence about it — see
[Envelopes in the core binaries](BATCH_MODE.md#envelopes-in-the-core-binaries).

To see the exact list a start serves, ask it: `tools/list` needs no destination on stdio, only the system type. The
generated pages list the tools of each set: [core](AVAILABLE_TOOLS.md), [core under `--set ro`](AVAILABLE_TOOLS_READONLY.md),
[compact](../../compact/docs/AVAILABLE_TOOLS.md). Three groups come and go with the start:

- the data tools (`GetSqlQuery`, `GetTableContents`; compact `HandlerGetData`) only with `--enable-data-tools`;
- the script tools on Node 22.13 or later ([Script runs](SCRIPT_RUNS.md));
- the long session (`SessionOpen`, `SessionClose`; compact `HandlerSession`) on Streamable HTTP alone, where every tool
  also declares an optional `state_handle` argument
  ([`@mcp-abap-adt/http`](../../http/README.md#held-state-and-the-long-session)).

## Handler Sets

### Available Sets

1. **readonly** - Read-only operations, in both sets
   - Programs, classes, functions (read)
   - Tables and structures (schema only)
   - Search operations
   - Package and interface queries
   - Type information

2. **high** - High-level write operations, under `--set rw`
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
   and `mcp-abap-adt-compact-http`. `--set rw` serves every tool below and the debugger tool
   (`HandlerDebug`); `--set ro` leaves out
   those that change a development object: `HandlerWrite` `create`, `HandlerWrite` `update`, `HandlerWrite` `update` with `part: "edits"`, `HandlerWrite` `delete`,
   `HandlerWrite` `lock`, `HandlerWrite` `activate`, `HandlerTransport` and `HandlerAbapGit`.
   - `HandlerWrite` `validate`
   - `HandlerWrite` `activate`
   - `HandlerWrite` `lock`
   - `HandlerWrite` `delete_check`
   - `HandlerTest` — the checks and the test results by `action`, each a read: `syntax`, `unit_status`, `unit_result`, `cds_status`, `cds_result`, `atc_status`, `atc_findings`, `atc_results`, `atc_result`, `atc_customizing`, `atc_variants`, `atc_checks`
   - `HandlerRun` — the runs by `action`: `run` (a class or a program, plainly or under a scheduled trace), `schedule` (a trace for the next run), `unit_run` (ABAP Unit tests), `atc_run` (an ATC run)
   - `HandlerRead` with `object_type: RUNTIME_PROFILE` — the profiler traces: part `traces` (the list), `hitlist`, `statements` or `db_accesses` (one trace's view, raw or analysed)
   - `HandlerFeed` — the runtime feeds by `action`: `list` (one page of the dumps, system messages or SAP Gateway errors), `view` (one dump or Gateway error by its link)
   - `HandlerWrite` `binding_types`, `HandlerWrite` `validate`
   - `HandlerTransport` — every transport write by `action`: `create_request`, `create_task`, `add_object`, `remove_object`, `move_objects`, `sort_and_compress`
   - `HandlerWrite` `create`
   - `HandlerRead` — includes `part: "enhancements"` for the active enhancement bindings of a program, include, class or function group; `outline` and `elements` for a structure summary, filtered or paged index, and selected source elements (see [Source Parts](SOURCE_PARTS.md)); `versions`, `version_source` and `version_diff` for the historical versions (see [Compact repository reads](COMPACT_REPOSITORY_READS.md)).
   - `HandlerSearch` — the searches and repository reads by `action`: `search_source`, `search_object`, `where_used`, `package_tree`, `transports`, `keyword_documentation`, `browse`, `inactive_objects`, `adt_types`, `describe`, `object_list`, `structures`, `type_info`, each one full tool's call (`SearchSource`, `SearchObject`, `GetWhereUsed`, `GetPackageTree`, `ListTransports`, `GetAbapKeywordDocumentation`, `GetVirtualFoldersLow`, `GetInactiveObjects`, `GetAdtTypes`, `DescribeByList`, `GetObjectsList`, `GetStructuresList`, `GetTypeInfo`) in the compact contract's arguments. See [Compact repository reads](COMPACT_REPOSITORY_READS.md).
   - `HandlerGetData` (a data tool: served only with `--enable-data-tools`)
   - `HandlerAbapGit` (the abapGit reads, branch info among them, and link, unlink, pull, push and branch switch; under `--set ro` the reads alone) — see [abapGit](../../README.md#abapgit-the-git-loop-on-a-package)
   - `HandlerWrite` `update`
   - `HandlerWrite` `update` with `part: "edits"` — a part of a class, interface, program, include, function group include or function module changed by a unified diff, under the lock `HandlerWrite` `lock` took (`FUNCTION_INCLUDE` for a function group's include). See [Source Parts](SOURCE_PARTS.md#compact-handlerupdatepartial).
   - `HandlerWrite` `delete`
   - Contract:
     - CRUD via `HandlerRead` and `HandlerWrite` `create` / `update` / `delete` + required `object_type`
     - `HandlerRead` also takes `part` — `source`, `metadata`,
       `urls`, `action_log` (a transport's), or `enhancements` ([below](#enhancements-in-compact)); without it, the object itself: its source, or its
       metadata for a type with no source (PACKAGE, DOMAIN, DATA_ELEMENT,
       TABLE_TYPE, ENHANCEMENT_SPOT, MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE). `metadata` routes to the reader that returns the object's metadata
       document, for the object types that have one; `urls` answers the service,
       `$metadata` and browser preview URLs and exists for a service binding
       alone; a package's members are `HandlerSearch` `package_tree` with `flat: true`. A part an object type does not offer is refused by name and the
       refusal says which parts it does offer — never substituted with another.
     - `HandlerRead` with `object_type: CLASS` also takes `include` — `definitions`,
       `implementations`, `macros` or `testclasses` — for `part` `source` and `size`;
       `start_line` / `end_line` count in that include
     - Lifecycle via `HandlerWrite` `validate` / `activate` / `lock` / `unlock` / `delete_check` and `HandlerTest` `syntax`
     - Runtime/tests/service-binding/transport via dedicated compact handlers
   - Source of truth for compact route coverage:
     - `src/lib/compact/compactMatrix.ts`
     - the compact facade is its own package now: its page is generated by
       `@mcp-abap-adt/compact` (`compact/docs/AVAILABLE_TOOLS.md`)
   - Current action coverage:
     - `UNIT_TEST`: `run`, `status`, `result`
     - `CDS_UNIT_TEST`: `status`, `result`
     - `SERVICE_BINDING`: `list_types`, `validate`
     - `TRANSPORT`: a request or a task created, an object added, removed or moved, a task sorted and compressed, and read through `HandlerRead` (the objects of a request or task, each with its `position`; its header, part `metadata`; its action log, part `action_log`)
     - `CLASS` / `PROGRAM`: profiling, `HandlerRun` `schedule` then `run`
     - `RUNTIME_PROFILE`: `viewProfiles`, `viewProfile`
     - `RUNTIME_DUMP`: `viewDumps`, `viewDump`

5. **debug** - The debugger: in both sets of every core binary
   - ABAP: `DebugStartListener`, `DebugTakeOverListener`, `DebugWait`, `DebugStop`,
     breakpoints, stack, variables, watchpoints, steps, termination, settings, memory
   - AMDP: `AmdpDebugStart`, `AmdpDebugWait`, `AmdpDebugStep`, `AmdpDebugGetTable`,
     `AmdpDebugSetBreakpoints`, `AmdpDebugCancel`, `AmdpDebugStop`
   - Memory snapshots: `MemorySnapshotList`, `MemorySnapshotGet`, `MemorySnapshotDelta` — reads of
     what the system holds, outside any debug session
   - In user mode a breakpoint or a listener catches **every request of the request
     user** (the connected SAP user unless another is named). Deny the debugger where
     that must not be possible: `--deny-actions='Debug*,AmdpDebug*'`.
   - Sessions, handles, the SAP ids and what ends a session: [Debugger](DEBUGGER.md)

6. **search** - In both sets of every core binary
   - Object search
   - Code search

7. **system** - In both sets of every core binary, beside the read-only group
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
     stored ATC results (`ListATCResults`, `GetATCResult`); the ATC setup ([ATC](ATC.md))
   - Class and program runs (`RuntimeRunClass`, `RuntimeRunProgram`) and the profiler trace
     parameters they run under (`RuntimeCreateProfilerTraceParameters`), in
     `RuntimeRunHandlersGroup`, and beside them their background runs: `GetBackgroundRun`,
     `ListBackgroundRuns`, `DiscardBackgroundRun`
     ([Background runs](README.md#background-runs-of-a-class-or-a-program)) — in both sets: running
     code changes no development object, and what the code writes is bounded by the SAP user's authorizations.
     Compact serves `HandlerScript` `run_get`, `run_list` and
     `run_discard` beside `HandlerRun`

8. **leftover sessions** - In every stdio binary (compact too), in no http one
   - `ListLeftoverSessions` and `LogoffLeftoverSession`, compact `HandlerSession` `leftover_list`
     and `leftover_logoff`, in both sets: the logoff ends a session at SAP, which releases
     its locks and changes no development object
   - The SAP sessions a killed server process left open, listed or logged off by the user; they
     act only on the caller's own sessions. No tool resumes one: a stdio server takes up the one
     leftover session of its destination at its start (with `--deferred-logon`, only with
     `--restore-session`, at its first tool call)
   - [Leftover SAP sessions](README.md#leftover-sap-sessions-of-a-killed-process)

## Usage

Install the package of the family and the transport you want, and choose the set and the profile at the start:

```bash
npm install -g @mcp-abap-adt/core

# the defaults: --set ro --profile tiny
mcp-abap-adt --env-path=.env --system-type=<onprem|cloud>

# the model works through scripts, and development objects may be changed
mcp-abap-adt --env-path=.env --system-type=<onprem|cloud> --set rw

# every tool in the model's list
mcp-abap-adt --env-path=.env --system-type=<onprem|cloud> --set rw --profile full
```

#### `--exposition` is gone

`--exposition` (either spelling) and the config file's `exposition` stop the start, before
anything is read, with one sentence per word, naming the binary of the same transport and the parameters that serve
what the word asked for. Each but the core family's `low` opens with `--exposition is gone (19.0.0): --set and --profile
choose the tools, so remove it;` and goes on (here as stdio names the commands; `-http` names its own):

| Word | The sentence goes on |
|---|---|
| `readonly` | the readonly tools (with system and search), beside the runs and the debugger, are served by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --profile full |
| `high` | the high tools are served, beside the readonly ones, by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --set rw --profile full |
| `debug` (core family) | the debugger is served by `mcp-abap-adt` (`@mcp-abap-adt/core`) with --profile support or --profile full |
| `debug` (compact family) | the compact debugger is served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --profile support or --profile full |
| `ro` | the compact tools that change no development object are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --profile full |
| `rw` | all compact tools are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --set rw --profile full |
| `compact` | the compact tools are served by `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with --set rw --profile full, those of the set ro with --profile full |
| `low` (core family) | the whole sentence: the low set is gone from mcp-abap-adt / -http; use mcp-abap-adt-compact (or -compact-http) |
| `low` (compact family) | the low set is gone from mcp-abap-adt / -http, and this binary serves its analogue, the compact tools |
| anything else, or none (core family) | `mcp-abap-adt` (`@mcp-abap-adt/core`) serves readonly, high and debug with --set rw --profile full, the readonly tools, the runs and the debugger with --profile full |
| anything else, or none (compact family) | `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) serves all compact tools with --set rw --profile full, those of the set ro with --profile full |

With several words, the one asking for the most answers: `low`, `compact`, `high`, `rw`, `debug`,
`readonly`, `ro`, in that order (`--exposition=readonly,high` answers as `high`). From the
config file the form is `exposition (config file)`.

The binaries duplicate no tool: the full ones carry no low tool and no compact `Handler*` tool,
the compact ones none of the full set's high tools; only read-only reads may appear in both
(pinned by `src/__tests__/unit/toolSet.test.ts`).

#### Readonly / high-level dedup

**The same tool in two groups.** Some tools are a copy in both `readonly` and `high` — the same name, schema and handler, because the operation only reads: the object reads `Get<Type>` (one per type, `part: source | metadata` where the type has a source) and `GetUnitTestResult`. The rule:

- `readonly` without `high` (`--set ro`) → the tool comes from `readonly`.
- `readonly` + `high` (`--set rw`) → the tool appears **once**, from `high`.

`ReadOnlyHandlersGroup` enforces this itself, whatever dedup strategy is passed — a strategy decides about differently named tools, and one server cannot register two tools under one name. The launcher and `HandlerExporter` both hand the group the names of the exposed high tools.

### Prompts

With `--tool-prompts=on` (off by default since 26.6.0) each binary lists up to nine operation
prompts beside its tools, built from the tools the binary lists
(after applying the tool policy): a prompt lists the `object_type` values whose tools are all registered,
and a prompt with none left is not listed. Under `--set ro` those that change a development object are missing.
The lists per set and profile:
[PROMPTS.md](PROMPTS.md). On `BaseMcpServer` they need `toolPrompts: true`; `prompts: false` lists no prompt at all.

### Config File

A config file (`--conf`) chooses with `set` and `profile`, as the flags do. Its `exposition` key stops the start with
the sentence of its word.

## Generating Handler Documentation

### Generate Full List

```bash
npm run docs:tools
```

This generates:
- `docs/user-guide/AVAILABLE_TOOLS.md` (every core tool, the Debug group included: `--set rw`)
- `docs/user-guide/AVAILABLE_TOOLS_READONLY.md` (exactly what `mcp-abap-adt` and `-http` serve with `--set ro`, from `fullReadOnlyToolSet`)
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
| `HandlerRead` | The active class document, with every message (`GetMessageClass`). `part` may be left out: the type has `metadata` alone. | One active message: its number, text, self-explanatory and long-text flags, last changer and change time (`GetMessageClassMessage`); `detail` `full` adds the element, `raw` answers the class document. |
| `HandlerWrite` `create` | `package_name`, optional `description` and `master_language` (`CreateMessageClass`). | `msgtext`, optional `self_explanatory` and `description`, in an existing class (`CreateMessageClassMessage`); a number the class already holds is refused. |
| `HandlerWrite` `update` | The class's `description` (`UpdateMessageClass`). | `msgtext`, optional `self_explanatory` and `description`; a number the class lacks is created (`UpdateMessageClassMessage`). |
| `HandlerWrite` `delete` | The class with all its messages, after the deletion check (`DeleteMessageClass`). | One message; the class and its other messages stay (`DeleteMessageClassMessage`). A number the class does not hold is an error, and nothing is written. |
| `HandlerWrite` `delete_check` | Whether the class can be deleted (`object_name`); nothing is changed. | — (a message has no deletion check) |

`transport_request` is needed for a transportable class. The writes take and
release their own locks, so `lock_handle` is refused and `HandlerWrite` `lock` offers
neither type. `HandlerWrite` `update` and `HandlerWrite` `delete` refuse by name, for every object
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
writes under a held lock behind compact's `HandlerWrite` `update` with `lock_handle`, and the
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

1. **Production**: `--set ro`, the default. The server changes no development object, and it still runs code: what a
   program writes is bounded by the authorizations of the SAP user and by the program. Where no code may run,
   [deny the runs and the debugger](../MIGRATION-26.6.md#ro-runs-code-for-who-used-a--ro-package), and give the SAP
   user no authorization for them
2. **Development**: `--set rw`
3. **Single-step work** (lock, write under the lock, unlock): the compact command with `--set rw` — and
   keep a lock short: releasing what `HandlerWrite` `lock` took is the caller's job
4. **Debugging**: the debugger is in both sets of every binary. A breakpoint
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
and a binary's launcher takes a family's two (`main({ toolSet, program, version })`, `toolSet` the pair
`coreToolSets` or `compactToolSetsOf(…)`); `--set` picks one of them:

- `fullToolSet` — `mcp-abap-adt`, `mcp-abap-adt-http` with `--set rw`. Its groups
  (`expositionGroups(['readonly', 'high', 'debug'])`, [src/lib/handlers/registry/expositionRegistry.ts](../../src/lib/handlers/registry/expositionRegistry.ts)):
  the non-readonly groups first (`high`, `debug`), so their tool names feed the readonly
  dedup; then `readonly` with `SystemHandlersGroup`; with `high` the run tools
  (`RuntimeRunHandlersGroup`) and the background-run tools; then search and, on stdio, every
  leftover-session tool. A set's `groups(context, transport)` builds the
  leftover-session group for `'stdio'` only.
- `fullReadOnlyToolSet` — the same with `--set ro`: `readonly`, `system`, search, the debugger, the run tools and the
  background-run tools, and on stdio every leftover-session tool.
- `compactToolSetOf({ readOnly, data, modify })` — `mcp-abap-adt-compact`, `-compact-http` with `--set rw`,
  with the halves' entry builders: both halves, the four `HandlerDebug*`
  tools, the background-run tools, on stdio every leftover-session tool; no search.
- `compactReadOnlyToolSetOf({ readOnly, data, run })` — the same with `--set ro`: the read-only half
  (`@mcp-abap-adt/compact-readonly-entries`), the run tools, the debugger, the background-run tools, on stdio every
  leftover-session tool.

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

Use `HandlerRead` with `part: "enhancements"` for one active program, include,
class or function group. Give the object type and its name, or give `objects`
with the type and name of each host. Use `include_nested: true` to read the
enhancements of a program's or function group's includes, and `max_includes`
to limit the walk. Neither the function group nor the walk lists the plug-ins
inside its function modules: read a module's own include by name, as an include
(`LZGROUPU01` for the first module of `ZGROUP`). The count must be a nonnegative integer and requires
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
`part: "source"` to read a source-code plug-in by name, and `part: "metadata"`
for the metadata of a plug-in or of a BAdI implementation: the objects it names
and, of a BAdI implementation, its implementations with their spot, BAdI
definition and implementing class. Use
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

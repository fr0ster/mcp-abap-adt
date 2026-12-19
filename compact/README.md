# @mcp-abap-adt/compact

The compact MCP server over **stdio** — the command that serves the compact tools, the four debugger tools, the
leftover sessions, background runs and batch mode (`HandlerBatch`). The read-only tools are also served by
[`@mcp-abap-adt/compact-ro`](https://www.npmjs.com/package/@mcp-abap-adt/compact-ro)
(`mcp-abap-adt-compact-ro`): the binary fixes the tool set (19.0.0), there is no `--exposition`.
Streamable HTTP is [`@mcp-abap-adt/compact-http`](https://www.npmjs.com/package/@mcp-abap-adt/compact-http)
(`mcp-abap-adt-compact-http`): the same tools, a package per transport.

## What compact is

A different decomposition of the same ABAP ADT surface: the **operation** is the
tool and the object moves into the arguments. Where the object-oriented surface has
`CreateClass`, `CreateDomain`, `CreateDdl` and so on, compact has one
`HandlerCreate` with `object_type`. A compact set of tool schemas.
Each `object_type` enum, and each tool's description, is the declared system type's: its
members are those the system type's ADT type table serves (22.0.0) — on cloud the writes offer
no `PROGRAM` and no `INCLUDE` — and a member outside them is refused naming the list, before
anything is sent. On cloud a write handler's schema offers only the properties its cloud members
take (23.0.0): `HandlerCreate` has no `program_name`, `application` or `include_name` there,
for example.

It exists for a host that **cannot build a retrieval pipeline of its own** — a small
context, no tool-RAG, no way to select tools per request — and must still drive ABAP
through MCP reliably. A consumer that does select per request has no use for it and should take `@mcp-abap-adt/lib` instead.

Use `HandlerRepository` for repository trees, recursive includes, DDIC structure and type lookup, inactive objects, transactions and ADT types. Use `HandlerVersionHistory` for historical version lists, content and diffs. See [Compact repository reads](../docs/user-guide/COMPACT_REPOSITORY_READS.md).

**The low set's analogue.** The low set left the full binaries in 19.0.0; its single-step operations are compact's: `HandlerCreate` (the create request alone — no validation, lock, write, check or activation; the object is created inactive with what the create carries; its schema lists only what the create sends; `UNIT_TEST` and `CDS_UNIT_TEST`, whose create is a chain, are refused — the full set serves `CreateUnitTest` and `CreateCdsUnitTest`), `HandlerLock`, `HandlerUpdate` with the `lock_handle` it answered (one request: the write alone, under your lock; `lock_handle` is required; for PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE, and for INCLUDE with `part: 'metadata'`, `source_code` is the whole metadata document, sent as given — read it with `HandlerGet` part `metadata`, change it, pass all of it back; `part` is taken by INCLUDE alone, `source` when absent; for SERVICE_BINDING the write is its publication request), `HandlerLock` `action: unlock`, `HandlerDeletionCheck` (the one deletion check, SAP's verdict as it came), `HandlerDelete` (one request: the deletion request alone, with no lock held on the object; a class include and `UNIT_TEST` are written empty by one `PUT` under your class lock's `lock_handle`), `HandlerCheckRun`, `HandlerValidate`, `HandlerActivate` (one request: one object of a type the per-object activation maps answers its verdict; every other call starts an activation run and answers `{ run_id }`; on a system whose discovery offers no activation runs (SAP_BASIS 751, 7.40) that call answers SAP's refusal, and a group activation there is `ActivateObjects` of the full set or `ActivateObjectLow` of the low handlers group), and `HandlerGet` — one request per part: `source` the source alone, `metadata` the metadata document alone (PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE have only `metadata`; a function module is named `GROUP|MODULE` or with `function_group_name`), and `object_structure` / `node_structure` / `virtual_folders` (a package's blank node structure is the empty listing with `blank`: an empty package, or no package of that name), and `activation_status` / `activation_results` (an activation run by its `run_id`: its status, then its messages — asking again until the status settles is yours), and `object_type` `UNIT_TEST` / `CDS_UNIT_TEST` (a unit-test run's result by its `run_id`, one request, as `HandlerUnitTestResult` / `HandlerCdsUnitTestResult` read it; the status is `HandlerUnitTestStatus` / `HandlerCdsUnitTestStatus`, asked until it says `FINISHED`). `HandlerDumpList` reads one page per call (`top` 1 to 100, `to`): its `next_to` is the `to` of SAP's next link, and following it is yours; that page starts at the boundary second, inclusive, so match entries by `dump_id`. **Keeping a lock from `HandlerLock` short is your job:** the server releases nothing on its own clock — unlock as soon as the write is done. A session may hold locks of several objects at once, and every other call runs meanwhile; a second lock of the same object is SAP's to refuse, and its refusal reaches you as it is. The tool-by-tool table: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries).

**Message classes.** `object_type` `MESSAGE_CLASS` (the class, its description and every message)
and `MESSAGE_CLASS_MESSAGE` (one message, with `msgno`) are read with `HandlerGet` and written with
`HandlerCreate`, `HandlerUpdate` and `HandlerDelete`; `HandlerDeletionCheck` asks about a class.
Their updates, a message's create and delete and a class's delete run the full set's chain in one
call: they take and release their own locks (no `lock_handle`), and a class's delete makes the
deletion check first. See
[Message classes in compact](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md#message-classes-in-compact).

**Batch mode: `HandlerBatch`.** Every compact binary, `-ro` ones included, on every transport,
serves batch mode as one tool: `action: 'begin'` switches the server into batch mode, every call
none of whose requests depends on another's answer is then recorded (it answers nothing and takes
the next number, from 1), `action: 'end'` sends them all in one ADT batch envelope and leaves batch
mode whatever happens, and `action: 'answers'` with `number` or `numbers` reads each call's answer
by its number. A tool that builds a request from an earlier answer is refused; run such work as
phases, each its own batch — create (`HandlerCreate`), lock (`HandlerLock`),
write (`HandlerUpdate` with `lock_handle`), unlock (`HandlerLock` `action: unlock`). A batch holds one kind of
request — LOCK, UNLOCK or stateless, as its first recorded call decides; a call of another kind is
refused `batch_other_kind`: record it in the next batch. Every tool's description ends with one sentence saying how it behaves
in batch mode: recordable, recordable for the arguments it names, or run outside batch mode. Over Streamable HTTP `action: 'begin'`
runs inside a long session (`HandlerSession` `open` first); send its `state_handle` as the `state_handle` argument (or in the
`x-mcp-state-handle` header) on every call of the batch. See
[Batch Mode](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/BATCH_MODE.md).

**The long session: `HandlerSession`, Streamable HTTP only.** `mcp-abap-adt-compact-http` and
`mcp-abap-adt-compact-http-ro` serve one more tool, and declare an optional `state_handle` argument
on every tool: over Streamable HTTP each request is served by a new instance unless it carries the
`state_handle` of an open long session, and state (a lock, a batch, a debug session, a resource, a
run) is created only inside one — without it such a call is refused `long_session_required`. `HandlerSession` `action: 'open'` keeps an instance and its
SAP connection for every call that carries the `state_handle` it answers (no new connection, no
logoff between the calls); `action: 'close'` with that handle is refused `long_session_locked`
while any lock is held in the session — its own or a running script run's —, listing each locked
object with its `lock_handle` (unlock it with `HandlerLock` `action: 'unlock'`) or its `run`
(released when the run finishes or is stopped with `HandlerScriptStop`); nothing is stopped.
Without a lock it answers what the instance held (`{ "closed": true, "held": { "locks": 0,
"batch", "debug_session" } }`), then stops the session's script runs, logs off every SAP session
the instance owns, drops an open batch unsent, and discards its session resources and runs; the handle
then answers `state is not available`. A session never closed ends at the idle bound
(`--state-idle-minutes`, default 30). The model keeps its handles: there is no list tool. On stdio the
process is the long session; the HTTP binary serves neither:
[compact-http](https://www.npmjs.com/package/@mcp-abap-adt/compact-http).

## Why two library packages

Capability is decided by what you import, not by a flag a caller can pass. A tool
list assembled from `@mcp-abap-adt/compact-readonly-entries` has **no route to a write
handler in its module graph** — asserted against the graph, not against a list of
names, in `compact/src/__tests__/compactCapabilitySplit.test.ts`. The read-only
half depends on `@mcp-abap-adt/lib/handlers/read`; the modifying half on
`@mcp-abap-adt/lib/handlers/write`.

Note what this is not: both halves depend on `@mcp-abap-adt/lib`, so this is not a
smaller install, and it is not a sandbox — code that deliberately reaches into
`lib` can still call anything. It is a facade that offers no way to write.

## Running it

```bash
npm install -g @mcp-abap-adt/compact
mcp-abap-adt-compact --system-type=<onprem|cloud> # stdio: the compact tools, the debugger tools, leftover sessions, background runs
mcp-abap-adt-compact --version

npm install -g @mcp-abap-adt/compact-ro
mcp-abap-adt-compact-ro --system-type=<onprem|cloud> # read-only tools and the leftover-session list
```

For partial source reads, `HandlerGetPartial` summarizes the object, browses
its elements, and retrieves selected code. See [Source Parts](../docs/user-guide/SOURCE_PARTS.md#compact-tools).
`HandlerUpdatePartial` changes a part by a unified diff of what was read, under
the lock `HandlerLock` took (`FUNCTION_INCLUDE` for a function group's include).
See [Changing a part](../docs/user-guide/SOURCE_PARTS.md#compact-handlerupdatepartial).

**The binary fixes the tool set.** `mcp-abap-adt-compact` serves the compact tools (every access, which
is what a local server gives), the four debugger tools, the debugger batch (`HandlerDebugBatch`),
the leftover-session list and logoff, the background-run tools and `HandlerBatch`. `mcp-abap-adt-compact-ro` serves the read-only tools — the reads, searches,
where-used, checks and validations, the unit-test status and result reads, the profiler list and
view, the dump list and view, the service-binding type list, the abapGit reads (`HandlerAbapGitGet`) — with the background-run tools, `HandlerBatch` and the
leftover-session list. `HandlerGetData` requires `--enable-data-tools`. `--exposition`
(`ro`, `rw`, `debug`, any word) and a config file's `exposition` stop the start with a sentence
naming the binary to install instead, e.g. *--exposition is gone (19.0.0): the binary fixes its tool
set, so remove it; the compact tools that change nothing are served by `mcp-abap-adt-compact-ro`
(`@mcp-abap-adt/compact-ro`)*.

**Leftover sessions.** `HandlerLeftoverSessionList` is served by `mcp-abap-adt-compact` and
`mcp-abap-adt-compact-ro`; `HandlerLeftoverSessionLogoff` by `mcp-abap-adt-compact` alone (a logoff
releases every lock a session holds) — the SAP sessions a killed server process left open (and
the locks in them), listed or logged off by the user, only the caller's own; no tool resumes one: a stdio server takes up the one leftover session of its
destination at its start:
[Leftover SAP sessions](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/README.md#leftover-sap-sessions-of-a-killed-process). They are stdio's: `-compact-http`
(and its `-ro`) serve none and write no session file, since one such server holds the sessions of
many users.

**Background runs, in `mcp-abap-adt-compact`.** `HandlerProfileRun` takes `background: true` (no default):
the call answers at once with a `run_handle`, and the run goes on in an ABAP session of its own
until SAP answers — it cannot be cut. `HandlerBackgroundRunGet`, `HandlerBackgroundRunList` and
`HandlerBackgroundRunDiscard` read, list and remove the long session's own runs (16 running at once
at most; answers kept in the server's memory until discarded or the session ends):
[Background runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/README.md#background-runs-of-a-class-or-a-program).

**The debugger, always in `mcp-abap-adt-compact`, never in `-ro`.** Four tools, each for ABAP
and AMDP (`kind: abap|amdp`); every call sends one SAP request, the one its `operation` names,
and the consumer chains the calls: `HandlerDebugBreakpoints` (breakpoints and watchpoints),
`HandlerDebugSession` (check, listen with the caller's `hold_seconds`, stop the listener, attach,
detach, terminate, settings; AMDP start, events, stop, delete a debuggee; `end`, which logs off
the debug state and ends its handle), `HandlerDebugStep`
(the steps, run or jump to a line, the stack position) and `HandlerDebugMaintain` (stack,
variables, child variables, memory sizes, a snapshot, set a value; an AMDP data preview). The
first call that opens the debug state answers its `state_handle`. In user mode a
breakpoint catches every request of the request user (the connected SAP user unless another
is named): where that must not be possible, install `mcp-abap-adt-compact-ro`. What a debug session is, what keeps it
alive on each transport and what ends it: [Debugger](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/DEBUGGER.md).

Configuration — the destination, authentication, the login — is the same as
`mcp-abap-adt`'s, because the launcher is the same one: this command passes the
compact tool set (`compactToolSetOf` of `@mcp-abap-adt/lib/tool-set`, with the two
halves' entry builders) to the stdio `main` of `@mcp-abap-adt/server-runtime` — the one
`mcp-abap-adt` runs —, and nothing else. It depends on no other server package (not on
`@mcp-abap-adt/core`).

**RFC and SNC** work here exactly as in the full server, and need the same: the SAP NW RFC library when the server runs (SAP GUI's 64-bit `sapnwrfc.dll` in `System32` on Windows, else the SAP NW RFC SDK). The RFC module comes prebuilt for Linux x64 (glibc), Windows x64 and macOS ARM64, and `npm install` compiles nothing. Check it is there with `npm ls -g @mcp-abap-adt/sap-rfc-lite`. Steps: [RFC Setup](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/RFC_SETUP.md); every variant: [Installation variants](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/INSTALLATION.md#installation-variants).

The tool page is generated from the built packages: `docs/AVAILABLE_TOOLS.md`
(`npm run docs:tools`).

## Licence

AGPL-3.0-only. See LICENSE.

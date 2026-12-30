# @mcp-abap-adt/compact

The compact MCP server over **stdio**: one tool per operation, the object type in the arguments.
`--set ro` (the default) changes no development object, `--set rw` does; `--profile` says what the model sees, `tiny`
when not given. See [Three layers](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).
Streamable HTTP is [`@mcp-abap-adt/compact-http`](https://www.npmjs.com/package/@mcp-abap-adt/compact-http)
(`mcp-abap-adt-compact-http`): the same tools, a package per transport.

## What compact is

A different decomposition of the same ABAP ADT surface: the **operation** is the
tool and the object moves into the arguments. Where the object-oriented surface has
`CreateClass`, `CreateDomain`, `CreateDdl` and so on, compact has one
`HandlerWrite` `create` with `object_type`. A compact set of tool schemas.
Each `object_type` enum, and each tool's description, is the declared system type's: its
members are those the system type's ADT type table serves (22.0.0) — on cloud the writes offer
no `PROGRAM` and no `INCLUDE` — and a member outside them is refused naming the list, before
anything is sent. On cloud a write handler's schema offers only the properties its cloud members
take (23.0.0): `HandlerWrite` `create` has no `program_name`, `application` or `include_name` there,
for example.

It exists for a host that **cannot build a retrieval pipeline of its own** — a small
context, no tool-RAG, no way to select tools per request — and must still drive ABAP
through MCP reliably. A consumer that does select per request has no use for it and should take `@mcp-abap-adt/lib` instead.

Use `HandlerSearch` to find objects and code, read where-used lists, package trees, transports and the ABAP keyword documentation, browse the repository by facets, and for repository trees, DDIC structure and type lookup, inactive objects and ADT types. Use `HandlerRead` parts `versions`, `version_source` and `version_diff` for historical version lists, content and diffs. See [Compact repository reads](../docs/user-guide/COMPACT_REPOSITORY_READS.md).

**The low set's analogue.** The low set left the full binaries in 19.0.0; its single-step operations are compact's: `HandlerWrite` `create` (the create request alone — no validation, lock, write, check or activation; the object is created inactive with what the create carries; its schema lists only what the create sends; `UNIT_TEST`, whose create is a chain, is refused — the full set serves `CreateUnitTest`; a `CDS_UNIT_TEST` create is its final class's create alone, and its tests go in through `HandlerWrite` `lock` of the class, `update` with the `lock_handle`, `unlock` and `activate`), `HandlerWrite` `lock`, `HandlerWrite` `update` with the `lock_handle` it answered (one request: the write alone, under your lock; `lock_handle` is required; for PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE, and for INCLUDE with `part: 'metadata'`, `source_code` is the whole metadata document, sent as given — read it with `HandlerRead` part `metadata`, change it, pass all of it back; `part` is taken by INCLUDE alone, `source` when absent; for SERVICE_BINDING the write is its publication request), `HandlerWrite` `action: unlock`, `HandlerWrite` `delete_check` (the one deletion check, SAP's verdict as it came), `HandlerWrite` `delete` (one request: the deletion request alone, with no lock held on the object; a class include and `UNIT_TEST` are written empty by one `PUT` under your class lock's `lock_handle`), `HandlerCheckRun`, `HandlerWrite` `validate`, `HandlerWrite` `activate` (one request: one object of a type the per-object activation maps, or parts of one class alone, answers its verdict; every other call starts an activation run and answers `{ run_id }`; on a system whose discovery offers no activation runs (SAP_BASIS 751, 7.40) that call answers SAP's refusal, and a group activation there is `ActivateObjects` of the full set or `ActivateObjectLow` of the low handlers group), `HandlerWrite` `activation_status` / `activation_results` (an activation run by its `run_id`: its status, then its messages — asking again until the status settles is yours), and `HandlerRead` — one request per part: `source` the source alone, `metadata` the metadata document alone (PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE have only `metadata`; a function module is named alone in `object_name`, its group, when given, in `parent_name`), and `object_structure`; a package's virtual folders are `HandlerSearch` `browse`. A unit-test run's result by its `run_id` is `HandlerTest` `unit_result` / `cds_result`, one request; its status is `unit_status` / `cds_status`, asked until it says `FINISHED`. `HandlerFeed` with `action: "list"` reads one page per call (`top` 1 to 100, `to`): its `next_to` is the `to` of SAP's next link, and following it is yours; that page starts at the boundary second, inclusive, so match entries by `dump_id`. `action: "view"` reads one dump or SAP Gateway error by the link its list row gives (`link`: a `dump_id` or a `detailUri`), or a Gateway error by its `opid` and `detail_kind`. **Keeping a lock from `HandlerWrite` `lock` short is your job:** the server releases nothing on its own clock — unlock as soon as the write is done. A session may hold locks of several objects at once, and every other call runs meanwhile; a second lock of the same object is SAP's to refuse, and its refusal reaches you as it is. The tool-by-tool table: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries).

**Message classes.** `object_type` `MESSAGE_CLASS` (the class, its description and every message)
and `MESSAGE_CLASS_MESSAGE` (one message, with `msgno`) are read with `HandlerRead` and written with
`HandlerWrite` `create`, `HandlerWrite` `update` and `HandlerWrite` `delete`; `HandlerWrite` `delete_check` asks about a class.
Their updates, a message's create and delete and a class's delete run the full set's chain in one
call: they take and release their own locks (no `lock_handle`), and a class's delete makes the
deletion check first. See
[Message classes in compact](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md#message-classes-in-compact).

**Batch mode: `HandlerBatch`.** Every compact binary, on every transport,
serves batch mode as one tool: `action: 'begin'` switches the server into batch mode, every call
the batch table lists is then recorded (it answers nothing and takes the next number, from 1),
`action: 'end'` sends them all in ADT batch envelopes (at most 100 parts each by default) and
leaves batch mode whatever happens, and `action: 'answers'` with `number` or `numbers` reads each
call's answer by its number. A call's own chain (a later request built from an earlier answer)
is the server's: each later step goes in a later envelope of `end`. Calls that need each other's
answers are the caller's to order; a call the table does not list is refused; run such work as
phases, each its own batch — create (`HandlerWrite` `create`), lock (`HandlerWrite` `lock`),
write (`HandlerWrite` `update` with `lock_handle`), unlock (`HandlerWrite` `action: unlock`). Calls are recorded in the
order made, whatever their kind: the server checks nothing between them, and adt-clients sends
consecutive requests of one session type in one envelope, the next run in the next. SAP's answer
to each request comes back under its call's number as SAP sent it. Over Streamable HTTP `action: 'begin'`
runs inside a long session (`HandlerSession` `open` first); send its `state_handle` as the `state_handle` argument (or in the
`x-mcp-state-handle` header) on every call of the batch. See
[Batch Mode](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/BATCH_MODE.md).

**The long session: `HandlerSession`, Streamable HTTP only.** `mcp-abap-adt-compact-http`
serves one more tool, and declares an optional `state_handle` argument
on every tool: over Streamable HTTP each request is served by a new instance unless it carries the
`state_handle` of an open long session, and state (a lock, a batch, a debug session, a resource, a
run) is created only inside one — without it such a call is refused `long_session_required`. `HandlerSession` `action: 'open'` keeps an instance and its
SAP connection for every call that carries the `state_handle` it answers (no new connection, no
logoff between the calls); `action: 'close'` with that handle is refused `long_session_locked`
while any lock is held in the session — its own or a running script run's —, listing each locked
object with its `lock_handle` (unlock it with `HandlerWrite` `action: 'unlock'`) or its `run`
(released when the run finishes or is stopped with `HandlerScript` `action: 'stop'`); nothing is stopped.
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
mcp-abap-adt-compact --system-type=<onprem|cloud>                          # --set ro --profile tiny, the defaults
mcp-abap-adt-compact --system-type=<onprem|cloud> --set rw --profile full  # every compact tool in the model's list
mcp-abap-adt-compact --version
```

For partial source reads, `HandlerRead` part `outline` summarizes the object and browses
its elements, and part `elements` retrieves selected code. See [Source Parts](../docs/user-guide/SOURCE_PARTS.md#compact-tools).
`HandlerWrite` `update` with `part: "edits"` changes a part by a unified diff of what was read, under
the lock `HandlerWrite` `lock` took (`FUNCTION_INCLUDE` for a function group's include).
See [Changing a part](../docs/user-guide/SOURCE_PARTS.md#compact-handlerupdatepartial).

**What it serves.** `--set rw` serves every compact tool, the debugger and its batch, the leftover-session list and
logoff, the background-run tools and `HandlerBatch`. `--set ro` leaves out those that change a development object:
create, update, delete, lock, activate, the transport writes (`HandlerTransport`) and the abapGit writes. `HandlerGetData` comes only with
`--enable-data-tools`. The tools one by one: [the tool page](https://github.com/fr0ster/mcp-abap-adt/blob/main/compact/docs/AVAILABLE_TOOLS.md). There
is no `--exposition`: it, or a config file's `exposition`, stops the start with a sentence naming the parameters to use.

**Leftover sessions.** `HandlerSession` `leftover_list` and `leftover_logoff` (a logoff
releases every lock a session holds) — the SAP sessions a killed server process left open (and
the locks in them), listed or logged off by the user, only the caller's own; no tool resumes one: a stdio server takes up the one leftover session of its
destination at its start:
[Leftover SAP sessions](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/README.md#leftover-sap-sessions-of-a-killed-process). They are stdio's: `-compact-http`
serves its `HandlerSession` with `open` and `close` alone and writes no session file, since one such server holds the sessions of
many users.

**Background runs, in `mcp-abap-adt-compact`.** `HandlerRun`'s `run` takes `background: true` (no default):
the call answers at once with a `run_handle`, and the run goes on in an ABAP session of its own
until SAP answers — it cannot be cut. `HandlerScript`'s actions `run_get`, `run_list` and
`run_discard` read, list and remove the long session's own runs (16 running at once
at most; answers kept in the server's memory until discarded or the session ends):
[Background runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/README.md#background-runs-of-a-class-or-a-program).

**The debugger, under both sets.** One tool, `HandlerDebug`, for ABAP
and AMDP (`kind: abap|amdp`); every call sends one SAP request, the one its `action` names,
and the consumer chains the calls: breakpoints and watchpoints; the session (check, listen with
the caller's `hold_seconds`, stop the listener, attach, detach, terminate, settings; AMDP start,
events, stop, delete a debuggee; `end`, which logs off the debug state and ends its handle); the
steps (run or jump to a line, the stack position); the reads and changes at the stop (stack,
variables, child variables, memory sizes, a snapshot, set a value; an AMDP data preview); and
the debugger batch (`batch_begin`, `batch_end`, `batch_answers`). The
first call that opens the debug state answers its `state_handle`. In user mode a
breakpoint catches every request of the request user (the connected SAP user unless another
is named): where that must not be possible, deny it (`--deny-actions='HandlerDebug*'`). What a debug session is, what keeps it
alive on each transport and what ends it: [Debugger](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/DEBUGGER.md).

Configuration — the destination, authentication, the login — is the same as
`mcp-abap-adt`'s, because the launcher is the same one: this command passes the
compact tools (`compactToolSetsOf` of `@mcp-abap-adt/lib/tool-set`, with the two
halves' entry builders) to the stdio `main` of `@mcp-abap-adt/server-runtime` — the one
`mcp-abap-adt` runs —, and nothing else. It depends on no other server package (not on
`@mcp-abap-adt/core`).

**RFC and SNC** work here exactly as in the full server, and need the same: the SAP NW RFC library when the server runs (SAP GUI's 64-bit `sapnwrfc.dll` in `System32` on Windows, else the SAP NW RFC SDK). The RFC module comes prebuilt for Linux x64 (glibc), Windows x64 and macOS ARM64, and `npm install` compiles nothing. Check it is there with `npm ls -g @mcp-abap-adt/sap-rfc-lite`. Steps: [RFC Setup](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/RFC_SETUP.md); every variant: [Installation variants](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/INSTALLATION.md#installation-variants).

The tool page is generated from the built packages: `docs/AVAILABLE_TOOLS.md`
(`npm run docs:tools`).

## Licence

AGPL-3.0-only. See LICENSE.

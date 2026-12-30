# @mcp-abap-adt/compact-http

The compact MCP server for SAP ABAP ADT over **Streamable HTTP**: one tool per operation, the object in
`object_type` — a short list instead of hundreds of tools, for a host that cannot build a retrieval pipeline
of its own.

It is [`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http)'s launcher — the one in
[`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the
compact tool set and nothing else: the same options, the same credentials, the same failures and
shutdown as `mcp-abap-adt-http`; only the tools differ.
`--set ro` (the default) changes no development object, `--set rw` does; `--profile` says what the model sees, `tiny`
when not given: [Three layers](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions). stdio is
[`@mcp-abap-adt/compact`](https://www.npmjs.com/package/@mcp-abap-adt/compact). It depends on no other server package
(not on `@mcp-abap-adt/http`, not on `@mcp-abap-adt/core`) and serves no destination and no login;
`@mcp-abap-adt/auth-broker` and `auth-stores` come with `server-runtime` but are never loaded.

## Running it

```bash
npm install -g @mcp-abap-adt/compact-http
mcp-abap-adt-compact-http --host=127.0.0.1 --port=3000 --system-type=onprem # --set ro --profile tiny, the defaults
mcp-abap-adt-compact-http --port=3000 --system-type=onprem --set rw --profile full   # every compact tool in the model's list
mcp-abap-adt-compact-http --help                     # every option, from this binary's table
```

There is no `--transport`: a binary is its transport.

**The low set's analogue.** The low set left the full binaries in 19.0.0; its single-step operations are compact's: `HandlerWrite` `lock`, `HandlerWrite` `update` with the `lock_handle` it answered (one request: the write alone, under your lock; `lock_handle` is required; for PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE, and for INCLUDE with `part: 'metadata'`, `source_code` is the whole metadata document, sent as given; `part` is taken by INCLUDE alone, `source` when absent), `HandlerWrite` `action: unlock`, `HandlerWrite` `delete_check` (the one deletion check, SAP's verdict as it came), `HandlerWrite` `delete` (one request: the deletion request alone, with no lock held on the object; a class include and `UNIT_TEST` are written empty by one `PUT` under your class lock's `lock_handle`), `HandlerCheckRun`, `HandlerWrite` `validate`, `HandlerWrite` `activate` (one request: one object of a type the per-object activation maps, or parts of one class alone, answers its verdict; every other call starts an activation run and answers `{ run_id }`; on a system whose discovery offers no activation runs (SAP_BASIS 751, 7.40) that call answers SAP's refusal, and a group activation there is `ActivateObjects` of the full set or `ActivateObjectLow` of the low handlers group), and `HandlerGet` — one request per part: `source` the source alone, `metadata` the metadata document alone (PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE have only `metadata`; a function module is named `GROUP|MODULE` or with `function_group_name`), and `object_structure` / `node_structure` / `virtual_folders` (a package's blank node structure is the empty listing with `blank`: an empty package, or no package of that name), and `activation_status` / `activation_results` (an activation run by its `run_id`: its status, then its messages — asking again until the status settles is yours), and `object_type` `UNIT_TEST` / `CDS_UNIT_TEST` (a unit-test run's result by its `run_id`, one request, as `HandlerUnitTestResult` / `HandlerCdsUnitTestResult` read it; the status is `HandlerUnitTestStatus` / `HandlerCdsUnitTestStatus`, asked until it says `FINISHED`). **Keeping a lock from `HandlerWrite` `lock` short is your job:** the server releases nothing on its own clock — unlock as soon as the write is done. The tool-by-tool table: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries).

**Credentials** come only from each request's `x-sap-*` headers — `x-sap-url`, `x-sap-client`, and `x-sap-jwt-token` or `x-sap-login` with `x-sap-password`; nothing is stored, shared or cached across requests. Held state (a debug session, a batch, a lock taken with `HandlerWrite` `lock`, a read envelope, a resource, a run) lives only inside a long session (`HandlerSession` `action: 'open'`; 26.5.1) and is reached again with its `state_handle` on the pooled instance that holds it: send it as the `state_handle` argument, which every tool of this binary declares (or in the `x-mcp-state-handle` header; when both are sent, the header wins). A call that would create state without it is refused `long_session_required`, nothing sent. `HandlerWrite` `lock` inside the session answers the same handle, and `HandlerWrite` `update`, `HandlerWrite` `update` with `part: "edits"`, `HandlerWrite` `delete` of a class include and `HandlerWrite` `action: unlock` under that lock send it — without it they reach another instance and are refused, sending nothing. A request with another credential (a renewed token, a new user and password) works on the held instance too: its SAP session and its locks are kept, and the new credential is put in force for its next sends; what SAP answers to it reaches the caller as it came. A request without credential headers is answered `400`; so is one
carrying `x-mcp-destination` (destinations are served only by `mcp-abap-adt`, stdio).

**The long session: `HandlerSession`.** Every request is served by a new instance unless it
carries the `state_handle` of an open long session. `HandlerSession` `action: 'open'` keeps an
instance and its SAP connection and answers `{ "state_handle": "…" }`: every call carrying it runs
on that instance, on its held SAP session — no new connection, no `systeminformation` lookup, no
logoff between the calls; a call without it runs on a new instance. Opened with the handle of an
open session, it answers that same handle and keeps what is held; opened without one, it is a new
instance with a handle of its own.
`action: 'close'` with the handle is refused `long_session_locked` while any lock is held in the
session — its own (`HandlerWrite` `lock`) or one a script run still running in it took or is taking —:
nothing is stopped, and the answer lists each locked object (`object_type`, `object_name`,
`function_group_name` where given) with its `lock_handle` (unlock it with `HandlerWrite` `action: 'unlock'`, those fields and the `state_handle`) or its `run` (released when that run
finishes or is stopped with `HandlerScript` `action: 'stop'`). Without a lock it answers `{ "closed": true,
"held": { "locks": 0, "batch": …, "debug_session": … } }` (`locks` always 0, kept for the shape),
and once that answer is written the instance leaves the pool and is closed: every script run of
the session is stopped, every SAP session it owns is logged off; an open batch and its recorded
calls are dropped unsent; the MCP server closes. The handle then answers
`state is not available` at once; the close awaits each logoff's write and its answer, with no
timer of the server's. Close without a handle, or with an unknown one, answers `state is not
available`. A session never closed ends at the idle bound (`--state-idle-minutes`, default 30)
between two calls: its state ends and every SAP session of the instance is logged off. The end of a session also discards its session resources and stops its runs. There is no list tool: the model keeps its handles.
The handle is a bearer secret — the server does not identify the caller. `HandlerSession` changes
nothing in the system, so both sets serve it; in batch mode it runs at
once and is never recorded — open leaves the batch open, close drops it.

**What it serves.** `--set rw` serves every compact tool, the debugger and its batch, the background-run tools,
`HandlerBatch` and the long session (`HandlerSession`); `--set ro` leaves out those that change a development object.
`HandlerGetData` comes only with `--enable-data-tools`. There is no `--exposition`: it, or a config file's `exposition`,
stops the start with a sentence naming the parameters to use. No leftover-session action (`HandlerSession` serves `open` and `close` here) and no runtime session file: one
server holds the sessions of many users, so those are `mcp-abap-adt-compact`'s; resuming
a SAP session here is yours to do if you hold what it takes, otherwise SAP ends it on its own
timeout: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#stdio-leftover-sap-sessions-of-a-killed-process). `HandlerRun`'s `run` takes `background: true`: the call answers at once with a `run_handle` and
the run goes on in an ABAP session of its own; `HandlerScript`'s actions `run_get`,
`run_list` and `run_discard` read, list and remove the long
session's own runs (a `background: true` needs one): [Background runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/README.md#background-runs-of-a-class-or-a-program). A breakpoint catches every request of the connected SAP user; where that must not be
possible, deny it (`--deny-actions='HandlerDebug*'`): [Debugger](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/DEBUGGER.md).

## Licence

AGPL-3.0-only. See LICENSE.

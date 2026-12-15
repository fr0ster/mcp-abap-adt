# Stateful ADT Session Flow

This guide describes which ADT requests go in a **stateful** ABAP session, and
which do not. It is about protocol behaviour, not about session files.

## The window

**Only `LOCK` and `UNLOCK` are sent stateful; writes under a lock and activation go
stateless.** Everything else — reads, searches, runs, where-used, checks — runs
stateless too. It is decided by `@mcp-abap-adt/adt-clients` (31.1), not by the server:

| Request | Session | Context cookie (`sap-contextid`) |
|---|---|---|
| `POST …?_action=LOCK&accessMode=MODIFY` | stateful | opened by SAP's answer, kept in the jar |
| `PUT …?lockHandle=<handle>` (the write) | stateless | not sent: the lock handle carries the write |
| `POST …?_action=UNLOCK&lockHandle=<handle>` | stateful | sent: the `UNLOCK` reaches the context the `LOCK` opened |
| `POST /sap/bc/adt/activation` | stateless | not sent |
| every other request | stateless | not sent |

The write running outside the lock's context is what Eclipse does (an ADT capture of
2026-08-31: every lock and unlock in the stateful "enqueue" session, the `PUT` and the
reads around it stateless). An `UNLOCK` sent stateless releases nothing and still
answers `200` (inferred from adt-clients' own comment on the message-class unlock, "an
unlock sent that way does not reach the session holding the handles"; not measured here),
which is why it goes stateful.

## How a request is marked

adt-clients sets the connection's session type around the one request
(`inStatefulSession`, or `setSessionType('stateful')` with a `finally` that sets it
back to `'stateless'`), and `@mcp-abap-adt/connection` marks the request
`stateful` from it. Each wire says it its own way: HTTP sends
`x-sap-adt-sessiontype: stateful` and the context cookie, BASIS 7.40's legacy wire
drops the header, RFC routes the request to its stateful conversation. A
non-stateful request never carries the context cookie.

`sap-adt-connection-id` (the connection's) and `sap-adt-request-id` (fresh per
request) are written by the connection on every request; nothing in the server sets
them. No tool takes a `session_id` or `session_state` (removed in 19.0.0): a tool cannot
reach into the connection's session.

## Across tool calls

- **The long session, on every transport** (since 26.5.1): every call runs in a long session,
  and every piece of state a call creates and the next call uses — a lock, a batch, a debug
  session, a read envelope, a session resource, a script or background run — is that session's:
  on stdio the process, over Streamable HTTP the session
  `SessionOpen` opens. Each long session has a session key (128 random bits, never shown, never
  reused); the stores keep the state under it, and a new session inherits nothing, whatever its
  SAP user. Over Streamable HTTP a call that would create state without a long session's
  `state_handle` is refused `long_session_required`, nothing sent. A lock or SAP session used and
  released inside one call is not such state and needs no long session.

- **Read envelopes** (the core binaries) hold no SAP session: recording sends nothing, and
  execution sends every recorded read stateless, whatever the connection's session type. An open
  envelope is held state of its long session (`InstanceEnvelopes`, a `StatePart`, keyed by the
  session key alone): the session's close, the pool letting it go and the idle bound let it go,
  nothing sent.

- **One main flow per instance**: the calls of one MCP session that work on its
  connection run one after another, whatever the client sends at once — the server
  enforces it, so no call is sent inside another call's window. Every send on the
  instance's connection is in the order; a background run, a listed long read and the
  debugger tools that work on the debugger's own connections are outside it.
- **Compact `HandlerLock` → `HandlerUpdate { lock_handle }` → `HandlerLock` `action: unlock`**: on
  stdio, where the connection lives across calls, the lock stays in the
  session between the calls — the consumer's choice. Every call between them is
  stateless; the `UNLOCK` reaches the lock's context. A session may hold locks of several objects at
  once; a second lock of the same object is SAP's to refuse, and that refusal reaches the caller as
  it is. At the latest the instance's
  logoff ends it (a logoff releases the session's locks). Over Streamable HTTP every
  request is an MCP session of its own, so a long session carries the chain: `SessionOpen` (compact
  `HandlerSession` `open`) first, then compact `HandlerLock` with its `state_handle` holds the lock
  in that session and answers the same handle (without a handle the lock is refused
  `long_session_required`, nothing sent);
  `HandlerUpdate`, `HandlerUpdatePartial`, `HandlerDelete` of a class include and `HandlerLock` `action: unlock` under that lock send it as
  the `state_handle` argument (every tool of the Streamable HTTP binaries declares it; or in the
  `x-mcp-state-handle` header, which wins when both are sent)
  and reach the SAP session that holds the lock — without it they reach another instance and are
  refused, sending nothing. A request on the handle works on the held connection with its own
  credential: a changed credential (a renewed token, a new basic pair) is the same user, its sends
  carry the new credential in the same SAP session, and the locks stay held; a credential that is
  not right is SAP's to answer, and its refusal reaches the caller as it came. The connection is
  replaced only when SAP ended the session (a timeout, a logoff, an administrator), and the
  instance then holds that session's locks no more. The hold ends at the `UNLOCK`, or with the
  instance's logoff (a long session's close, the idle bound). Compact `HandlerUpdate` is the write alone and
  always takes the `lock_handle`.
- **The long session (Streamable HTTP)**: `SessionOpen` (compact `HandlerSession`
  `action: 'open'`) holds the instance in the pool and answers its `state_handle`; every call
  carrying it runs on that instance's connection, in its one main flow — one SAP session, one
  `systeminformation` lookup, no logoff between the calls; the calls stay stateless except a
  lock's `LOCK` and `UNLOCK`, as on stdio. `SessionClose` (`action: 'close'`) is refused
  (`long_session_locked`) while a lock is held in the session — the instance's own, or one a script
  run still running in it took: an object was locked for a change. The answer lists each object
  (`object_type`, `object_name`) with its `lock_handle` (the session's own: unlock it with its tool
  and the `state_handle`) or its `run` (released when that run finishes or is stopped); nothing is
  stopped and the session goes on. Otherwise it answers what the instance held, then the pool
  takes it out of its index and runs the instance close: every script run of the session stopped
  (`stopped_by: 'session_closed'`; its unread answer is not kept, and its task's route goes with the
  session, so a `tasks/get` answers not found), every connection it owns logged off — awaited to
  each logoff's answer, no timer —, an open batch dropped unsent, the MCP server closed; the handle
  then answers `state is not available`.
  A session never closed ends at the idle bound: its state ends and every connection of the
  instance is logged off. Its end also discards its session resources and stops and discards its
  runs. Each long session is its own instance
  with its own handle; the model keeps its handles (no list tool).
- **A tool call cannot be cancelled**: a client's cancel aborts nothing — the call
  runs to its end; no logoff, no new session. The client's close (stdio) and the
  process shutdown log the instance's sessions off at once — the locks go with them —
  and interrupt its calls; over Streamable HTTP a dropped request closes nothing.
- **A reopen only when SAP lost the session**: stdio keeps its connection for the
  instance's life.
- **The debugger's session is its own**: a debug session opens connections of its
  own, stateful for their life (the program run of a start excepted: a stateless
  connection), and ends them with the debug session.
- **Batch mode sends LOCK and UNLOCK in envelopes of their own**: a recorded call's
  `LOCK` or `UNLOCK` is marked stateful in the batch (the recorder forwards the
  member's `setSessionType` to adt-clients' `AdtBatchConnection`, touching no
  connection); at the batch's end, `execute()` sends each run of LOCK / UNLOCK parts as a
  stateful envelope and every other run stateless, on the instance's connection in
  force then — reached through the batch's late-bound target
  (`src/lib/batch/lateBound.ts`), which forwards the session type to it — and sets
  that connection back to the session type it had before the batch, on every path.
  See [Batch Mode](../user-guide/BATCH_MODE.md).

## Common pitfalls

- **Two calls at once on one connection**: the session type is the connection's while
  a `LOCK` or an `UNLOCK` is in flight; a read sent alongside would go stateful and an
  `UNLOCK` stateless (both seen against the stand-in without the main flow). The
  server's main flow keeps the calls of one instance apart; code that shares a
  connection outside it must do the same.
- **A missing `lockHandle` or `corrNr`** on the write.

Every site that changes a session type is listed in `tools/stateful-sites.json`
with the window it opens and where the connection returns to stateless — batch mode
included: the late-bound target's `setSessionType` (its declaration and its forward
to the connection in force) and the recorder's forward to the batch connection
(`src/lib/batch/lateBound.ts`, `src/lib/batch/recorder.ts`), beside adt-clients'
own `AdtBatchConnection` rows, whose envelopes the server's batch mode now sends.

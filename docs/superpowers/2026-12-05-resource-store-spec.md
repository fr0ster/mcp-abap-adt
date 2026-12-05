# Spec: server state follows its rules (26.5.1)

Goal: `2026-12-05-resource-store-goal.md` (this directory). Rules: `AGENTS.md` (PR #434). Every
line answers the goal; nothing here adds a limit, a timer or an exception the owner did not give.
Decisions the owner confirmed on 2026-12-05 are marked *(owner)*.

Released as 26.5.1; PR #434's time-site scan and store compliance suite are completed against
this code and merged right after it, before the 26.5.1 tag (goal, Scope).

## 1. The long session, on every transport

| Transport | The long session | Begins | Ends |
|---|---|---|---|
| stdio | the process | its start | the process ends (client closes stdin, shutdown, kill) |
| SSE | the client's SSE session | its opening `GET` | the SSE connection closes |
| Streamable HTTP | the instance a `SessionOpen` holds | `SessionOpen` / compact `HandlerSession` `open` | `SessionClose`, or the idle bound (AGENTS.md exception) |

*(owner)* stdio and SSE get no `SessionOpen` and no `state_handle` argument; every call there is
inside its long session.

### 1.1 Lifetimes and identity

- **Session key.** Each long session gets, when it begins, a session key: an opaque value of
  128 random bits, never reused, never shown to a caller. Caller-visible state is stored under
  it *(owner: a key, not the handle text)*. The handle stays the one name a caller uses
  (Streamable HTTP: `state_handle` argument or `x-mcp-state-handle`); the server maps the handle
  of an open long session to its key, nothing else does.
- **Invariants.**
  1. A key lives exactly as long as its long session: it is minted when the session begins and
     retired when it ends; a retired key is never accepted again by any store.
  2. Ending one part of the state (a lock released, a debug session stopped, an envelope
     executed, a run ended) does not end the long session. A handle redraw inside
     `InstanceState` (held state emptied after an end request) does not change the key while the
     long session lasts.
  3. A new long session — a new process, an SSE reconnect, a new `SessionOpen` — gets a new
     key and inherits nothing: not the resources, runs or envelopes of an earlier one, whatever
     its SAP user.
- **Ending a long session** retires its key, then: its locks are released (logoff, as today), its
  envelopes and debug session end (as today), and every store is told to drop the key's state
  (§2.2): session resources discarded, script and background runs stopped and discarded.
- **SSE and the idle bound.** The idle bound (AGENTS.md exception) ends the long session's
  held SAP state — locks, debug session, envelopes — as today. On SSE the connection, and with it
  the long session, its key, its session resources and its kept run answers, stays until the
  connection closes: the exception names held SAP state, not the session, and nothing else ends
  by time. On Streamable HTTP the idle bound ends the long session (as today), so its resources
  and runs end with it.
- **stdio leftover SAP sessions** (AGENTS.md exception) are unchanged. An ended process's
  handles and key end with it; its SAP sessions stay recorded until SAP's timeout. The next
  process of the destination takes one up at start, or lists and logs it off; what it takes up
  (the SAP session and its locks) becomes state of the new process's long session, under the
  new key. Nothing else of the old process (resources, runs) survives.

### 1.2 Streamable HTTP: calls and handles

| The call | Its operation | Answer |
|---|---|---|
| no handle | creates no caller-visible state (§2.1) | runs as today |
| no handle | creates caller-visible state | refused `long_session_required`, nothing sent: "open a long session first (SessionOpen, or HandlerSession with action open) and pass its state_handle" |
| a handle naming no open long session (unknown, closed, ended) | any | the unavailable-state answer it gets today (`InstancePool`), unchanged; never run as a call without a handle |
| a handle of an open long session | any | runs inside that session |

The same for the argument and the header forms; a JSON-RPC batch carrying a handle stays
refused. The pool no longer keeps an instance implicitly because a call created state outside a
long session: that path cannot occur any more.

## 2. Caller-visible state

### 2.1 The operations that create it

Classified per tool **and per compact action**, declared on the handler entry (a
`createsState` property: `true`, or the set of actions that create state) and read by the HTTP
dispatch before anything is sent. The plan lists every entry from the registry; the classes:

- **lock acquisition**: every tool and compact action that answers a `lock_handle` to the
  caller (the low-level lock tools and their compact forms);
- **debugger start**: `DebugStart` and its compact form, and every form that begins a debug
  session;
- **read envelopes**: `CreateReadEnvelope` and the compact batch actions that open one;
- **resources**: `WriteResource` (session or global);
- **runs**: `RunScript` / `HandlerScriptRun`; any call with `background: true`; a long read
  whose `background` defaults to true — on Streamable HTTP without a long session that default
  becomes "in the call" *(owner)*, and an explicit `background: true` without one is refused
  `long_session_required`, never converted.

Not caller-visible state: anything an operation acquires and releases inside the same call (a
lock a high-level update takes and releases, a stateful SAP session used and closed within the
call, the read buffer's entries). Such operations need no long session.

### 2.2 Owners and stores

| State | Today | 26.5.1 |
|---|---|---|
| locks | the instance | the long session |
| read envelopes | instance + `state_handle` + credential-header digest (HTTP) | the long session alone; `SessionKey.digest`, `sessionDigestOf` and the header list go |
| debug session | the instance and its `state_handle` | the long session |
| session resources | system + client + SAP user | the long session's key |
| global resources | system + client + SAP user, on disk | no one: every caller of the instance *(owner)* |
| script runs | system + client + SAP user | the long session's key |
| background runs | system + client + user | the long session's key |

**Store contracts** (embedder-facing; changed in this patch *(owner)*). Each takes a
`SessionKey` (opaque string) where it took an owner/caller. Their operations and outcomes:

- `IResourceStore`
  - `write(key, input)` → reference (with `scope`), or a refusal (`too-large`).
  - `read(key | undefined, uri)` → record or not-available; a global URI is read with or
    without a key.
  - `list(key | undefined)` → the key's session resources plus every global one.
  - `discard(key | undefined, uri)` → discarded or not-available (a global one by any caller).
  - `endSession(key)` → every session resource of the key dropped; globals untouched.
- `IScriptRuns`
  - Today's `reserve`, `begin`, `finish`, `get`, `list`, `discard`, keyed by session.
  - `endSession(key)`: the store refuses any further `reserve` or `finish` for the key, and
    drops every record of it. Stopping executing runs is the owner's (`ScriptRunOwner`), done
    before `endSession`.
- `IBackgroundRuns`
  - The same as `IScriptRuns`, with `start`, `finish`, `get`, `list`, `discard` and
    `endSession(key)`.

An unknown key and another session's key answer alike everywhere.

**Connection identity is not ownership.** The check that a run's own SAP connection is the
starting session's user stays (`script_owner_mismatch`); only the use of the SAP user as owner
goes (`resolveScriptOwner` for ownership, `backgroundCaller`).

### 2.3 Ending while work is in flight

When a long session begins to end, its key is retired first (§1.1). From that moment:

- Every store operation with that key is refused. A run's own call that would write a
  resource, reserve or finish a run gets `state_unavailable` ("the session this run belonged to
  has ended").
- A store write already in flight completes, and its record is dropped by `endSession`. The
  order is: retire, stop runs, wait for in-flight store writes, then `endSession`.
- A global write already in flight completes and stays: it belongs to no session. One requested
  after the retirement is refused, like any call of that session.

## 3. Resources

### 3.1 Scopes

- **Session resource.** A `transfer` always. A `script` or `checkpoint` when no file store is
  configured. Held in memory under the key. Ends by discard or by its session's end.
- **Global resource** *(owner)*. A `script` or `checkpoint` when the operator configured
  `MCP_RESOURCE_DIR`.
  - Stored on disk, global to the server instance: every caller who can reach the server reads,
    lists and discards it, from any long session. Who can reach it is the server's
    configuration, not the server's decision; the docs say so per transport (stdio: one user; a
    local HTTP/SSE server: the machine's users; a published one: whoever it admits).
  - It ends when a caller discards it, or when the operator removes the file.
  - Writing one is a call that creates state, so on Streamable HTTP it needs a long session.
- **Operator scripts** (`MCP_SCRIPT_DIR`, `mcp-abap://scripts/<name>.js`) are unchanged.
- **URIs** stay as in 26.5.0: `mcp-abap://resource/<32 hex>` for both scopes. The answer's
  `scope` (`session` or `global`) says which one a resource is.
- **The directory** is fixed when the store is constructed. With none configured, there are no
  global resources. Files in a former directory are neither moved, nor deleted, nor read.

### 3.2 Removed

`TRANSFER_TTL_MS`, every `expires` and sweep. The 1,024-record and 64 MiB totals, and
`'Resource memory limit reached'`. No count or total replaces them.

### 3.3 Size of one resource

- **The bound** is on the UTF-8 bytes of `text`. The default is 4 MiB, the owner's exception.
- **The setting.** The operator changes it with `--resource-max-mb=<n>`, `MCP_RESOURCE_MAX_MB` or
  YAML `resources.max-mb` *(owner)*, or an embedder with the store's constructor option.
  - The value is a whole number of MiB, at least 4: the exception lets the bound be raised, not
    lowered.
  - The largest accepted value is the largest whose byte count is a safe integer, the
    representable limit (as for `--state-idle-minutes`).
  - Any other value is refused at startup, without repeating the value.
- **A larger write** is refused `resource_too_large`, naming the bound and the setting.

### 3.4 The global record on disk

- **Layout.** Unchanged from 26.5.0, so 26.5.0's records stay readable:
  `<dir>/scripts/<32 hex>.json`, `<dir>/checkpoints/<32 hex>.json`, a JSON document
  `{owner, record}`. 26.5.1 writes `owner` as `null` and compares it nowhere; a 26.5.0 record's
  owner key is ignored, so it becomes global like the rest.
- **Its largest size** follows from what the store writes. `JSON.stringify` writes a UTF-8 byte
  of `text` as at most 6 bytes (`\u00XX` for a control character), and the other fields are
  bounded by the schema: `mime_type` is at most 127 characters, the owner field at most 64 hex
  (26.5.0) or `null`, and the id is 32 hex. That gives a computed constant `RECORD_MAX(bound) = 6 × bound + FIELDS_MAX`. It
  is not a quota: every record the store writes is within it.
- **Write.** `mkdir` uses mode `0700`. The file is created with
  `O_CREAT | O_EXCL | O_NOFOLLOW` and mode `0600`, inside the directory resolved at construction
  (`realpath` once). That directory and its `scripts/` and `checkpoints/` children must be
  directories and not links, or the store refuses to start.
- **Read**, in this order.
  1. The URI's id must be exactly 32 lowercase hex before any path is built.
  2. `lstat`: the entry must be a regular file, not a link.
  3. `open` with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` where supported. `fstat` on the descriptor
     must also show a regular file, of at most `RECORD_MAX`.
  4. The read is bounded.
  5. The JSON is parsed and its shape checked: the record's `uri` matches the URI, the kind is
     `script` or `checkpoint`, `bytes` is the text's actual byte count, and the text is within
     the bound.

  Any failure is not available. Only an unexpected I/O error is `resource_store_unavailable`.
  `ListResources` applies the same checks and skips what fails.

## 4. Tools

| Tool (full and compact) | Arguments | Answer |
|---|---|---|
| `WriteResource` | `text`, `kind?`, `mime_type?` | `uri`, `kind`, `scope`, `mime_type`, `bytes` |
| `ReadResource` | `uri` | the same and `text` |
| `ListResources` *(new)* | — | `uri`, `kind`, `scope`, `mime_type`, `bytes` for each |
| `DiscardResource` *(new)* | `uri` | `discarded: uri` (a session resource of the session, or a global one) |

- **Policy.** All four are `read-only` in the access policy, because they change no SAP object.
  All four are `connectionless` and `scriptResource`, and they follow the same action lists as
  today's two (`ACCESS_RESTRICTIONS.md`).
- **Without a long session** (Streamable HTTP): `ReadResource`, `ListResources` and
  `DiscardResource` reach the global resources only.
- **No SAP connection.** None of the four opens a SAP connection: no SAP user is resolved for
  resources any more.

## 5. Script runs and background runs

- **Owner.** A run belongs to its starting session's key (§2.2). Its own calls act under that
  key, which is captured at start. Once the key is retired those calls are refused (§2.3).
- **The 16 counts runs that are not terminal, per long session, in each store separately.**
  - A script run counts from `reserve` until it ends: an answer is kept, or it was stopped or
    released. Its record carries a terminal marker, and the count reads that marker, not the
    old `state` string.
  - A background run counts from `start` until `finish`.
  - Kept answers count nothing.
  - The words are "16 runs are executing in this session; wait for one to end or stop one"
    (`script_run_limit`, `background_run_limit`).

## 6. Read envelopes

- **Ownership.** `sameSession` compares the session key alone (§2.2).
- **`--batch-open-envelopes`.** It counts the open envelopes of one long session, with one
  `InstanceEnvelopes` per long session. The docs say "per long session".

## 7. Read buffer

There are three cases, each preserved through the CLI, environment, YAML and embedder layers:

- **not set:** the buffer is on and unbounded, with no eviction;
- **`--read-buffer-mb=<n>`:** the consumer's bound, with today's eviction;
- **`--read-buffer=false`:** no buffer.

`DEFAULT_READ_BUFFER_MB` goes from `readBuffer.ts`, `authParameters.ts` and
`BaseMcpServer.ts`. `InstanceReadBuffer`'s `maxMegabytes` becomes optional, and without it the
buffer is unbounded.

## 8. Header correction

- **Read or write is the operation's, declared** — not read from the failure. The failure does
  not reliably carry the request method: `IAdtError` has none, and a thrown error may or may not.
- **The table.** Every `DEFAULT_ADT_HEADERS` operation is marked `read` or `write` in
  `defaultPairs.ts`. An operation without a mark is a write and fails closed. A type check
  requires the mark on every operation.
- **Applied on both paths.** It applies to the direct path (`correctOnce`) and to the batch
  phase (`correctPhaseParts`).

| SAP answered | The operation | Resent once with the corrected pair | Pair remembered |
|---|---|---|---|
| `415` | read or write | yes: SAP refused the body before using it | yes |
| `406` | read | yes | yes |
| `406` | write | no: the `406` is the call's answer | yes |

A resend happens only when a corrected pair can be derived and differs from the pair sent, as
today. This replaces the method-based table the owner confirmed earlier: it implements the
owner's read/write rule exactly, including the reads that use `POST` (Open 2).

## 9. RuntimeRunClass

- **With `profile`:** the server schedules the trace, runs the class and answers. It reads no
  trace list, neither before nor after.
- **Removed from the schema:** `max_trace_attempts`, `trace_retry_delay_ms`, the ignored
  `trace_lookup_uris`, and `newTraceAfter`.
- **The `profile` answer.**
  - It carries `profiler_id` (the scheduled trace parameters) and `object_name`, the generated
    name a trace entry carries (`ZCL_X=========CP`).
  - The description says honestly what correlates. SAP writes the trace after the run, and a
    trace entry carries no profiler id (`ITraceEntry`: `id`, `recordedAt`, `user`,
    `objectName`, `state`). The run's trace is the newest entry for that object name and user
    that appeared after the call. Another run of the same class by the same user in between
    cannot be told apart.
  - The consumer reads the trace with `RuntimeListProfilerTraceFiles`, then
    `RuntimeGetProfilerTraceData` or `RuntimeAnalyzeProfilerTrace`.
  - No timestamp is answered. The server's clock is not SAP's, and a comparison across the two
    would pretend precision it does not have.

## 10. Docs and migration

- **Docs.** Every place the goal lists, plus `REQUEST_HEADERS.md` (the read/write table),
  `SECURITY.md` and `DEBUGGER.md`:
  - `SECURITY.md`: the envelope check; global resources are read by every caller who can reach
    the server, so `MCP_RESOURCE_DIR` is shared with them.
  - `DEBUGGER.md`: the long session on every transport; `DebugStart` on HTTP.
- **CHANGELOG** entry for 26.5.1, dated.
- **MIGRATION-26.5.md** names these as breaking changes delivered in a patch, by the owner's
  decision:
  - On Streamable HTTP, an operation that creates state needs `SessionOpen` and the `state_handle`
    it answers. The implicit held state is gone. Long reads without a session run in the call,
    and `background: true` without one is refused.
  - Ownership is the long session, not the SAP user; resources on disk are global.
    Sessions of one technical user no longer share session resources or runs. A long session's
    end discards its session resources and run answers.
  - On SSE and stdio nothing changes in the calls themselves.
  - Resources:
    - answers carry `scope`;
    - `ListResources` and `DiscardResource` are new;
    - TTL and totals are gone, and `--resource-max-mb` is new;
    - resources on disk are global: 26.5.0's records, written per SAP user, become readable by
      every caller of the server.
  - The store contracts change: they take `SessionKey`, and `list`, `discard` and `endSession`
    are new.
  - `RuntimeRunClass` loses three arguments, and its profile answer changes.
  - A write answered `406` is no longer resent. A `POST` read answered `406` is.
  - The read buffer has no default bound.

## 11. Tests

Each rule gets a test that fails without it: break the rule, see red, revert.

- **Sessions.**
  - Two long sessions of one SAP user see nothing of each other: resources, runs, envelopes.
  - A third, new session inherits nothing.
  - An unknown key or URI and a foreign one answer alike.
  - Ending one part of the state keeps the session.
  - A handle redraw keeps the key.
  - The end of a session drops its session resources and runs, and leaves the globals.
  - A global resource written in one long session is read, listed and discarded from another,
    of another SAP user too.
- **HTTP.**
  - Every row of the §1.2 table, in both the argument and the header form.
  - A compact action that creates state is refused without a session, and a compact action that
    does not is allowed.
  - A long read runs in the call without a session, and `background: true` without one is
    refused.
- **In-flight.**
  - The session ends while a run starts, while a run writes a resource, and while a run
    publishes its answer: nothing of the key survives.
  - A global write in flight completes.
- **SSE.**
  - The idle bound ends locks, the debug session and envelopes, and keeps resources and run
    answers.
  - Disconnect drops all of it. A reconnect inherits nothing.
- **stdio.** The leftover-session takeover lands in the new session.
- **Resources.**
  - Nothing expires: the fake clock moves forward and the resources stay.
  - There is no count or total: many writes are accepted.
  - The size bound: the default, a raised value, and a value below 4 refused.
  - The file store refuses a link, a FIFO, a directory, an oversized file (unread), a header
    whose `id` or `bytes` does not match, and invalid UTF-8. A directory that is a link is
    refused at construction.
  - Another directory at restart: that directory's records only.
  - A 26.5.0 record (with an owner key) is read by any caller.
  - List and discard, both scopes.
- **Runs.**
  - 16 executing refuse a 17th.
  - A run that ends frees one place.
  - 16 kept answers do not block.
  - The two stores count independently.
  - Two sessions of one user count independently.
- **Other rules.**
  - An envelope is accepted with other credential headers in the same session.
  - The read buffer's three cases.
  - Every row of the header table, on both paths, and an unmarked operation fails the type
    check.
  - `RuntimeRunClass` reads no trace list.
- **Access-policy parity** (from the 26.4.1 review). Direct, script and background calls under
  one mixed allow and deny list reach the same verdict, the new resource tools included.
- **Live, on E19, one run, by the controller.**
  - `RuntimeRunClass` with profile, then the trace found as described.
  - A lock taken and released inside a Streamable HTTP long session.
  - A lock refused without one.

## Open for the owner

1. **Header correction by operation, not by method.** The method is not reliably readable from
   the failure. Marking each of the 229 operations `read` or `write` implements your read/write
   rule exactly: a `POST` read such as a search or a syntax check is resent on `406`, and a
   write is never resent. This replaces the method table you confirmed. Agree?

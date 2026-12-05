# Migrating from 26.5.0 to 26.5.1

26.5.1 fixes 26.5.0's design of server state: every piece of state a caller creates now follows
the same rules — it lives in a long session, belongs to that session, and ends with it. **The
changes below are breaking, and they are delivered in a patch release by the owner's decision**:
26.5.0 was out for one day, and its resources broke the rules every other kind of state already
followed. Nothing here is deprecated first; each change takes effect in 26.5.1.

## On Streamable HTTP: state needs a long session

The binaries `mcp-abap-adt-http`, `-http-ro`, `-compact-http` and `-compact-http-ro`.

- **An operation that creates state needs `SessionOpen` and the `state_handle` it answers.** A
  call that would create state without a handle is refused `long_session_required`, nothing sent:
  "open a long session first (SessionOpen, or HandlerSession with action open) and pass its
  state_handle". This covers a lock (`HandlerLock` `lock`), a debugger start (`DebugStartListener`,
  `DebugTakeOverListener`, `AmdpDebugStart`, `DebugBatchBegin`, the compact debugger operations
  that open the debug state), batch mode (`HandlerBatch` `begin`), a read envelope
  (`CreateReadEnvelope`), `WriteResource`, a script run (`RunScript`, `HandlerScriptRun`), and any
  call with `background: true`. The same holds for the argument and the `x-mcp-state-handle`
  header forms.
- **The implicit held state is gone.** In 26.5.0 such a call answered a `state_handle` of a new
  instance the pool then kept. Now open the session first:

  ```text
  SessionOpen                       → { "state_handle": "S" }
  HandlerLock { …, state_handle: S } → { "lock_handle": "L", "state_handle": "S" }
  HandlerUpdate { …, lock_handle: L, state_handle: S }
  HandlerLock { action: "unlock", …, state_handle: S }
  SessionClose { state_handle: S }
  ```

- **Long reads without a session run in the call.** A listed long read (where-used, search,
  package walks, …) whose `background` defaults to true answers its result in the call when no
  long session's `state_handle` is sent. `background: true` without one is refused
  `long_session_required`, never converted. Inside a long session the default stays background.
- **A handle naming no open long session** (unknown, closed, ended) gets `state is not available`
  as before; it is never run as a call without a handle.
- A call that creates no state (a read, a high-level update that takes and releases its own lock
  in the call) runs without a session, as before.

**On SSE and stdio nothing changes in the calls themselves:** the SSE session and the stdio process
are the long session, and every call is inside it. No `SessionOpen` there.

## Ownership is the long session, not the SAP user

- Script runs, background runs and session resources belong to the long session that created
  them (stdio: the process; SSE: the client's SSE session; Streamable HTTP: the session
  `SessionOpen` opened; an embedder's exporter: each `registerOnServer(server)` or
  `getHandlerEntries()` call). In 26.5.0 they belonged to system, client and SAP user.
- **Sessions of one technical user no longer share session resources or runs.** Another session's
  handle or URI answers exactly as an unknown one. A new session inherits nothing — not from a
  closed session, not from an earlier process, not from an SSE reconnect.
- **A long session's end discards its session resources and its run answers**, and stops its
  executing runs (`stopped_by: "session_closed"`; on stdio, where the session ends with the
  process, `"host_shutdown"`). Read what you need before `SessionClose`, before
  the SSE connection closes, or before the idle bound ends an HTTP session.
- The SAP user still identifies a script run's connection: a run whose own connection
  authenticates as another user fails `script_owner_mismatch`, and a user that cannot be read
  refuses the start `script_owner_unknown`.
- **16 runs means 16 executing at once**, per long session and per store: a script run counts from
  its start until it ends, a background run until its finish; a kept answer counts nothing. The
  refusal reads "16 runs are executing in this session; wait for one to end or stop one"
  (`script_run_limit`, `background_run_limit`).
- **Read envelopes** belong to their long session alone. The comparison of destination and
  credential headers (a digest of `x-sap-url`, `x-sap-client`, `x-sap-jwt-token`, `x-sap-login`,
  `x-sap-password`) is gone: a call of the same session with other credential headers reaches the
  envelope. `--batch-open-envelopes` (`MCP_BATCH_OPEN_ENVELOPES`, YAML `batch.openEnvelopes`) now
  bounds the open envelopes of one long session, not of one server instance.

## Resources

- **Answers carry `scope`:** `session` (in memory, the long session's), `global` (on disk, every
  caller's) or `operator` (an `MCP_SCRIPT_DIR` script, read-only).
- **`ListResources` and `DiscardResource` are new** (full and compact sets alike), `read-only` in
  the access policy like the other two. A deny list written for 26.5.0 names them only through a
  prefix (`List*`, `Discard*`); an allowlist must name them to grant them.
- **No TTL and no totals.** 26.5.0's one hour for a transfer and its 1,024-resource and 64 MiB
  process totals are gone, with the refusal `Resource memory limit reached`; nothing replaces them.
  A resource ends when it is discarded, when its long session ends (session scope), or when the
  operator removes its file (global scope).
- **`--resource-max-mb` is new** (`MCP_RESOURCE_MAX_MB`, YAML `resources.max-mb`): the bound of one
  resource, a whole number of MiB from 4 (the default) up; it can be raised, not lowered. A larger
  write is refused `resource_too_large`, naming the bound and the setting.
- **Resources on disk are global.** With `MCP_RESOURCE_DIR` set, scripts and checkpoints are kept
  there and every caller who can reach the server reads, lists and discards them, from any long
  session — **26.5.0's records, written per SAP user, included**: their owner key is no longer
  compared. Naming `MCP_RESOURCE_DIR` shares that access, and the authority to discard, with every
  such caller. It is recommended for stdio or a single-user container only, not for an HTTP or SSE
  server reachable by several users (a recommendation: the server accepts the setting on every
  transport). Without it, scripts and checkpoints are session resources.
- At start the server creates the directory and its `scripts/` and `checkpoints/` subdirectories
  when missing (mode `0700`); each must be a directory reached without a link, or the server does
  not start. A record is read only as a regular file of those subdirectories, not through a link,
  of the store's shape and size; anything else is not available and `ListResources` skips it.
- **A 26.5.0 record an embedder wrote directly with a `mime_type` over 127 UTF-16 code units is not
  available** in 26.5.1. Records written through the tools are within the domain and stay
  readable.
- The `resource_not_available` words are now "no resource is available to you at this URI".
- Over Streamable HTTP without a long session: `ReadResource` reaches global resources and operator
  scripts, `ListResources` and `DiscardResource` global ones only, and `WriteResource` is refused
  `long_session_required`.

## `RuntimeRunClass`

- **Three arguments are gone:** `max_trace_attempts`, `trace_retry_delay_ms` and the ignored
  `trace_lookup_uris` leave the schema and are read by nothing; drop them.
- **With `profile: true` the server schedules the trace, runs the class and answers.** It no longer
  reads the profiler's trace list (26.5.0 read it up to 5 times, 2 s apart).
- **The profile answer** carries `profiler_id` (the scheduled trace parameters) and `object_name`;
  `trace_id` is gone. `object_name` is the class name padded with `=` to 30 characters, then `CP`
  — a rule inferred from the repository's recorded SAP answers, not yet measured against a live
  run. SAP writes the trace after the run and a trace entry carries no profiler id: the run's trace
  is the newest entry of `RuntimeListProfilerTraceFiles` for that object name and your user that
  appeared after the call; another run of the same class by the same user in between cannot be
  told apart. Read it with `RuntimeGetProfilerTraceData` or `RuntimeAnalyzeProfilerTrace`. No
  timestamp is answered. The compact `HandlerProfileRun` answers `object_name` the same way.

## Header correction: a `406` to a write is not resent

A request other than `GET` / `HEAD` answered `406` is no longer sent again: SAP has usually run
it, and the `406` is the call's answer. A `415` is still resent whatever the method, and a `406`
to a `GET` / `HEAD` too; a `406` whose failure carries no method is not resent. The corrected
header pair is kept in every case, so the next call of that operation sends it from the start.
The method is read from the failure, which adt-clients 49.1.1 fills on every failure (a batch
part's refusal in an answer now carries `request: { method, url }`). See
[Request headers](architecture/REQUEST_HEADERS.md#how-the-library-sends-them).

## The read buffer has no default bound

Without `--read-buffer-mb` (`MCP_READ_BUFFER_MB`, YAML `read-buffer.mb`) the read buffer is on and
unbounded: it keeps what it reads and drops nothing until its instance ends. 26.5.0 bounded it at
64 MB per instance. To keep that bound, set `--read-buffer-mb=64`. `--read-buffer=false` still
turns it off.

## Embedders of `@mcp-abap-adt/lib`

**The store contracts are keyed by session.** Each takes a `SessionKey` (an opaque string the
server mints per long session, `@mcp-abap-adt/lib/embeddable`) where it took an owner or a caller,
and each has `endSession(key)`, which the server's own end sequence calls when the session ends:

| Contract | 26.5.0 | 26.5.1 |
|---|---|---|
| `IResourceStore` | `write(owner, input)`, `read(owner, uri)` | `write(key, input)` → reference with `scope`, or `{ refused: 'too-large', maxMegabytes }`; `read(key \| undefined, uri)`; `list(key \| undefined)`; `discard(key \| undefined, uri)`; `endSession(key)` |
| `IScriptRuns` | `reserve(owner, …)`, `get`/`list`/`discard` by owner, `begin`/`finish` by handle | `reserve(key, startedAt)`, `begin(key, handle)`, `finish(key, handle, answer)`, `get(key, handle)`, `list(key)`, `discard(key, handle)`, `endSession(key)` |
| `IBackgroundRuns` | `start(caller, run)`, `get(handle, caller)`, `list(caller)`, `discard(handle, caller)`, `finish(handle, …)` | `start(key, run)`, `finish(key, handle, answer, finishedAt)`, `get(key, handle)`, `list(key)`, `discard(key, handle)`, `endSession(key)` |

A store needs no lifecycle logic beyond `endSession` and no record of ended keys: the library calls
it only with a live key, through its live-key port. A store keeps a run counted until it is
terminal (a script run's `finish`, a background run's `finish`), not while its answer is kept.

**Removed:** `ResourceOwner`, `ScriptRunOwnerKey`, `BackgroundRunCaller`, the envelopes'
`SessionKey { context, stateHandle?, digest? }` (the `SessionKey` exported from
`@mcp-abap-adt/lib/embeddable` is now the session key), `sessionDigestOf` and its header list,
`ConnectionContext.sessionDigest`, `DEFAULT_READ_BUFFER_MB`, `BACKGROUND_RUNS_NO_SYSTEM_WORDS`,
`backgroundCaller` and the background runs' `system_user_unknown`.

**Renamed:**

| 26.5.0 | 26.5.1 |
|---|---|
| `SCRIPT_RUNS_PER_OWNER` (`@mcp-abap-adt/script-runs`) | `SCRIPT_RUNS_PER_SESSION` — runs executing, not runs kept |
| `BACKGROUND_RUNS_PER_CALLER` (`@mcp-abap-adt/background-runs-memory`) | `BACKGROUND_RUNS_PER_SESSION` — runs running, not runs kept |
| `resolveScriptOwner` | `resolveScriptCaller` (the connection identity, no longer an owner) |
| `ScriptOwnerSource` | `ScriptCallerSource` |
| `exporterCaller` (answered an owner key) | `exporterCaller` (answers the `ScriptCaller` alone) |
| `ScriptRunToolsSource.caller` | `ScriptRunToolsSource.runs` |
| `backgroundRunTools(strategy: IBackgroundRuns, caller)` | `backgroundRunTools(strategy: SessionBackgroundRuns, controls?)` |
| `startBackgroundRun(options)` with a caller | `startBackgroundRun(options)`: no caller; `strategy` is a `SessionBackgroundRuns` |

The run-limit word builders (`scriptRunLimitWords`, `backgroundRunLimitWords`) take the limit
alone; the run tools' refusal words say "of this session".

**New:** `LiveSessionKeys` (the host's registry of live session keys, handed to every instance as
the stores are: `BaseMcpServer` / `StreamableHttpServer` / `SseServer` option `liveSessionKeys`),
`SessionKey`, `SessionScopedStore`, `RetiredSession`, `sessionStoresOf({ scriptRunOwner,
backgroundRuns })`, `sessionScriptRuns` / `sessionBackgroundRuns` (a store bound to one key),
`HandlerEntry.createsState`, the refusal codes `long_session_required` and `state_unavailable`, and
the resource constants and checks of `@mcp-abap-adt/lib/resources` (`RESOURCE_SCOPES`,
`DEFAULT_RESOURCE_MAX_MB`, `RESOURCE_MAX_MB_LIMIT`, `recordMaxBytes`, `resourceInputProblem`, …).

**What an embedder does:**

- **A registry of your own must hold every store of yours.** A `LiveSessionKeys` you pass holds the
  stores whose `endSession` it calls: list them in `stores` (`sessionStoresOf` gives the run
  owner's script-run and resource stores and the background-run strategy). The registries the
  library's hosts make for themselves already hold theirs.
- **An instance with a `LongSession` opens it before it creates state.** An embedder whose
  instance has a `LongSession` without `stateHandleArgument` calls `SessionOpen` before
  `CreateReadEnvelope` or a run: outside the session there is no key, and the answer is
  `long_session_required`.
- **`HandlerExporter` sessions.** Each `registerOnServer(server)` and each `getHandlerEntries()`
  call is one long session (`scriptRuns.keys`: a `LiveSessionKeys` you give, holding `owner.store`
  and `owner.resources`; absent, the exporter makes its own). It ends when the server closes (its
  `onclose` is chained; one set later replaces the hook) or at `exporter.endSession(server |
  entries)`. Call `endSession(entries)` when your consumer's session ends: entries from
  `getHandlerEntries()` keep their key until then. Runs are no longer shared between channels of
  one owner.
- **`scriptRunPrincipal` is deprecated and not read.** A run belongs to its instance's session;
  give each of your users an instance (a session) of its own.
- **`InstanceEnvelopes`** keys each envelope by the session key; `HandlerContext.envelopeKey` is
  typed `() => SessionKey | undefined`, and `openEnvelopes` bounds one long session's envelopes.
- **`InstanceReadBuffer`'s `maxMegabytes` is optional**: without it the buffer is unbounded.
- **`IAdtError.request`**: the header correction reads `request.method` from a failure; a failure
  you build or wrap keeps adt-clients' `request: { method, url }`, or a `406` you answer is not
  resent.

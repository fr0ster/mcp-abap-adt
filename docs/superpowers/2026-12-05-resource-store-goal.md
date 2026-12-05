# Goal: resources follow the rules of server state

## Goal

A resource a caller writes is state the server keeps for that caller. It lives by the same rules
as every other piece of server state: it stays until its owner discards it, the server process
ends, or the operator removes it from the disk; its owner can list what it holds and discard any
of it; and the server sets no limit of its own on how many resources an owner or the process
keeps. Resources kept on disk are read only as what the store wrote, inside the directory the
operator named.

Resources are of two scopes. **Session resources** live in memory and belong to the long
session that wrote them. **Global resources** live on disk, in the directory the operator names
(`MCP_RESOURCE_DIR`): global to the server instance — every caller who can reach this server
reads them, from any long session. Who can reach it is the server's configuration (stdio: one
user; a local HTTP/SSE server: the machine's users; a published one: whoever it admits), not
the server's decision (owner, 2026-12-05).

`IResourceStore` is a contract; the shipped stores are one implementation of it. Transfers are
always session resources; scripts and checkpoints are session resources, or global when the
operator names `MCP_RESOURCE_DIR`. A consumer that needs another lifetime, a quota or other storage
implements the contract itself.

## Why

Resources (26.5.0) break rules every other kind of state the server keeps already follows:

- **Nothing expires on the server's clock.** A resource kept in memory disappears an hour after
  it was written, whatever its kind. A script or checkpoint saved without `MCP_RESOURCE_DIR` is
  lost while its owner still relies on it.
- **Limits are the consumer's or SAP's.** The memory store refuses a write when the whole
  process holds 1,024 resources or 64 MiB — a limit the server set on its own, which one owner
  can fill so that every other owner's write is refused.
- **The owner can find and end its state.** No owner can list or discard a resource, so a
  resource on disk stays there for good.

And a stored record is read whole before anything checks it: a damaged or oversized file is
loaded into memory before it is refused.

## What changes

- **No expiry.** No resource ends by time. A resource ends when its owner discards it, when the
  process ends (memory), or when the operator removes it (disk).
- **The owner can list and discard.** A tool lists the caller's own resources (URI, kind, MIME
  type, size); a tool discards one of them. Both follow the tool policy and ownership as
  `ReadResource` does: an unknown URI and another owner's URI get the same answer.
- **No limit of the server's own.** The 1,024-resource and 64 MiB process limits go; no count
  or total takes their place, in memory or on disk.
- **The size of one resource stays bounded** — the owner's exception, so that one write cannot
  exhaust the server process: 4 MiB by default, which the operator's configuration can raise. A
  larger write is refused naming the bound.
- **A session resource belongs to the long session's handle.** Ownership is the handle that
  wrote it, not the SAP user: today a resource is keyed by system, client and SAP user, so every
  session of one technical user shares them.
- **A global resource belongs to no one:** every caller reads, lists and discards it. Today the
  disk store keys it by system, client and SAP user; that key is no longer compared.
- **A stored record is checked before it is read.** A record on disk is opened only as a regular
  file inside the store's directory, not through a link, and is read no further than the largest
  record the store can write; anything else is not available.
- **Script runs and background runs belong to the long session's handle,** like resources: today
  they belong to system, client and SAP user, so every session of one technical user sees the
  others' runs and shares their count.
- **A read envelope belongs to its long session alone.** Over Streamable HTTP it is checked
  today also against the destination and credential headers (a digest); that check goes — the
  long session's handle decides, nothing else. The consumer's bound on open envelopes
  (`--batch-open-envelopes`) counts per long session, not per server instance.
- **The long session on every transport.** On SSE the client's SSE session is its long session:
  everything of one client goes in it, and its session id is the long session's identifier — no
  `SessionOpen` there. On stdio one process is one long session, identified by its instance's
  handle — no `SessionOpen` there either (owner, 2026-12-05). Streamable HTTP keeps
  `SessionOpen` / `SessionClose`.
- **State is created only inside a long session:** a lock, a read envelope, a debugger session,
  a session resource, a script or background run belongs to the long session it was created in.
  On stdio and SSE every call is inside its long session; on Streamable HTTP a call that would
  create state without a `state_handle` is refused, naming `SessionOpen` (owner, 2026-12-05).
- **The read buffer has no bound by default.** Today it holds 64 MB per instance unless told
  otherwise and drops the entries read longest ago; without `--read-buffer-mb` it keeps what it
  reads, and with it the consumer's bound applies as today.
- **A write answered `406` is not sent again.** The header correction resends a read answered
  `406` or `415` and a write answered `415`; a write answered `406` (SAP has usually run it) is
  answered as it came, and the corrected pair is kept for the next call. Today it is resent, and
  the write may run twice.
- **`RuntimeRunClass` does not search for its trace.** Today, with the profiler on, it reads the
  profiler's trace list up to 5 times, 2 s apart (`max_trace_attempts`, `trace_retry_delay_ms`),
  for the trace the run wrote, which SAP writes asynchronously. It answers that the run ended and
  what identifies its trace; the consumer reads the trace when it is ready. Both arguments go.
- **16 runs means 16 running at once.** Script runs and background runs count only the runs
  executing now; an ended run whose answer is kept does not count, so unread results never
  stop a new run.
- **The docs say what holds.** The user guide's resource section states the lifetime, the
  size bound, ownership by handle, listing and discarding, and the disk layout; the script-run
  and background-run guides state the running-at-once count; the access-restriction guide
  describes how an allowlist narrows a compact tool's forms (left over from 26.4.1).

## Holds throughout

- A session resource is isolated by its long session's handle: another handle's URI reads as
  unknown.
- No timer, TTL or expiry anywhere in the store.
- The storage directories and the size bound are the operator's configuration, never a tool
  argument.
- A resource is never read or written outside the directory the operator named.
- Inline scripts, `script_uri` runs and the operator's script catalog (`MCP_SCRIPT_DIR`) behave
  as in 26.5.0.

## Scope

Released as 26.5.1: a fix of 26.5.0's design, before any later minor. The CI checks of `AGENTS.md`
(PR #434: time sites, the store compliance suite) are completed against this code and merged
right after it, before the 26.5.1 tag.

- `@mcp-abap-adt/server-runtime`: the memory and file stores.
- `@mcp-abap-adt/lib`: the store contract (`IResourceStore`), the resource tools and their group.
- `@mcp-abap-adt/script-runs`, `@mcp-abap-adt/background-runs-memory`: ownership by handle and
  what the 16 counts.
- `@mcp-abap-adt/server-runtime`: the long session on the stdio and SSE launchers.
- `@mcp-abap-adt/lib`: `RuntimeRunClass`'s trace search; the header correction's resend; the read buffer's default; the read envelopes' ownership; the refusal of state outside a long session.
- Docs: `docs/user-guide/SCRIPT_RUNS.md`, `docs/user-guide/BATCH_MODE.md`,
  `docs/user-guide/ACCESS_RESTRICTIONS.md`, `SECURITY.md`, the architecture and embedder docs,
  CHANGELOG with a migration note (ownership by the long session instead of the SAP user;
  on Streamable HTTP state needs `SessionOpen`).
  Also every place that presents the long session as Streamable HTTP's alone (`README.md`,
  `docs/architecture/STATEFUL_SESSION_GUIDE.md`, `docs/user-guide/DEBUGGER.md`), the open-envelope
  bound (`YAML_CONFIG.md`, `CLI_OPTIONS.md`, `BATCH_MODE.md`, `HANDLER_EXPORTER.md`) and the
  read buffer's 64 MB default (`README.md`, `ARCHITECTURE.md`, `YAML_CONFIG.md`, `CLI_OPTIONS.md`),
  and the header correction (`REQUEST_HEADERS.md`, `BATCH_MODE.md`).
- Tests that prove each rule, including the access-policy parity cases the 26.4.1 review found
  missing (direct, script and background calls under one mixed policy).

## Out of scope

- Moving transfers to disk, any count or quota per owner or
  per process (a consumer's own store).
- The operator's script catalog's own contents and permissions.

## Open questions

- The name of the size setting and where it is given (process variable, YAML, embedding API).
- The handle a script run's own calls write under (a script's calls take no `state_handle`).
- What `RuntimeRunClass` answers to identify its trace without reading the trace list.

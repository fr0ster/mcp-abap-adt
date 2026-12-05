# Spec: server state follows its rules (26.5.1)

Goal: `2026-12-05-resource-store-goal.md` (this directory). Rules: `AGENTS.md` (PR #434). Every
line below answers the goal; nothing here adds a limit, a timer or an exception the owner did not
give. Decisions marked *(call)* are mine, for the owner to confirm or change at review.

## 1. The long session, on every transport

| Transport | The long session | Opened by | Ends with |
|---|---|---|---|
| stdio | the process | its start | the process (client closes stdin, shutdown) |
| SSE | the client's SSE session | its opening `GET` | the SSE connection's close |
| Streamable HTTP | the pooled instance a `SessionOpen` holds | `SessionOpen` / compact `HandlerSession` `open` | `SessionClose`, the idle bound |

- **Identity.** Each long session is one `InstanceState` (the instance's state object, every
  transport has one). Caller-visible state is keyed by that **session identity**, an opaque
  key the instance mints once at its creation and never changes — not by the handle text
  *(call)*: the instance's handle is redrawn when its held state ends (`InstanceState.changed`),
  and a key that follows a redraw would orphan state. The handle stays how a Streamable HTTP
  call names its long session (`state_handle` argument or `x-mcp-state-handle`).
- **stdio and SSE:** no `SessionOpen`, no `state_handle` argument (unchanged); every call of the
  instance is inside its long session.
- **Streamable HTTP:** a call that would create caller-visible state (list in §2) without a
  `state_handle` naming an open long session is refused, nothing sent:
  `long_session_required` — "open a long session first (SessionOpen, or HandlerSession with
  action open) and pass its state_handle". Today such a call made the pool hold the instance
  and answer a handle implicitly; that path goes.
- **The end of a long session ends its state:** its locks are released (logoff, as today), its
  envelopes and debugger session end (as today), its session resources are discarded, its
  script runs and background runs are stopped and discarded (`ScriptRunOwner.cutBy` exists for
  runs; the same for background runs and resources).

## 2. What is caller-visible state, and its owner

| State | Today's owner | 26.5.1 owner |
|---|---|---|
| locks (`lock_handle`) | the instance | the long session (same object on stdio/SSE; on HTTP the instance a long session holds) |
| read envelopes | instance + `state_handle` + credential-header digest (HTTP) | the long session alone — the digest check (`InstanceEnvelopes.sameSession`, `sessionDigestOf`) goes |
| debugger session | the instance, its `state_handle` | the long session; on HTTP `DebugStart` needs an open long session |
| session resources | system + client + SAP user | the long session |
| global resources | system + client + SAP user (disk) | no one: every caller reads them |
| script runs | system + client + SAP user | the long session |
| background runs | system + client + user (a different user source) | the long session |

The read buffer is internal state of the instance (a cache), not caller-visible; it keeps its
place.

**Contracts change** — embedders that implement them adapt (migration note):
`IResourceStore`, `IScriptRuns`, `IBackgroundRuns` take a `SessionKey` (opaque string, the
session identity) where they took `ResourceOwner` / `ScriptRunOwnerKey` /
`BackgroundRunCaller`. Their stores compare it exactly; another session's handle or URI answers
as an unknown one. The SAP-user resolution used for ownership (`resolveScriptOwner` for
ownership, `backgroundCaller`) goes; `script_owner_mismatch` stays only if it guards the run's
connection identity (a run's own connection must be the starting session's user), not ownership.

## 3. Resources

### 3.1 Scopes and storage

- **Session resource:** kind `transfer` always; kind `script` / `checkpoint` when no
  `MCP_RESOURCE_DIR` is set. In memory, keyed by session. Ends when its session discards it or
  its session ends (§1).
- **Global resource:** kind `script` / `checkpoint` when `MCP_RESOURCE_DIR` is set. On disk, no
  owner in the record; every caller of the server reads it. Ends when the operator removes the
  file. Writing one needs a call inside a long session (it is a call that creates state on
  HTTP, §1) *(call)*; the record names no writer.
- **Operator scripts** (`MCP_SCRIPT_DIR`, `mcp-abap://scripts/<name>.js`): unchanged.
- URIs: session `mcp-abap://resource/<32 hex>` (unchanged); global
  `mcp-abap://global/<32 hex>` *(call)* — the scope is visible in the URI, so a reader knows
  what it shares.

### 3.2 Removed

`TRANSFER_TTL_MS` and every `expires` field and sweep; the 1,024-record and 64 MiB totals and
`'Resource memory limit reached'`. No count or total replaces them.

### 3.3 Size of one resource

- Default 4 MiB (the owner's exception). The operator raises or sets it:
  `--resource-max-mb=<n>` / `MCP_RESOURCE_MAX_MB` / YAML `resources.max-mb`, a whole number
  from 1 *(call: name and forms follow the read buffer's `--read-buffer-mb`)*; anything else
  refused at startup, the value not repeated; an embedder passes it to the store's
  constructor.
- A write over it is refused `resource_too_large`, naming the bound in MiB and the setting.
- A file store reads no further than the bound (below).

### 3.4 Reading a stored record (file store)

As `readNamedScript` does today: `lstat` — a regular file, not a link; `open` with
`O_RDONLY | O_NOFOLLOW`; size from the open descriptor; refused unread when larger than the
bound plus the record envelope; read bounded; UTF-8 and JSON shape checked after. Anything else
(a link, a directory, a FIFO, an oversized or malformed file) is "not available"; only an
unexpected I/O error is `resource_store_unavailable`. The path is built only from the URI's
hex id under the operator's directory; the id is checked before any path is built.

### 3.5 Tools

| Tool (full and compact) | Arguments | Answer |
|---|---|---|
| `WriteResource` | `text`, `kind?`, `mime_type?` | `uri`, `kind`, `scope` (`session` / `global`), `mime_type`, `bytes` |
| `ReadResource` | `uri` | the same and `text` |
| `ListResources` *(new)* | — | the session's resources and every global one: `uri`, `kind`, `scope`, `mime_type`, `bytes` |
| `DiscardResource` *(new)* | `uri` | `discarded: uri`; a global URI is refused `resource_global` ("the operator removes it from MCP_RESOURCE_DIR") *(call)* |

All four `read-only` in the access policy (they change no SAP object), `connectionless`,
`scriptResource` — as the two today; `ListResources` / `DiscardResource` follow the same action
lists (`ACCESS_RESTRICTIONS.md`). An unknown URI and another session's answer
`resource_not_available` alike.

## 4. Script runs and background runs

- Owner: the session key (§2). A script's own calls (`WriteResource`, `ReadResource`, …) act
  under the starting session's key, captured at start (as the owner is captured today); a run
  outliving its session is stopped with it (§1).
- **The 16 counts runs executing at once**, per long session, each store separately:
  `reserve`/`start` count entries in state reserved or running; an ended entry kept for its
  answer does not count. The refusal words say "16 runs are executing in this session; wait for
  one to end or stop one" (`script_run_limit`, `background_run_limit`).
- **Long reads on Streamable HTTP without a long session** (`background` defaults to true
  today): the default becomes "in the call" when no `state_handle` is given; `background: true`
  without one is refused `long_session_required` *(call — otherwise every long read over HTTP
  without a session breaks)*. With a long session the default stays background.
- `RunScript` / `HandlerScriptRun` on HTTP needs a long session (§1).

## 5. Read envelopes

`sameSession` compares the session key only; `SessionKey.digest`, `sessionDigestOf` and the
header list go. `--batch-open-envelopes` counts the envelopes of one long session (one
`InstanceEnvelopes` per long session — already one per instance on every transport; the docs
say "per long session").

## 6. Read buffer

`DEFAULT_READ_BUFFER_MB` goes: without `--read-buffer-mb` the buffer keeps every entry (no
eviction); with it, the consumer's bound and today's eviction apply. Embedders:
`InstanceReadBuffer` without `maxMegabytes` is unbounded.

## 7. Header correction

`correctOnce` reads the failed request's method from the failure (`config.method`, read with
`readSafely` — a value from outside the type system):

| SAP answered | Method | Resent with the corrected pair | Pair remembered |
|---|---|---|---|
| `415` | any | yes (SAP refused the body before using it) | yes |
| `406` | `GET`, `HEAD` | yes | yes |
| `406` | anything else, or unreadable | no — the `406` is the call's answer | yes |

A `POST` that is a read (a search, a syntax check) answered `406` is not resent either: the method
cannot tell it from a write, and the next call sends the remembered pair *(call)*. The batch
phase correction (`correctPhaseParts`) follows the same table.

## 8. RuntimeRunClass

With `profile`: schedule the trace, run, answer — no trace-list read before or after.
`max_trace_attempts`, `trace_retry_delay_ms` and the ignored `trace_lookup_uris` leave the
schema. The answer's `profile` carries `profiler_id` and `started_at` (the server's clock when
the run was sent, ISO 8601) *(call)*; its description says the trace is written by SAP after the
run and found with `RuntimeListProfilerTraceFiles` (an entry for the class recorded after
`started_at`), read with `RuntimeGetProfilerTraceData` / `RuntimeAnalyzeProfilerTrace`.
`newTraceAfter` goes.

## 9. Docs

Every place the goal lists: `SCRIPT_RUNS.md` (resources: scopes, lifetime, size setting, list
and discard, disk layout and URI forms; runs: ownership by session, the 16 executing),
`ACCESS_RESTRICTIONS.md` (the two new tools; the compact-form narrowing left from 26.4.1),
`BATCH_MODE.md` (envelope ownership, the bound per long session, the header correction table),
`REQUEST_HEADERS.md` (architecture), `CLI_OPTIONS.md` / `YAML_CONFIG.md` (`--resource-max-mb`,
read buffer default, envelope bound wording), `README.md`, `ARCHITECTURE.md`,
`STATEFUL_SESSION_GUIDE.md`, `DEBUGGER.md` (long session on every transport; `DebugStart` on HTTP),
`SECURITY.md` (envelope check, resources' scopes: a global resource is readable by every caller),
`HANDLER_EXPORTER.md` and the embedder architecture doc (contracts take a session key),
`AVAILABLE_TOOLS*.md` (generated), package READMEs (`script-runs`, `background-runs-memory`).
CHANGELOG 26.5.1, dated, with **MIGRATION-26.5.md**: on Streamable HTTP state needs
`SessionOpen`; ownership moved from the SAP user to the long session (sessions of one technical
user no longer share runs or resources); the three store contracts' key; the removed
`RuntimeRunClass` arguments; a write answered `406` no longer resent.

## 10. Tests

Each rule gets a unit test that fails without it (break it, see red, revert):
isolation by session (two sessions, one SAP user: neither sees the other's resources, runs,
envelopes); unknown and foreign URI/handle answer alike; nothing expires (fake clock forward);
no count or total (many writes accepted); the size bound and its setting; file store refuses a
link, a FIFO, an oversized file unread; list and discard; global readable by another session,
not discardable; the 16 counts executing only (16 ended runs kept, a 17th starts); session end
discards resources and stops runs; HTTP refuses state without a long session and runs a long
read in the call; envelope accepted with other credential headers in the same session; read
buffer unbounded by default; header correction per table row; `RuntimeRunClass` reads no
trace list. Access-policy parity (from the 26.4.1 review): direct, script and background calls
under one mixed allowlist/denylist reach the same verdict. Live (E19, one run, controller):
`RuntimeRunClass` with profile, then the trace found by `RuntimeListProfilerTraceFiles`;
a lock taken and released inside an HTTP long session.

## Open for the owner

1. **Embedder contracts change in a patch** (`IResourceStore`, `IScriptRuns`, `IBackgroundRuns`
   take a session key): 26.5.0's contracts are a day old, the goal calls this a design fix —
   confirm it stays 26.5.1.
2. The *(call)* points above: session-identity key not the handle text; global URI form
   `mcp-abap://global/`; globals not discardable by a tool; `--resource-max-mb`; long reads run
   in the call on HTTP without a session; a `POST` answered `406` not resent;
   `RuntimeRunClass` answers `started_at`.

# @mcp-abap-adt/sse

The HTTP+SSE server of MCP ABAP ADT: the binary `mcp-abap-adt-sse`, and `SseServer`, which serves
the ADT tools of [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib) over MCP's
HTTP+SSE transport on an Express app — a `GET` on the SSE path opens a connection, and that
connection's `POST`s are routed to it by `sessionId` — with DNS rebinding protection and optional
TLS. Licensed AGPL-3.0-only.

HTTP+SSE is deprecated in MCP since 2025-03-26; it is served for the clients that still speak only
SSE. A client that speaks Streamable HTTP wants
[`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http).

**The binary fixes the tool set (19.0.0).** `mcp-abap-adt-sse` serves readonly (with system and search),
high, the debugger and background runs; the readonly
tools alone are [`@mcp-abap-adt/sse-ro`](https://www.npmjs.com/package/@mcp-abap-adt/sse-ro) (`mcp-abap-adt-sse-ro`). There is no
`--exposition`: passing it, or a config file's `exposition`, stops the start with a sentence naming
the binary to install instead.

**No leftover-session tools, no session files (19.0.0).** One server holds the sessions of many
users, so it writes no runtime session file and serves no leftover-session tool; those are the
stdio binaries' (`mcp-abap-adt`, `mcp-abap-adt-ro`). Resuming a SAP session here is yours to do if you hold what it takes;
otherwise SAP ends it on its own timeout, which releases its locks: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#stdio-leftover-sap-sessions-of-a-killed-process).

**No low set (19.0.0).** `--exposition=…,low` stops the start with this sentence: *"the low set is gone from mcp-abap-adt / -http / -sse; use mcp-abap-adt-compact (or -compact-http / -compact-sse)"*. Its single-step operations are compact's — see [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries).

```bash
npm install -g @mcp-abap-adt/sse
mcp-abap-adt-sse --sse-port=3001 --system-type=onprem
```

## Credentials: the headers of the opening request

The `GET` that opens an SSE connection carries its credentials, and the server takes them from
nowhere else: no destination, no service key, no session file, no login, no auth broker.

| Header (on the `GET`) | |
|---|---|
| `x-sap-url` | the system's URL (required) |
| `x-sap-client` | the client (optional) |
| `x-sap-jwt-token` | a token you hold, presented as a Bearer token |
| `x-sap-login` + `x-sap-password` | a user and password (basic) |

- A `GET` without them is answered `400`: *this server takes credentials only from the request's
  headers: send x-sap-url with x-sap-jwt-token, or with x-sap-login and x-sap-password*.
- A `GET` or a `POST` carrying `x-mcp-destination` is answered `400`: *destinations are served only
  by mcp-abap-adt (stdio); send x-sap-* headers*. Destinations are
  [`@mcp-abap-adt/core`](https://www.npmjs.com/package/@mcp-abap-adt/core)'s, over stdio.
- A `POST` is routed by its `sessionId` alone: its own `x-sap-*` headers are not read, so a
  connection's credential is the one it opened with.
- Each connection has its own credential, instance and connection to the system; nothing is shared
  with another connection, and nothing outlives it. The SSE session is the long session (26.5.1):
  every lock, debug session, read envelope, session resource, script and background run of the
  connection is its own, and no other connection sees it, whatever its SAP user. Held SAP state
  (locks, a debug session, read envelopes) lives in the connection's instance until the connection
  closes, its stop tool runs or the idle bound (`--state-idle-minutes`) ends it; the session's
  resources and kept run answers last until the connection closes.
- The system kind follows `--system-type` / `SAP_SYSTEM_TYPE` and is required — no request header
  states it. Without it the binary does not start: exit `1` before anything listens, on stderr
  `[MCP] The SAP system type is required — set --system-type, SAP_SYSTEM_TYPE (the environment)
  or system-type (YAML) to onprem, cloud or legacy; the server did not start`. (An embedder's own host of the
  exported server class reads `SAP_SYSTEM_TYPE` at each call: a call without it is refused
  `system_type_required`, nothing sent.)

Beside the credential, the opening `GET` may state `x-sap-responsible`, `x-sap-master-system`,
`x-sap-language` and the debugger's `x-sap-debug-terminal-id` / `x-sap-debug-ide-id` (then the
environment's `SAP_*`).

The system is asked first, when the stream's connection is created (`systeminformation`, once per
stream, by `@mcp-abap-adt/responsible-rules`): its user and system id win over
these headers. They count only where an on-premise system gives no information — the responsible
if stated, else the login, else the call is refused `system_user_unknown`; on ABAP Cloud no
information is an error (`cloud_without_systeminformation` for a `404`, else
`system_lookup_failed`). See [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#every-transport-only-lock-and-unlock-are-sent-stateful-and-an-instances-calls-run-one-at-a-time).

## Options

As before 19.0.0, under the same names: `--sse-host` / `MCP_SSE_HOST`, `--sse-port` /
`MCP_SSE_PORT` (default `3001`), `--sse-path` (default `/sse`), `--post-path` (default
`/messages`), `--sse-allowed-hosts` / `MCP_SSE_ALLOWED_HOSTS`, `--sse-allowed-origins` /
`MCP_SSE_ALLOWED_ORIGINS`, `--sse-enable-dns-protection` / `MCP_SSE_ENABLE_DNS_PROTECTION`,
`--tls-cert` / `--tls-key` / `--tls-ca` (`MCP_TLS_*`), `--system-type`, `--state-idle-minutes` / `MCP_STATE_IDLE_MINUTES`, `--session-keep-alive-minutes` / `MCP_SESSION_KEEP_ALIVE_MINUTES` (the session keep-alive of the server's long-lived connection to SAP, which holds its session (HTTP or RFC); fresh connections for background runs and long reads are not pinged; default 10, `0` off), `--conf`, `--help`, `--version`;
new in 19.0.0, `--shutdown-timeout` / `MCP_SHUTDOWN_TIMEOUT` (see [Shutdown](#shutdown)).

## A closed connection disposes its instance

An SSE connection closes as a stdio client's transport does: it is one long stream with the
credentials of its opening `GET`, one instance per stream. When it closes — or fails while it is
being set up — its session leaves the routing map at once (a later `POST` for it is an unknown
session) and its instance is closed: no call of it starts any more, **its ADT sessions are logged
off at once** — its connection, the debugger's, a long read's own; the logoff releases a lock a
tool holds — and its running tools are interrupted: **nothing waits for a running tool**, a queued
call never starts, and no state undo is sent (the logoff ends the held state). A running tool
whose next step would open an ADT session of its own (a debugger start, a package lock over RFC)
is refused before it logs on: a closed connection's instance opens no new session. Then its MCP
server and stream are closed. A background run the connection started is cut with it — its
session logged off at once with the others; its records, and the session's resources, are
dropped. Another
connection's tools, instance and background runs are not touched.

## Shutdown

On `SIGTERM` / `SIGINT` / `SIGHUP` / `SIGQUIT` (`SIGBREAK` on Windows), or a crash outside a
tool (then exit `1`), the server stops listening and takes no new call (a `POST` arriving after
it is answered "The server is shutting down." and reaches no tool), **logs off every ADT session
of the process at once** and interrupts the running tools — nothing waits for a running tool —,
lets each logoff finish (until SAP answered it or its connection failed), then ends every stream.
It exits `0`. There is no deadline. A killed process (`SIGKILL`, out of memory) sends no logoff:
SAP keeps its sessions until its own timeout. A second signal, or
`--shutdown-timeout=<seconds>` (no default), matters only while a logoff is still being written or
answered: exit `1` naming the requests still running. That forced close is the one end that does
not wait for SAP's answers, a deliberate exception: it exits once each logoff is written, so a
session whose logoff SAP had not received whole can stay until SAP's security-session timeout.
This server keeps no runtime session files, so nothing lists such a session
(`ListLeftoverSessions` is stdio's, where such a session keeps its file for the next process).

## Health

`GET /mcp/health` answers `{ status: 'ok', uptime, version, transport: 'sse', activeSessions }`.

## Embedding

`new SseServer(handlersRegistry, options)` — the same options, and `app` to register the routes on
your own Express (or CAP) application. `main({ toolSet, program, version, packageName })` is the binary's launcher
(`@mcp-abap-adt/sse/launcher`; `packageName`, the package a second copy of lib asks to reinstall,
is optional on this path and defaults to `@mcp-abap-adt/sse`, as 19.1.0's
`{ toolSet, program, version }` still compiles). An embedder that stops the server itself calls `stop()`: the listener
closes and every open connection gets the close above — its ADT sessions logged off at once, its
running tools interrupted, no state undo sent —, joined where one is already closing; it never
rejects. The binary's own shutdown calls `stopListening()`, logs every session of the process off
at once (lib's `installTransportShutdown`), then `releaseConnections()`, which closes the client
connections left.

**Where the code lives (19.2.0).** The launcher and `SseServer` live in
[`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime),
which is installed with this package; this package holds the `mcp-abap-adt-sse` binary and its
version. Its exports are unchanged, as re-exports: `@mcp-abap-adt/sse` of
`server-runtime/sse/server` (its `SseServer` answers sse's version when constructed without one),
`@mcp-abap-adt/sse/launcher` of `server-runtime/sse`. No other server package depends on this one:
`compact-sse`, `sse-ro` and `compact-sse-ro` run the same launcher from `server-runtime`. The
runtime also carries the stdio destination layer, so `@mcp-abap-adt/auth-broker` and
`@mcp-abap-adt/auth-stores` are installed with this server; it never loads them.

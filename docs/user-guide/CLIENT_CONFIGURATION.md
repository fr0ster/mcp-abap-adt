# Client Configuration Guide

This guide explains how to configure MCP clients to connect to the MCP ABAP ADT server: `mcp-abap-adt`
(stdio) or `mcp-abap-adt-http` (Streamable HTTP).

If you prefer not to edit JSON/TOML by hand, use the configurator CLI:
`@mcp-abap-adt/configurator` (repo: [`mcp-abap-adt-conf`](https://github.com/fr0ster/mcp-abap-adt-conf), docs: [CLIENT_INSTALLERS.md](https://github.com/fr0ster/mcp-abap-adt-conf/tree/main/docs/CLIENT_INSTALLERS.md)).

## Overview

A binary is its transport (there is no `--transport` option):
- **stdio** - `mcp-abap-adt` (`@mcp-abap-adt/core`), for MCP clients like Cline, Cursor: one destination through the auth broker
- **streamable-http** - `mcp-abap-adt-http` (`@mcp-abap-adt/http`): each request's `x-sap-*` headers

The HTTP binaries take SAP connection parameters **only** from HTTP headers: no destination, no
service key, no session file, no login. A request without them is answered `400`, and so is one
carrying `x-mcp-destination` ("destinations are served only by mcp-abap-adt (stdio); send x-sap-*
headers").

For stdio, the client starts the server itself: `mcp-abap-adt` (or `mcp-abap-adt-compact`, or `npx -y @mcp-abap-adt/core`) with `--env-path=<file>` or `--mcp=<destination>`. Configurations for the full and compact server, RFC/SNC and a company CA: [Cline configuration](../installation/CLINE_CONFIGURATION.md) and [examples](../installation/examples/README.md).

**Which tools the client gets** is chosen in the same arguments. Without a word of it the server starts with
`--set ro --profile tiny`: it changes no development object, and the model works through scripts. Add `--set rw` to let
it change them, and `--profile full`, `analysis`, `development` or `support` for another list, for example:

```json
{
  "mcpServers": {
    "abap": {
      "command": "mcp-abap-adt",
      "args": ["--mcp=<destination>", "--system-type=onprem", "--set=rw", "--profile=development"]
    }
  }
}
```

An HTTP server's set and profile are its own start parameters, the same for every client. How they work together with
the access lists: [Three layers](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).

### Methods That Require SAP Configuration

**Only `tools/call` requires SAP configuration** - all other MCP methods work without SAP connection:
- `tools/list` - List available tools (no SAP config needed)
- `tools/get` - Get tool metadata (no SAP config needed)
- `initialize` - Initialize MCP session (no SAP config needed)
- `ping` - Health check (no SAP config needed)
- `notifications/initialized` - Notification (no SAP config needed)
- `tools/call` - **Execute a tool** (requires SAP configuration)

This means you can query available tools, get tool descriptions, and initialize the connection without providing SAP credentials. Only when a tool that reaches SAP is called, by the model or by its script, does the server require SAP authentication.

## Streamable HTTP Configuration

### Basic Configuration

```json
{
  "local-mcp-http": {
    "disabled": false,
    "timeout": 60,
    "type": "streamableHttp",
    "url": "http://localhost:3000/mcp/stream/http"
  }
}
```

### Configuration with SAP Connection Headers

When using HTTP transport, a request can carry its own connection. The headers state the system and **one** credential; the authentication is decided by which credential is present, so no header states it:

```json
{
  "local-mcp-http": {
    "disabled": false,
    "timeout": 60,
    "type": "streamableHttp",
    "url": "http://localhost:3000/mcp/stream/http",
    "headers": {
      "x-sap-url": "https://your-sap-system.example",
      "x-sap-client": "100",
      "x-sap-jwt-token": "your_jwt_token_here"
    }
  }
}
```

### Supported HTTP Headers

| Header | Required | Description | Example |
|--------|----------|-------------|---------|
| `x-sap-url` | Yes* | SAP system URL | `https://system.example` |
| `x-sap-client` | No | SAP client | `100` |
| `x-sap-jwt-token` | Yes* (for a token) | A JWT access token you hold. It is used as it is: the server cannot renew it | `eyJhbGciOiJSUzI1NiIs...` |
| `x-sap-login` | Yes* (for basic) | Username for basic authentication; on-premise also the responsible of created objects when none is stated (only on this `x-sap-url` connection, not on a destination request) | `your_username` |
| `x-sap-password` | Yes* (for basic) | Password for basic authentication | `your_password` |
| `x-sap-master-system` | No | Master system of created objects; wins over the environment | `<system id>` |
| `x-sap-responsible` | No | Responsible person of created objects; wins over the login. The process's `SAP_RESPONSIBLE` is not read | `<user>` |
| `x-sap-language` | No | Master language of created objects | `EN` |
| `x-sap-debug-terminal-id` | No | The debugger's terminal id; the process's `SAP_DEBUG_TERMINAL_ID` is not read. Random per instance when none is stated | `<terminal id>` |
| `x-sap-debug-ide-id` | No | The debugger's IDE id; same order. The system keys its listener conflict by it: a shared IDE id means shared catches and no conflict ([Debugger](DEBUGGER.md#the-sap-ids-and-when-to-share-one)) | `<IDE id>` |
| `x-sap-debug-breakpoint-conflict` | No | `replace` or `refuse-if-held` ([Debugger](DEBUGGER.md#the-breakpoint-set-and-its-key)); wins over an embedder's `breakpointConflict` option; the process's `SAP_DEBUG_BREAKPOINT_CONFLICT` is not read | `refuse-if-held` |
| `x-mcp-state-handle` | No (Streamable HTTP) | The `state_handle` of an open long session, which holds the state (a lock, a batch, a debug session, an envelope, resources, runs), for a client that sets headers: the alternative to the `state_handle` argument every tool declares on the Streamable HTTP binaries, which is how a model sends it. When both are sent, the header wins. A bearer secret | `<state_handle>` |

\* A request must carry `x-sap-url` and either `x-sap-jwt-token` or both `x-sap-login` and `x-sap-password`; without them it is answered `400`. `x-mcp-destination` is answered `400`.

**Held state over Streamable HTTP.** Each request is served by a new instance unless it carries
the `state_handle` of an open long session. State — a lock, a batch, a debug session, a read
envelope, a resource, a script or background run — is created only inside a long session: open
one (`SessionOpen`; compact `HandlerSession` `action: 'open'`) and send its `state_handle` as the
`state_handle` argument of every call — every tool of `mcp-abap-adt-http` and
`-compact-http` declares that optional argument — or in the
`x-mcp-state-handle` header. A call that would create state without it is refused
`long_session_required`, nothing sent (since 26.5.1); a long read without it runs in the call. The
long session keeps one SAP session for its calls; close it (`SessionClose`; `action: 'close'`),
which stops its runs, logs the session off and discards its session resources and runs — refused
(`long_session_locked`, listing each locked object) while a lock is held in the session — its own or
a running script run's —, which is released first; a
session never closed ends at the idle bound (`--state-idle-minutes`). On stdio the process is the long session: nothing to open there. The
model keeps its handles: there is no list tool. See
[`@mcp-abap-adt/http`](../../http/README.md#held-state-and-the-long-session) and
[Batch Mode](BATCH_MODE.md#over-streamable-http).

### The 2026-07-28 era over Streamable HTTP

New in 26.6.0. The Streamable HTTP binaries serve MCP 2026-07-28 beside the earlier eras, decided
per POST by its body: a request whose method is `server/discover`, or whose `_meta` claims
`io.modelcontextprotocol/protocolVersion`, is of the 2026-07-28 era; a notification whose body claims no version
takes the era of its `MCP-Protocol-Version` header (agy's `notifications/roots/list_changed` carries the header and
no claim); every other POST (`initialize` and what follows it) is served exactly as before. `--protocol legacy` serves every
POST as before ([CLI options](CLI_OPTIONS.md)).

A 2026-07-28 request carries these headers beside its body, as the binding of that era requires:

| Header | Value |
|---|---|
| `MCP-Protocol-Version` | `2026-07-28` |
| `Mcp-Method` | the body's `method` |
| `Mcp-Name` | `params.name` of `tools/call` and `prompts/get`, `params.uri` of `resources/read`, `params.taskId` of `tasks/get`, `tasks/update` and `tasks/cancel`; a value that is not plain ASCII as `=?base64?<Base64 of its UTF-8>?=` |

A missing or different header is answered `400`, JSON-RPC `-32020`, in fixed words. A request
claiming another version is answered `-32022` with the supported versions; a JSON-RPC batch holding
a 2026-07-28 request is `400` `-32600`; `GET` is `405`; a method the server does not implement
is `404` with JSON-RPC `-32601`. `subscriptions/listen` is served (26.6.0): a POST naming a long session in
`x-mcp-state-handle` gets an SSE stream — the acknowledgment, then each list change a
[profile switch](ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile) of that long session makes,
stamped with the listen's id — closed with its empty result when the long session ends and at the shutdown; a listen
that names no open long session is acknowledged with nothing to deliver and closed at once, since there is no list
change outside one. `server/discover` states `listChanged` for tools and prompts only where `UseProfile` is served. `server/discover` and `ping`
need no `x-sap-*` header; every other request carries them as before, and `x-mcp-state-handle` (or the
`state_handle` argument) where it works in a long session. A script run is a task only inside a
long session, and its task id is the run's handle: `tasks/get` and `tasks/cancel` carry the task id
alone ([A run as a task](SCRIPT_RUNS.md#a-run-as-a-task)).

**Notes:**
- For a token that is renewed for you, use a destination with browser login on `mcp-abap-adt` (stdio, below), not a header.
- 16.0 stopped reading the earlier headers for a destination, an authentication type and a refresh token; see the [migration note](../MIGRATION-16.0.md).

### Which clients follow a profile switch

[`UseProfile`](ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile) changes the tools the server
serves the model; whether the model can call a tool the switch added depends on the client re-reading `tools/list`
after `notifications/tools/list_changed` (on the 2026-07-28 era: on its `subscriptions/listen` stream, which stdio
serves too). Measured with the probe of the 26.6.0 branch, 2026-12-16:

| Client | Era it speaks | Re-reads `tools/list` after a switch | Notes |
|---|---|---|---|
| Claude Code 2.1.346 | 2026-07-28 (default) | yes — it opens a `subscriptions/listen`, and `UseProfile`'s answer waits for its re-list | a tool the switch removed is refused by the client itself; one added is offered in the model's next request |
| Claude Code 2.1.346 | earlier (`MCP_PROTOCOL_NEGOTIATION=legacy`) | yes — after the plain `notifications/tools/list_changed` | the answer is not held on that era: the re-list may come one request late |
| agy 1.5.32 | 2026-07-28 | yes — it opens a listen and re-lists | its lazy tool caller calls a tool by name even when its list lacks it; the server refuses one switched off |
| Codex 0.177.4 | 2026-07-28 — it sends `server/discover` first even with `features.mcp_2026_07_28 = false` | no — on that era it never opens `subscriptions/listen` ([openai/codex#62681](https://github.com/openai/codex/issues/62681), open as of 2026-12-16), so no change reaches it | `mcp_tool_list_changed` (an under-development flag, off by default) does not change that on this era |
| Codex 0.177.4, `features.mcp_tool_list_changed = true`, server on `--protocol legacy` | earlier — our server answers no `server/discover`, so Codex falls back to `initialize` | yes — after the plain `notifications/tools/list_changed` | the only way a switch reaches Codex: both the flag **and** `--protocol legacy`; otherwise start it with `--profile <name>` |

**Codex:** a switch reaches it only with `mcp_tool_list_changed = true` in its config **and** this server started
with `--protocol legacy` (Codex 0.177.4 speaks the 2026-07-28 era whenever the server answers `server/discover`,
whatever its `mcp_2026_07_28` setting, and on that era opens no listen). Otherwise give it the profile at the start:
`--profile <name>`.

**Over Streamable HTTP** (measured 2026-12-16 with the HTTP client probe): no client sends `x-mcp-state-handle` on
its own `tools/list` or `subscriptions/listen`, so those reach a fresh instance and answer the start's tools; a
switch never changes the client's own tool list there.

| Client | After a switch over Streamable HTTP |
|---|---|
| Claude Code | its tool list never changes; it refuses the added tools itself, before any call |
| Codex | the same: its list never changes, and it refuses the added tools itself |
| agy | its list never changes either, but it reaches the switched tools through its generic `call_mcp_tool`, passing the long session's `state_handle` |

So on HTTP `UseProfile`'s description says that the client's own list stays as it was, and its answer and
`choose-profile` (computed at the switch) say how the switched tools are reached: by calls that carry the long
session's `state_handle` — from a script with `mcp.call` (where the model is served the run tool), or by a client
that calls tools by name, like agy — and every other client is started with `--profile <name>`. The server side works with the header (checked with `curl`).

**A client that falls back** (stdio): a client whose `server/discover` probe gives up — Claude Code falls back after a
few seconds when the answer is slow — sends `initialize` next; the server then serves that connection on the client's
earlier era from that request on, so the switch's `notifications/tools/list_changed` reaches it as a plain
notification. A `server/discover` alone keeps the 2026-07-28 era.

A client that never re-reads keeps the list it got at the start: the switch's answer names the way round — the
tools inside a script with `mcp.call` where the model has the run tool, else `--profile <name>` at the start. A switch
down saves no tokens in a running Claude Code session (the removed definitions stay in its prompt); the token win of a
small profile is at the start.

## Basic Authentication

For on-premise systems using basic authentication:

```json
{
  "local-mcp-http": {
    "disabled": false,
    "timeout": 60,
    "type": "streamableHttp",
    "url": "http://localhost:3000/mcp/stream/http",
    "headers": {
      "x-sap-url": "https://your-onpremise-system.com:8000",
      "x-sap-login": "your_username",
      "x-sap-password": "your_password"
    }
  }
}
```

**Note:** Over HTTP the user and password come only from the headers (`x-sap-login`, `x-sap-password`); a server `.env` is read only by `mcp-abap-adt` (stdio).

**System context headers** (`x-sap-master-system`, `x-sap-responsible`) are optional, and apply only where an on-premise system gives no information (no `systeminformation`, an answer without the user, or an error): the user and the system id the system names win over them, on every kind of system. Where they apply, they win over the process environment and the login — for this request only; without `x-sap-responsible` (and no `SAP_RESPONSIBLE`) the responsible is the login: here `x-sap-login`. See [System context](#system-context-for-on-premise-systems).

## Destinations

`mcp-abap-adt` (stdio) supports **three authentications** — basic (HTTP or RFC), SNC (RFC only, passwordless) and JWT with browser login (`authorization_code`); a JWT you hold goes in the `x-sap-jwt-token` header of `mcp-abap-adt-http`. The full table, with the `.env` keys of each, is in [Authentication & Destinations](AUTHENTICATION.md); this section is about wiring a client to one.

A process serves **one default destination**, chosen by:

1. `--mcp=<destination>` — a named destination: `service-keys/<destination>.json` and `sessions/<destination>.env`, read field by field (the `.env` wins).
2. `--env-path=<path|file>` (or `MCP_ENV_PATH`) or `--env=<destination>` (`sessions/<destination>.env`) — one env file, used as it is. A file that does not exist is refused at startup, naming the parameter and the path.

Otherwise there is no default destination. Nothing is looked up in the working directory: a `.env` there is read only when you name it (`--env-path=./.env`).

```bash
# stdio: a named destination
mcp-abap-adt --mcp=TRIAL --system-type=cloud

# stdio: one env file
mcp-abap-adt --env-path=/path/to/.env --system-type=<onprem|cloud>
```

Destinations are served only by `mcp-abap-adt` (stdio); `mcp-abap-adt-http` refuses
`--mcp`, `--env` and `--env-path` at start, naming `mcp-abap-adt`. Without any of them, stdio starts in
inspection-only mode (the tool list of the stated system type answers — inspection needs `--system-type` too; a tool call needs a connection).

**Two systems that are never up at the same time** (one server each, as an MCP client starts
them): `--deferred-logon` starts each without contacting its system, so neither fails at the
start; a call to the one that is down answers `no_connection` with its cause code, and once the
system is started the next call logs on — no reconnect by hand
([--deferred-logon](CLI_OPTIONS.md#--deferred-logon)).

```bash
mcp-abap-adt --env=system-a --system-type=onprem --deferred-logon
mcp-abap-adt --env=system-b --system-type=onprem --deferred-logon
```

### How It Works

1. **One destination per process.** For another destination, start another process (`--mcp=<other>`).
2. **One login at a time.** Several first requests to the same new destination share one login; destinations logging in at once take turns on the callback port.
3. **The session is the server's to keep current.** A token obtained or renewed is stored with the secret alone (the token, its expiry and refresh token). An env file you named is written back; a named destination's session is written to `sessions/<destination>.env` only with `--unsafe`, otherwise it is kept in memory and a restart logs in again.
4. **A destination is read once per process.** A change you make to a `.env` from outside (a new password, a token handed over again) takes effect on restart.

### Service Key Storage

- Linux/macOS: `~/.config/mcp-abap-adt/service-keys/{destination}.json`
- Windows: `%USERPROFILE%\Documents\mcp-abap-adt\service-keys\{destination}.json`
- Sessions: `.../sessions/{destination}.env` (only with `--unsafe`)
- `--auth-broker-path` / `AUTH_BROKER_PATH` move both directories.

Download the service key JSON from SAP BTP and save it as `{destination}.json`; the file name without `.json` is the destination name (case-sensitive).

**An XSUAA key** carries the UAA, not the ABAP system. State the system's URL as `XSUAA_MCP_URL` in `sessions/{destination}.env`; without it the destination is refused naming `XSUAA_MCP_URL`.

### Session Storage

By default a named destination's session (JWT and refresh token) is kept **in memory**: nothing is written, and a restart logs in again. With `--unsafe` (or `MCP_UNSAFE=true`) the session is written to `sessions/{destination}.env` in plain text and survives restarts. An env file named with `--env` / `--env-path` is written back whatever `--unsafe` says.

### First-Time Authentication (JWT, browser login)

1. The server reads the destination.
2. With no valid session it opens the system's login page in the chosen browser (`--browser`) and waits for the redirect on port `61001` (`--browser-auth-port`).
3. The token is stored (see above) and used from then on; it is renewed with the refresh token, and a new login is the fallback.

### Example: Complete Setup

1. **Create the service key** as `service-keys/TRIAL.json` (an ABAP service key).
2. **Configure the client** — it starts the server; no credentials in it:
```json
{
  "mcpServers": {
    "mcp-abap-adt": {
      "command": "mcp-abap-adt",
      "args": ["--mcp=TRIAL", "--system-type=cloud"]
    }
  }
}
```
3. **At the start** (before your MCP client sees the tools): the browser opens for authentication.
   **Tool calls** use the stored token.

### Custom Paths

```bash
# Unix/Linux/macOS
mcp-abap-adt --mcp=TRIAL --auth-broker-path=~/prj/tmp/ --system-type=cloud
# Windows
mcp-abap-adt --mcp=TRIAL --auth-broker-path=C:\prj\tmp\ --system-type=cloud
```

The server uses `service-keys` and `sessions` subdirectories of that path (`~/prj/tmp/service-keys/`, `~/prj/tmp/sessions/`).

### Server Command-Line Options

| Option | Effect |
|--------|--------|
| `--mcp=<destination>` | Named destination |
| `--env=<destination>` | `sessions/<destination>.env` as one env file |
| `--env-path=<path\|file>` | One env file; relative paths resolve from the working directory |
| `--auth-broker-path=<path>` | Base directory of `service-keys/` and `sessions/` |
| `--unsafe` | Write named destinations' sessions to disk |
| `--browser`, `--browser-auth-port` | Browser and callback port (default `61001`) of a login |

These are `mcp-abap-adt`'s (stdio). Every parameter of each binary, with its environment and YAML forms, is in [CLI_OPTIONS.md](CLI_OPTIONS.md). An invalid port, enum or flag value is refused at startup.

## Server Configuration

The Streamable HTTP server is its own package:

```bash
mcp-abap-adt-http --port=3000 --system-type=<onprem|cloud>
# or without installing
npx -y @mcp-abap-adt/http --port=3000 --system-type=<onprem|cloud>
```

It takes no destination and no `.env`: each request carries its credential in `x-sap-*` headers.

### Environment Variables

The connection lives in a `.env` file the server is told about (`--env-path`, `--env` or `--mcp`). The start reads three settings from that file — `SAP_CONNECTION_TYPE`, `SAP_SYSTEM_TYPE` and `SAP_SQL_LINE_BREAK` — each after its CLI flag and the process environment and before YAML, without copying anything into the process environment; the client, the language and the RFC address are the destination's own. See [What the start reads from the destination's `.env`](CLI_OPTIONS.md#what-the-start-reads-from-the-destinations-env). Process-level settings (`NODE_EXTRA_CA_CERTS`, `PATH` for the RFC SDK on Windows) belong in the shell or the MCP client's `env` block.

**A JWT you hold** is not served over stdio (19.0.0): send it in the `x-sap-jwt-token` header to
`mcp-abap-adt-http`, or create the session with `mcp-auth`. A `.env` stating
`SAP_GRANT_TYPE=none` is refused at startup, saying so.

**For JWT with browser login** (the server obtains and renews the token; no token in the file at first):
```env
SAP_URL=https://your-sap-system.example
SAP_CONNECTION_TYPE=http
SAP_AUTH_TYPE=jwt
SAP_GRANT_TYPE=authorization_code
SAP_UAA_URL=https://your-uaa.example
SAP_UAA_CLIENT_ID=your_client_id
SAP_UAA_CLIENT_SECRET=your_client_secret
```

**For SNC (passwordless, RFC):**
```env
SAP_ASHOST=your-application-server.example
SAP_SYSNR=00
SAP_CLIENT=100
SAP_LANGUAGE=EN
SAP_AUTH_TYPE=snc
SAP_SNC_PARTNERNAME='p:CN=<system>, O=<org>, C=<country>'
```
Add `SAP_CONNECTION_TYPE=rfc` to the `.env`, or start the server with `--connection-type=rfc`. No user and no password: the SNC credential is mapped to an ABAP user by its SNC name. An RFC destination states its address, `SAP_CLIENT` and `SAP_LANGUAGE`, and no `SAP_URL`; nothing is derived from a URL and nothing has a default.

**For RFC through a message server and a logon group** (basic or SNC), in place of `SAP_ASHOST` and `SAP_SYSNR`:
```env
SAP_CONNECTION_TYPE=rfc
SAP_MSHOST=your-message-server.example
# SAP_MSSERV or SAP_SYSID (or both) is required beside SAP_MSHOST
SAP_SYSID=ABC
# The logon group is required
SAP_GROUP=<logon group>
SAP_CLIENT=100
SAP_LANGUAGE=EN
# Optional: a SAProuter string, with either address
# SAP_SAPROUTER=/H/your-router.example/S/3299/H/
```
The same fields are `--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter` (and `--ashost`, `--sysnr`, `--client`, `--language`) and the YAML keys of those names; see [RFC Setup](../installation/RFC_SETUP.md#through-a-message-server-and-a-logon-group).

**For basic authentication (on-premise):**
```env
SAP_URL=https://your-onpremise-system.com:8000
SAP_CONNECTION_TYPE=http
SAP_AUTH_TYPE=basic
SAP_USERNAME=your_username
SAP_PASSWORD=your_password
SAP_CLIENT=100
SAP_SYSTEM_TYPE=onprem

# System context (optional): the responsible defaults to SAP_USERNAME;
# without SAP_MASTER_SYSTEM the master system is left out of the request
# SAP_RESPONSIBLE=<user>
# SAP_MASTER_SYSTEM=<system id>

# Debugger ids (optional): random per instance when absent;
# the x-sap-debug-* headers win over these
# SAP_DEBUG_TERMINAL_ID=<terminal id>
# SAP_DEBUG_IDE_ID=<IDE id>
# SAP_DEBUG_BREAKPOINT_CONFLICT=replace
```

### SAP System Type

The `SAP_SYSTEM_TYPE` environment variable controls which tools are available and how the server interacts with the SAP system. **It is required (19.0.0): there is no default, and the kind is never guessed** — not from the credential, the URL or the system's answers.

| Value | Description |
|-------|-------------|
| `cloud` | ABAP Cloud / BTP systems |
| `onprem` | On-premise systems (BASIS ≥ 7.50) |
| `legacy` | Legacy on-premise systems (BASIS < 7.50) — **not supported at present**, see below; connects as on-premise |

**Why this matters:** Different SAP environments support different ADT endpoints. The server takes the tools it registers, their enums and the object types each argument accepts from the ADT type table of the stated system type (`@mcp-abap-adt/interfaces-adt`'s `ADT_TYPES_ONPREM`, `ADT_TYPES_CLOUD`), and builds the client of that system type. For example, a program is created, changed and activated on `onprem` only; on `cloud` it is read, checked and unit-tested (SAP's programs).

**On `legacy`:** no tool that reads or changes development objects declares that environment, so a server started with `SAP_SYSTEM_TYPE=legacy` offers none of them. What names no environment is still listed: the abapGit tools (core `ListAbapGitRepos`, `CheckAbapGitRepo`, `GetAbapGitFile`, `LinkAbapGitRepo`, … ; compact `HandlerAbapGitGet`, `HandlerAbapGit`), not tried on such a system either, and the script, resource, background-run, leftover-session and compact batch tools. Support for legacy systems is parked on the `parked/legacy-support` branch until it can be tried against a live one — it was declared on 142 tools and had never been run against such a system, which is a claim rather than a fact.

**Without it** `mcp-abap-adt` does not start a destination (exit `1`, naming the parameter), `mcp-abap-adt-http` and `mcp-abap-adt-compact-http` do not start (exit `1` before anything listens; no request header states the kind). A value other than the three is refused the same way. `HandlerExporter` requires none (see below). Inspection-only stdio (no destination) needs it too: it lists the tools of that kind's table, and without it the start is refused (exit `1`) — there is no default.

You can also set this via CLI: `--system-type=onprem`, or YAML `system-type: onprem`. Precedence: the CLI flag, then the environment — which the `--env` / `--env-path` `.env` value joins, never over one already set — then YAML.

#### Per-Instance Override (embedders)

When embedding the tools via `HandlerExporter`, pass `systemType` in the constructor options to bind one exporter to a specific SAP system type, independent of the process-global `SAP_SYSTEM_TYPE` env var:

```ts
new HandlerExporter({
  includeReadOnly: true,
  includeHighLevel: true,
  systemType: 'onprem', // or 'cloud'
});
```

Use this when one host serves multiple SAP systems per request — for example, a proxy that resolves a BTP destination at request time and decides whether it is OnPremise (Cloud Connector) or an internet-facing cloud endpoint. Mutating `process.env.SAP_SYSTEM_TYPE` per request is not safe, not required, and not read: a server's kind is fixed when it is constructed.

**One kind per server, fixed at construction:** `options.systemType`, else `process.env.SAP_SYSTEM_TYPE` as it is when the server is constructed — a later change is not read. That one kind lists the tools, checks every call's arguments and runs it, and states the kind of the injected connection, by which the rules you pass (`systemContextRules`, below) read its `systeminformation` — never the URL. Without one the server still constructs, every tool is listed, and every call that takes a connection is refused `system_type_required` before anything is sent: an embedder states one. A connection built for another kind (`createAbapConnection`) or declared for another (`declareSystemKind`) is refused `system_type_conflict` before it is used.

### System Context for On-Premise Systems

When creating ABAP objects, SAP ADT takes `responsible` and `masterSystem` attributes in the XML request body (a transport takes its owner). The server always sends a responsible person; it sends a master system only when it knows one, and otherwise leaves the attribute out so the system applies itself (as 15.x did).

**How system context is resolved**, once per destination when its connection is created (a tool's own argument per call), each from the first that has it. The system is asked first (`systeminformation`, once per destination — its credentials and its target system; each HTTP request's headers are their own —, on ABAP Cloud and on-premise alike): what it names wins over everything configured — with passwordless SSO, or a user provisioned into the system, the user exists only inside the system. The configuration (steps 3–8) applies only where an on-premise system has no such function (it answers `404`):

| Order | Source | `responsible` | `masterSystem` |
|---|---|---|---|
| 1 | The tool's own argument | `owner` (`CreateTransport`) | — (no tool takes one) |
| 2 | `systeminformation` on the connected connection | the system's user | the system id |
| 3 | Request headers (HTTP) — on-premise `404` only | `x-sap-responsible` | `x-sap-master-system` |
| 4 | The destination's own `.env` (`--env` / `--env-path` file, or `sessions/<destination>.env`) — on-premise `404` only | `SAP_RESPONSIBLE` | `SAP_MASTER_SYSTEM` |
| 5 | The process environment (stdio; Streamable HTTP reads none, 24.0.0) — on-premise `404` only | `SAP_RESPONSIBLE` | `SAP_MASTER_SYSTEM` |
| 6 | The login: the destination's own `.env` — on-premise `404` only | `SAP_USERNAME` | — |
| 7 | The login: an `x-sap-url` connection's header — on-premise `404` only | `x-sap-login` | — |
| 8 | The login: the process environment — on-premise `404` only | `SAP_USERNAME` | — |
| — | Nothing found | the create is refused | left out of the request |

The values of steps 3, 4, 6 and 7 live in the request's scope, never in a process-wide cache: two concurrent requests to different destinations, or with different headers, each see their own. The `--env` file's `SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM` and `SAP_USERNAME` are read as that destination's own and are not copied into the process environment, so they never become another destination's fallback.

The answer of step 2 is read by the system's kind: an answer naming a user is used on both kinds. Anything else — a `404` (no endpoint), an answer without the user, an error — is no information: on-premise steps 3–8 apply when the call states a responsible (`x-sap-responsible`, `SAP_RESPONSIBLE`) or, none, a login (`SAP_USERNAME` of the destination or the environment, or `x-sap-login` of an `x-sap-url` basic connection) — the login is for the logon, the responsible and `x-sap-master-system` are passed separately —, else the call is refused `system_user_unknown` ("the system gave no session user (systeminformation) and the call states no user: …; the tool did not run") and the next call asks again; a cloud system always has it, so there it is one step to the error — a `404` is `cloud_without_systeminformation` ("the destination is stated as ABAP Cloud, but its system has no systeminformation endpoint, which every ABAP Cloud system has: the configuration or the headers are inconsistent; the tool did not run"), anything else `system_lookup_failed` (a problem of the ABAP system with a valid configuration). On a cloud system steps 3–8 never count. `x-sap-login` is read only on an `x-sap-url` basic connection, which logs on with it; a destination request's `x-sap-login` is ignored. The process environment is read once: a change to `SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM` or `SAP_USERNAME` while the server runs is not picked up.

**The one exception: a message class** is created with the system's own default responsible — adt-clients' message class create takes none (15.x the same) — and is never refused for a missing one.

Whether a system is cloud is the kind its connection was built for: `SAP_SYSTEM_TYPE` / `--system-type` — required, never guessed from the credential or the URL. A connection an embedding host builds itself (not through the server's factory) has no settings to read: the server's `systemType` option states its kind, then `SAP_SYSTEM_TYPE`.

**A create without a responsible is refused.** In the servers the responsible is made with the connection, before any tool runs: an on-premise system that gives no information, with neither a responsible nor a login stated (SNC, or a token you hold, with no `SAP_RESPONSIBLE`), refuses the call `system_user_unknown` — and ends a stdio start — so no create gets that far. An embedder that passes no rules has no such step: an operation that sends a responsible — creating an object, a transport without an `owner` — and finds none is answered `"error": "system_context_missing"`, naming `SAP_RESPONSIBLE`, the `x-sap-responsible` header and the login, and no request is made. A missing master system is never refused.

**On-premise systems** are asked too — one request per connection. Where the system answers, nothing more is needed. Where it gives no information (no `systeminformation`, an answer without the user, an error), a basic destination needs nothing more — its `SAP_USERNAME` is the responsible; over SNC or with a token, set `SAP_RESPONSIBLE` in the destination's `.env` or the environment, or send `x-sap-responsible`; set `SAP_MASTER_SYSTEM` only if the system should record one other than itself.

**Cloud systems** (ABAP Cloud / BTP) take both from `systeminformation` on the connected connection — no additional configuration is needed, and none applies. A cloud destination without `SAP_CLIENT` uses the system's default client.

#### Per-request responsible and master system (embedding hosts)

**TL;DR:** a host that serves several SAP users from one process sets the responsible person per request, not in the process context.

The server's own transports already scope the headers and the destination's `.env` per request. An embedding host has its own transport: the process environment is one process-wide value, right for one MCP session per process and wrong for a host that runs requests from different SAP users side by side — every concurrent create would use the same user.

Wrap each request in a request scope instead (`requestContextFromHeaders(headers)` from the same entry point builds one from `x-sap-language`, `x-sap-responsible`, `x-sap-master-system`, `x-sap-debug-terminal-id`, `x-sap-debug-ide-id` and `x-sap-debug-breakpoint-conflict`; `x-sap-login` is not read there — set `login` yourself when the request logs on as that user):

```typescript
import { runWithRequestContext } from '@mcp-abap-adt/lib/request-context';

await runWithRequestContext(
  { responsible: 'JSMITH', masterSystem: 'DEV', masterLanguage: 'EN' },
  () => handleTheRequest(),
);
```

How the scope combines with the process context:

| Key in the scope | Result for this request |
|---|---|
| `responsible` present (even `undefined`) | The scope's value — never a process value (`SAP_RESPONSIBLE`) nor the instance's `systemContext`; the connection's parameters replace it where they are made (below) |
| `responsible` absent | The instance's `systemContext` (a `BaseMcpServer` option, per instance), else the process value (`SAP_RESPONSIBLE`) |
| `login` | The user the request is logged on as: never the responsible by itself — only the rules (below) make it one |
| `masterSystem` present (even `undefined`) / absent | The scope's value / the process value |
| `masterLanguage` | Always the scope's value inside a scope, never the process value |

Outside any scope (stdio) the process values apply: `SAP_RESPONSIBLE`.

**The connection's parameters win, where your host makes them.** The library looks nothing up and applies no rule by default. Pass a resolver (`systemContextResolver: defaultSystemContextResolver`, `@mcp-abap-adt/lib/request-context`, asks `systeminformation`) and the rules (`systemContextRules: responsibleRules`, `@mcp-abap-adt/responsible-rules` — what every server passes) to `HandlerExporter` (or a `BaseMcpServer`), and the connection's parameters are made once, before its first tool (a `HandlerExporter` handler: before the call it wraps), and kept:

- the system names its user: `responsible` ← the system's user name, `masterSystem` ← its system id;
- an on-premise system that gives no information (no `systeminformation`, an answer without the user, an error): the stated responsible, else the login (the connection's `SAP_USERNAME`, the request scope's `login`, the process `SAP_USERNAME`), with the stated master system; neither is `system_user_unknown`;
- on ABAP Cloud no information is the call's error, and the tool or handler does not run: a `404` `cloud_without_systeminformation` (the configuration is inconsistent); anything else `system_lookup_failed`. A credential failure (a chain failure, a `401`) is the call's as it came, on both kinds. A `BaseMcpServer` answers it as the tool's error; a `HandlerExporter` handler throws it (a `ServerRefusal` carrying the code and fixed words). A failure keeps nothing: the next call asks again.

With a resolver and no rules, the information is applied and no information leaves the table above as it stands; without a resolver nothing is looked up.

**Example `.env` for on-premise:**
```env
SAP_URL=http://your-sap-system:8000
SAP_CONNECTION_TYPE=http
SAP_AUTH_TYPE=basic
SAP_USERNAME=JSMITH
SAP_PASSWORD=secret
SAP_CLIENT=100
SAP_SYSTEM_TYPE=onprem
# Optional: SAP_RESPONSIBLE (defaults to SAP_USERNAME), SAP_MASTER_SYSTEM (else left out)
```

In Claude Code (`claude_desktop_config.json` or `mcp.json`), name that file — the connection is not read from the `env` block:
```json
{
  "mcpServers": {
    "mcp-abap-adt": {
      "command": "mcp-abap-adt",
      "args": ["--env-path=/path/to/<destination>.env", "--system-type=<onprem|cloud>"]
    }
  }
}
```

A `.env` is read once per process: a change to it takes effect on restart.

## Dynamic Configuration Updates

`mcp-abap-adt-http` builds each request's connection from its own `x-sap-*` headers. This allows:

1. **Multi-tenant scenarios**: Different clients can connect to different SAP systems
2. **Token handover**: A request may carry a different `x-sap-jwt-token`; the server does not renew it
3. **Runtime configuration**: Configure connections without modifying server files

Nothing is stored, shared or cached across requests.

## Client hints

The server's guide index links to a page for each client.

### Codex

For a long MCP call, set `tool_timeout_sec` in the server's `[mcp_servers.<name>]` table in
`config.toml`. The value is in seconds. For a long shell command, ask Codex to pass
`yield_time_ms: 60000` when its command tool has that parameter. See the [Codex configuration reference](https://developers.openai.com/codex/config-reference).

In the stdio test with Codex 0.177.4, seeing the new tool list after a profile switch required
`features.mcp_tool_list_changed = true` in `config.toml` and `--protocol legacy` in the server's
arguments. The flag is under development and off by default in that version. Over Streamable HTTP,
set the client-visible tool list with `--profile <name>` at server start. See
[Which clients follow a profile switch](#which-clients-follow-a-profile-switch) and the
[Codex 0.177.4 feature registry](https://raw.githubusercontent.com/openai/codex/rust-v0.177.4/codex-rs/features/src/lib.rs).

The guide page asks Codex to say in one line, before each source read, why it reads the whole object
or only a unit. In the benchmark of 2026-12-17 (one case, two runs), whole-object reads fell from 48
to 18 a run when Codex was asked for that line. This is not a measure of token use.

Guide page: `mcp-abap://guide/clients/codex`.

### Claude Code

Claude Code reads `structuredContent` when the server sends it. See
[Structured answer delivery](#structured-answer-delivery).

By default, when a successful foreground text answer exceeds 50,000 characters, Claude Code
saves it to a file and puts a file reference in the conversation. To keep reads small, ask for
`detail: "terse"` where supported and read one source unit or a small line range at a time. See
[Claude Code MCP output limits](https://code.claude.com/docs/en/mcp#mcp-output-limits-and-warnings).

Guide page: `mcp-abap://guide/clients/claude-code`.

### Antigravity

In the benchmark, Antigravity saved large tool answers to files and read them back in pages.
To keep reads small, ask for `detail: "terse"` where supported and read one source unit or a small
line range at a time.

Guide page: `mcp-abap://guide/clients/antigravity`.

## Long script runs

A client that asks for background tasks (MCP 2026-07-28, the tasks extension) runs a `RunScript` call (compact `HandlerScriptRun`) as a task, below. A client without tasks makes one synchronous call that waits and answers when the run ended: the client's per-tool time limit bounds that wait, and a call cut by it is cancelled and stops its run. For such a client, raise the limit when a run needs longer, and split work larger than any limit into runs (by root, package or objects) that each fit.

| Client | Per-tool time limit | Example |
| --- | --- | --- |
| Codex | `tool_timeout_sec` in the server's `[mcp_servers.<name>]` table of `config.toml` (default 60 seconds) | `tool_timeout_sec = 600` |
| Claude Code | the `MCP_TOOL_TIMEOUT` environment variable, in milliseconds (default about 28 hours); a `timeout` field in milliseconds in the server's `.mcp.json` entry overrides it for that server | `MCP_TOOL_TIMEOUT=600000` |
| Antigravity (agy) | `timeoutSeconds` in the server's entry of `mcp_config.json` (default 180 seconds per tool call; a negative value turns it off) | `"timeoutSeconds": 600` |

In Codex and Antigravity a long run is given to a subagent, which makes the one synchronous call with a long per-tool timeout (the settings above), so the main agent's context is not spent; the subagent's call is bound by that limit as well.

A client that speaks MCP 2026-07-28 and names the tasks extension gets every `RunScript` call (compact `HandlerScriptRun`) that has `wait` absent or true as a task on stdio, and over Streamable HTTP inside a long session (outside one every `RunScript` is refused `long_session_required`, with tasks or without), not only a long one: the call answers at once with the task, and the client polls `tasks/get` until the run ended, so the per-tool limit does not bound the run ([A run as a task](SCRIPT_RUNS.md#a-run-as-a-task)). The tool's description and the scripts guide say so to the model: where the client asks for background tasks, such a run comes back as a task the client follows; `wait: false` keeps the answer with the run's handle, and `RunScripts` stays a waiting call. Claude Code runs a tool call as a task when the server offers the extension (measured on a bench server, 2026-12-15), so there the turn ends after the task answer and the result is reported after the task's notification; Codex and Antigravity do not name the extension, and keep the waiting call, bound by the limits in the table above (for them the subagent route stays).

## Security Considerations

1. **Token Storage**: Never commit tokens to version control. Use environment variables or secure secret management.
2. **HTTPS**: Always use HTTPS for production deployments.
3. **Token Refresh**: Use a destination with browser login: the server renews its token with the refresh token. A token passed in a header is used as it is.
4. **Header Validation**: The server validates header values but does not enforce HTTPS. Ensure your deployment uses HTTPS.
5. **Connection Isolation**: Starting from version 1.1.10, each client session maintains its own isolated SAP connection. This prevents data mixing between different clients connecting to different SAP systems. Each connection is cached based on a unique combination of `sessionId` + `sapUrl` + authentication parameters.

## Troubleshooting

### Connection Issues

- Verify the server is running: `curl http://localhost:3000/health` (if health endpoint exists)
- Check server logs for configuration errors
- Verify header names are correct (case-insensitive, but recommended format: `x-sap-*`)

### Authentication Issues

- Ensure JWT token is not expired
- A destination refused at startup names the fields it lacks (`Destination "X" cannot be used: <fields>`) and one hint
- A `jwt` `.env` must state `SAP_GRANT_TYPE`; write it again with `mcp-auth --service-key <file> --output <file> --type abap|xsuaa` or `mcp-auth --destination <name> --type abap|xsuaa` (`@mcp-abap-adt/auth-broker-cli`)

### Token Refresh

A destination with browser login renews its token itself: with the refresh token first, then a new login if the refresh is refused. A token handed over in `x-sap-jwt-token` (`mcp-abap-adt-http`) is used as it is; when SAP refuses it the request fails and you hand over a new one (a `.env` change takes effect on restart).

## Examples

### JWT you hold (sent per request, not renewed)

```json
{
  "local-mcp-http": {
    "disabled": false,
    "timeout": 60,
    "type": "streamableHttp",
    "url": "http://localhost:3000/mcp/stream/http",
    "headers": {
      "x-sap-url": "https://your-sap-system.example",
      "x-sap-jwt-token": "<access token>"
    }
  }
}
```

### Basic Authentication

```json
{
  "local-mcp-http": {
    "disabled": false,
    "timeout": 60,
    "type": "streamableHttp",
    "url": "http://localhost:3000/mcp/stream/http",
    "headers": {
      "x-sap-url": "https://your-onpremise-system.com:8000",
      "x-sap-login": "your_username",
      "x-sap-password": "your_password"
    }
  }
}
```

**Note:** Over HTTP the user and password come only from the headers (as shown above).

## MCP Prompts in clients

Every binary lists MCP prompts (`prompts/list`) beside its tools: with the guides, the prompt
catalog — the prompts that state a goal (`analysis-examine-change`), one per workaround (`workaround-logs`), and the ones that launch
one script run (`analysis-examine-change-script`, `analysis-corpus`, …), whose `client` argument
picks how the long run is launched ([MCP Prompts](PROMPTS.md#the-prompt-catalog)); and, with
`--tool-prompts=on` (off by default since 26.6.0), the operation prompts `create`, `get`,
`update`, `delete`, `activate`, `check`, `unit_test`, `where_used` and `transport` before it
([CLI options](CLI_OPTIONS.md)). [Your own prompts](OWN_PROFILES_PROMPTS_GUIDES.md#a-prompt) follow the
server's, and `choose-profile` is listed wherever `UseProfile` is served. A client shows them where it shows server prompts:

- **Claude Code**: in [its own words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "Claude Code lists each MCP prompt as `/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." The arguments follow the
  name, space-separated ("Claude Code splits the arguments on whitespace, so each argument is a
  single token"): for a server named `abap`, `get` is listed as `/abap:get (MCP)`, and
  `/mcp__abap__get class ZCL_DEMO` runs it; the value of a completed argument
  (`object_type`) is offered as the user types.
- **Other clients** (Claude Desktop, Cursor, Cline, VS Code and others) show prompts in their own
  pickers: the prompt picker or slash menu of the client's MCP integration, which asks for the
  arguments in its own way.

The prompt's answer is an instruction for the model; the model then calls the tools of the same
binary. A client with no prompt support lists the tools as before. See [PROMPTS.md](PROMPTS.md).

## Structured answer delivery

Use the server-start flag `--structured-content`, environment variable
`MCP_STRUCTURED_CONTENT=true`, or YAML `structured-content: true` to enable
standard MCP output schemas and their paired structured answers. The default is
false: neither `outputSchema` is listed nor `structuredContent` sent over MCP.
CLI takes precedence over environment, which takes precedence over YAML. Explicit
false disables delivery; blank/null count as not given, and malformed values refuse
startup. The option is common to all transports and tool sets, not a header or
session override. Direct library calls and scripts retain structured answers
independently of this option; the legacy content is unchanged in either mode.

See [the covered tools and compact routes](AVAILABLE_TOOLS.md#structured-answers).

## Related Documentation

- [Installation Guide](../installation/INSTALLATION.md)
- [Server README](../README.md)
- [Stateful Session Guide](../architecture/STATEFUL_SESSION_GUIDE.md)

# Debugging Integration Tests

This guide explains how to debug the integration tests, especially session management and lock operations.

## Environment Variables for Debugging

### DEBUG_TESTS=true

Enables detailed logging in test files. Shows:
- Test step execution (Validate, Create, Lock, Update, Unlock, Activate)
- Lock handle extraction and usage

**Usage:**
```bash
DEBUG_TESTS=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

**Example output:**
```
[DEBUG] LOCK: Starting lock for ZADT_BLD_DOM02
[DEBUG] LOCK: Lock completed
[DEBUG] LOCK data: {
  "lock_handle": "xyz789..."
}
```

### --auth-debug

Not an environment variable: `mcp-abap-adt --mcp=TRIAL --system-type=cloud --auth-debug`, or `auth-debug: true` in the
configuration file. It routes the broker's and the token providers' log lines to stderr and, on a
refused token request, names each secret the request carried by its first and last four characters
(shorter than sixteen: its length only). One warning line says so at start. No `DEBUG_*` variable
and no `MCP_AUTH_DEBUG` turns it on; `DEBUG_AUTH_LOG` only routes the broker's own lines. Use it on
your own machine: its stderr holds fragments of real secrets. Without it no line holds a secret,
and the startup summary shows one by presence only (`Password: set`).

### DEBUG_HANDLERS=true

Enables detailed logging in handler functions. Shows:
- Handler entry/exit points
- Lock handle usage
- Property validation
- Error details

**Usage:**
```bash
DEBUG_HANDLERS=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

**Example output:**
```json
{
  "level": "INFO",
  "timestamp": "2025-01-25T10:30:00.000Z",
  "handler": "LockDomain",
  "step": "start",
  "message": "Starting lock for ZADT_BLD_DOM02"
}
```

### DEBUG_ADT_LIBS=true

Enables logging from `@mcp-abap-adt/adt-clients` library.

### DEBUG_CONNECTORS=true

Enables logging from `@mcp-abap-adt/connection` library. Shows:
- HTTP requests and responses
- CSRF token management
- Cookie handling
- Session state management in connection layer

**Usage:**
```bash
DEBUG_CONNECTORS=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

### DEBUG_CONNECTION_MANAGER=true

Enables logging for connection manager (`getManagedConnection`). Shows:
- Connection cache operations (creation, reuse, cleanup)
- Connection signature matching
- Refresh token configuration
- Session-specific connection management

**Usage:**
```bash
DEBUG_CONNECTION_MANAGER=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

**Example output:**
```json
{
  "level": "DEBUG",
  "timestamp": "2025-11-27T06:59:04.734Z",
  "message": "[DEBUG] getManagedConnection - Reusing cached connection (signature matches)"
}
{
  "level": "DEBUG",
  "timestamp": "2025-11-27T06:59:04.735Z",
  "message": "[DEBUG] getManagedConnection - Creating new connection (cached: false, signature changed: true)"
}
{
  "level": "DEBUG",
  "timestamp": "2025-11-27T06:59:04.736Z",
  "message": "[DEBUG] getManagedConnection - Refresh token config:",
  "hasRefreshToken": true,
  "hasUaaUrl": true,
  "canRefresh": true
}
```

**Note:** This is separate from `DEBUG_CONNECTORS=true`. Use `DEBUG_CONNECTION_MANAGER=true` to debug connection caching and management, while `DEBUG_CONNECTORS=true` shows HTTP-level connection logs.

## Combined Debugging

Enable all debug flags for maximum visibility:

```bash
DEBUG_TESTS=true DEBUG_HANDLERS=true DEBUG_ADT_LIBS=true DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

**Common combinations:**

```bash
# Connection-level debugging (HTTP, sessions, connection management)
DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts

# Test execution debugging
DEBUG_TESTS=true DEBUG_HANDLERS=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts

# Full visibility (everything)
DEBUG_TESTS=true DEBUG_HANDLERS=true DEBUG_ADT_LIBS=true DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
```

## Lock, update, unlock: what carries the lock

A lock lives in the server instance's own SAP session, and the `lock_handle` is the only thing a
caller carries between the calls. The tools take no `session_id` or `session_state` (removed in
19.0.0): every call of one MCP session runs on the instance's one connection, one call at a time.
Only the `LOCK` and the `UNLOCK` are sent stateful; the write under the lock goes stateless with the
handle (see `docs/architecture/STATEFUL_SESSION_GUIDE.md`).

**What to check:**
- ✅ Lock returns a valid `lock_handle`
- ✅ Update and Unlock receive that `lock_handle`
- ✅ Properties include `packageName` or `package_name` on an update

## Common Issues

### Issue: "Package name is required" during Update

**Cause:** `DomainBuilder.update()` requires `packageName` in the config, but it's not being passed correctly.

**Solution:**
```typescript
const properties = {
  description: 'Updated description',
  datatype: 'CHAR',
  length: 10,
  packageName: packageName,  // ← Required (camelCase)
  // OR
  package_name: packageName  // ← Also accepted
};
```

### Issue: "Invalid lock handle" during Unlock

**Cause:** the lock was taken in another SAP session: another MCP session or instance (over
Streamable HTTP each request has its own), or a session SAP lost meanwhile (its logoff released the
lock).

**Solution:** lock, update and unlock in one MCP session over stdio: there the lock lives in
the session between the calls.

## Debugging Workflow

1. **Enable debug flags:**
   ```bash
   DEBUG_TESTS=true DEBUG_HANDLERS=true npm run test:integration -- src/__tests__/integration/high/domain/DomainHighHandlers.test.ts
   ```

2. **Check Lock operation:** verify `lock_handle` is returned.

3. **Check Update and Unlock operations:** verify each receives the same `lock_handle`, and that the
   update's properties include `packageName`.

## Tips

1. **Verify lock handle** is the same across Lock, Update, and Unlock
4. **Check package name** is included in Update properties
5. **Use DEBUG_HANDLERS** to see exactly what handlers receive and return

---

# Debugging Server HTTP Requests

This section explains how to debug HTTP requests and MCP calls when running the server.

## Environment Variables for Server Debugging

### DEBUG_HTTP_REQUESTS=true

Enables logging of all incoming HTTP requests and MCP JSON-RPC calls. Shows:
- HTTP method, URL, headers (sensitive data is redacted)
- MCP JSON-RPC method, params (sensitive params are redacted)
- Session information
- Request/response flow

**Usage:**
```bash
DEBUG_HTTP_REQUESTS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

**Example output:**
```json
{
  "level": "INFO",
  "timestamp": "2025-01-25T10:30:00.000Z",
  "type": "HTTP_REQUEST",
  "message": "HTTP Request received",
  "method": "POST",
  "url": "/",
  "headers": {
    "content-type": "application/json",
    "x-sap-url": "https://your-sap-url.example",
    "authorization": "[REDACTED]"
  },
  "remoteAddress": "::1",
  "remotePort": 54321
}
{
  "level": "INFO",
  "timestamp": "2025-01-25T10:30:01.000Z",
  "type": "MCP_REQUEST",
  "message": "MCP Request",
  "method": "JSON-RPC",
  "jsonrpc": "2.0",
  "id": 1,
  "params": {
    "name": "tools/call",
    "arguments": {
      "tool": "get_class",
      "class_name": "ZCL_TEST"
    }
  },
  "sessionId": "abc123..."
}
```

### DEBUG_HTTP_WIRE=true

Prints every HTTP exchange a connection sends to SAP on stderr — method, URL,
params, headers with their values redacted by name, bodies clipped at
`DEBUG_HTTP_BODY_CHARS` (default 2000, `0` for the size alone, `Infinity` for
all of it), and the answer or the failure. A `noLog` request prints its method,
its path without the query, the integer status and the byte count only.

Every line of one exchange carries its connection, its exchange and the tool
call or script run that made it, so a reader pairs each request with its
answer, and both with the call, exactly — never by time or by order:

```
[WIRE conn=<id> x=<n> try=<k>|- rid=<id>|- call=<n>|- rpc=<id>|- run=<handle>|- run_call=<n>|- run_phase="start"|"cleanup"|-] <what the line says>
```

| Field | What it names |
|---|---|
| `conn` | The connection: its `sap-adt-connection-id` (the header it sends on every request), read when the connection is first named and the same for its whole life; `w<k>`, unique in the process, for a connection that states none. |
| `x` | The exchange: one call of the connection's `makeAdtRequest`, numbered in the process, one counter for every connection, so no two exchanges share it. |
| `try` | The exchange's wire request under way: the k-th request the connection's transport sent for it — the first attempt, a CSRF token fetch, each resend after a CSRF refusal or a renewed credential. A line written while the k-th is under way, or after it answered, carries `try=k`; the request's own lines, written before anything is sent, carry `try=-`; the answer's line carries the attempt that answered, a thrown one's line the attempt whose request produced what the connection threw (by identity; `-` when no request did). `try` counts the transport's sends: a redirect hop or a socket-level resend happens inside one send, so inside one `try`. Exact, because one exchange sends its requests one after the other. |
| `rid` | The `sap-adt-request-id` the caller's headers state. `-` when the caller states none: the connection then mints one after this log's wrapper and puts it on nothing it answers, so the wrapper cannot show it. |
| `call` | The `tools/call` the request serves: its number in the server's process, from 1 — unique across every client and session. Inside a script run, the call that started the run (its startup), the stopping call (its cleanup after a stop). `-` outside any call (a keep-alive ping, a logon outside a call). |
| `rpc` | The same call's JSON-RPC id as its client sent it — unique only within that client's session; `-` where `call` is. |
| `run` | The script run's handle; `-` outside a run. |
| `run_call` | The script's call number in its run (its `mcp.call` / `mcp.rfcCall`, from 1, in the order the script made them); `-` outside the script's calls. |
| `run_phase` | The run's own work outside its script's calls: `"start"` (its fresh connection, the owner check) or `"cleanup"` (lock releases, temporary classes, the logoff of its connections); `-` otherwise. |

Every string value is a JSON string (`conn="8d07…"`, `rpc="abc"`), a number
is bare (`x=12`, `call=3`), and `-` means absent. **One record is one line:**
every line break and control character in what a line shows — a body, a
connection's message, a failure's words — is written as an escape (`\n`,
`\r`, `\t`, else `\uXXXX`), and every backslash as `\\`, so no line of a
payload ever starts without the prefix and a literal backslash-n never reads
as a line break. To read a line's text back, undo those escapes once (a JSON
part — a meta object, a header list — then parses as written). One exchange, the server's 4th `tools/call`, of JSON-RPC id 7:

```
[WIRE conn="8d0792db-3cbd-471d-b085-1ab392c41768" x=12 try=- rid=- call=4 rpc=7 run=- run_call=- run_phase=-] GET /sap/bc/adt/oo/classes/zcl_a/source/main
[WIRE conn="8d0792db-3cbd-471d-b085-1ab392c41768" x=12 try=- rid=- call=4 rpc=7 run=- run_call=- run_phase=-] headers {"Accept":"text/plain"}
[WIRE conn="8d0792db-3cbd-471d-b085-1ab392c41768" x=12 try=1 rid=- call=4 rpc=7 run=- run_call=- run_phase=-] → 200 OK
[WIRE conn="8d0792db-3cbd-471d-b085-1ab392c41768" x=12 try=1 rid=- call=4 rpc=7 run=- run_call=- run_phase=-] → body CLASS zcl_a DEFINITION …
```

The request's lines are the request as the caller handed it, once per
exchange; a resend is not printed again — its number is on the lines the
connection writes about it (`DEBUG_CONNECTORS`) and on the answer's.

**A syntax check replayed on a fresh session is not told apart.** When SAP
refuses a stateless `POST /sap/bc/adt/checkruns` with a CSRF 403 that proves
the session gone, the connection (`withCheckRelogon`, connection 25.3.0)
logs on with a new connection and sends the check again on it. That new
connection is built inside the connection's `createConnection`, from the
same spec — the same logger and wire logger —, and is handed to nothing the
server can see: its lines arrive with the original connection's `conn`, the
exchange's `x`, and the `try` of the original connection's last request
(its transport's sends are not counted). Pairing those lines with the
replacement connection needs a hook in the connection; the server has none.

Only HTTP connections built by the server's factory are logged here.

### DEBUG_RFC_WIRE=true

The RFC twin: the request headers and both bodies the connection's RFC
transport carries (`RFC[<c>/<r>] → <method> <uri>`, `RFC[<c>/<r>] HEADERS: …`,
`RFC[<c>/<r>] BODY (<n> chars): …`, `RFC[<c>/<r>] ← <status> (<n> bytes)`,
`RFC[<c>/<r>] RESPONSE BODY: …`; `<c>/<r>` the connection and request ids it
sent, see below), clipped at `DEBUG_RFC_BODY_CHARS`.
Each reaches stderr — whatever logger the server built the connection with —
as `[WIRE <prefix>] <LEVEL> <message>`, the same prefix as an HTTP exchange's
lines: `conn`, the request's `x` and `try` (the transport writes its lines
inside the send, so `try=1`, or the resend's number), `call`, `rpc`, `run`,
`run_call` and `run_phase`. A caller's own logger still gets every line. A line
written outside a request (the conversation opened at the logon) carries
`x=-`.

### A script's RFC call (`mcp.rfcCall`)

A script run calls a function module on its own RFC conversation, not
through a connection's request, so neither the HTTP wire log nor the RFC
transport sees it. Each call is an exchange of its own: one `x`, and its two
lines carry one prefix — the conversation as `conn` (`w<k>`, the same for the
run's whole conversation), `try=1` (the call is sent once), the run's `run`
and the script's `run_call`, and as `call` and `rpc` the tool call that
started the run.

With `DEBUG_RFC_WIRE=true`:

```
[WIRE conn="w3" x=41 try=1 rid=- call=2 rpc=9 run="…" run_call=5 run_phase=-] RFC CALL STFC_CONNECTION (17 chars) {"REQUTEXT":"hi"}
[WIRE conn="w3" x=41 try=1 rid=- call=2 rpc=9 run="…" run_call=5 run_phase=-] RFC ANSWER STFC_CONNECTION ok (13 chars) {"ECHO":"ok"}
```

The parameters and outputs are the call's JSON as the script sees it, clipped
at `DEBUG_RFC_BODY_CHARS` (default 2000, `0` for the size alone, `Infinity` for
all of it). A failed call is `RFC ANSWER <module> failed <reason>` (the
script's error reason, e.g. `rfc_call_failed`), never its text. With
`DEBUG_CONNECTORS=true` the same two lines come as `[CONN <prefix>]`, without
the JSON. A call refused before it is sent (not on the allow list, cancelled,
the logon failed) writes no line. This is the only direct conversation call in
the server; every other RFC request goes through a connection and is logged by
its transport (above).

### The request id SAP got

The wire wrapper sees a request before the connection adds its
`sap-adt-request-id`, so `rid` is `-` unless the caller stated one. The
connection (`@mcp-abap-adt/connection` 25.3.0) names the ids it sent on its
own lines: `ADT[<connection>/<request>]` on each HTTP request's lines,
`RFC[<connection>/<request>]` on each RFC transport line (`-` for an id it
did not send); with
`DEBUG_CONNECTORS=true` those lines arrive as `[CONN <prefix>] …`, the prefix
carrying the same `x` and `try` as the exchange's `[WIRE …]` lines — so one
line holds both the server's exchange and SAP's request id.

**Usage:**
```bash
DEBUG_HTTP_WIRE=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

### DEBUG_CONNECTORS=true

The connection's own lines (`@mcp-abap-adt/connection`: the session, the CSRF
token, each request it executes) on stderr, whatever logger the server built
the connection with, each with the prefix of the wire lines:

```
[CONN <prefix>] <LEVEL> <message> [<meta as JSON>]
```

A line written inside a request names its exchange (`x`, `try`, `rid`) — the
same `x` as the exchange's `[WIRE …]` lines when `DEBUG_HTTP_WIRE=true` or
`DEBUG_RFC_WIRE=true` is on too; a line outside a request carries `x=-`, and
one the connection writes while it is being built, before it can be named,
`conn=-`. The connection's logger, when the caller gave one, still gets every
line as before.

A body in a line's meta (the connection's refusal preview, `data`) is shown
no further than the wire's own limit: with the wire log on
(`DEBUG_HTTP_WIRE`, `DEBUG_RFC_WIRE`) clipped at `DEBUG_HTTP_BODY_CHARS` /
`DEBUG_RFC_BODY_CHARS` (at most 200 characters); without the wire log, or at
`0`, the line carries no body and no size — the connection previews none.
The limits are handed to the connection (`http`, `rfc`: `logWire`,
`maxLoggedBodyChars`), which bounds its preview itself; the server clips a
meta body field to the same limit on the `[CONN]` line besides, should a
connection hand it more (`(<n> chars, not logged)` at `0`).

Shows the connection layer's own lines: the session, CSRF token management,
cookie handling, each request it executes and each refusal. It turns on no
other switch — not `DEBUG_HTTP_WIRE`, and not `DEBUG_HTTP_REQUESTS`.

**Usage:**
```bash
DEBUG_CONNECTORS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

### DEBUG_AUTH_LOG=true

Enables debug logging for `auth-broker` package. Shows:
- Service key loading
- Token validation and refresh
- Browser authentication flow
- Session management

**Usage:**
```bash
DEBUG_AUTH_LOG=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

The server reads no `DEBUG_AUTH_BROKER` and no `DEBUG_HANDLERS`: they switch on the integration tests' own loggers only (above).

### DEBUG_CONNECTION_MANAGER=true

Enables logging for connection manager (`getManagedConnection`). Shows:
- Connection cache operations (creation, reuse, cleanup)
- Connection signature matching
- Refresh token configuration
- Session-specific connection management

**Usage:**
```bash
DEBUG_CONNECTION_MANAGER=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

## Combined Debugging

Enable all debug flags for maximum visibility:

```bash
DEBUG_HTTP_REQUESTS=true DEBUG_AUTH_LOG=true DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

**Common combinations:**

```bash
# HTTP requests and MCP calls only
DEBUG_HTTP_REQUESTS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud

# Connection-level debugging (HTTP, sessions, connection management)
DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true mcp-abap-adt --mcp=TRIAL --system-type=cloud

# Authentication debugging
DEBUG_AUTH_LOG=true mcp-abap-adt --mcp=TRIAL --system-type=cloud

# Full visibility (everything)
DEBUG_HTTP_REQUESTS=true DEBUG_AUTH_LOG=true DEBUG_CONNECTORS=true DEBUG_CONNECTION_MANAGER=true mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

## Security Note

Sensitive data is automatically redacted in logs:
- `authorization` header → `[REDACTED]`
- `x-sap-jwt-token` → `[REDACTED]`
- `x-sap-password` → `[REDACTED]`
- `x-sap-uaa-client-secret` → `[REDACTED]`
- Any param containing `password`, `token`, or `secret` → `[REDACTED]`

## Output Format

All debug logs are written to `stderr` in JSON format to avoid interfering with MCP JSON-RPC protocol. This allows you to:

1. **View logs in terminal:**
   ```bash
   DEBUG_HTTP_REQUESTS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud 2>&1 | jq
   ```

2. **Save logs to file:**
   ```bash
   DEBUG_HTTP_REQUESTS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud 2>debug.log
   ```

3. **Filter specific log types:**
   ```bash
   DEBUG_HTTP_REQUESTS=true mcp-abap-adt --mcp=TRIAL --system-type=cloud 2>&1 | grep "HTTP_REQUEST"
   ```


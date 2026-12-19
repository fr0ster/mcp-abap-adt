# Migrating to 26.6.0

26.6.0 removes the HTTP+SSE transport and adds the MCP 2026-07-28 era, with script runs as tasks. **The removal is
breaking**: the four SSE binaries and their packages are gone, and `@mcp-abap-adt/server-runtime/sse` no longer
resolves. Streamable HTTP, which every client of the SSE servers can speak, takes their place.

## From SSE to Streamable HTTP

Run the Streamable HTTP twin of the binary you ran. The tool sets are the same.

| Removed binary (package) | Use instead (package) |
| --- | --- |
| `mcp-abap-adt-sse` (`@mcp-abap-adt/sse`) | `mcp-abap-adt-http` (`@mcp-abap-adt/http`) |
| `mcp-abap-adt-sse-ro` (`@mcp-abap-adt/sse-ro`) | `mcp-abap-adt-http-ro` (`@mcp-abap-adt/http-ro`) |
| `mcp-abap-adt-compact-sse` (`@mcp-abap-adt/compact-sse`) | `mcp-abap-adt-compact-http` (`@mcp-abap-adt/compact-http`) |
| `mcp-abap-adt-compact-sse-ro` (`@mcp-abap-adt/compact-sse-ro`) | `mcp-abap-adt-compact-http-ro` (`@mcp-abap-adt/compact-http-ro`) |

A start that still passes an `--sse-*` option, or an `sse:` key in the YAML file, is refused with
`SSE was removed in 26.6.0; use mcp-abap-adt-http`. That sentence names the full binary in every binary; for a compact
server the twin is `mcp-abap-adt-compact-http` (or `-compact-http-ro`), as in the table. Streamable HTTP's `--host`, `--port` and `--path`
(also spelled `--http-host`, `--http-port`, `--http-path`) take the place of `--sse-host`, `--sse-port` and `--sse-path`; `--http-allowed-hosts`, `--http-allowed-origins` and `--http-enable-dns-protection` replace the `--sse-*` forms: see [CLI options](user-guide/CLI_OPTIONS.md).
The TLS options (`--tls-cert`, `--tls-key`, `--tls-ca`) are the same. The `MCP_SSE_*` environment variables and the `sse:` YAML section are not read any more: `MCP_HTTP_*` and `http:` take their place (`MCP_SSE_PORT` is `MCP_HTTP_PORT`, default 3000 instead of 3001; `MCP_SSE_ALLOWED_HOSTS` is `MCP_HTTP_ALLOWED_HOSTS`, and so on). An image built from `VARIANT=sse` (or `compact-sse`, `sse-ro`, `compact-sse-ro`) becomes `VARIANT=http` (`compact-http`, `http-ro`, `compact-http-ro`), publishing `3000`.

### What the client changes

- **One endpoint.** The client sends every message as a `POST` to one path, by default `/mcp/stream/http`, on port 3000
  by default (`--port`, `--path`). The SSE pair was `GET /sse` to open the stream and `POST /messages` to
  send, on port 3001 by default. A client configured with a `url` points it at
  `http://<host>:3000/mcp/stream/http` and uses its Streamable HTTP type. See
  [client configuration](user-guide/CLIENT_CONFIGURATION.md#streamable-http-configuration).
- **`x-sap-*` headers on every request.** The SSE server read them once, on the `GET` that opened the stream. A
  Streamable HTTP server reads them on each `POST`, so the client sends the same set every time.
- **State is kept by a long session.** What an SSE stream held for its life (locks, a batch, a debug session, runs,
  session resources) is kept by a long session over HTTP: call `SessionOpen` (compact `HandlerSession` with action
  `open`), then pass its `state_handle` as the argument of each call, or in the `x-mcp-state-handle` header. A call
  that would create state without one is refused `long_session_required`. The idle bound is the same one
  (`--state-idle-minutes`). See [Held state](user-guide/HANDLERS_MANAGEMENT.md) and
  [MIGRATION-26.5](MIGRATION-26.5.md#on-streamable-http-state-needs-a-long-session).

### Embedders

Removed, with no replacement under the same name:

- `@mcp-abap-adt/server-runtime/sse` and `@mcp-abap-adt/server-runtime/sse/server` no longer resolve: `SseServer`,
  `SseServerOptions`, `SseConfig`, `readSseConfig`, `SSE_PARAMETERS`, `sseHelp`, `launch`, `SseLauncherDeps` and `main`
  of that entry are gone. Use `@mcp-abap-adt/server-runtime/http` (`StreamableHttpServer`), or host `BaseMcpServer`
  on your own transport.
- The packages `@mcp-abap-adt/sse`, `@mcp-abap-adt/sse-ro`, `@mcp-abap-adt/compact-sse` and
  `@mcp-abap-adt/compact-sse-ro` (their `launcher`, `index`, `SSE_PACKAGE` and `SSE_VERSION`) are not published
  any more. With this release their last versions on npm are deprecated, each naming its twin.
- `@mcp-abap-adt/lib/config` (`binaries.ts`): `ServedTransport` is `'stdio' | 'http'`; `BinaryInventory.sse` and
  `BINARIES.sse` are gone; `binaryOf(transport, kind)` returns `Binary`, no longer `Binary | undefined`. The words
  of `LOW_SET_GONE` name the `-http` binaries only.
- `@mcp-abap-adt/lib/config` (`authParameters.ts`): `TRANSPORT_GONE.sse` is gone, so `transportRemoved('sse')` no
  longer type-checks; `tlsRows(yamlPrefix)` takes `'http'` only; the exported words of `SSE_ELSEWHERE` and
  `TLS_ELSEWHERE` changed.
- `@mcp-abap-adt/lib/embeddable`: `NativeResourcesTransport` is `'stdio' | 'http'`, so the `nativeResources` option of
  `BaseMcpServer` and `HandlerExporter.registerNativeResources(server, transport)` no longer take `'sse'`. An embedder
  that passed `'sse'` passes `'http'`; the behaviour is the same (providers only).
- `@mcp-abap-adt/lib/tool-set`: `StreamableHttpSurface.binaries.sse` is gone; `toolsHelp` and `expositionRemoved` take
  the narrowed `ServedTransport`.
- `TransportType` and `IClientInfo.transport` are `'stdio' | 'http'`.

## The 2026-07-28 era

The stdio and Streamable HTTP binaries now also serve MCP protocol 2026-07-28 to a client that asks for it: its first
request is `server/discover`, or a request claims `2026-07-28` in `_meta["io.modelcontextprotocol/protocolVersion"]`.
Every client of the earlier eras (`initialize`) is served exactly as in 26.5, byte for byte, so nothing changes for it.

- **To keep 26.5's wire** whatever the client asks, start with `--protocol legacy` (`MCP_PROTOCOL=legacy`, YAML
  `protocol: legacy`). The default is `auto`. With `legacy` nothing of the new era is installed: `server/discover` is
  `-32601` on stdio, and a 2026-07-28 POST meets the SDK transport's own `400` on HTTP.
- A 2026-07-28 request over HTTP needs `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method` equal to its method and
  `Mcp-Name` equal to its `params.name`, `params.uri` or `params.taskId`; a fault is `400` `-32020`. See
  [client configuration](user-guide/CLIENT_CONFIGURATION.md#the-2026-07-28-era-over-streamable-http) and
  [CLI options](user-guide/CLI_OPTIONS.md).

- **`subscriptions/listen` is served** (stdio, and on Streamable HTTP for a long session named in
  `x-mcp-state-handle`): it was answered `-32601` before. A client that opens one gets the list changes a profile
  switch makes; nothing to do for one that does not.

## Script runs as tasks

In the 2026-07-28 era, a client that names the tasks extension (`io.modelcontextprotocol/tasks`) in the client
capabilities of its request's `_meta` gets `RunScript` (compact `HandlerScriptRun`) answered as a task: the call
returns at once with a `taskId`, and the client polls `tasks/get` until `completed`, or stops the run with
`tasks/cancel`. The task id is the run's handle; over HTTP it is checked by its long session alone. Every other
client, an explicit `wait: false`, and `RunScripts` keep the waiting call as before. Nothing to do for a client that
does not name the extension. See [Script runs](user-guide/SCRIPT_RUNS.md#a-run-as-a-task).

## The operation prompts are off by default

The nine operation prompts — `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`,
`transport`, each the start of one tool's work — are no longer listed by default. A binary lists only the prompts that
run a script or are tailored to a use case (the guides' prompt catalog: its tools and scripts prompts, the workaround
ones included), and `prompts/get` answers an operation prompt as any unknown prompt. With `--guides=off` as well, no
prompt is listed and no `prompts` capability is declared. A client's slash commands such as `/abap:get (MCP)` are gone
until you turn them back on.

- **To get them back**, start with `--tool-prompts=on` (`MCP_TOOL_PROMPTS=true`, YAML `tool-prompts.enabled: true`):
  they are listed before the catalog and answered as in 26.5. See [CLI options](user-guide/CLI_OPTIONS.md) and
  [MCP Prompts](user-guide/PROMPTS.md).
- **Embedders** on `BaseMcpServer` (`@mcp-abap-adt/lib/embeddable`, and so `StdioServer` and `StreamableHttpServer`)
  pass `toolPrompts: true` to keep them; the default is `false`. `prompts: false` still turns every prompt off. A plain
  registration (`HandlerExporter.registerOnServer`, `registerAllTools`) registered no prompt before and registers none
  now; `registerAbapPrompts(server, registry)` registers the operation prompts as before.

## Tool profiles (new)

Tool profiles first ship in 26.6.0. Existing installations have nothing to migrate. To select a task's
tools and guidance, set `--profile <name>` (`MCP_PROFILE`, YAML `profile`), for example
`--profile analytics/understand-development`. Choose from twelve shipped task profiles or define your
own with YAML `profiles`. The binary's set and launch restrictions still apply. See
[Tool profiles](user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

- **The instructions name no run where none is served**: a server whose model is not served the run tool (`RunScript`,
  compact `HandlerScriptRun`) — `--deny-actions RunScript`, an allow list without it, a profile without a scripts
  route — no longer names the run tool, the script library or the scripts guide in its `instructions`. An embedder on
  `BaseMcpServer` gets this from `scriptRunOwner` (no owner, no run named) or states it with `instructionScope`;
  `instructionsFor(setKind, providers, scope)` and `ResourceProvider.instructionLines(setKind, scope)` take the scope
  (a provider's own `instructionLines` gets it as a second argument it may ignore).

## Access lists and the default profile `tiny`

`--deny-actions`, `--allow-actions`, `--default-action` and `--script-only-actions` decide what a script may call under
every profile. They narrow the model's own tools under every profile but `tiny`, whose list is fixed. A start of
`mcp-abap-adt --allow-actions=GetClass` therefore serves the model its scripts, guides and resources, and lets a script
call `GetClass` alone. A list written to keep scripts from the model (`--deny-actions=RunScript`) needs
`--profile full` or a task; the start log names the tools `tiny` keeps.

## Switching the profile at run time (new)

Nothing to migrate. Every binary serves the tool `UseProfile { name }` and the prompt `choose-profile` where the
restrictions allow a profile: the model switches its own tool list to any profile the restrictions allow (and the
binary's set: tiny's ceiling, `-ro`); `--profile` only names where it starts, never a bound. A profile, at start or switched, decides the model's
list alone: scripts keep the launch's view (`restrictions` and the binary's set), and a profile has no
`script-only-actions` (a YAML profile naming one is refused). On stdio the switch is the server instance's; on
Streamable HTTP the long session's (`state_handle`). A client that does not reload its tool list after
`notifications/tools/list_changed` keeps the start's tools: start it with `--profile <name>` instead. See
[Switching the profile at run time](user-guide/ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile)
and [which clients follow a switch](user-guide/CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).

- **Exact tool lists grow by one**: a test or a consumer that pins the list of a start gets `UseProfile` beside it,
  and the prompt list `choose-profile`.
- **Embedders** on `BaseMcpServer` get it only by passing `profileSwitch`; without it nothing changes.

## Source parts answer terse by default

`GetSourcePart` and compact `HandlerGetPartial` with `targets` now default to `detail: "terse"`.
Each part answers with a header and its source lines. If a script or client reads the previous JSON
fields or `structuredContent.answer.data.parts`, pass `detail: "full"` to keep that shape.
See [What a part read answers](user-guide/SOURCE_PARTS.md#what-a-part-read-answers-detail).

## Structured answers follow `detail` (changed)

Only with structured delivery on (`--structured-content`), and for direct calls and scripts:

- **At `detail: "medium"` the structured answer is the medium text's own answer**:
  `structuredContent.answer` is `{ kind: "answer", detail: "medium", data }`, `data` the JSON value the text
  carries — no longer typed records (`queries`, `items`, `packages`, `totals`). A consumer or script that reads
  typed records must ask `detail: "full"`, where the typed answer is unchanged. Terse answers its text as before.
- **At `full`, `GetWhereUsed` (compact `where_used`) and the standard `GetObjectOutline` answer structured content
  larger than their text, by design**: the typed records carry the resolved using objects and counts, and each
  outline element's record, which no text level carries as JSON.
- **`HandlerGet` and `HandlerSystem` publish no output schema**: they serve routes with no structured form, which
  now answer their text alone (no `kind: "unstructured"` stub), and MCP requires structured content on every
  success of a tool that declares a schema. Their structured routes still send the direct read's structured
  content with `operation`; their background and batch acknowledgments are text. `HandlerGetPartial` keeps its schema.
- `SearchObject`'s typed answer no longer repeats the document (`data.document`; the text and `raw` carry it), the
  standard outline's full answer no longer repeats the tree (`data.outline`), an item error's `details` no longer
  repeat its `code` and `message`; the outline `index` view's structured answer is its text's window (`includes`,
  an element's `include` an index into it), a `parts` element carries no record identity, and `GetObjectsByType`
  answers its terse text (`detail: "terse"`, `data.text`).

## Compact transport writes under one name

A model reads the tool list on every connection, so it needs nothing. An old name matters where a person
wrote it down: in an access list or a tool profile, and in a script of your own that calls the tool.

| Old call | `HandlerTransport` with | Access entry |
| --- | --- | --- |
| `HandlerTransportCreate` | `action: "create_request"` | `HandlerTransport.create_request` |
| `HandlerCreate` with `object_type: "TRANSPORT"` | `action: "create_request"` | `HandlerTransport.create_request` (was `HandlerCreate.TRANSPORT`) |
| `HandlerTransportMoveObjects` | `action: "move_objects"` | `HandlerTransport.move_objects` |
| `HandlerTransportSortAndCompress` | `action: "sort_and_compress"` | `HandlerTransport.sort_and_compress` |

The other arguments keep their names. An access entry with an old name (`--deny-actions`, `--allow-actions`,
`--script-only-actions`, a profile of the YAML file) stops the start, and the message gives the new entry. So
does a prefix that covered the old names alone, such as `HandlerTransportM*`; `HandlerTransport*` keeps working
and covers every action. `HandlerTransport` also has `create_task`, `add_object` and `remove_object`: to keep them
closed beside an open entry, allow the actions one by one or deny these three.

`HandlerTransport` is served with `--set rw` only. Under the profile `tiny` the lists speak for scripts alone,
and an old name stops the start there too.

An allow list that names the whole `HandlerCreate` starts as before and no longer covers creating requests: add
`HandlerTransport.create_request` to it.

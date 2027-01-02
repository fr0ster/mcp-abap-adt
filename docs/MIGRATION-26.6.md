# Migrating to 26.6.0

Twelve changes in 26.6.0 can break what you have. The first one touches every installation:

- **What a start serves is chosen by two parameters**, `--set` and `--profile`, and a start without them serves less
  than before. `--set rw --profile full` gives every former tool back: see
  [Start parameters](#start-parameters-the-set-and-the-profile).
- **The HTTP+SSE transport is removed**, with its four commands: see
  [From SSE to Streamable HTTP](#from-sse-to-streamable-http).
- **The nine operation prompts are off by default.** `--tool-prompts=on` lists them again: see
  [The operation prompts](#the-operation-prompts-are-off-by-default).
- **Reads of source parts answer terse by default.** `detail: "full"` keeps the former shape: see
  [Source parts](#source-parts-answer-terse-by-default).
- **A source search answers the matched line's text by default, at terse too.** `answer: "lines"` keeps the line
  numbers alone: see [Source search](#a-source-search-answers-the-matched-lines-text-changed).
- **At `detail: "medium"` the structured answer has another shape**: for scripts and direct calls, and over MCP with
  `--structured-content`. See
  [Structured answers](#structured-answers-follow-detail-changed).
- **An entry of an action list that names nothing stops the start**: `--deny-actions`, `--allow-actions`,
  `--script-only-actions`, in every form. See
  [An action list that names nothing](#an-action-list-that-names-nothing-stops-the-start-changed).
- **A library workaround script is served only under `--allow-workaround`**, whatever it does, and no longer
  creates its helper class on `--set rw` alone. See [Workaround scripts and temporary objects](#workaround-scripts-and-temporary-objects-changed).
- **`GetWhereUsed` refuses the main type `MSAG`**: it now names a message class and a message. Send `MSAG/N` for a
  class. See [Where-used of a message](#where-used-of-a-message-changed).
- **`GetIncludesList` and compact `HandlerRepository` `include_tree` are removed** (`HandlerRepository` itself is now part of `HandlerSearch`): a program's includes are its
  outline's elements of type `PROG/I`. See [The includes of a program](#the-includes-of-a-program-removed-tools).
- **An activation takes no `uri` and answers none in `still_inactive`**, and every activating call reads SAP's list of
  inactive objects once more. See [Activation and what stays inactive](#activation-and-what-stays-inactive-changed).
- **The syntax check of a program or a function group without `version` no longer names the active version**: it checks
  each part as you have it. See
  [The syntax check](#the-syntax-check-of-a-program-or-a-function-group-changed).

The release also adds the MCP 2026-07-28 era. If an access list or a profile of yours names a
compact transport tool, see [Compact transport writes](#compact-transport-writes-under-one-name), and if one names
`HandlerDumpList` or `HandlerDumpView`, see [Compact runtime feeds](#compact-runtime-feeds-under-one-name): an old name
stops the start: it names no tool.

## Start parameters: the set and the profile

Until 26.5 the command you installed fixed the list of tools. Now four commands remain, and two parameters choose what
each of them serves.

| Parameter | Values | What it decides |
| --- | --- | --- |
| `--set` (`MCP_SET`, YAML `set`) | `ro` (default), `rw` | whether development objects may be changed |
| `--profile` (`MCP_PROFILE`, YAML `profile`) | `tiny` (default), `full`, `read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`, a profile of your own | which tools the model sees |

### A start without parameters

`mcp-abap-adt --mcp=<destination>` now means `--set ro --profile tiny`:

- The server changes no development object. It reads, runs and debugs code.
- The model sees a short list: the script tools, the resources, the guides and `UseProfile`, which switches to the
  tools of another profile. It reaches the other tools of the set from a script.
- On Node 22.0 to 22.12 and in a portable build no script runs are served. The model then has only
  `FindGuide`, `FindTool`, `ReadGuide`, `ListResources`, `ReadResource` and `UseProfile` (over HTTP also the long
  session; with `--guides=off` or `UseProfile` denied fewer still), and reaches SAP only after `UseProfile`: start there with a kind of work or with `--profile full`.

The server says so at its start:

```
[MCP] Tool set: ro; tool profile: tiny (the defaults, neither being given; every tool as before 26.6: --set rw --profile full)
```

The command lines on this page show what chooses the tools. Keep your own connection parameters beside them, such as
`--mcp` or `--env-path`, `--host` and `--port`, and `--system-type`: without a system type no server starts, as before.

**To get every former tool back**, start with both parameters:

```bash
mcp-abap-adt --set rw --profile full --mcp=<destination> --system-type=<onprem|cloud>
```

Add `--tool-prompts=on` if you also used the operation prompts (`/abap:get` and the others).

In a shared environment set `MCP_SET=rw` and `MCP_PROFILE=full`; in a config file write `set: rw` and `profile: full`.
A long tool list makes it harder for a model to choose. Try `--set rw` with the default profile, or with a kind of work, before
you settle on `full`.

### Each former command and its replacement

| Former command (package) | New command line (package) |
| --- | --- |
| `mcp-abap-adt` (`@mcp-abap-adt/core`) | `mcp-abap-adt --set rw --profile full` (the same package) |
| `mcp-abap-adt-http` (`@mcp-abap-adt/http`) | `mcp-abap-adt-http --set rw --profile full` (the same package) |
| `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) | `mcp-abap-adt-compact --set rw --profile full` (the same package) |
| `mcp-abap-adt-compact-http` (`@mcp-abap-adt/compact-http`) | `mcp-abap-adt-compact-http --set rw --profile full` (the same package) |
| `mcp-abap-adt-ro` (`@mcp-abap-adt/core-ro`) | `mcp-abap-adt --set ro --profile full` (`@mcp-abap-adt/core`) |
| `mcp-abap-adt-http-ro` (`@mcp-abap-adt/http-ro`) | `mcp-abap-adt-http --set ro --profile full` (`@mcp-abap-adt/http`) |
| `mcp-abap-adt-compact-ro` (`@mcp-abap-adt/compact-ro`) | `mcp-abap-adt-compact --set ro --profile full` (`@mcp-abap-adt/compact`) |
| `mcp-abap-adt-compact-http-ro` (`@mcp-abap-adt/compact-http-ro`) | `mcp-abap-adt-compact-http --set ro --profile full` (`@mcp-abap-adt/compact-http`) |
| `mcp-abap-adt-tiny` (`@mcp-abap-adt/tiny`) | `mcp-abap-adt --set rw` (`@mcp-abap-adt/core`) |
| `mcp-abap-adt-tiny-http` (`@mcp-abap-adt/tiny-http`) | `mcp-abap-adt-http --set rw` (`@mcp-abap-adt/http`) |
| `mcp-abap-adt-tiny-ro` (`@mcp-abap-adt/tiny-ro`) | `mcp-abap-adt` (`@mcp-abap-adt/core`) |
| `mcp-abap-adt-tiny-http-ro` (`@mcp-abap-adt/tiny-http-ro`) | `mcp-abap-adt-http` (`@mcp-abap-adt/http`) |

The four `tiny` packages were in no release; their rows are for whoever built them from the repository. The
connection and authentication parameters stay as they were. An installed `-ro` package keeps working at its last version and gets no new one. To move,
uninstall it and install its replacement:

```bash
npm uninstall -g @mcp-abap-adt/core-ro
npm install -g @mcp-abap-adt/core
```

### Three independent layers

| Layer | Decides | Set by |
| --- | --- | --- |
| **Set**: `ro`, `rw` | what may change development objects, for the model and its scripts | the start; nothing changes it while the server runs |
| **Profile**: `tiny`, `full`, a kind of work, your own | what the model sees | the start; `UseProfile` switches it |
| **Restrictions**: allow, deny, script-only | what the administrator takes away | the start |

Two consequences for an existing configuration:

- **An allow list written for the former full list needs `--profile full`** to mean the same for the model. Under `tiny`
  the model's list is fixed, and the lists decide only what its scripts may call.
- **`development` can need the other set.** It changes development objects only with `--set rw`. Under `ro` it starts
  without its writing tools and still runs code.

How the layers work together: [Access restrictions](user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).

### `ro` runs code: for who used a `-ro` package

The former `-ro` commands served no tool that runs code. `--set ro` does: it starts classes, programs, unit tests and
profiling, it debugs, and over stdio it logs off the sessions an ended server left. SAP divides the two the same way: a
system closed for development still runs its programs.

So `ro` means that the server changes no development object. It is **no promise that data stays unchanged**. What a
program writes when it runs is decided by the authorizations of the SAP user and by the program's own checks.

To keep what runs and debugs code out, as the `-ro` command did, deny the added tools. Add your connection parameters
and `--system-type` to the line.

For `mcp-abap-adt-ro` (over HTTP the same line with `mcp-abap-adt-http`):

```bash
mcp-abap-adt --set ro --profile full --deny-actions='Debug*,AmdpDebug*,RuntimeRunClass,RuntimeRunProgram,RuntimeCreateProfilerTraceParameters,RunUnitTest,RunCdsUnitTest,RunProgramUnitTest,RunFunctionGroupUnitTest,RunFunctionModuleUnitTest,RunAbapUnit,LogoffLeftoverSession'
```

For `mcp-abap-adt-compact-ro` (over HTTP the same line with `mcp-abap-adt-compact-http`):

```bash
mcp-abap-adt-compact --set ro --profile full --deny-actions='HandlerDebug*,HandlerRun.run,HandlerRun.schedule,HandlerRun.unit_run,HandlerSession.leftover_logoff'
```

- The core line serves exactly the tools `mcp-abap-adt-ro` served. The compact line serves those of
  `mcp-abap-adt-compact-ro` and the reads compact has gained since: the repository reads of `HandlerSearch`
  (`inactive_objects`, `adt_types`, `describe`, `structures`, `type_info`, `object_list`) and `HandlerVersionHistory`,
  new values of `HandlerGet` (message classes, a transport's action log), and `HandlerRun`'s `atc_run`, which starts
  an ATC check, and `HandlerTest`'s `atc_status`. To leave them out too, add
  `HandlerSearch.inactive_objects,HandlerSearch.adt_types,HandlerSearch.describe,HandlerSearch.structures,HandlerSearch.type_info,HandlerSearch.object_list,HandlerVersionHistory,HandlerRun.atc_run`
  to the list.
- The names are written out because a shorter pattern takes too much: `Run*` would also deny `RunATC` and `RunScript`,
  which the `-ro` command served, and `Runtime*` the reads of dumps and traces.
- Over HTTP the session logoff is not served at all. The entry that names it matches nothing there, and the start line
  says so.
- The lists hold for scripts too. With them and without `--profile full`, the model works through scripts, and the
  scripts run no code in SAP.
- Where a deny list is not enough, take the authorization from the SAP user. It stays the boundary.

## From SSE to Streamable HTTP

Streamable HTTP, which every client of the SSE servers can speak, takes the place of SSE. The four SSE commands and
their packages are gone, and `@mcp-abap-adt/server-runtime/sse` no longer resolves. Run the Streamable HTTP command with
the parameters that give the tools you had.

| Removed command (package) | Use instead (package) |
| --- | --- |
| `mcp-abap-adt-sse` (`@mcp-abap-adt/sse`) | `mcp-abap-adt-http --set rw --profile full` (`@mcp-abap-adt/http`) |
| `mcp-abap-adt-sse-ro` (`@mcp-abap-adt/sse-ro`) | `mcp-abap-adt-http --set ro --profile full` (`@mcp-abap-adt/http`) |
| `mcp-abap-adt-compact-sse` (`@mcp-abap-adt/compact-sse`) | `mcp-abap-adt-compact-http --set rw --profile full` (`@mcp-abap-adt/compact-http`) |
| `mcp-abap-adt-compact-sse-ro` (`@mcp-abap-adt/compact-sse-ro`) | `mcp-abap-adt-compact-http --set ro --profile full` (`@mcp-abap-adt/compact-http`) |

For the two `-ro` rows, `--set ro` also runs code and debugs:
[the deny list that gives the former set](#ro-runs-code-for-who-used-a--ro-package).

A start that still passes an `--sse-*` option, or an `sse:` key in the YAML file, is refused with
`SSE was removed in 26.6.0; use mcp-abap-adt-http`. That sentence names the full binary in every binary; for a compact
server it is `mcp-abap-adt-compact-http`, as in the table. Streamable HTTP's `--host`, `--port` and `--path`
(also spelled `--http-host`, `--http-port`, `--http-path`) take the place of `--sse-host`, `--sse-port` and `--sse-path`; `--http-allowed-hosts`, `--http-allowed-origins` and `--http-enable-dns-protection` replace the `--sse-*` forms: see [CLI options](user-guide/CLI_OPTIONS.md).
The TLS options (`--tls-cert`, `--tls-key`, `--tls-ca`) are the same. The `MCP_SSE_*` environment variables are ignored: the server starts without a word about them. `MCP_HTTP_*` takes their place, and `http:` that of the refused `sse:` section (`MCP_SSE_PORT` is `MCP_HTTP_PORT`, default 3000 instead of 3001; `MCP_SSE_ALLOWED_HOSTS` is `MCP_HTTP_ALLOWED_HOSTS`, and so on). An image built from `VARIANT=sse` or `sse-ro` becomes `VARIANT=http`, one built from `compact-sse` or `compact-sse-ro` becomes `VARIANT=compact-http`, publishing `3000`; the set and the profile are the arguments of the container, or its `MCP_SET` and `MCP_PROFILE`.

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

The set and the profile change what a launcher takes:

- `main({ toolSet, program, version, packageName })` of `@mcp-abap-adt/server-runtime/stdio` and `/http` (and of
  `@mcp-abap-adt/core/launcher` and `@mcp-abap-adt/http/launcher`) takes a family's two sets, a `ToolSets`
  (`{ ro, rw, toolsHelp, expositionRemoved }`), where it took one `ToolSet`. A call with `fullToolSet` no longer
  compiles: pass `coreToolSets`, or `compactToolSetsOf(…)` for compact, both of `@mcp-abap-adt/lib/tool-set`. The
  process's `--set` and `--profile` then choose, `ro` and `tiny` by default.
- `toolsHelp` and `expositionRemoved` moved from `ToolSet` to `ToolSets`.
- **`fullReadOnlyToolSet` now also runs and debugs code**, and over stdio logs off leftover sessions. So does
  `compactReadOnlyToolSetOf`, whose runs come only with the half's `run`. A host that needs the former set passes the
  [deny list](#ro-runs-code-for-who-used-a--ro-package) to `registryOf` as its denied actions.

Removed with SSE, with no replacement under the same name:

- `@mcp-abap-adt/server-runtime/sse` and `@mcp-abap-adt/server-runtime/sse/server` no longer resolve: `SseServer`,
  `SseServerOptions`, `SseConfig`, `readSseConfig`, `SSE_PARAMETERS`, `sseHelp`, `launch`, `SseLauncherDeps` and `main`
  of that entry are gone. Use `@mcp-abap-adt/server-runtime/http` (`StreamableHttpServer`), or host `BaseMcpServer`
  on your own transport.
- The packages `@mcp-abap-adt/sse`, `@mcp-abap-adt/sse-ro`, `@mcp-abap-adt/compact-sse` and
  `@mcp-abap-adt/compact-sse-ro` (their `launcher`, `index`, `SSE_PACKAGE` and `SSE_VERSION`) are not published
  any more. Their last versions on npm are deprecated, each naming its replacement.
- `@mcp-abap-adt/lib/config` (`binaries.ts`): `ServedTransport` is `'stdio' | 'http'`; `BinaryInventory.sse` and
  `BINARIES.sse` are gone; `binaryOf(transport, kind)` returns `Binary`, no longer `Binary | undefined`. The words
  of `LOW_SET_GONE` name the `-http` binaries only.
- `@mcp-abap-adt/lib/config` (`authParameters.ts`): `TRANSPORT_GONE.sse` is gone, so `transportRemoved('sse')` no
  longer type-checks; `tlsRows(yamlPrefix)` takes `'http'` only; the exported words of `SSE_ELSEWHERE` and
  `TLS_ELSEWHERE` changed.
- `@mcp-abap-adt/lib/embeddable`: `NativeResourcesTransport` is `'stdio' | 'http'`, so the `nativeResources` option of
  `BaseMcpServer` and `HandlerExporter.registerNativeResources(server, transport)` no longer take `'sse'`. An embedder
  that passed `'sse'` passes `'http'`; the behaviour is the same (providers only).
- `@mcp-abap-adt/lib/tool-set`: `StreamableHttpSurface.binaries.sse` is gone; `toolsHelp` and `expositionRemoved` (of
  `ToolSets`, above) take the narrowed `ServedTransport`.
- `TransportType` and `IClientInfo.transport` are `'stdio' | 'http'`.

## The 2026-07-28 era

The stdio and Streamable HTTP binaries now also serve MCP protocol 2026-07-28 to a client that asks for it: its first
request is `server/discover`, or a request claims `2026-07-28` in `_meta["io.modelcontextprotocol/protocolVersion"]`.
Every client of the earlier eras (`initialize`) is served exactly as in 26.5, byte for byte, so nothing changes for it.

- **To keep 26.5's wire** whatever the client asks, start with `--protocol legacy` (`MCP_PROTOCOL=legacy`, YAML
  `protocol: legacy`). The default is `auto`. With `legacy` nothing of the new era is installed: `server/discover` is
  `-32601` on stdio, and a 2026-07-28 POST meets the SDK transport's own `400` on HTTP.
- A 2026-07-28 request over HTTP needs `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method` equal to its method and
  `Mcp-Name` equal to its `params.name` or `params.uri`; a fault is `400` `-32020`. See
  [client configuration](user-guide/CLIENT_CONFIGURATION.md#the-2026-07-28-era-over-streamable-http) and
  [CLI options](user-guide/CLI_OPTIONS.md).

- **`subscriptions/listen` is served** (stdio, and on Streamable HTTP for a long session named in
  `x-mcp-state-handle`): it was answered `-32601` before. A client that opens one gets the list changes a profile
  switch makes; nothing to do for one that does not.

## For embedders

Beside the [removals and the launchers' `ToolSets`](#embedders) above:

- **`ResourceKind` has three more values**, `guide`, `profile` and `prompt`. A store of yours takes them in its types, and
  says in its `scopes` which kinds it keeps. One that offers no scopes is now asked for all six.
- **A store answers `list(undefined)`** with what every session reaches: the library tells by it what a session owns.
- **`ResourceInput` and `ResourceReference` have an optional `description`**; the bound of one resource counts it with the text.
- **New options of `BaseMcpServer`**: `ownPrompts`, `profileSwitch`, `profileRules`, `instructionScope`,
  `resourceProviders`, `nativeResources`, `toolSetKind`, `toolPrompts`; of `HandlerExporter`: `profile`, `profileRules`, `resourceProviders`. Each may be left out.
- **The names of the shipped prompts and profiles are taken** for documents stored through your server too.

What a store has to do and what each option gives:
[the embedder's guide](../src/embeddable/docs/ARCHITECTURE.md#own-guides-tool-profiles-and-prompts-2660).

## The operation prompts are off by default

The nine operation prompts — `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`,
`transport`, each the start of one tool's work — are no longer listed by default. A binary lists only the prompts that
run a script or state a goal (the guides' prompt catalog: the goals', the workarounds' and the scripts' prompts), and `prompts/get` answers an operation prompt as any unknown prompt. With `--guides=off` as well, only
the prompts you stored and, where `UseProfile` is served, `choose-profile` are listed. A client's slash commands such as `/abap:get (MCP)` are gone
until you turn them back on.

- **To get them back**, start with `--tool-prompts=on` (`MCP_TOOL_PROMPTS=true`, YAML `tool-prompts.enabled: true`):
  they are listed before the catalog and answered as in 26.5. See [CLI options](user-guide/CLI_OPTIONS.md) and
  [MCP Prompts](user-guide/PROMPTS.md).
- **Embedders** on `BaseMcpServer` (`@mcp-abap-adt/lib/embeddable`, and so `StdioServer` and `StreamableHttpServer`)
  pass `toolPrompts: true` to keep them; the default is `false`. `prompts: false` still turns every prompt off. A plain
  registration (`HandlerExporter.registerOnServer`, `registerAllTools`) registered no prompt before and registers none
  now; `registerAbapPrompts(server, registry)` registers the operation prompts as before.

## Tool profiles (new)

Beside `tiny` and `full`, `--profile` takes a kind of work, for example `--profile read-code`: the model then sees the
tools that work needs. Seven are shipped: `read-code` (reading code), `model` (tables, CDS views, services, forms, packages),
`changes` (versions, saved changes, transports), `quality` (what the checks say), `support` (finding a fault without
the debugger), `debug` (following a running program) and `development` (creating, changing and deleting). Your own stand in YAML `profiles` or are
[kept in the server](#your-own-profiles-prompts-and-guides-new). The set and the restrictions still apply. See
[Tool profiles](user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

- **The instructions name no run where none is served**: a server whose model is not served the run tool (`RunScript`,
  compact `HandlerScript` `run`) no longer names the run tool, the script library or the scripts guide in its `instructions`. That is a profile of your own without it, and, under every profile but `tiny`,
  `--deny-actions=RunScript` or an allow list without it; under `tiny` the model keeps the run tool whatever the lists
  say. An embedder on
  `BaseMcpServer` gets this from `scriptRunOwner` (no owner, no run named) or states it with `instructionScope`;
  `instructionsFor(setKind, providers, scope)` and `ResourceProvider.instructionLines(setKind, scope)` take the scope
  (a provider's own `instructionLines` gets it as a second argument it may ignore).

## Access lists and the default profile `tiny`

`--deny-actions`, `--allow-actions`, `--default-action` and `--script-only-actions` decide what a script may call under
every profile. They narrow the model's own tools under every profile but `tiny`, whose list is fixed. A start of
`mcp-abap-adt --allow-actions=GetClass` therefore serves the model its scripts, guides and resources, and lets a script
call `GetClass` alone. A list written to keep scripts from the model (`--deny-actions=RunScript`) needs
`--profile full` or a kind of work; the start log names the tools `tiny` keeps.

## An action list that names nothing stops the start (changed)

Before 26.6.0 an entry of `--deny-actions` or `--script-only-actions` that matched nothing was named in the start line and
ignored, and one of `--allow-actions` was ignored without a word. Now such an entry stops the start, as a flag, an
environment variable (`MCP_DENY_ACTIONS`, `MCP_ALLOW_ACTIONS`, `MCP_SCRIPT_ONLY_ACTIONS`) and a YAML key under
`restrictions` alike. One message names every faulty entry and the place it stands in (one of the three
options without a value, or an unknown key of the config file outside its profiles, stops the start before that):

```
[MCP] --deny-actions names nothing among the core or compact tools: "DeleteClas", "Foo*"; the server did not start
```

What to correct in your lists:

- **A mistyped name, value or pattern.** Write the name as `tools/list` gives it, or delete the entry.
- **A name that is gone.** `HandlerWhereUsed.<TYPE>` names nothing: delete it. `HandlerUnlock` still denies or hides the
  unlock in `--deny-actions` and `--script-only-actions` on compact; in `--allow-actions` it never opened anything: write
  `HandlerLock.unlock`. The tools renamed in this release are in
  [Compact transport writes](#compact-transport-writes-under-one-name) and
  [Compact runtime feeds](#compact-runtime-feeds-under-one-name).
- **A config file whose list a flag or a variable overrides.** The file is checked whole, so correct that list too.

**One list for core and compact keeps working.** An entry is a mistake only where it names nothing in either family, so
one config file or one `MCP_DENY_ACTIONS` with `Delete*` and `HandlerDelete` still starts all four binaries. One
exception: on a compact start, the core tools compact serves as actions of its groups — `FindScript`, `ReadResource`,
`ListResources`, `WriteResource`, `DiscardResource`, `WriteScript`, `FindTool`, `FindGuide`, `ReadGuide` and
`UseProfile` — name nothing, as every former compact name does, and a pattern that names only them (`FindT*`) neither;
a core start takes them as before. A list both families read names each family's entries: `ReadResource` for core,
`HandlerResource.read` for compact, and so on.

A real tool that only this start does not serve is no mistake either and the start goes on: a writing tool under
`--set ro`, a data tool without `--enable-data-tools`, the long session over stdio, a tool the
stated system type does not have. The start line names every such entry, the other family's included
(`matching nothing here: …`); new in 26.6.0, it does so for `--allow-actions` and for the system type too.

The profiles of the config file, also new, are checked the same way but by the binary's own family:
[A mistake in an action list](user-guide/ACCESS_RESTRICTIONS.md#a-mistake-in-an-action-list).

## Switching the profile at run time (new)

Nothing to migrate. Under every profile but `full` the server serves the tool `UseProfile { name }` and the prompt
`choose-profile`: the model switches its own tool list to any other profile but `full`, your own included, that
the restrictions leave a tool. `--profile` names where it starts, never a bound. A switch never changes the set. A profile,
at start or switched, decides the model's list alone: scripts keep the set and the restrictions, and a profile has no
`script-only-actions` (a YAML profile naming one is refused). A second switch
called while one runs is refused and changes nothing. `--deny-actions=UseProfile` takes the switch away. On stdio the switch is the server instance's; on
Streamable HTTP the long session's (`state_handle`). A client that does not reload its tool list after
`notifications/tools/list_changed` keeps the start's tools: start it with `--profile <name>` instead. See
[Switching the profile at run time](user-guide/ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile)
and [which clients follow a switch](user-guide/CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).

- **Exact tool lists**: a test or a consumer that pins the list of a start finds `UseProfile` in it, and
  `choose-profile` in the prompt list, under every profile but `full`.
- **Embedders** on `BaseMcpServer` get it only by passing `profileSwitch`; without it nothing changes.

## Your own profiles, prompts and guides (new)

Nothing to migrate. The server keeps tool profiles, prompts and guides you write, as resources beside scripts: see
[Your own profiles, prompts and guides](user-guide/OWN_PROFILES_PROMPTS_GUIDES.md). With `MCP_RESOURCE_DIR` set:

- **The directory of 26.5 is read as before.** Three subdirectories are added, `guides/`, `profiles/` and `prompts/`, each
  at its first write, so a directory mounted read-only still starts.
- **A faulty profile or prompt in it stops the start**, where a faulty script does not. The message names its file.
- **If you go back to 26.5**, the new documents stay in the directory and are not seen.

`WriteResource` lists three more values of `kind`, and `WriteScript` an optional `scope`: a test that pins the schema of
a tool sees both.

## One config file, written by the server (new)

Nothing to migrate: every flag, variable and config path of 26.5 works as before. New:
`mcp-abap-adt --init-conf <name>` writes `conf/<name>.yaml` beside `sessions/` — every setting
commented out, each with its whole help, with the tools, actions, tables and (stdio) function
modules to choose from — and `--conf @<name>` starts with it. A config file of comments alone now
loads as no key (26.5 refused it as empty YAML). See
[YAML Configuration](configuration/YAML_CONFIG.md#quick-start).

- `--conf <path>` where no file is now writes that same file, every setting commented out (26.5
  wrote a shorter template with its values stated).
- `MCP_RESOURCE_DIR` and `MCP_SCRIPT_DIR` gain a CLI and a YAML form (`--resource-dir`,
  `resources.dir`; `--script-dir`, `resources.script-dir`), and the HTTP endpoint path an
  environment and a YAML form (`MCP_HTTP_PATH`, `http.path`), each with the usual precedence:
  CLI, then the environment, then the file. The variables work as before.
- The HTTP binaries' `--init-conf` refuses `--auth-broker-path`, as their start does (it was
  ignored there).

## Source parts answer terse by default

`GetSourcePart` and compact `HandlerGetPartial` with `targets` now default to `detail: "terse"`.
Each part answers with a header and its source lines. If a script or client reads the previous JSON
fields or `structuredContent.answer.data.parts`, pass `detail: "full"` to keep that shape.
See [What a part read answers](user-guide/SOURCE_PARTS.md#what-a-part-read-answers-detail).

## A source search answers the matched line's text (changed)

`SearchSource` (compact `HandlerSearch` `search_source`) at `detail: "terse"` with no `answer` gave each hit as its
include and line number. It now gives the matched line's text as well, as `medium` and `full` already did, whatever the
number of hits, never cut:

| | Until 26.5 | From 26.6 |
| --- | --- | --- |
| terse, no `answer` | `include`, `line` | `include`, `line`, `snippet` |
| terse, `answer: "lines"` | `include`, `line` | the same |

A script or client that reads the two columns passes `answer: "lines"`.

## Structured answers follow `detail` (changed)

Only with structured delivery on (`--structured-content`), and for direct calls and scripts:

- **At `detail: "medium"` the structured answer is the medium text's own answer**:
  `structuredContent.answer` is `{ kind: "answer", detail: "medium", data }`, `data` the JSON value the text
  carries — no longer typed records (`queries`, `items`, `packages`, `totals`). A consumer or script that reads
  typed records must ask `detail: "full"`, where the typed answer is unchanged. Terse answers its text as before.
- **At `full`, `GetWhereUsed` (compact `where_used`) and the standard `GetObjectOutline` answer structured content
  larger than their text, by design**: the typed records carry the resolved using objects and counts, and each
  outline element's record, which no text level carries as JSON.
- **`HandlerGet` and `HandlerSearch` (was `HandlerSystem`) declare no output schema**: they serve routes with no structured form, which
  now answer their text alone (no `kind: "unstructured"` stub), and MCP requires structured content on every
  success of a tool that declares a schema. Their structured routes still send the direct read's structured
  content with `operation`; their background and batch acknowledgments are text.
- **No `tools/list` carries an `outputSchema`** (2026-12-30; core's since 2026-12-29): every start, core and
  compact — every profile and set, stdio and Streamable HTTP — and every registration of an embedder
  (`HandlerExporter.registerOnServer`, a group or registry on its own `McpServer`, the script, resource and guide
  tools with it) lists its tools without one, `--structured-content` / `structuredContent` on or off. The structured
  answers are sent exactly as before, but no client, nor the SDK on the server, validates them against a listed
  schema any more. A client, script or embedder that read a tool's answer shape from the listing reads it from the
  definition instead (`entry.toolDefinition.outputSchema` through `outputJsonSchema`, from `@mcp-abap-adt/lib`) or
  from [the structured answers](user-guide/AVAILABLE_TOOLS.md#structured-answers). A tool a host registers itself
  with the SDK's `registerTool` is listed as the host registers it.
- **Library exports that served the listed schema alone are gone** (`@mcp-abap-adt/lib`): `withAcknowledgments` and
  `compactDispatches`. A consumer that wants a schema with the acknowledgments an answer may be builds the union
  itself from `BackgroundStartedArm`, `EnvelopeRecordedArm` and `BatchRecordedArm`, which stay. A subclass that
  calls the protected `BaseHandlerGroup.registerToolOnServer` drops the `outputSchema` argument: `options` follows
  `statedPerVariant`.
- `SearchObject`'s typed answer no longer repeats the document (`data.document`; the text and `raw` carry it), the
  standard outline's full answer no longer repeats the tree (`data.outline`), an item error's `details` no longer
  repeat its `code` and `message`; the outline `index` view's structured answer is its text's window (`includes`,
  an element's `include` an index into it), a `parts` element carries no record identity, and `GetObjectsByType`
  answers its terse text (`detail: "terse"`, `data.text`).

## Workaround scripts and temporary objects (changed)

The library's workaround scripts (`workaround/*.js`) used to create their helper class
wherever the class write tools were served — `--set rw` — in the package their `package` argument
named, under the transport their `transport` argument named. Now:

- **They are served only under `--allow-workaround`** (`MCP_ALLOW_WORKAROUND`, YAML
  `script-runs.allow-workaround`), on top of any set and profile, whatever each does — an SQL or RFC
  read, a temporary class, a temporary link. Without it none is listed, found, run or offered as a
  prompt.

- **They read the existing ways first**: the SQL read where the server serves it
  (`--enable-data-tools`), and, for application logs, SAPscript texts, job logs and old versions of a
  program include, a function module over RFC where the operator's allow list holds it
  (`rfc.allow` in the config file). Where those reach, no class is created.
- **A helper class needs `--allow-workaround`**, on `ro` and `rw` alike. It goes to `$TMP`,
  under the server's prefix `ZCL_TMP_`; the server refuses any other package or name, and deletes in
  the run's cleanup a class a stopped run left. `--set rw` alone no longer lets a workaround create
  its class: add `--allow-workaround` (`MCP_ALLOW_WORKAROUND`, YAML
  `script-runs.allow-workaround`).
- **The `package` and `transport` arguments are gone.** A call that passes them is refused by the
  script's input schema: drop them.
- **Without a way**, a script answers an error that names what it lacks — the parameter or the module —
  and creates nothing.
- **They are listed under `--set ro` too** (on premise; ABAP Cloud lists none, as before).

See [Temporary objects](user-guide/SCRIPT_RUNS.md#temporary-objects).

## What a library script answers (changed)

The script library is new in 26.6.0. This is for a program written against an earlier build of it that reads a
script's answer in code; a model reads the answer as it comes and needs nothing.

| Earlier build | 26.6.0 |
|---|---|
| `analysis/write-specification.js` | `analysis/collect-facts.js`: it collects facts, it writes no specification |
| `analysis/examine-change.js` with `root` | `analysis/impact-analysis.js` |
| `analysis/examine-change.js` with `targets` | `analysis/where-used.js` with `targets` and `depth: 1` |
| `analysis/impact.js`, its prompt `analysis-impact` | `analysis/where-used.js`, its prompt `analysis-where-used` |
| `analysis/explain-development.js` | `analysis/development-overview.js` |
| the fields of every analysis script (`development`, `corpus`, `dependency-graph`, `call-graph`, `code-facts`, `excerpt`, `where-used`, `classes`, `development-overview`, `impact-analysis`, `collect-facts`) at the top of its answer | the same fields in `summary`: `index_uri` is `summary.index_uri`. The URIs work as before, in the same run and in a later one |
| `stored_in` of these scripts | gone: `summary.next[0].read` is the resource to read first |
| nothing of the result in the answer | `data`: `{ objects }` (`corpus`, `development-overview`), `{ uses }` (`dependency-graph`, `where-used`, `impact-analysis`), `{ calls }` (`call-graph`), the rows of each table by its name (`code-facts`), `{ members, boundary }` (`development`), `{ excerpts }` (`excerpt`), `{ classes }` (`classes`), `objects` and the rows of each table by its name (`collect-facts`). Above `--script-answer-max-kb` the run answers `summary` and `data_stored` |
| what was not read counted in `gaps` alone | `summary.unread`, the first member, only where something is missing: `{ what, why }` each, one entry for each kind of gap; `gaps` still counts them |
| `unread` of `corpus`, a number | `summary.objects_unread` |
| `unread` of `classes`, each `{ class, error }` | `summary.unread`, each `{ what, why }`; it also names interfaces and parts of a class that were not read |
| `facts.not_known.gaps` of `development-overview`, `impact-analysis` and `collect-facts` | `summary.unread` |
| `facts.enhanced_by` of `development-overview` and `collect-facts` with a `root`: a list, empty where the plug-ins were not read | a list where all was read, else `{ known, not_known }`; with `packages` or `transport` it has `not_known`, `{ objects, why }`, beside `objects` |
| the record of the runs of `development-overview`, `impact-analysis` and `collect-facts` (`runs_uri`): each run's answer | each run's `summary` |
| the gap `include_enhancements_unread`: the number of includes in its `message` | in its `includes`; the message is the same for every object |
| `corpus` with `root` alone read the changes of the root's whole development | it reads those of what the root reaches; the others are named in the index, `changes_elsewhere`, and by `development-overview` in `facts.changes_elsewhere`. Give `packages` or `transports` to read them |
| `route: "<one>"` | `routes: ["<each way that gave something>"]`, in every library script |
| `helper-class` | `temporary-class` |
| `temporary-link` (`abapgit-branch-info`) | `adt` |
| `routes`, each `{ route, gave, … }` (`background-jobs`, `read-sapscript-texts`) | `by_route`, the same rows; `routes` is the list of names |
| a written screen's answer named no route (`screens`) | `routes: ["temporary-class-write"]` |
| `stored_in`, `resources`, `next`, `counts` of `read-application-logs`, `read-class-enhancement`, `read-documentation`, `read-modifications`, `read-transport-keys`, `read-version-history` | `{ summary, data }`: `data` holds what was stored. Above `--script-answer-max-kb` the run answers `summary` and `data_stored`, the resources that hold `data` |

The names are `adt`, `sql`, `rfc-table`, `rfc`, `temporary-class` and `library`; a script with several ways of
one kind names each (`rfc-read`, `rfc-write`, `temporary-class-write`).

Three of the six answer differently in content too:

- **`read-version-history`** by the SQL read numbers the stored versions as SAP lists them, so a number it answers
  is the number to read. SAP's table does not hold the active version: `summary.unread` says so first.
- **`read-documentation`** says `no document in language <language>` where it said `no such document`: it reads one
  language, and the document may be there in another.
- **`read-modifications`** takes `objects`, `packages` and `requests` together.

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
`--script-only-actions`, a profile of the YAML file) stops the start: it names nothing among the core or the
compact tools, and the message says so; write the new entry from the table. A prefix that covered the old names
alone, such as `HandlerTransportM*`, matches no tool either; `HandlerTransport*` keeps working
and covers every action. `HandlerTransport` also has `create_task`, `add_object` and `remove_object`: to keep them
closed beside an open entry, allow the actions one by one or deny these three.

`HandlerTransport` is served with `--set rw` only. Under the profile `tiny` the lists speak for scripts alone,
and an old name stops the start there too.

An allow list that names the whole `HandlerCreate` starts as before and no longer covers creating requests: add
`HandlerTransport.create_request` to it.

Its actions and arguments are unchanged by the compact regroup; its refusals take the contract's words. A missing
argument the action needs is `<field> is required for <action>` (was `<field> is required`), another action's argument
`<field> is not an argument of action <action>` (the hint some of them carried is gone), and a name no action takes
`<field> is not an argument of HandlerTransport`. A script of your own that matched the old words matches these.

## Compact runtime feeds under one name

`HandlerDumpList` and `HandlerDumpView` are one tool, `HandlerFeed`. A model reads the tool list on every connection,
so it needs nothing; an old name matters where a person wrote it down: in an access list or a tool profile, and in a
script of your own that calls the tool.

| Old call | `HandlerFeed` with | Access entry |
| --- | --- | --- |
| `HandlerDumpList` | `action: "list"`, the other arguments as they were | `HandlerFeed.list` |
| `HandlerDumpView` with `dump_id` | `action: "view"`, `link` (the `dump_id` or the dump's URI) | `HandlerFeed.view` |
| `HandlerDumpView` with `view` | `action: "view"`, `dump_view` (`default`, `summary`, `formatted`) | `HandlerFeed.view` |

New with `action: "view"`: a Gateway error's detail, by the `link` column of its list row (`link`), or by the `opid`
and `detail_kind` the list gives at `detail` `full`. `HandlerDumpView` refused that link.

The Gateway errors' list — `HandlerFeed` `list` with `feed_type: "gateway_errors"`, `RuntimeListFeeds` and
`RuntimeGetGatewayErrorLog` — answers one line per error at the default `terse` and at `medium` too: `dateTime`,
`username`, `type`, `httpStatus` (the error's HTTP status code as SAP wrote it: the first `HTTP_STATUS_CODE` of
its exceptions, else its error context's `HTTP_CODE`; empty when absent), `messageCode` (its message class and
number, the error context's `MESSAGE_CODE`, empty when absent), `shortText`, `link`. The `opid` and `detail_kind` columns are gone from those rows; read an error by its `link` (core:
`error_url`), or ask `detail: "full"` for every field of each entry. `raw` is SAP's feed document as it came.
SAP's Gateway errors feed serves only its newest errors and ignores `from` and `to`; a window it does not reach is
read from `/IWFND/SU_ERRLOG` and `/IWBEP/SU_ERRLOG` where the table lists allow them (`# route sql`, the rows with two
more columns, `service` and `program`); otherwise the answer opens with `# partial`. `service` filters by the
service's technical name.

The dumps filters `object_name`, `package` and `component` also answer the dumps SAP recorded none of these for, as it
does for a package without an application component. Before, such dumps were missing from a filtered list; now read the
`program` column to tell which program a dump is of.

A dumps row answers `dump_id`, `updated`, `runtime_error`, `program` (the terminated program), `user` and `title`.
The list of dumps (`RuntimeListFeeds`, `HandlerFeed` `list`) answers a line for each dump at `medium`, as at `terse`;
JSON entries come at `full`. There `id` and `link` are gone: both held the `dump_id` inside an address, and `dump_id` is
what reads a dump. An empty `content` is left out.

The dumps entries at `full` changed keys: `author` is now
`user` and `category` is now `runtime_error` — the same values, the old keys gone — and `program` is new (the
feed's second category). A consumer that read `author` or `category` of a dumps entry reads `user` and
`runtime_error` instead; the list of every category term is not answered. The other feeds' entries keep `author`
and `category`.
A dump's `formatted` view (`RuntimeGetDumpById` `view`, `HandlerFeed` `dump_view`) answers the dump's summary and the
list of its sections, the text left out and said so first; `sections` (`dump_sections`) gives their indexes, or `all`
for the whole text as before.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so; write the new
entry from the table. A prefix that covered the old names alone, such as `HandlerDump*`, matches no tool either;
`HandlerFeed*` covers both actions. Under the profile `tiny` the lists speak for scripts alone, and an
old name stops the start there too.

## Compact script runs and background runs under one name

Seven compact tools are one, `HandlerScript`, by `action`. A model reads the tool list on every connection, so it
needs nothing; an old name matters where a person wrote it down: in an access list or a tool profile, and in a
script of your own that calls the tool.

| Old call | `HandlerScript` with | Access entry |
| --- | --- | --- |
| `HandlerScriptRun` with `script` or `script_uri`, `args`, `wait` | `action: "run"`, `runs: [{ script` or `script_uri, args }]`, `wait` | `HandlerScript.run` |
| `HandlerScriptRuns` with `runs` | `action: "run"`, `runs` | `HandlerScript.run` |
| `HandlerScriptGet` with `handle` | `action: "get"`, `handle` | `HandlerScript.get` |
| `HandlerScriptGet` without `handle` | `action: "list"` | `HandlerScript.list` |
| `HandlerScriptStop` | `action: "stop"`, `handle` | `HandlerScript.stop` |
| `HandlerBackgroundRunGet` | `action: "run_get"`, `run_handle` | `HandlerScript.run_get` |
| `HandlerBackgroundRunList` | `action: "run_list"` | `HandlerScript.run_list` |
| `HandlerBackgroundRunDiscard` | `action: "run_discard"`, `run_handle` | `HandlerScript.run_discard` |

`run` answers a list, `{ runs: [ … ] }`, in the order given, one script a list of one: a script of your own that read
`HandlerScriptRun`'s answer reads `runs[0]` of `HandlerScript`'s. With `wait: false` each item answers its handle,
for `get` and `stop`. A waiting `run` answers no handle, makes no session record and holds no slot of the
session's limit: start with `wait: false` to read, list or stop a run by its handle. In a script `run` waits (`wait: false` is refused) and runs the items one after another as the
script's sub-runs; the other actions are the model's and refused to a script. The library header names an action
with the tool: `@calls HandlerScript run`.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so; write the new
entry from the table. A prefix that covered the old names alone, such as `HandlerBackgroundRun*`, matches no tool
either; `HandlerScript*` covers every action.

## Compact script search under HandlerScript find

The compact binaries serve `FindScript` as `HandlerScript`'s action `find`. Core is unchanged.

| Old call | `HandlerScript` with | Access entry |
| --- | --- | --- |
| `FindScript` with `query`, `limit` | `action: "find"`, `query`, `max_results` | `HandlerScript.find` |

The answer is unchanged: the scripts best first, each with what it does and its args, a script's name alone
answering it whole; its notes name `HandlerScript find` and `max_results`. `find` is served where `FindScript` was
(the model is served `run`, and a provider serves scripts or the store keeps the user's own), and it is the model's
alone: a script's `mcp.call('HandlerScript', { action: 'find' })` is refused, as `FindScript` was not callable from a
script. A profile of your own grants `HandlerScript.find` where it granted `FindScript`. On a compact start, an entry
naming `FindScript` in `--deny-actions`, `--allow-actions` or `--script-only-actions` (any form) stops the start: it
names nothing among the core or the compact tools there, although core still serves `FindScript`; in a profile it
names nothing among the compact tools. Write the new entry from the table. A core start takes `FindScript` as before.

A library script names a compact tool with its action in its header, `@calls <tool> [<action> [<TYPE>]]`
(`@calls HandlerResource write`, `@calls HandlerRead CLASS`); every library script calls only the fifteen compact
tools.

## Compact abapGit reads and writes under one name

`HandlerAbapGitGet` is gone: its reads are actions of `HandlerAbapGit`, beside the writes. An old name matters where
a person wrote it down: in an access list or a tool profile, and in a script of your own that calls the tool.

| Old call | `HandlerAbapGit` with | Access entry |
| --- | --- | --- |
| `HandlerAbapGitGet` with `action: "<read>"` (`repos`, `external_repo`, `modified_objects`, `staging`, `checks`, `file`, `error_log`) | the same `action` and arguments | `HandlerAbapGit.<read>` |
| `HandlerAbapGit` with a write | unchanged | unchanged |

`--set ro` serves `HandlerAbapGit` with its reads alone, hinted read-only; the
writes are not served there. A field one action needs is refused as `<field> is required for <action>`, and a field
the chosen action does not take as `<field> is not an argument of action <action>`: a call that carried an unused
argument (a `repository_key` beside `link`) is refused now.

An access entry naming `HandlerAbapGitGet` (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of
the YAML file) stops the start: it names nothing among the core or the compact tools; write `HandlerAbapGit.<read>`.

## A stored ATC result with SAP's full texts

`GetATCResult` (compact `HandlerTest` `atc_result`) answered a stored result's findings with the short
texts the result carries. It now loads the result into a worklist and answers the worklist's findings,
with SAP's full texts, when they are the result's (#497); the requests it sends are listed in
[BATCH_MODE.md](user-guide/BATCH_MODE.md). What a consumer on the old contract sees differs:

- a finding's `message` may be the full text rather than the short one;
- the answer may begin with `note` (terse: the first line, `# note …`): the texts are the short ones,
  and why — the worklist was refused, or its findings are not the result's;
- `no_longer_reported` lists the objects whose findings the loaded set left out (the answer then
  comes from the worklist's set of kind `ALL`), `worklist_id` the worklist read;
- the findings come in the stored result's order, whichever document answered; each keeps the
  result's exemption, and an exempted finding the worklist lacks is taken from the result with
  `short_text: true`, the note saying first how many carry SAP's short text and why: the stored
  result marks them exempted, and the worklist, read without exempted findings, answered no
  finding for them (exemptions were not measured on a live system);
- a finding whose message is SAP's short text carries `short_text: true`: an exempted finding
  taken from the result, or every finding when the answer is the result's own;
- the terse rows (TSV) of `GetATCResult` and compact `HandlerTest` `atc_result` gain a 12th
  column, `short_text`: `yes` on such a finding, else empty. The eleven columns before it keep
  their positions; a reader that splits rows by position reads them as before. `GetATCFindings`
  and `HandlerTest` `atc_findings` are unchanged;
- `raw` is the array of every response, not the one document;
- the count of objects is named `objects_with_findings` (terse: `# objects_with_findings N`); it was
  `objects_checked`. SAP keeps only the objects with findings in a stored result, so the number is
  the same and never was the number of objects checked. `GetATCFindings` keeps `objects_checked`;
- each call leaves one worklist in SAP, a session entity of the user that SAP removes after seven
  days; the tool stays a read.

`from` / `count` are new: a range of the findings, the total first.

## Compact checks, ATC and unit tests under one name

`HandlerCheckRun`, the five unit-test tools and the ATC actions of `HandlerSystem` are one tool, `HandlerTest`, by
`action`; the two that start a run, the unit-test run and the ATC run, are `HandlerRun`'s (see
[the compact runs](#compact-runs-under-handlerrun-profiler-traces-under-handlerread)). An old name matters where a
person wrote it down: in an access list or a tool profile, and in a script of your own that calls the tool.

| Old call | New call | Access entry |
| --- | --- | --- |
| `HandlerCheckRun` with `object_type`, `object_name` | `action: "syntax"`, the same arguments; a function module by its name with its group in `parent_name` (`object_name: "GROUP\|MODULE"` is not taken) | `HandlerTest.syntax` (`HandlerTest.syntax.<TYPE>` for one type; was `HandlerCheckRun.<TYPE>`) |
| `HandlerUnitTestRun` | `HandlerRun` with `action: "unit_run"`, the same arguments | `HandlerRun.unit_run` |
| `HandlerUnitTestStatus` / `HandlerUnitTestResult` | `action: "unit_status"` / `"unit_result"` | `HandlerTest.unit_status` / `.unit_result` |
| `HandlerCdsUnitTestStatus` / `HandlerCdsUnitTestResult` | `action: "cds_status"` / `"cds_result"` | `HandlerTest.cds_status` / `.cds_result` |
| `HandlerSystem` with `action: "atc_run"` | `HandlerRun` with `action: "atc_run"`; an `atc_objects` item names its object as the other compact tools do: `object_type`, `object_name`, `parent_name` (a function include's group), `include` (a class include) | `HandlerRun.atc_run` (was `HandlerSystem.atc_run`) |
| `HandlerSystem` with `action: "atc_status"`, `"atc_findings"`, `"atc_results"`, `"atc_result"` | `HandlerTest` with the same `action` | `HandlerTest.atc_<…>` (was `HandlerSystem.atc_<…>`) |

Every action of `HandlerTest` is a read, and the tool is hinted read-only. Its ATC reads `atc_findings`, `atc_results` and `atc_result` take `background`; `atc_status`
is read in the call (`atc_run` is `HandlerRun`'s). A field the chosen action does not take is refused as `<field> is not an argument of action
<action>`, and one it needs as `<field> is required for <action>`.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools; write the new entry from the table.

## The compact debugger under one name

Five compact tools are one, `HandlerDebug`, by `action`. A model reads the tool list on every connection, so it needs
nothing; an old name matters where a person wrote it down: in an access list or a tool profile, and in a script of your
own that calls the tool.

| Old call | `HandlerDebug` with | Access entry |
| --- | --- | --- |
| `HandlerDebugSession`, `HandlerDebugStep`, `HandlerDebugBreakpoints` or `HandlerDebugMaintain` with `operation: "<op>"` | `action: "<op in snake case>"` (`checkListener` → `check_listener`, `stepRunToLine` → `step_run_to_line`, `getDataPreview` → `get_data_preview`, …), the other arguments as before | `HandlerDebug.<action>` |
| `HandlerDebugBatch` with `action: "begin"` / `"end"` / `"answers"` | `action: "batch_begin"` / `"batch_end"` / `"batch_answers"`, with the debug state's `state_handle` | `HandlerDebug.batch_begin` / `.batch_end` / `.batch_answers` |

A breakpoint's line holder and a step to a line name the object as the other compact tools do: `object_type`
`CLASS`, `PROGRAM`, `INCLUDE` or `FUNCTION_MODULE` (were `CLAS`, `PROG`, `INCL`, `FUNC`); a class's `include` by its
name, the main source when omitted (was `main`). `kind` is required by every action but `end` and the batch ones;
`state_handle` by every action but the opening ones (ABAP `check_listener`, `listen`, `stop_listener`, `attach`,
`set_breakpoints`, `sync_breakpoints`; AMDP `start`), the batch ones included. A script of your own that matched the
refusal words "HandlerDebugSession operation end" matches "HandlerDebug action end"; one that matched
"`<field>: needed for <operation>`" matches "`<field> is required for <action>`". The library header names an action
with the tool: `@calls HandlerDebug listen`.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so; write the new
entry from the table. `HandlerDebug*` still covers the whole debugger; a value prefix such as `HandlerDebugSession.get*`
is now `HandlerDebug.get_*`.

## Compact runs under HandlerRun, profiler traces under HandlerRead

Every compact action that runs something is one tool, `HandlerRun`, by `action`: a class or a report run (plain or
under a profiler trace), a profiler trace scheduled, an ABAP Unit run and an ATC run. A trace recorded by the profiler
is read as an object, through `HandlerRead` with `object_type: "RUNTIME_PROFILE"`. A model reads the tool list on every
connection, so it needs nothing; an old name matters where a person wrote it down: in an access list or a tool
profile, and in a script of your own that calls the tool.

| Old call | New call | Access entry |
| --- | --- | --- |
| `HandlerProfileList` | `HandlerRead` with `object_type: "RUNTIME_PROFILE"` (its default part is `traces`, the trace list) | `HandlerRead.RUNTIME_PROFILE` |
| `HandlerProfileView` with `trace_id_or_uri`, `view` | `HandlerRead` with `object_type: "RUNTIME_PROFILE"`, the trace in `object_name`, the view in `part` (`hitlist`, `statements`, `db_accesses`); a hit list entry's filter is `entry_name` (was `name`), a statement's `entry_id` (was `id`) | `HandlerRead.RUNTIME_PROFILE` |
| `HandlerProfileRun` with `target_type`, `class_name` or `program_name` | `HandlerRun` with `action: "run"`, `object_type` (`CLASS`, `PROGRAM`) and `object_name` | `HandlerRun.run`, one target `HandlerRun.run.CLASS` / `HandlerRun.run.PROGRAM` |
| `HandlerProfileSchedule` | `HandlerRun` with `action: "schedule"`, the same arguments | `HandlerRun.schedule` |
| `HandlerUnitTestRun` | `HandlerRun` with `action: "unit_run"`, the same arguments | `HandlerRun.unit_run` |
| `HandlerSystem` with `action: "atc_run"` | `HandlerRun` with `action: "atc_run"` | `HandlerRun.atc_run` |

`--set ro` serves `HandlerRun` whole: a run runs code and changes no development object. `HandlerRun` is not hinted
read-only; `HandlerRead` and `HandlerTest` are. `run` requires `object_type` and `object_name`; a field one action needs
is refused as `<field> is required for <action>`, a field the chosen action does not take as `<field> is not an
argument of action <action>`. `background` is taken by `run`. The trace list answers at the `detail` asked, terse by
default; `object_name` does not apply to it (it lists every trace). The library header names the tool:
`@calls [HandlerRun]`.

A run under a profiler (`HandlerRun` `run` with `profiler_id`, core `RuntimeRunClass` and `RuntimeRunProgram` with
`profile`) answers its own trace under `profile.trace`, so a script need not look for it in the list: `trace_id` and the
runtime, `no_trace` where there is none, or `not_told_apart` with `traces` where there are several. The terse trace list
has two more columns, `title` and `user`, before `state`: a script reads its columns by the header line, not by position.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so; write the new
entry from the table. A prefix that covered the old names alone, such as `HandlerProfile*`, matches no tool either;
`HandlerRun*` covers every run.

## Compact leftover sessions under HandlerSession

The two compact leftover-session tools are actions of `HandlerSession`. Its actions are its transport's: the stdio
binary (`mcp-abap-adt-compact`) serves the leftover sessions, `mcp-abap-adt-compact-http` the long session, as before.

| Old call | `HandlerSession` with | Access entry |
| --- | --- | --- |
| `HandlerLeftoverSessionList` | `action: "leftover_list"` | `HandlerSession.leftover_list` |
| `HandlerLeftoverSessionLogoff` with `handle` | `action: "leftover_logoff"`, `handle` | `HandlerSession.leftover_logoff` |

An access entry with an old name stops the start: it names nothing among the compact tools; write the new entry from
the table. `HandlerSession` alone covers every action of the transport.

## Compact per-tool schemas no longer exported

`@mcp-abap-adt/lib/compact-shared` no longer exports `compactDeletionCheckSchema`, `compactUnitTestRunSchema` and
`compactProfileScheduleSchema`: the tools they described (`HandlerDeletionCheck`, `HandlerUnitTestRun`,
`HandlerProfileSchedule`) are gone from compact; their calls are `HandlerWrite` `delete_check`, `HandlerRun` `unit_run` and `HandlerRun`
`schedule` now. An embedder that built its own tool from one of them takes the served definition instead: the
entry builders stay, and each entry carries its `toolDefinition`: `@mcp-abap-adt/compact-readonly-entries` exports
`compactReadOnlyEntries` and `compactDataEntries`, `@mcp-abap-adt/compact-modify` `compactModifyEntries` and
`compactRunEntries`, each with its handler groups and routes, as before.

`@mcp-abap-adt/compact-modify` no longer exports `./routes` (`compactWriteRouterMap`, `routeCompactWrite`): the routes
it held (`HandlerCreate`, `HandlerUpdate`, `HandlerDelete`) are gone. Call `HandlerWrite` with `action` `create`,
`update` or `delete` (its entry is among `compactModifyEntries()`), or the targets it calls, exported by
`@mcp-abap-adt/lib/handlers/write`: `handleCreateOnly`, `handleUpdateUnderLock`, `handleDeleteOnly`.

The routes that `HandlerRead` and `HandlerWrite` took over (release 26.6.0) take their exports with them: the
served definition replaces each, as above (`HandlerRead`'s entry among `compactReadOnlyEntries()`, `HandlerWrite`'s
among `compactModifyEntries()`, each schema its entry's `toolDefinition.inputSchema`), and the targets stay exported
by `@mcp-abap-adt/lib/handlers/read` and `@mcp-abap-adt/lib/handlers/write`. Every export
`@mcp-abap-adt/lib/compact-shared` no longer has, by the route it built and the call that does its work now:

| Former route | Exports gone | Call now |
|---|---|---|
| `HandlerVersionHistory` | `versionHistoryDefinition`, `VersionAction`, `readArgumentsForAction` | `HandlerRead` part `versions`, `version_source`, `version_diff` |
| `HandlerGetPartial` | `handlerGetPartialDefinitionFor` | `HandlerRead` part `outline`, `elements` |
| `HandlerDeletionCheck` | `compactDeletionCheckSchemaFor`, `compactDeletionCheckParts`, `compactDeletionCheckDescription` | `HandlerWrite` `delete_check` |
| `HandlerValidate` | `compactValidateSchema`, `compactValidateSchemaFor`, `compactValidateParts`, `compactValidateDescription` | `HandlerWrite` `validate` |
| `HandlerGet` | `compactGetSchema`, `compactGetSchemaFor`, `compactGetSchemaWithNamesFor`, `compactGetSchemaWithoutNamesFor`, `compactGetParts`, `compactGetDescription`; `compactGetOutputSchema` of `@mcp-abap-adt/lib/handlers` | `HandlerRead` with the part |
| `HandlerCreate`, `HandlerUpdate`, `HandlerDelete` | `compactCreateSchema`, `compactCreateSchemaFor`, `compactUpdateSchema`, `compactUpdateSchemaFor`, `compactDeleteSchema`, `compactDeleteSchemaFor` | `HandlerWrite` `create`, `update`, `delete` |
| `HandlerLock` | `compactLockSchema`, `compactLockSchemaFor`, `LOCK_ACTIONS`, `UNLOCK_NEEDS_HANDLE_WORDS` | `HandlerWrite` `lock`, `unlock` |
| `HandlerActivate` | `compactActivateSchema`, `compactActivateSchemaFor`, `compactActivateSchemaWithNamesFor`, `compactActivateSchemaWithoutNamesFor` | `HandlerWrite` `activate` |
| `HandlerUpdatePartial` | `handlerUpdatePartialDefinitionFor` | `HandlerWrite` `update` with part `edits` |

What the routes' schemas checked beyond the groups' contracts is declared beside them and exported:
`READ_PART_NEEDS`, `READ_PART_DEFAULTS`, `READ_GET_DEFAULTS` (HandlerRead), `routedObjectName`, `WRITE_TYPE_RULES`,
`writeTypeIssues`, `WRITE_FILLED_NEEDS`, `blankNeedIssues`, `placedLockArgs` (HandlerWrite).

## Compact resources under HandlerResource

The compact binaries serve the resource tools as actions of one tool, `HandlerResource`. A resource is the MCP
server's own entity, not a part of the scripts: a script, a stored answer, a checkpoint, your own guide, profile or
prompt. Core is unchanged.

| Old call | `HandlerResource` with | Access entry |
| --- | --- | --- |
| `ReadResource` with `uri` (and `outline`, `path`, `where`, `from`, `to`) | `action: "read"`, the same fields | `HandlerResource.read` |
| `WriteResource` with `text`, `kind`, `mime_type`, `description`, `uri`, `scope` | `action: "write"`, the same fields (`kind` is `transfer` where not given) | `HandlerResource.write` |
| `WriteScript` with `script`, `description`, `uri` | `action: "write"`, `kind: "script"`, `text` (the program), `description`, `uri` | `HandlerResource.write` |
| `ListResources` with `query`, `uri`, `limit`, `offset` | `action: "list"`, the same fields | `HandlerResource.list` |
| `DiscardResource` with `uri` | `action: "discard"`, `uri` | `HandlerResource.discard` |

A script of your own calls `mcp.call('HandlerResource', { action: 'read', uri })` where it called
`mcp.call('ReadResource', { uri })`; the answers are unchanged. The provider's guide pages are read with `HandlerHelp`
`read_guide` alone: `HandlerResource` neither lists nor reads an address under `mcp-abap://guide/`, so a deny of
`HandlerHelp.read_guide` leaves no way to a guide page. `HandlerResource` is tagged `[read-only]`, since it changes no
SAP object; it is hinted read-only where only `read` and `list` are served. On a compact start, an entry naming one of
the five old names in `--deny-actions`, `--allow-actions` or `--script-only-actions` (any form) stops the start: it
names nothing among the core or the compact tools there, although core still serves them; in a profile it names
nothing among the compact tools. Write the new entry from the table. A core start takes the old names as before.

## Compact guide tools and the profile switch under HandlerHelp

The compact binaries serve `FindTool`, `FindGuide`, `ReadGuide` and `UseProfile` as actions of one tool,
`HandlerHelp`. `FindScript` stays a tool of its own. Core is unchanged.

| Old call | `HandlerHelp` with | Access entry |
| --- | --- | --- |
| `FindTool` with `action`, `object`, `query` | `action: "find_tool"`, `task` (the old `action`), `object`, `query` | `HandlerHelp.find_tool` |
| `FindGuide` with `query` | `action: "find_guide"`, `query` | `HandlerHelp.find_guide` |
| `ReadGuide` with `uri` | `action: "read_guide"`, `uri` | `HandlerHelp.read_guide` |
| `UseProfile` with `name` | `action: "use_profile"`, `name` | `HandlerHelp.use_profile` |

`use_profile` is served beside every profile but `full`, as `UseProfile` was: no allow list takes it, and a deny or
script-only entry `HandlerHelp.use_profile` (or `HandlerHelp` whole) takes it away. Where it is served `HandlerHelp`
is not tagged `[read-only]`, since it changes the tool list. On a compact start, an entry naming `FindTool`,
`FindGuide`, `ReadGuide` or `UseProfile` in `--deny-actions`, `--allow-actions` or `--script-only-actions` (any form)
stops the start: it names nothing among the core or the compact tools there, although core still serves them; in a
profile it names nothing among the compact tools. `UseProfile` is not read as `HandlerHelp.use_profile`: write the new
entry from the table. A core start takes the old names as before. A prompt that asks for a switch
on compact says `First call HandlerHelp use_profile with the profile in <profile>`.

## Compact searches and repository reads under one name

`HandlerSystem` and `HandlerRepository` are one tool, `HandlerSearch`, by `action`, and HandlerGet's part
`virtual_folders` is its `browse`. A model reads the tool list on every connection, so it needs nothing; an old name
matters where a person wrote it down: in an access list or a tool profile, and in a script of your own that calls the
tool. The ATC actions and the transaction read are not in `HandlerSearch`: they move to the test and the read groups of
the compact regroup.

| Old call | `HandlerSearch` with | Access entry |
| --- | --- | --- |
| `HandlerSystem` `search_source`, `where_used`, `package_tree`, `transports`, `keyword_documentation` | the same `action` | `HandlerSearch.<action>` |
| `HandlerSystem` `search_object` with `object_name`, `maxResults`, `object_types` | `query`, `max_results`, `search_object_types` | `HandlerSearch.search_object` |
| `HandlerSystem` `search_source` `source_objects[]` `{object_type, object_name}` | `source_objects[]` `{object_adt_type, object_name}` (the ADT code under its own name) | `HandlerSearch.search_source` |
| `HandlerSystem` `where_used` `object_name: "<group>\|<module>"`, `container: "program"` / `"function_group"` | `parent_name: "<group>"`, `object_name: "<module>"`; `parent_type: "PROG"` / `"FUGR"` (also in `objects[]`) | `HandlerSearch.where_used` |
| `HandlerRepository` `inactive_objects`, `adt_types`, `structures`, `type_info` | the same `action` and arguments | `HandlerSearch.<action>` |
| `HandlerRepository` `describe` with `objects[]` `{name, type}` | `objects[]` `{object_name, object_type}` | `HandlerSearch.describe` |
| `HandlerRepository` `object_list` with `parent_type`, `parent_name`, `parent_tech_name`, `objects[]` `{parent_type, parent_name}` | `object_type`, `object_name`, `objects[]` `{object_type, object_name}` | `HandlerSearch.object_list` |
| `HandlerGet` part `virtual_folders` | `action: "browse"`, the same arguments | `HandlerSearch.browse` |
| `HandlerGet` `PACKAGE` part `contents` | `action: "package_tree"`, `flat: true` (the same list) | `HandlerSearch.package_tree` |

A field one action needs is refused as `<field> is required for <action>`, a field the action does not take as
`<field> is not an argument of action <action>`, and an old name (`maxResults`, `container`) as
`<field> is not an argument of HandlerSearch`. `inactive_objects`, `adt_types` and `type_info` send one request and
take no `background`. An access entry naming `HandlerSystem` or `HandlerRepository` stops the start: it names nothing
among the compact tools; write the new entry from the table.

## Compact reads under HandlerRead

`HandlerGet`, `HandlerGetPartial` and `HandlerVersionHistory` are one compact tool, `HandlerRead`: `object_type`
names the type, `object_name` the object, `part` what is read of it. A model reads the tool list on every connection,
so it needs nothing; an old name matters where a person wrote it down: in an access list or a tool profile, and in a
script of your own that calls the tool.

| Old call | `HandlerRead` with | Access entry |
| --- | --- | --- |
| `HandlerGet` with `object_type` and the type's own name (`class_name`, `program_name`, `package_name`, `function_module_name` and `function_group_name`, `message_class_name` and `msgno`, `variant_name` and `program_name`, `transport_number`, `log_number`, `text_name`, `enhancement_name`, …) | the same `object_type` and `part`; the name in `object_name`, the holder (a function module's group, a message's class, a variant's program, with part `enhancements` an include's main program) in `parent_name` | `HandlerRead.<TYPE>` or `HandlerRead.<TYPE>.<part>` |
| `HandlerGet` `LOCAL_DEFINITIONS`, `LOCAL_TYPES`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS` | `object_type: "CLASS"`, `include: "definitions"` / `"implementations"` / `"macros"` / `"testclasses"` (part `source`) | `HandlerRead.CLASS` |
| `HandlerGet` `UNIT_TEST`, `CDS_UNIT_TEST` (a run's result) | `HandlerTest` `action: "unit_result"` / `"cds_result"` with `run_id` | `HandlerTest.unit_result` / `HandlerTest.cds_result` |
| `HandlerGet` part `activation_status` / `activation_results` | not served by `HandlerRead` (the activation tool reads a run) | — |
| `HandlerGet` part `virtual_folders` | `HandlerSearch` `action: "browse"` | `HandlerSearch.browse` |
| `HandlerGet` part `node_structure` | not served | — |
| `HandlerGet` `PACKAGE` part `contents` (`package_names`, `include_descriptions`) | `HandlerSearch` `action: "package_tree"`, `flat: true` | `HandlerSearch.package_tree` |
| `HandlerGetPartial` (outline, granular reads) | `part: "outline"` (`outline_view`, `element_types`, …) or `part: "elements"` (`targets`, `read`, `list`; `name` is `unit_name`, `include` is `program_include`, `view` is `outline_view`, `parent` is `element_parent`) | `HandlerRead.<TYPE>.outline`, `HandlerRead.<TYPE>.elements` |
| `HandlerVersionHistory` with `action: "list"` / `"source"` / `"diff"` and a kind (`class`, `enhancement`, …) | `part: "versions"` / `"version_source"` / `"version_diff"`, `object_type` the type (`CLASS`, `ENHANCEMENT_IMPLEMENTATION`, …), a version named by `object_name` and `version_id` (`version_id_from`, `version_id_to`) in place of `content_uri` | `HandlerRead.<TYPE>.versions` (and the two others) |
| `HandlerRepository` with `action: "transaction"` and `transaction_name` | `object_type: "TRANSACTION"`, `object_name` | `HandlerRead.TRANSACTION` |

`TRANSFORMATION` and `ACCESS_CONTROL` are read through their versions alone; with no part named they list them. An
argument `HandlerRead` does not declare (an old per-type name) is refused by name, and nothing is sent; a field a part
does not take is refused as `<field> is not an argument of part <part> of a <TYPE>`. A function module's `object_name`
names the module alone: `GROUP|MODULE` is refused, the group goes in `parent_name`. `HandlerRead.<TYPE>.<part>` grants
one part of a type, `HandlerRead.<TYPE>` every part of it; a narrowed `HandlerRead` lists only the fields of the parts
left. The library header names a part with the tool: `@calls HandlerRead outline CLASS`.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools; write the new entry from the table. Core
is unchanged.
## Compact object writes under HandlerWrite

Ten compact tools are one, `HandlerWrite`, by `action`. A model reads the tool list on every connection, so it needs
nothing; an old name matters where a person wrote it down: in an access list or a tool profile, and in a script of your
own that calls the tool.

| Old call | `HandlerWrite` with | Access entry |
| --- | --- | --- |
| `HandlerCreate` | `action: "create"` | `HandlerWrite.create.<TYPE>` |
| `HandlerUpdate` | `action: "update"` | `HandlerWrite.update.<TYPE>` |
| `HandlerUpdatePartial` | `action: "update"`, `part: "edits"`, a class's `include` or a program's `program_include` | `HandlerWrite.update.<TYPE>` |
| `HandlerDelete` | `action: "delete"` | `HandlerWrite.delete.<TYPE>` |
| `HandlerDeletionCheck` | `action: "delete_check"` | `HandlerWrite.delete_check.<TYPE>` |
| `HandlerLock` | `action: "lock"`; with `action: "unlock"` and `lock_handle`, `action: "unlock"` | `HandlerWrite.lock.<TYPE>`, `HandlerWrite.unlock.<TYPE>` |
| `HandlerActivate` | `action: "activate"`; a list as `objects` items `{ object_name, object_adt_type }` | `HandlerWrite.activate.<TYPE>` |
| `HandlerValidate`, `HandlerServiceBindingValidate` | `action: "validate"` (a binding as `object_type: "SERVICE_BINDING"`) | `HandlerWrite.validate.<TYPE>` |
| `HandlerServiceBindingListTypes` | `action: "binding_types"` | `HandlerWrite.binding_types` |
| an activation run's status or results | `action: "activation_status"` / `"activation_results"`, `run_id` | `HandlerWrite.activation_status` / `.activation_results` |

`HandlerWrite` `create` also creates a `CDS_UNIT_TEST`, which `HandlerCreate` refused: the create request of its
class alone, a final class, as every create is one request (batch mode records it). Its tests go in as every type's
content does: `HandlerWrite` `lock` of the class, `update` of the `CDS_UNIT_TEST` with `test_class_source` and the
`lock_handle`, `unlock`, `activate`. The development profile grants it (`HandlerWrite.create.CDS_UNIT_TEST`) beside
the update.

The object is `object_type` + `object_name`; its holder is `parent_name` (a function module's or include's group, a
behaviour implementation's definition), in place of the per-type name fields (`class_name`, `function_group_name`,
…). The local parts of a class (`LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS`) and
`UNIT_TEST` are no `object_type` any more: write them as the class's `update` (or `delete`) with its `include`
(`definitions`, `implementations`, `macros`, `testclasses`). A function module's `object_name` names the module alone
in every action, `activate` (and each item of `objects`) and `update` with `part: "edits"` included: `GROUP|MODULE` is
refused before anything is sent, the group goes in `parent_name`. Under `--set ro` the reads stay served and the writes
are closed.

An access entry with an old name (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the compact tools; write the new entry from the table. `HandlerWrite`
alone covers every action; `HandlerWrite.<action>` every type of it. A behaviour pool's implementations and a CDS
view's test classes are written as a class's include: a deny of their update (`HandlerWrite.update.CDS_UNIT_TEST`)
closes the include updates and deletes of every class, a deny of their delete the include deletes.

## The includes of a program (removed tools)

`GetIncludesList` and the `include_tree` action of compact `HandlerRepository` are gone. A program's includes are the
elements of type `PROG/I` in its outline; read each one on its own.

| Old call | Now | Access entry |
| --- | --- | --- |
| `GetIncludesList` | `GetObjectOutline` with `element_types: ["PROG/I"]`, then `GetInclude` or `GetSourcePart` per include | `GetObjectOutline`, `GetInclude`, `GetSourcePart` |
| `HandlerRepository` with `action: "include_tree"` | `HandlerRead` `PROGRAM` with `part: "outline"` and `element_types: ["PROG/I"]`, then `HandlerRead` `INCLUDE` per include | `HandlerRead.PROGRAM.outline`, `HandlerRead.INCLUDE` |

An access entry naming either (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so.

## The branch info of a remote repository (removed tools)

`GetAbapGitBranchInfo` and the `branch_info` action of compact `HandlerAbapGit` are gone, from every set and profile.
SAP answers a branch's settings for a package only by linking the repository to the package, reading its settings,
removing the link and committing: a write to read, which a tool does not do on its own.

| Old call | Now | Access entry |
| --- | --- | --- |
| `GetAbapGitBranchInfo`, `HandlerAbapGit` with `action: "branch_info"` (ABAP Cloud) | the library's workaround script `abapgit-branch-info` (`RunScripts` / compact `HandlerScript`), served under `--allow-workaround`: it links the repository, reads the branch's settings and removes only the link it made; the branches of a remote without a link: `CheckAbapGitExternalRepo` / `HandlerAbapGit` `external_repo` | the script's run tool; `LinkAbapGitRepo`, `UnlinkAbapGitRepo` (`HandlerAbapGit.link`, `.unlink`) for its calls |

An access entry naming either (`--deny-actions`, `--allow-actions`, `--script-only-actions`, a profile of the YAML
file) stops the start: it names nothing among the core or the compact tools, and the message says so.

## Where-used of a message (changed)

`GetWhereUsed` (compact `HandlerSearch` `where_used`, the class in `parent_name`) reads where one message is used: `object_type` `MSAG/NN`,
`object_name` `<class>|<number>` — the message class, a pipe, its number of one to three digits — the way a function
module is named `GROUP|FM_NAME`. The answer is SAP's where-used list of that message, like any other.

With it, the main type `MSAG` stands for two where-used codes, and is refused naming both, nothing sent, as `TABL` is.

| Until 26.5 | From 26.6 |
| --- | --- |
| `object_type: "MSAG"`, a message class | `object_type: "MSAG/N"` |
| one message: no where-used list; a class's list answers for all its messages | `object_type: "MSAG/NN"`, `object_name: "<class>|<number>"` |

A class named with a number after a slash (`<class>/<number>`, `MSAG/N`) is a class's name to SAP, which answers an
empty list: name the message as `MSAG/NN`.

## The syntax check of a program or a function group (changed)

`CheckProgram`, `CheckFunctionGroup`, `CheckObjectLow` and compact `HandlerTest` `syntax` check each
part inactive where you have it so and active otherwise, both without `version` and with
`version: "inactive"`.

| Call | Before | Now |
|---|---|---|
| without `version` | the active main program | each part as you have it: an error in the main program's inactive source is reported |
| `version: "inactive"` | a sound object with nothing inactive answered "The REPORT/PROGRAM statement is missing, or the program type is INCLUDE." | each part as you have it: no error |
| `version: "active"` | the active main program | the same |

Pass `version: "active"` where you relied on the default to check the active main program. Remove any
code that ignored the error above or repeated the check with `active`. An answer of a check that named
no version carries `version_chosen_by: "SAP"`. Every other object type keeps `active` as its default.

## Activation and what stays inactive (changed)

**Input.** `ActivateObjectLow` `objects[]` and compact `HandlerWrite` `activate` (`uri`, `objects[].uri`) no longer
take a `uri`. Name the object by its type, its name and, for a part, its parent (`parentName`; compact `parent_name`).
The types SAP lists for a class's parts are accepted too, with the class as parent:

| Part | `type` |
|---|---|
| local definitions, implementations, macros, test classes | `CLAS/OCN/definitions`, `CLAS/OCN/implementations`, `CLAS/OCN/macros`, `CLAS/OCN/testclasses` |
| public, protected, private section | `CLAS/OSU`, `CLAS/OSO`, `CLAS/OSI` |
| a method, by its own name | `CLAS/OM/public`, `CLAS/OM/protected`, `CLAS/OM/private` |

A part must be in SAP's list of inactive objects. One that is not is refused with `error: "not_in_worklist"`, and
`listed` holds what SAP lists for that class; no activation is sent, for the other objects of the call either.
SAP activates what is named, with one exception (measured on premise): when nothing but methods of the class would stay
inactive, it activates the whole class, all its inactive methods with it.

**Answer.** Every call that activates reads the list once after its last activation (one more
`GET /sap/bc/adt/activation/inactiveobjects`), refused or not, and answers:

| Field | When | What |
|---|---|---|
| `still_inactive` | something of the call's objects, or of a class whose parts it named, is still inactive | rows `{ type, name, parent }`; before `{ name, type, uri, parent_uri }`, and only on some refusals |
| `note` | a row is an object with parts of its own (a class, a group, a program) | SAP keeps that row while any of its parts is inactive: it does not say the object's own source is |
| `note` | a row is a part of the class the call did not name | it is named for information, no failure of the activation: `activated` and `isError` speak of what was named |
| `worklist_unread` | the list was not read | SAP's answer to the read; what is still inactive is not known |

A successful activation can carry `still_inactive`: a program activated alone leaves its changed text elements
inactive. Nothing more is activated by itself; send the rows as `objects` of the next activation (`parent` as
`parentName`, compact `parent_name`). A terse answer that was a bare text is `{ result, still_inactive }` when there is
something to say, and the text as before when there is not.

A call that starts a run and does not wait for it answers `{ run_id, note }`, was `{ run_id }`: the list was not read.

Parts of one class alone, its text elements among them, are activated by the synchronous `POST /sap/bc/adt/activation`,
no run started. Compact `HandlerWrite` `activate` of a class's text elements (`CLASS_TEXT_ELEMENTS`, `CLAS/OCX`)
therefore answers the verdict (`activated`, and `still_inactive` or `messages` when there is something to say), was
`{ run_id }`: read the answer, and no `activation_status` or `activation_results` after it. `ActivateObjects` of them
answers at `detail: medium` and `full` what one object's activation answers, without `run_id` and `run_status`.

In batch mode an activation of one object is two requests, the list's read in a later envelope.

# Architecture Documentation

Technical documentation about the system architecture, design decisions, and internal structure.

## Packages

The repository holds twenty-five npm packages (not npm workspaces; each is built and published by path):

| Directory | Package | Role |
|---|---|---|
| `src/` (root) | `@mcp-abap-adt/lib` | Handlers, handler groups, configuration, auth, connection factory — everything an embedding server needs |
| `server-runtime/` | `@mcp-abap-adt/server-runtime` | The launch code of every server, no command of its own: the stdio launcher, `StdioServer` and the destination layer (`/stdio`, `/stdio/server`, `/auth`), the Streamable HTTP launcher and server (`/http`, `/http/server`), the HTTP+SSE launcher and server (`/sse`, `/sse/server`); installed with every server package |
| `server/` | `@mcp-abap-adt/core` | The `mcp-abap-adt` command: its bin and its version; its exports re-export server-runtime's stdio paths |
| `background-runs-memory/` | `@mcp-abap-adt/background-runs-memory` | The in-memory store of background runs (`IBackgroundRuns` of lib); every server package depends on it, and server-runtime's launchers create it |
| `script-runs/` | `@mcp-abap-adt/script-runs` | Script runs (26.2.0): the runner — a model's JavaScript program over QuickJS in a child process under Node's permission model —, its launch, the in-memory store (`IScriptRuns` of lib) and `scriptRunOwner`; every server package depends on it, and server-runtime's launchers create the owner (Node 22.13 or later) |
| `guides/` | `@mcp-abap-adt/guides` | The guides (`mcp-abap://guide/…`): one `ResourceProvider` of lib serving an index by layer, the script hint, the tool-search index, tool hints by object class, use cases and workaround guides, computed from the server's provider view |
| `script-library/` | `@mcp-abap-adt/script-library` | The script library (`mcp-abap://library/…`): one `ResourceProvider` of lib serving ready scripts (core and compact versions, from `scripts/`, shipped as the generated `src/shipped.ts`) and one catalog per group, filtered by the server's provider view |
| `responsible-rules/` | `@mcp-abap-adt/responsible-rules` | The rules that make a connection's responsible, user and system from its `systeminformation` (`SystemContextRules` of lib), and the system type the binaries require; every server package depends on it, and server-runtime's launchers pass them; lib applies none |
| `compact-readonly-entries/`, `compact-modify/` | `@mcp-abap-adt/compact-readonly-entries`, `@mcp-abap-adt/compact-modify` | The two halves of the compact tool set |
| `http/`, `sse/` | `@mcp-abap-adt/http`, `@mcp-abap-adt/sse` | The `mcp-abap-adt-http` and `mcp-abap-adt-sse` commands: their bins and versions; their exports re-export server-runtime's http and sse paths |
| `compact/`, `compact-http/`, `compact-sse/` | `@mcp-abap-adt/compact`, `compact-http`, `compact-sse` | The compact commands: server-runtime's launcher of each transport with the compact tool list |
| `core-ro/`, `http-ro/`, `sse-ro/` | `@mcp-abap-adt/core-ro`, `http-ro`, `sse-ro` | The read-only commands (`mcp-abap-adt-ro`, `-http-ro`, `-sse-ro`): server-runtime's launcher of each transport with the read-only tool set |
| `tiny/`, `tiny-ro/`, `tiny-http/`, `tiny-http-ro/` | `@mcp-abap-adt/tiny`, `tiny-ro`, `tiny-http`, `tiny-http-ro` | The tiny commands (`mcp-abap-adt-tiny`, `-tiny-ro` on stdio; `-tiny-http`, `-tiny-http-ro` on Streamable HTTP; no SSE): server-runtime's launcher with the core or core-ro tools under a fixed model ceiling (`tinyToolSet` and its siblings of lib), so the model sees the script runs and resources only |
| `compact-ro/`, `compact-http-ro/`, `compact-sse-ro/` | `@mcp-abap-adt/compact-ro`, `compact-http-ro`, `compact-sse-ro` | The read-only compact commands: server-runtime's launcher of each transport with the compact half that changes nothing |

The binary fixes the tool set (19.0.0): there is no `--exposition`. See
[Handlers Management](../user-guide/HANDLERS_MANAGEMENT.md).

### One `lib` per server process (19.2.0)

What `lib` keeps at module level — the request context (`AsyncLocalStorage`), the
system-context cache, the connection registry, batch availability — is one per loaded copy.
A process that loads two copies of `lib` splits it: the server enters a request in one copy
and the handlers read the other, so a compact create was refused with
`system_context_missing`. 19.1.0 did that when a wrapper and
its former base were installed globally in one command (`compact` with `core`, `http-ro`
with `http`, `compact-sse-ro` with `sse`, …): each wrapper depended on its base, a binary
package, and npm placed the base at the global root with its own `lib` (measured, #303).

What made the second copy was **a binary package depending on another binary package**.
19.2.0 removes that edge:

- the launch code of all three transports lives in `@mcp-abap-adt/server-runtime`, which
  has no `bin`;
- every one of the sixteen binary packages depends on `server-runtime`, `lib`,
  `background-runs-memory`, `script-runs` (26.2.0), `responsible-rules` and its own tool-set halves — **never on
  another binary package**;
- `lib` is in `dependencies` of the binary packages only; `server-runtime`,
  `compact-readonly-entries`, `compact-modify`, `background-runs-memory`, `script-runs` and
  `responsible-rules` take it as a **peer** (and `server-runtime` takes
  `background-runs-memory`, `script-runs` and `responsible-rules` the same way), so the copy they use is
  the binary's.

Measured with the packed release (the install matrix, `src/__tests__/unit/installMatrix.test.ts`):
every layout loads one copy and shares the request state — global, a wrapper and its former
base in one command or in two (either order); local, hoisted and
`--install-strategy=nested`; a runtime at a later patch than the binary; and an embedder's
`compact-readonly-entries` with `lib`. npm deduplicates `lib` across compatible ranges even
under `--install-strategy=nested`, so the peer rule is a safeguard, not the cause of the fix:
it keeps a future range mismatch from giving a dependent its own copy.
`packageSet.test.ts` and `dependencyRule.test.ts` hold the rule.

**The guard.** Each loaded copy of `lib` registers itself once, when its
`src/lib/instance.ts` loads, on a process-wide array
(`globalThis[Symbol.for('@mcp-abap-adt/lib/instances')]`, read by `libInstances()`); every
entry of `lib`'s `exports` imports it. From 24.0.0 the entry is `{ version, label }`: the
package version, read from `lib`'s own manifest, and `bundled` inside a Node SEA executable
(`node:sea`'s `isSea()`), `dist` otherwise — no path. An entry of a copy before 24.0.0,
`{ file }`, stays on the array and counts; it is named `a copy before 24.0.0`, its file never
read or shown (such a copy, reading a 24.0.0 entry, prints `undefined` for it). Each transport's `main` in `server-runtime` reads it
first, before any parameter — so before `--version` and `--help` too — and with more than one
copy prints one line on stderr and exits `1`:

```
Two copies of @mcp-abap-adt/lib are loaded in this process (<copy>, <copy>): reinstall <package> (npm install -g <package>).
```

`<package>` is the binary's own package. `lib` itself refuses nothing, so an embedder sees no
change. A supported install never reaches the guard; it names a defect (a hand-made tree, a
broken install) instead of letting it surface as a refused tool call.

### Standalone server

A binary is its transport, each reading its own parameter table:
- **StdioServer** — `mcp-abap-adt` (`server-runtime/src/stdio/launcher.ts`, `@mcp-abap-adt/core`), standard input/output for MCP clients
- **StreamableHttpServer** — `mcp-abap-adt-http` (`server-runtime/src/http/launcher.ts`, `@mcp-abap-adt/http`)
- **SseServer** — `mcp-abap-adt-sse` (`server-runtime/src/sse/launcher.ts`, `@mcp-abap-adt/sse`)

### Embedding the handlers

For embedding into an existing server (e.g. a CAP/CDS application), register the exporter's
tools on your own SDK `McpServer`; each call runs on the connection your provider returns — one
you connected and hold:

```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createConnection } from '@mcp-abap-adt/connection';
import { BasicAuthProvider } from '@mcp-abap-adt/auth-providers';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';

const exporter = new HandlerExporter({
  systemType: 'onprem',
  includeReadOnly: true,
  includeHighLevel: true,
  includeSystem: true,
  includeSearch: true,
});

const connection = createConnection({
  system: 'onprem',
  transport: 'http',
  config: { url: 'https://your-sap-system.com', client: '100', authType: 'basic' },
  credential: new BasicAuthProvider('user', 'pass'),
});
await connection.connect();

const mcpServer = new McpServer({ name: 'my-server', version: '1.0.0' });
exporter.registerOnServer(mcpServer, () => connection);
```

The provider (sync or async) is called for each call and its connection is used as returned: the
server never connects or disconnects it — its lifetime (`connect()`, the logoff) is the
embedder's, who holds one per system and user and picks the request's. A provider that fails is
the call's answer (a failure the server's reader knows — a chain failure of the credential, a
`ServerRefusal`, a `401` — as it came; anything else `connection_provider_failed`), and the
handler does not run. The listing is the plain registration's below. The exporter keeps no
background-run store and no debugger, so it hands out neither (no background-run tool, no
`background` parameter, no debugger tool; its options have no `includeDebug`), and no script-run
tool unless it is given the `scriptRuns` option (26.3.0), which serves them on every path
([Script runs](HANDLER_EXPORTER.md#script-runs)). An `EmbeddableMcpServer` (`@mcp-abap-adt/lib/embeddable`, `connection` and
`handlersRegistry: exporter.createRegistry()`) serves the same registry as a server instance. See
[the Handler Exporter guide](HANDLER_EXPORTER.md).

`getHandlerEntries()` and `getToolNames()` give the same handlers without a server. Each handler
`getHandlerEntries()` hands out runs on the system kind the exporter states (`systemType`), stated on
the call's connection before it runs; a connection recorded or declared for another kind is refused
`system_type_conflict`. With none stated, a tool stated per variant is refused `system_type_required`
before anything is sent, and the others run on the connection's recorded or declared kind.
`SAP_SYSTEM_TYPE` is not read for it.

Registered on a plain SDK `McpServer` (`registerOnServer`, or a registry's
`registerAllTools(mcpServer)`), the tools are listed on the variant the exporter states
(`systemType`), as a server instance lists them: that variant's tool set, descriptions, schemas
and search members, and its calls run on that variant. The exporter's own groups
(`createRegistry()`) carry no connection, so their calls need `registerOnServer` or a server
instance. `SAP_SYSTEM_TYPE` is not read on this path, for the listing or for a call. With no `systemType` stated, every definition is listed as it is; a tool stated per variant is refused
`system_type_required` before anything is sent, and a tool listed alike on every variant runs on the
connection's recorded kind (the factory's record) or declared kind (`declareSystemKind`), whatever
`SAP_SYSTEM_TYPE` says. The kind a registration was listed for is the one kind of its calls: a
provided context (`registerHandlersOnCall`, `registerOnServer`) stating another kind — or any kind,
where the registration was listed for none — is refused `system_type_conflict`, never run on its kind.
A server instance
(`EmbeddableMcpServer`, the binaries) still reads `SAP_SYSTEM_TYPE` when its `systemType` option
states none. Groups that state different
variants — a variant beside none included — are refused when they are registered, before anything
is registered (see
[the handlers README](../../src/lib/handlers/README.md#which-variant-a-plain-registration-lists)).

### Handler groups

- **ReadOnlyHandlersGroup** — read-only operations
- **HighLevelHandlersGroup** — high-level operations (create, update)
- **SystemHandlersGroup** — system operations
- **SearchHandlersGroup** — search operations

## Files

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — server boot flow, transport/auth model, handler sets, runtime diagnostics tools, extension points
- **[STATEFUL_SESSION_GUIDE.md](STATEFUL_SESSION_GUIDE.md)** — stateful ADT request flow for lock/update/unlock
- **[TOOLS_ARCHITECTURE.md](TOOLS_ARCHITECTURE.md)** — how tools are organized and how `TOOL_DEFINITION` works
- **[CONNECTION_ISOLATION.md](CONNECTION_ISOLATION.md)** — per-session connection isolation between clients
- **[HANDLER_EXPORTER.md](HANDLER_EXPORTER.md)** — handler exporter usage
- **[REQUEST_HEADERS.md](REQUEST_HEADERS.md)** — the request header pairs of the adt-clients members: the defaults, the 406/415 correction, embedders and direct consumers
- **[SOURCE_PARTS.md](SOURCE_PARTS.md)** — source code read whole or in parts: size, the outline, parts, partial update, and where each piece sits (`AdtCodeAnalyzer`)
- **[SYSTEM_DESCRIPTION.md](SYSTEM_DESCRIPTION.md)** — what three releases say about themselves at logon: discovery, compatibility graph, components, object types, release states, typestructure

## Related Documentation

Documentation shipped in the dependency packages:

- `@mcp-abap-adt/adt-clients` — builder and lock client perspective
- `@mcp-abap-adt/connection` — connection layer perspective

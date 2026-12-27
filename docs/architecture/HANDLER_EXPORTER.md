# Handler Exporter Guide

This guide explains how to use the `HandlerExporter` class to integrate ABAP ADT handlers into your own MCP server.

## Overview

The `HandlerExporter` class registers the ABAP ADT tools on an `McpServer` of your own, each call on a connection your provider picks for it from the connections you hold. This is useful when you want to:

- Embed ABAP ADT functionality into an existing server (e.g., SAP CAP/CDS application)
- Use your own connection management logic
- Customize which handlers are available

The exporter serves the full tools only. The compact tools are registered from
`CompactReadOnlyHandlersGroup` (`@mcp-abap-adt/compact-readonly-entries`) and
`CompactModifyHandlersGroup` (`@mcp-abap-adt/compact-modify`) on a `BaseMcpServer`
(background runs, given a strategy) or on a plain `McpServer` (answered in the call).

Every example below is compiled against the real API by
`src/__tests__/typecheck/handlerExporterGuide.typecheck.ts` (`npm run test:check`).

## Installation

```bash
npm install @mcp-abap-adt/lib @mcp-abap-adt/connection @mcp-abap-adt/auth-providers
```

## Basic Usage

```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { HandlerExporter } from "@mcp-abap-adt/lib/handlers";
import { createConnection } from "@mcp-abap-adt/connection";
import { BasicAuthProvider } from "@mcp-abap-adt/auth-providers";

// Create your MCP server
const mcpServer = new McpServer({ name: "my-server", version: "1.0.0" });

// Create handler exporter: the system kind its tools are listed and called on
const exporter = new HandlerExporter({ systemType: "onprem" });

// Connect once and hold the connection: its lifetime is yours
const connection = createConnection({
  system: "onprem",
  transport: "http",
  config: { url: "https://your-sap-system.com", client: "100", authType: "basic" },
  credential: new BasicAuthProvider("user", "pass"),
});
await connection.connect();

// Register the tools: every call runs on the connection you hold
exporter.registerOnServer(mcpServer, () => connection);

// When you are done with it (your shutdown): log it off
await connection.disconnect();
```

### What is listed

`registerOnServer` lists exactly what a plain registration of the exporter's groups lists
(`createRegistry().registerAllTools(mcpServer)`, see
[the handlers README](../../src/lib/handlers/README.md#which-variant-a-plain-registration-lists)),
through the same code: the tools, descriptions, schemas and search members of the variant
`systemType` states. With no `systemType` stated, every definition is listed as it is; a tool stated per variant is refused
`system_type_required` before anything is sent, and a tool listed alike on every variant runs on the
connection's recorded kind (the factory's record) or declared kind (`declareSystemKind`), whatever
`SAP_SYSTEM_TYPE` says. The kind a registration was listed for is the one kind of its calls: a
provided context (`registerHandlersOnCall`, `registerOnServer`) stating another kind — or any kind,
where the registration was listed for none — is refused `system_type_conflict`, never run on its kind.
`SAP_SYSTEM_TYPE` is not read on this path, for the listing or for a call.

The exporter keeps no background-run store and no debugger, so on its own paths
(`getHandlerEntries()`, `registerOnServer`, `createRegistry()` registered on a plain `McpServer`)
it hands out neither: no background-run tool (`GetBackgroundRun`, `ListBackgroundRuns`,
`DiscardBackgroundRun`), no `background` parameter on `RuntimeRunClass` / `RuntimeRunProgram` or
on a listed long tool (its read runs in the call), and no debugger tool. A `createRegistry()`
registry handed to a server runs its run tools as the server's own: with `background` on a server
given `backgroundRuns` (24.0.0) (its options have no
`includeDebug`). A server instance (`BaseMcpServer`) serves them.

Every call on the exporter's paths — an entry of `getHandlerEntries()`, a tool `registerOnServer`
registered, and a script run's call through either — is checked against the system's capability
map, as the server checks it: the map is the exporter's `adtHeaderPairs` (the host's owner,
adopted from a server's logon read; the exporter reads no discovery). A call whose need the map
reads not served is answered `capability_not_served` after the access checks and before the
handler, and sends nothing; where the map knows nothing (no owner given, or no logon to that
system) the call goes on. The handler gets the map as `HandlerContext.capabilities`.

The abapGit tools are an opt-in, like the data tools: `includeAbapGit: true` hands out every
full abapGit tool (`ListAbapGitRepos` … `GetAbapGitErrorLog`, as `fullToolSet` carries them),
`includeAbapGit: 'reads'` the reads alone (as `fullReadOnlyToolSet`), on every path —
`getHandlerEntries()`, `getToolNames()`, `registerOnServer` and `createRegistry()`; absent or
`false`, none (since 26.5.4; before it the exporter handed out no abapGit tool). Denied actions
remove them as any tool. The compact `HandlerAbapGit` is not the exporter's.

Every abapGit call on the exporter's own paths — an entry of `getHandlerEntries()`, a tool
`registerOnServer` registered, and a script run's call through either — is admitted as the server
admits it, by the same function (`admitAbapGitCall`) and in the same order, on the call's
connection, before the handler runs: the raw refusals (an undeclared `background` or `overwrite`,
the import refusal, a blank package), availability by the system's capability map — the
exporter's `adtHeaderPairs` (the host's owner, adopted from a server's logon read): refused
`abapgit_not_served` only where it reads `abapgit/repos` not served; the exporter reads no
discovery, and where the map knows nothing (no owner given, or no logon to that system) the call
goes on —, the repository-list pre-read for a key-addressed call, the package
check through the exporter's `accessChecks`, the run-log pairing, and the endpoint binding. The
admission is handed to the handler as `abapGitAdmission`; one a caller's context carries is never
taken. A refused call is answered with the server's refusal and sends nothing but what its
admission read. A script run's strategy (`IScriptTools.admit`) still decides each call first.
On `getHandlerEntries()` the raw refusals come before the schema, as at the server's seam; a tool
`registerOnServer` registered gets the SDK's validation first (an undeclared argument is stripped
there, as on any plain `McpServer`).

The exporter's own paths take the host's git credentials and restrictions as options:

- `abapGitEndpoints` — the approved git endpoints, as `BaseMcpServer`'s: a call whose remote
  is one of them, or one of its trusted aliases, goes to SAP with that endpoint's credential; any
  other goes without one. As at `BaseMcpServer`, a remote the request context carries comes
  first (`x-abapgit-*` on a request of the server's own HTTP transport, when the exporter
  is called inside one); without one, this list. Checked once, at construction: an
  entry that cannot be an endpoint throws `ApprovedEndpointError` naming its place
  (`abapGitEndpoints: endpoint <n>`), never a value.
- `abapGitRestrictions` — whether the host configured allowed packages or requests: with either,
  link and pull are refused `abapgit_import_not_allowed`. Absent: none.

Link, pull and push are handed out without `background` (the exporter keeps no background runs).
A `createRegistry()` registry handed to a server (`BaseMcpServer`) carries
the plain `AbapGitHandlersGroup`: that server admits every call itself, once, with its own
`abapGitEndpoints` and `abapGitRestrictions`, and lists `background` as it lists its own; the
exporter's options do not apply there
([AUTHENTICATION](../user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints)).

```typescript
const exporter = new HandlerExporter({
  systemType: "onprem",
  includeAbapGit: true,
  abapGitEndpoints: [
    { url: "https://git.example/org/repo", user: "git-user", token: process.env.GIT_TOKEN ?? "" },
  ],
});
exporter.registerOnServer(mcpServer, () => connection);
```

### Prompts

The prompt module is `@mcp-abap-adt/lib/prompts` (`src/lib/prompts/`): the nine MCP prompts
(`create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`,
`transport`), built from the entries the registry lists on its kind, after applying the tool policy.

- **A server instance** (`BaseMcpServer`, and so every binary) registers
  the prompts after its tools, from the same listing, when its option `toolPrompts: true` is given
  (default `false` since 26.6.0: only its providers' prompts, the guides' catalog, are listed; our
  binaries' `--tool-prompts`); a `createRegistry()` registry handed to either gets them. The option
  `prompts: false` registers none, the providers' included.
- **A plain registration** (`registerOnServer`, `createRegistry().registerAllTools(mcpServer)`)
  registers no prompt, so the embedder's own prompt names stay its own. `registerAbapPrompts(mcpServer, registry)`
  (`@mcp-abap-adt/lib/prompts`) registers them, from the registry's groups and the kind they
  state, with no background-run strategy and no `state_handle`:

  ```typescript
  import { registerAbapPrompts } from "@mcp-abap-adt/lib/prompts";

  const registry = exporter.createRegistry();
  registry.registerAllTools(mcpServer);
  registerAbapPrompts(mcpServer, registry);
  ```

  `registerAbapPrompts` is the module's one export. `createRegistry()` returns a
  `CompositeHandlersRegistry` (`@mcp-abap-adt/lib/handlers`), the type the function takes. On a
  legacy kind none is registered; a second call on the same server throws the SDK's
  `Prompt <name> is already registered`. It registers the nine operation prompts only: the
  prompt catalog comes from the guides provider (`ResourceProvider.prompts`), which a server
  instance (`BaseMcpServer`) hands the kit of its view (`promptKitOf`) and registers after them.

See [PROMPTS.md](../user-guide/PROMPTS.md) for what each binary lists.

## Connection Provider

The `connectionProvider` (`ConnectionProvider`: `() => IAbapConnection | Promise<IAbapConnection>`,
exported from `@mcp-abap-adt/lib/handlers`) is called for **each tool call** — except a call of a
resource tool (`ReadResource`, `WriteResource`, `WriteScript`, `ListResources`, `DiscardResource`, registered with
a resource store: [Script runs](#script-runs)), which works on no connection and asks the provider
nothing; the steps below do not apply to it. It returns a
connection you already connected and hold — one per system and user, say — chosen for the
request from what you hold; the call runs on it.

The connection is used as the provider returns it. The server never connects it, logs it off or
disconnects it: its lifetime — `connect()`, `disconnect()` (the logoff) — is yours. A call that
relies on what an earlier call left in the SAP session (a lock above all) needs the provider to
return the same connection for both. Nothing waits on a clock and nothing is retried.

Each call:

1. awaits the provider. A provider that throws or rejects is the call's answer, and the handler
   does not run. A failure the server's failure reader knows passes through as it came: a chain
   failure of the credential (`@mcp-abap-adt/auth-errors`, or the connection's own auth
   refusal), a `ServerRefusal`, a `401`. Anything else is `connection_provider_failed` — "the
   embedder's connection provider failed, so this call has no connection; the tool did not run"
   — with nothing of what it threw;
2. states the exporter's `systemType` on that connection (none stated: none, and
   `SAP_SYSTEM_TYPE` is not read for it);
3. with a `systemContextResolver` (and `systemContextRules`), fills the connection's parameters
   before the handler runs, as `getHandlerEntries()` does;
4. calls the entry with the call's context — `entry.call(context, args)` — so calls at once
   each run on their own connection. The entry parses the arguments with the tool's schema
   before its handler runs.

A listed long tool's read runs in the call on a connection of its own, opened from the call's, as
on a plain registration. For long reads in the background, an embedder serves its groups from a
server instance with a strategy: a `BaseMcpServer` given `backgroundRuns` serves the
background-run tools beside every long tool its registry carries (`createRegistry()` included),
whatever the exposition. Without a strategy, or on a plain registration, no background-run tool is
listed.

### Async Connection Provider

The provider may answer asynchronously — for instance from a pool of your own, which connects a
connection once per user and holds it:

```typescript
import type { IAbapConnection } from "@mcp-abap-adt/interfaces-adt-connection";

// Your pool: hands out the connected connection it holds for a user
interface ConnectionPool {
  connectionFor(user: string): Promise<IAbapConnection>;
}

exporter.registerOnServer(mcpServer, async () => {
  const user = currentUser();
  return pool.connectionFor(user);
});
```

### Per-Request Context (AsyncLocalStorage)

For web servers (a SAP CAP/CDS application among them), hold one connected connection per user
and let each request say whose it is:

```typescript
import { AsyncLocalStorage } from "node:async_hooks";

const requestContext = new AsyncLocalStorage<{ user: string }>();

// The connections you hold, connected when you open them; you log them off
const held = new Map<string, IAbapConnection>();

exporter.registerOnServer(mcpServer, () => {
  const ctx = requestContext.getStore();
  if (!ctx) throw new Error("No request context");
  const connection = held.get(ctx.user);
  if (!connection) throw new Error("No connection held for this user");
  return connection;
});

// In your request handler:
app.post("/mcp", (req, res) => {
  requestContext.run({ user: userOf(req) }, async () => {
    await handleMcpRequest(req, res);
  });
});
```

A call without a request context, or for a user you hold no connection for, is answered
`connection_provider_failed`; the words you threw stay with you.

## Handler Groups

By default, every handler group the exporter serves is included. You can customize this:

```typescript
const exporter = new HandlerExporter({
  systemType: "cloud",
  includeReadOnly: true,   // getProgram, getClass, getTable, etc.
  includeHighLevel: true,  // createProgram, updateClass, etc.
  includeSystem: true,     // system and runtime-run tools
  includeSearch: true,     // search and where-used tools
});
```

### Read-Only Mode

For a read-only server:

```typescript
const exporter = new HandlerExporter({
  systemType: "cloud",
  includeReadOnly: true,
  includeHighLevel: false,
  includeSystem: false, // the system group carries the class and program runs, which run code
  includeSearch: true,
});
```

`includeSystem` brings the system reads together with the runs (`RuntimeRunClass`,
`RuntimeRunProgram` and the profiler's), which run code in the system, so a server that must
run no code leaves it off. The binaries' `--set ro` (`fullReadOnlyToolSet` of
`@mcp-abap-adt/lib/tool-set`) is wider: it serves the runs and the debugger, and no tool that changes a development
object.

## Inspecting Handlers

```typescript
// Get all tool names
const toolNames = exporter.getToolNames();

// Get handler entries for custom registration
const entries = exporter.getHandlerEntries();
for (const entry of entries) {
  console.error(`Tool: ${entry.toolDefinition.name}`);
  await entry.call(context, {}); // the call's HandlerContext and its arguments
}
```

### What `getHandlerEntries()` hands back

Each entry is `{ toolDefinition, call(context, args), connectionless? }`
(`HandlerEntry`); its `toolDefinition.inputSchema` is the tool's zod schema.
Its `call` is wrapped. The wrapper, before the handler runs:

- parses `args` with the tool's schema first — on the kind the exporter states, whose schema
  holds that variant's type lists (24.0.0): a refused call is rejected with the schema's words
  before any scope, resolver, access check or request;
- states the exporter's `systemType` on the call's connection — the
  connection of the `context` it is called with — and the handler runs on that kind. A
  connection `createAbapConnection` built for the other kind, or declared for it
  (`declareSystemKind`), is refused `system_type_conflict` (24.0.0), naming both kinds. With
  no `systemType` stated, a tool stated per variant is refused `system_type_required` before
  anything is sent, and the others run on the connection's recorded or declared kind.
  `SAP_SYSTEM_TYPE` is not read for it;
- runs it in the call-transport scope with its call's own
  `transport_request` (the failure renderer's transport hint);
- with a `systemContextResolver` (none by default since 19.0.0), fills the
  connection's parameters — the responsible and master system, made once by
  the `systemContextRules` you pass (`@mcp-abap-adt/responsible-rules`), else
  the system's information.

`registerOnServer` gives each of its calls the same scope.

Two things follow for an embedder that calls the handlers itself:

- `entry.call(context, args)` parses `args` with the tool's schema, as the SDK does
  over MCP: arguments that do not parse are refused — an `Error` whose message starts
  `Input validation error: Invalid arguments for tool <Tool>:` and names each
  issue — and the handler does not run. A schema default reaches the handler as if given.
- The wrapper is built per call, so two calls to `getHandlerEntries()` return
  functions that are not identity-equal. Compare tool names, not functions.

The options reach `getHandlerEntries()` and `registerOnServer`. `createRegistry()` returns the
groups themselves, built on a context with no connection: registered on a plain `McpServer` with
`registerAllTools`, they list the tools, but a call has no connection to run on. On a server of
your own use `registerOnServer`; hand the registry to a server instance otherwise.

## A Server Instance Instead

The library ships no concrete server class for an embedder: `BaseMcpServer`
(`@mcp-abap-adt/lib/embeddable`) is the base of its own binaries' servers, and a registry from
`createRegistry()` is what a subclass of it is handed. An embedder that wants the tools on its own
server uses `registerOnServer`, as above.

## Script runs

New in 26.3.0. `scriptRuns` (`{ owner, tools, freshConnection?, keys? }`) makes `getHandlerEntries()` hand
out `RunScript`, `StopScript` and `GetScriptRun`, `registerOnServer()` register them, and a server
instance given `createRegistry()` serve them; absent, none of these carries a script tool, as before.
A script's calls go through the same wrapped entries a model's call does, behind the library's
exclusions and the strategy (`tools`: `admit`, optionally the embedder's own tools).

**Sessions (26.5.1).** Each `registerOnServer(server)` and each `getHandlerEntries()` call is one
long session, with a session key minted in `keys` (a `LiveSessionKeys` the embedder gives, which
must hold `owner.store` and `owner.resources`; absent, the exporter makes its own over them). The
runs started through that server or entry list are that session's alone: no other server, entry
list or SAP user sees them, and the 16 counts the runs executing in it. The session ends when the
server closes (its protocol's `onclose`, chained after one set before; an `onclose` set later
replaces the hook) or at `exporter.endSession(server | entries)`: its key is retired — every run
call of it is refused `state_unavailable` from then on —, its executing runs stopped
(`stopped_by: 'session_closed'`), then every record of it dropped. `endSession` is idempotent and
never rejects; a second `registerOnServer` on the same server reuses its key. Entries from
`getHandlerEntries()` live until `endSession(entries)`: call it when the consumer's session ends,
or their runs and records stay until `owner.killAll()`. Before 26.5.1 runs were bound to no
session and any channel of the same owner read them.
`createRegistry().registerAllTools()` on a plain `McpServer` registers none. Everything else — the
strategy's contract, the embedder's tools, the owner, the connection factory, the shutdown, the
migration from the 26.2.0 option — is in
[the embedder's architecture guide](../../src/embeddable/docs/ARCHITECTURE.md#script-runs-the-exporters-channels-and-the-strategy-2630).

**`RunScripts` and `toolAnnotations` (26.6.0).** Where an exporter serves `RunScript` it serves `RunScripts` too. `registerOnServer` joins the SDK's signal of the request, on any transport, for the tools it registers with `scriptRuns` — the four script-run tools and, with a resource store, the resource tools; the library tools it registers do not take it. A client's cancellation stops a `RunScripts` call and, over HTTP, so does a disconnect (the embedder owns the transport; `transportCloseEndsSession` is an option of the server classes, not of the exporter). The exporter takes `toolAnnotations: { readOnlyHint?: readonly string[] }`, tool-name patterns, `[]` for none, absent for the tools that only read; see [Script runs](../user-guide/SCRIPT_RUNS.md#runscripts) and [the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md).

**Resource providers (26.6.0).** `resourceProviders` (read-only resources under a URI prefix of their own) are served on `registerOnServer()` and `getHandlerEntries()`: `ListResources` lists them after the store's resources, `ReadResource` reads them, a provider `script` entry runs by its URI as `script_uri`, and none is written or discarded. Each path asks the providers with its own `ProviderView`, built from the tools it registers or hands out. Without a store (and without `scriptRuns`), `ListResources` and `ReadResource` are served for the providers alone. `createRegistry()` carries the access decision's predicate (`accessMay()`) for a server's view. See [the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md).

**Tool profiles (26.6.0).** `profile` (a `ToolProfile`, built with `toolProfileOf(name, { allow }, form)` from `@mcp-abap-adt/lib/handlers`) narrows the model's view to what the profile and access lists allow within `modelCeiling`. Scripts use the exporter's script access rules. The guides' `shippedProfiles(view)` picks the profiles' tools the view serves, from lists made when the guides are built. See [Tool profiles](../user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

**Instructions and native resources (26.6.0).** `instructions()` answers the text to pass as `instructions` to your `McpServer` (`instructionsFor('core', resourceProviders)`). `registerNativeResources(server, transport)`, after `registerOnServer(server, …)` and before the server connects, adds the protocol's `resources/list` and `resources/read`, answered as `ListResources` and `ReadResource` answer on that registration — each only where its tool is registered; on `stdio` inside the server's session, on `http` the providers' entries alone. See [the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md) and [Guides and the script library](../user-guide/GUIDES_AND_LIBRARY.md).

**Resources (26.5.2).** When `scriptRuns.owner` has an `IResourceStore` (`owner.resources`, from
`@mcp-abap-adt/lib/resources`), every path serves `ReadResource`, `WriteResource`, `WriteScript`
(26.5.8), `ListResources` and `DiscardResource`, as a server instance does: `getHandlerEntries()` hands them out and
`registerOnServer()` registers them (their calls ask no connection provider), each call bound to
the long session that entry list or server began; a `BaseMcpServer` given `createRegistry()`
adds them itself. `deniedActions` apply to the five as to any tool, and `scriptOnlyActions` hide them from the model
as from any tool (a script's resource calls go through the script view). Where either view, the model's or a script's, serves `ReadResource`,
`RunScript` takes `script_uri` (a resource of kind `script`; another kind is refused
`resource_kind_mismatch`), and a script's own resource calls reach the store under its run's
session. `WriteResource` lists the store's scopes (`IResourceStore.scopes`) as its optional
`scope` argument on every path, read once when the exporter is built, and a malformed set refuses
the construction. A guide, a profile or a prompt is judged when it is written, by `profileRules`
(`ProfileRules`, built by `profileRulesOf` of `@mcp-abap-adt/lib/tool-set`; not given, the core tools and the names
of the shipped prompts and profiles). The exporter lists no own prompts and serves no `UseProfile`: `BaseMcpServer` does
([the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md#own-guides-tool-profiles-and-prompts-2660)).
Without a store none of this changes. Before 26.5.2 only a server instance served them:
on `getHandlerEntries()` and `registerOnServer()` there were no resource tools, `script_uri` was
refused `resource_not_available` and a script's resource call answered `<tool> is not a tool of
this channel; nothing was sent` (the tools were not in the run's map). See the
[resource contract](../../src/embeddable/docs/ARCHITECTURE.md#script-resources) for how to supply a store.

## SearchSource's strategies

`SearchSource` takes two strategies, both the consumer's, both optional, given
only as options — `HandlerExporter`'s, or the hosting server's:

- **`sapAnswerStrategy`** (`SapAnswerStrategy`): what a SAP answer to a failed
  read leads to — `'skip'`, `'end'` (the call ends with the failure) or
  `'throw'` — asked once per SAP answer with its place (`'mask'`, `'package'`,
  `'level'`, `'structure'`, `'source'`). Only SAP answers reach it: a failure
  carrying a response with an HTTP status, whatever its `origin`, or an ADT
  refusal. A credential refusal always ends the call; a failed batch envelope
  and anything else are always thrown. Absent: `skipSapAnswers`.
- **`lineMatchStrategy`** (`LineMatchStrategy`): which lines of a source are
  hits (`ScanInput` in, `ScanResult` out). Absent: `substringLineMatch`. A
  strategy whose hits are only lines holding `query` may say so
  (`hitsHoldQuery: true`, as the shipped one does): with `max_hits`, a step
  whose sources hold no query is then not scanned again.

Both contracts and both shipped strategies are exported from
`@mcp-abap-adt/lib/embeddable`. On `getHandlerEntries()` and
`registerOnServer` the exporter's options apply, and an embedder's own
context is not a way to pass them (the exporter sets the context's fields
from its options). On `createRegistry()` the tools run in the contexts of the
server the registry is handed to: there the server's own `systemType`, resolver,
rules, logger and `sapAnswerStrategy` / `lineMatchStrategy` options apply, never the
exporter's.

## The source-parts analyzer

`GetSourcePart`, `GetObjectOutline`'s views and Compact `HandlerRead`'s outline,
element and part reads
read an object's source in parts
through an analyzer (`docs/architecture/SOURCE_PARTS.md`). The shipped one is
`@mcp-abap-adt/adt-code-analyzer`'s `AdtCodeAnalyzer` (`shippedCodeAnalyzer`).
An embedder replaces it with the `codeAnalyzer` option of `HandlerExporter` or
of the hosting server: a factory `(client, connection) => CodeAnalyzer`, called
once per call. `client` builds the members the analyzer calls over any
connection it is given (the call's, or an ADT batch envelope over it);
`connection` is the call's. The partial update (`UpdateSourcePart`, Compact
`HandlerWrite` `update` with `part: "edits"`) calls no analyzer, so a replaced one changes nothing
of it.

```ts
import { blockEndScanner, AdtCodeAnalyzer } from "@mcp-abap-adt/adt-code-analyzer";
import { readNavigationTarget, readObjectOutline } from "@mcp-abap-adt/adt-strategies";
import { HandlerExporter } from "@mcp-abap-adt/lib/handlers";
import type { CodeAnalyzerFactory } from "@mcp-abap-adt/lib/embeddable";

// The shipped analyzer with a scanner of the embedder's own.
const codeAnalyzer: CodeAnalyzerFactory = (client, connection) =>
  new AdtCodeAnalyzer({
    client,
    connection,
    variant: "onprem",
    readings: { outline: readObjectOutline, navigation: readNavigationTarget },
    scanner: { ...blockEndScanner /* , locate: … */ },
  });

const exporter = new HandlerExporter({ systemType: "onprem", codeAnalyzer });
```

The `readings` are the embedder's: the lib's own (`src/lib/readings/`) are internal and not
exported. `@mcp-abap-adt/adt-strategies` 0.30, deprecated, still carries the two the example
names.

A scanner written from scratch, not spread from `blockEndScanner`, must also answer
`openings(text)` (adt-code-analyzer 0.3.0): the statements that open a form, a dialog module
or a local interface's definition, by which those elements are located in their include
without a navigation. Answering `[]` keeps 0.2.x's behaviour — every such element navigated.

The contract (`CodeAnalyzer`: `outline`, `resolve`, `part`, `interfaces`, and the optional
`expand`: an analyzer without it keeps today's `crosses_include`, SOURCE_PARTS §4.6) and
the factory type are exported from `@mcp-abap-adt/lib/embeddable`; each
call's requests are design §4.5's. As for `SearchSource`'s strategies, on
`getHandlerEntries()` and `registerOnServer` the exporter's option applies; on
`createRegistry()` the hosting server's. The source hash (`source_hash`) is
lib's, not the analyzer's: a replaced analyzer changes no hash.

## Parts per batch envelope

`partsPerEnvelope` (a positive whole number, else the constructor throws) is
the consumer's bound on the parts (requests) one ADT batch envelope of a call carries,
where a tool reads several objects at once (`GetEnhancements`,
`SearchSource`, the package listings and walks, the function module group
checks): the reads go in consecutive envelopes of balanced size, each
read's requests together; a read needing more parts than the bound is an
error naming both numbers, nothing sent. Absent: no
bound — a phase's independent reads go in one envelope, and SAP's answer to
it is the answer. It is also the number of objects `SearchSource` with
`max_hits` reads per round ([Batch mode](../user-guide/BATCH_MODE.md#reads-of-several-objects-inside-one-call)).
It applies as the strategies above do: the exporter's on
`getHandlerEntries()` and `registerOnServer`, the hosting server's
(`BaseMcpServer`'s `partsPerEnvelope`) on `createRegistry()`.

## Requests in flight

`requestsInFlight` (a positive whole number, else the constructor throws) is
the consumer's bound on the requests a call keeps in flight at once where a
tool reads several objects one request each (`SearchSource` without an ADT
batch, including with `max_hits`, and the package walks with descriptions). Absent: one at a time.
Over RFC it is always one. With an ADT batch and no `partsPerEnvelope` it is
the number of objects in the first round of `SearchSource` with `max_hits`;
each next round reads twice as many. It applies as `partsPerEnvelope` does (`BaseMcpServer`'s
`requestsInFlight` on `createRegistry()`).

## SQL line break

`sqlLineBreak` (`'crlf'` or `'lf'`) is how the data tools send every line
break of an SQL statement — passed to `getSqlQuery` as `lineBreak`. The
consumer's, for the destination: a context's own value is not read. Absent:
nothing is passed, and adt-clients sends CRLF, which every release reads
(SAP_BASIS 751 reads only CRLF). It applies as `partsPerEnvelope` does
(`BaseMcpServer`'s `sqlLineBreak` on `createRegistry()`).

## Read envelopes

An embedder that serves the core sets gives each instance its own owner of
the read envelopes: `BaseMcpServer`'s `envelopes` option, `new
InstanceEnvelopes({ keepRawParts, openEnvelopes })` — never shared between
instances. An envelope belongs to the long session that created it, by its
session key alone (26.5.1; the credential-header digest is gone), and
`CreateReadEnvelope` outside a long session is refused
`long_session_required` — an embedder whose instance has a `LongSession`
opens it (`SessionOpen`) first. `openEnvelopes` is the consumer's bound on the
envelopes one long session holds open (a positive whole number, else the
owner's constructor throws; absent, no bound). Without an owner the envelope tools, and every
read given an `envelope_handle`, answer `envelopes_unavailable`. See
[Envelopes in the core binaries](../user-guide/BATCH_MODE.md#envelopes-in-the-core-binaries).

## The read buffer

The read buffer keeps the sources and class outlines the source-parts reads
(`GetSourcePart`, `GetObjectOutline`, compact `HandlerRead`'s outline, element
and part reads) fetched,
each used only when SAP answers `304 Not Modified` to the conditional read
standing for it on that call. It belongs to a long session, not to an
instance: an embedder builds an instance per request with that request's
connection, so the embedder holds the buffer for the session and hands its
scope to every instance — or every handler call — of that session. Each call
reads through it over its own HTTP connection (RFC and every envelope read
whole), so calls on different connections share what the session kept.

`BaseMcpServer`'s `readBuffer` option takes that scope
(`ReadBufferScope`, `@mcp-abap-adt/lib/embeddable`). Absent: no buffer,
every read is whole. The partial update (`UpdateSourcePart`, Compact
`HandlerWrite` `update` with `part: "edits"`) reads past it: under the lock SAP's text is what its
hash is compared with.

```typescript
import { InstanceReadBuffer } from "@mcp-abap-adt/lib/embeddable";

// Once per long session (one SAP user's); without maxMegabytes it is unbounded:
const sessionBuffer = new InstanceReadBuffer({ maxMegabytes: 64 });
const sessionScope = sessionBuffer.scope(sessionKey);

// Hand `sessionScope` to every server instance of the session (`readBuffer`),
// or put it in the `HandlerContext` of every call (below).
```

A host calling handlers from `HandlerExporter` with its own
`HandlerContext` puts the same scope in the context's `readBuffer`;
without it the calls read whole, and a registry from `createRegistry()`
reads through the buffer of the server it is handed to.

A session belongs to one SAP user: its scope is never handed to another
user's instances or calls (nothing checks it at run time, as `heldLocks` and
`envelopes`). Give each long session its own buffer: the session's end is the
embedder's, and dropping that buffer frees what the session kept. Scopes of
one shared buffer (`buffer.scope(keyA)`, `buffer.scope(keyB)`) keep apart
and share its bound, but an ended session's entries stay in it until the
bound drops them.

## Logging

Pass a logger (`Logger` from `@mcp-abap-adt/logger`):

```typescript
const exporter = new HandlerExporter({ systemType: "onprem", logger });
```

The handlers `getHandlerEntries()` hands out run with it, over the logger of the context you
call them with (24.0.0); without one, your context's logger stays.

## See Also

- [Architecture Overview](README.md)
- [Tools Architecture](TOOLS_ARCHITECTURE.md)
- [Connection Isolation](CONNECTION_ISOLATION.md)

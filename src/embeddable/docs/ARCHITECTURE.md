# MCP Server Architecture

## Overview

Every server is an `McpServer` of `@modelcontextprotocol/sdk`, through lib's `BaseMcpServer`
(`@mcp-abap-adt/lib/embeddable`). Each transport is a package of its own, and each takes its
credentials from one place only:

| Server | Package | Where the credential comes from |
|---|---|---|
| `StdioServer` | `@mcp-abap-adt/core` (bin `mcp-abap-adt`) | the one destination the process serves, through the auth broker |
| `StreamableHttpServer` | `@mcp-abap-adt/http` (bin `mcp-abap-adt-http`) | each request's `x-sap-*` headers |

The handlers, the tool sets and the failure reader are lib's, and every server shares them. An application that embeds the tools uses `HandlerExporter` (`@mcp-abap-adt/lib/handlers`); lib ships no server class for it.

## BaseMcpServer

### The connection context: the instance's one source

```typescript
type ConnectionContext = (
  | { kind: 'built'; source: ConnectionSource }        // core: the destination; http: headers
  | { kind: 'injected'; connection: AbapConnection }   // an embedder's connection, used as given
) & { sessionId: string; metadata?: Record<string, unknown> };

interface ConnectionSource {
  connectionType?: 'http' | 'rfc'; // known before any request: lists `@rfc` scripts (26.6.0)
  resolve(signal: AbortSignal): Promise<{
    settings: SapConfig;          // URL, client, auth type, connection type: no secret
    credential: SourcedCredential; // what the connector presents: its `provider`
    systemContext?: DestinationSystemContext;
  }>;
}
```

**A credential comes from its sources alone.** `createAbapConnection` takes a
`SourcedCredential`, and only the approved producers make one (`src/lib/credentialSources.ts`): a
destination's provider as the broker's `getProvider` answered it (`credentialFromDestination`,
exported from `@mcp-abap-adt/lib/embeddable`), the request headers (`credentialFromHeaders`), a
caller's `SapConfig` (`credentialFromSapConfig`), and a held connection's `CurrentCredential`
(`heldCredential`), which takes only sourced credentials. It is nominal: a provider that went
through none of them does not compile where a connection is built; the provider itself is its
`provider`, the same object. What the type guarantees is the producer, not the provenance:
`credentialFromDestination` takes any `IAuthProvider`, and nothing in the type says which
destination or which request a credential belongs to — keeping that right is the caller's.
Outside the sources and the broker's handlers (`src/lib/auth`, `server-runtime/src/stdio/auth`) no
production code imports `@mcp-abap-adt/auth-providers` (Biome `noRestrictedImports`).

**Migrating (after 26.5.13).** Every public change of this step:

- `ResolvedConnection.credential` (`@mcp-abap-adt/lib/embeddable`) was an `IAuthProvider`; it is a
  `SourcedCredential` now. A `ConnectionSource` of your own (a subclass of `BaseMcpServer` that
  calls `setConnectionContext` with it) answers `credential: credentialFromDestination(provider)`
  with the provider it answered before; code that reads a resolved credential as a provider reads
  `resolved.credential.provider`. The provider is presented as it was, the same object.
- `requireDebugger` and `debugBatchRecorder` (`@mcp-abap-adt/lib/debugger`) take an
  `OutOfFlowContext` instead of a `HandlerContext`: pass `outOfFlowContext(context)`. The other
  debugger helpers of that module (`debugState`, `heldStateHandle`, `startedExtra`,
  `endDebugBatchAnswers`) take a `ContextWithoutConnection`, which a `HandlerContext` still is.
- `defineTool` (`@mcp-abap-adt/lib/handlers`, and the package root) has a third generic, the
  definition's name, defaulted to `string`, and refuses a definition whose literal name is one of
  `DEBUGGER_OWN_CONNECTION_TOOLS`: such a tool is registered with `defineOutOfFlowTool`. A call
  with the two explicit generics of before still compiles. The refusal reads a literal name only —
  a definition typed as a plain `ToolDefinition` (its name a `string`) passes it; the shipped
  definitions are `as const`, and `unit/debugger/outOfFlowRegistrations.test.ts` checks every
  listed name is registered out of the flow.
- New exports: `defineOutOfFlowTool` and `definedOutOfFlow` (`@mcp-abap-adt/lib/handlers`);
  `OutOfFlowContext`, `ContextWithoutConnection`, `outOfFlowContext` and `outOfFlowHandler`
  (`@mcp-abap-adt/lib/debugger`); `SourcedCredential` and `credentialFromDestination`
  (`@mcp-abap-adt/lib/embeddable`).

A server sets its context with `setConnectionContext(context)`:

- `StdioServer.start(destination)` sets it once, with core's `destinationSource(destination,
  destinations)`.
- `StreamableHttpServer` sets it per request, with `headerContext(req.headers)` from
  `@mcp-abap-adt/lib/http-transport`. A pooled instance also gets it on every request it serves.
- A `BaseMcpServer` subclass that holds a connection the host gave sets it at construction, `{ kind: 'injected', connection }`.

Setting it reads nothing and sends nothing.

### `getConnection(signal)`

`getConnection(signal)` gives each tool call its connection, given the request's signal:

- **Injected:** the connection as given. There is no `resolve`, no `connect()` and no wrap.
- **Built:** the source resolves the settings and the credential with the request's `signal`.
  `createAbapConnection(settings, credential)` builds the connection — connection's
  `createConnection({ system, transport, … })`, with the system and the wire stated from the
  settings — and it is connected once and kept; it is replaced only when SAP ended its session
  (`isSpent`). It presents `CurrentCredential`: the credential the source answers is put in force
  on the held connection at each `getConnection` (`take`) — Streamable HTTP: the request's; a
  changed credential is the same user, its sends carry it in the same SAP session, its locks kept,
  and a credential that is not right is SAP's to answer. Each of `CurrentCredential`'s four moments
  runs inside auth-providers' `AuthProviderBase` boundary (a throw becomes a refusal), and a
  credential put in force after the connect is prepared once before its first use. The
  credential renews itself, since a `401` reaches its `rejected()`.
- **A shared connect:** every caller that asks while a connect runs shares it, and awaits it to
  its end whatever its signal says: the connect is a send on the instance's connection, so a call
  whose session ended still waits for it; the instance's close and the shutdown do not — they log
  the connection off under it. A login inside it ends with the session: its party is the call's signal. A connect that
  succeeds is the instance's connection: kept, used by the next call, and closed only by the
  instance's terminal close.
- **Nothing in the chain takes a signal.** connection 16, interfaces-adt-connection 3,
  interfaces-adt 16 and adt-clients 31 have no request signal: the request's signal ends only the
  server's own waits that send nothing on the instance's connection (the provider, the login, the
  queue of the main flow) and keeps a call whose tool has not started from reaching it. A request
  already sent (the connect, the system lookup) is awaited to its end. A started tool runs to its
  end.

### The tool wrapper

`registerHandlers(registry)` registers each tool of a `CompositeHandlersRegistry`'s groups
through one wrapper. A registry that registers its own tools (`registerAllTools`) is tracked the
same way.

1. **A request signal per call.** It aborts when the session ends — the instance's transport
   closed (the protocol's `onclose`) — and when the call ends; nothing else aborts it. **A tool
   call cannot be cancelled:** the MCP request's `extra.signal`, which the SDK also aborts for a
   client's `notifications/cancelled`, is not read, so a cancel aborts nothing (the SDK then sends
   no answer to the cancelled request); a registry's own tool gets the call's signal as
   `extra.signal`. The server hooks
   `server.server.onclose` for the session's end; an embedder that sets it replaces the hook and
   must chain the previous one. The
   call is registered at its entry, before any connection is built, in the one process-wide
   registry of live tools (`src/lib/activeTools.ts`: `activeTools()`, `settled(instance?)`,
   `latch(instance?)`, `interrupt(instance?)`, `pending()`), with its instance and its
   controller. A client's cancel aborts nothing; the instance close and the process shutdown
   interrupt the call (`interrupt`) in the tick they log its connections off. Once the
   process or the instance is latched, the call is refused right there — the shutdown refusal
   (`interactive-login` `aborted`, "The server is shutting down."), no connection, no handler.
   The call runs as its instance's (`runAsOwner`): a connection it opens is that instance's.
2. **The handler's context.** The wrapper builds a `HandlerContext`: `{ connection, logger, state,
   debugger }`, where `connection` comes from `getConnection(signal)`.
   **The call's transport scope.** The wrapper also runs the handler inside the call's own
   `transport_request` (`runWithCallTransport`), which the failure's transport hint reads to tell
   "SAP names the request this call already passed" from "pass this other request". `HandlerExporter`'s
   handlers and a group registered on its own enter it too. An embedder that calls an exported
   write handler directly, outside these, does not: for the two creates that send `corrNr` as query
   parameters (metadata extension, service binding) the hint may then offer back the request it
   was given. Call write handlers through `HandlerExporter` or a handler group to get it.
3. **The request signal scope.** The handler runs inside `runWithRequestSignal(signal, …)`;
   `currentRequestSignal()` reads it — for the server's own waits only: a tool's sends carry no
   request signal, and nothing sent to SAP carries it. A call whose signal aborted
   before its tool starts never reaches the tool. The
   responsible person and master system are resolved first: what the system names
   (`systeminformation`, on ABAP Cloud and on-premise), over anything configured; the destination's
   `.env` and the request's headers only where an on-premise system gives no information.
   **The access checks.** With an `accessChecks` option (`IAccessChecks`), a call that names a
   checked package, request or table — or a free SQL query, whose tables are read while a table list
   is configured — is checked once, after the SDK's parse and before
   `getConnection` — so a refused call takes no connection, sends nothing, starts no background
   run and takes no batch number. A strategy that reads (the package tree) is handed a lazy
   `IPackageReader` whose first read takes the call's connection and its turn in the main flow,
   exactly as the wrapper would next; the call then goes on with what it took. A refusal is the
   server's own (`package_not_allowed`, `package_tree_unreadable`, `request_not_allowed`,
   `table_not_allowed`). `registryOf` and `withoutDenied` apply the tool policy at registration; `toolAccess` applies it per caller (see
   "Two views of the tool policy" below).
4. **The answer.** A failure is read by `readFailure(thrown)`, which is lib's `failureOf`; core
   reads the destination layer's failures first. A failure it knows is answered as JSON `{ error,
   kind?, message, hint?, … }`: `authentication_failed`, `destination_refused`, or one of the
   server's own refusals (`inspection_only`,
   `fresh_connection_unavailable`, `credentials_required`). Anything else goes through
   `return_error`.

### Two views of the tool policy

`toolAccess(denied, policy, options)` (`@mcp-abap-adt/lib`) is the one access decision. It answers
two questions: what the model sees (`forModel(groups)`) and what a script may call
(`forScripts(groups)`); `may('model' | 'script', tool, value?)` answers for one tool. A policy
with `scriptOnlyActions` has two views: a script-only tool is a denial in the model's view and an
allow, beating deny, in the script's. With no script-only list and no ceiling there is one view and
nothing changes. `HandlerExporter` and `registryOf` take the same lists and build both views; the
server registers the model's and gives a run the script's. A registry they build keeps the
decision: a group added with `addHandlerGroup` goes through both views, ceiling included, and
`registerTool(server, entry)` registers the entry given, its call included, but refuses a tool
the decision narrowed unless the entry is the registry's own. The views, the ceiling and `may` reach the tools of `BaseHandlerGroup`s (every group lib
ships); an embedder's own `IHandlerGroup` that is not one passes both views untouched, and
restricting it is the embedder's.

**The model ceiling.** `ToolAccessOptions.modelCeiling` (a `ReadonlySet<string>`, also
a `HandlerExporter` option, and the sixth parameter of `restrictedStart`)
fixes the model's tools by name: the model sees the ceiling's tools the server serves, whatever
allow, deny and script-only say. **No list reaches a ceiling tool**, for every caller: no entry adds
one to the model's list or removes one from it — an exact deny of `RunScripts` (or
`HandlerScriptRuns`) included. A ceiling that names `RunScript` keeps `RunScripts` with it (and
`HandlerScriptRun` keeps `HandlerScriptRuns`). The lists then decide only what scripts may call,
as the ordinary allow / deny decision. Lib exports `SCRIPT_MODEL_CEILING` (the script-run tools and
`ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`) and
`SCRIPT_MODEL_CEILING_HTTP` (the same with `SessionOpen`, `SessionClose`); the
profile `tiny` (`--profile`, its default) is such a ceiling over any set: `tinyProfileOptions(transport)`
answers the options that carry it, and the launchers hand them to `restrictedStart`; no other flag, variable or YAML key gives one. An embedder parses its entries with
`parseScriptOnlyEntry`, which refuses an exact script-run tool name. See [Access restrictions](../../../docs/user-guide/ACCESS_RESTRICTIONS.md#script-only-actions).

### Held state

An instance holds state between tool calls, such as a debug session, in `state` (`InstanceState`),
named by its handle (`stateHandle`). Held state ends after `stateIdleMinutes` without a tool call
(default 30 when the option is absent, so an embedder that passes nothing keeps the bound). The
option `NO_IDLE_BOUND` (exported from `@mcp-abap-adt/lib/embeddable` and `@mcp-abap-adt/lib/state`)
states none: no timer is ever armed — the stdio server states it, because its life and its state are
the client's (Streamable HTTP keeps its bound). An embedder states it the same way
(`stateIdleMinutes: NO_IDLE_BOUND` on its `BaseMcpServer`, 26.5.7) when it keeps
an instance as long as a session of its own: the instance's state then lasts as long as the
embedder keeps it, and ends when the embedder closes the instance. It also ends through its own stop tool, `dispose()` / `shutdownState()`, or the
system. `idle()` resolves when every tool call of the instance has settled.

**The long session and its key (26.5.1).** Every instance serves its calls in a long session —
stdio's process, a Streamable HTTP pooled instance from its `SessionOpen` to its
close or idle end, an embedder's instance — and the state a caller sees (locks, read envelopes,
the debug session, session resources, script and background runs) is that session's. When the
session begins the instance takes a session key (`SessionKey`: 128 random bits as 32 hex
characters, never shown to a caller, never reused) from the host's live-key registry
(`LiveSessionKeys`, `@mcp-abap-adt/lib/embeddable`; `BaseMcpServer`'s `liveSessionKeys` option —
absent, the instance makes its own over its stores). An instance without a `LongSession` mints its
key at construction; one with a `LongSession` when the session opens (`beginsLongSession: false`
for a routing server that serves none). The registry is the one port to the stores
(`operate(key, …)`): a key that is not live is refused `state_unavailable` and the store is never
asked. A session's end retires the key first (a retired key is not remembered), stops its runs,
waits for the store calls in flight, then calls `endSession(key)` on every store the registry
holds (`stores`; a failure is logged in fixed words and does not skip the others); its locks,
envelopes and debug session end as before. A redraw of the instance's `stateHandle`, or the end of
one part (an unlock, a debug stop), keeps the key; a new session inherits nothing. A registry you
pass must hold every store of yours (`sessionStoresOf({ scriptRunOwner, backgroundRuns })` lists
the run owner's and the strategy's; add your `IResourceStore`). **Admission by the long session:**
an instance given `stateHandleArgument: true` and a `LongSession` (the `http` transport's pooled
instances; a `BaseMcpServer` given both options, since 26.5.6) refuses a call that creates
state (each `HandlerEntry` declares it: `createsState`) when its host stated that the request
carried no handle (`useRequestHandle(false)`, the default) — `long_session_required`, nothing sent;
a call whose request carried one reaches it only while its long session is open, else it is
answered `state is not available`, nothing sent. An instance given a `LongSession` without
`stateHandleArgument` admits every call, but opens its session (`SessionOpen`) before
`CreateReadEnvelope` or a run, since outside the session there is no key. What the host does
around these instances: [The long session](#the-long-session-statehandleargument-and-longsession).

### How an instance ends

Of this machinery the embeddable entry exports `closeInstance` (with `ClosableInstance`) and
`activeTools()`; the latch, the settlement, the shutdown sentence and the shutdown sequence are
the launchers', reached through `@mcp-abap-adt/lib/state`.

**The rule: every connection the server owns ends with `disconnect()`** — the logoff, which
releases the locks its SAP session holds. On connection 16 it resolves once the logoff is
**written**, not answered; it is called once per connection (a second call rejects), so every end
goes through `endConnection` (`src/lib/ownedConnections.ts`), which joins a close already under
way. Each connection is recorded there with its instance and role when it is made — the one
`getConnection` builds, a fresh connection, a package lock session, held state's own — and the
list of creation sites and their ends is `tools/connection-ends.json`, kept by a source test. A
connection the consumer injects is never recorded and never closed.

Ending an instance has two parts, kept apart:

- **The state undo** — `dispose()` (and `shutdownState()`: dispose, settle, once more, settle):
  callable again, each call retrying what the state could not undo. It closes no connection.
- **The terminal close** — `terminalClose()` (lib's `closeOwnedConnections(instance)`): the
  `disconnect()` of every connection the instance owns, each once, a failure logged in fixed
  words, joined with the instance's logoffs already under way; it waits for no request in
  flight, and resolves once each of the instance's logoffs is answered or its transport failed
  (the connection's `flushGoodbye()`, no timer, the answer not read). The pool and the idle bound run it after the undo was
  tried, **never conditional on the undo succeeding**: a failed undo is reported, never a reason to
  keep a session — or a lock — open.

**The instance close** (`closeInstance(instance)`, `src/lib/instanceClose.ts`; on the embeddable
entry, for an embedder whose client closed), one promise per instance, for a client that closed
its connection: in the tick it begins `latch(instance)`, the terminal close and
`interrupt(instance)` — every connection logged off under any request in flight, every call of
the instance interrupted (a queued one never starts), no running tool awaited, no state undo
sent (the logoff ends the state) —; then `letGoOfState()` (no idle bound any more) and the MCP
server and its transport closed. **A transport close that ends the session is the instance's
close**: unless the host states `transportCloseEndsSession: false` (a transport per request, as
Streamable HTTP), `BaseMcpServer` wires the protocol's `onclose` to `closeInstance(this)` — stdio's
transport, an embedder's connected transport. Every other path joins the same
promise: the
stdio launcher's shutdown (its process-wide `logOffAtOnce` first; the logoffs already under way
are joined, never sent twice), and a later `terminalClose()`, which also waits for the instance's
logoffs under way. The pool runs the undo and the terminal close when an instance leaves it.

**A closed instance opens nothing.** The sweep runs once, so from the latch on — the instance's
or the process's — no connection is opened or owned for it (`ownedConnections.ts`):
`refuseIfClosed()` before `getConnection`'s logon, `openFreshConnection` (a host's factory is not
called) and the leftover logoff build anything, and `own()` ends at once and refuses a connection
recorded for a latched owner; both throw `ClosedInstanceRefusal`, answered as the shutdown
refusal. A connection whose `connect()` was under way at the latch was swept with the rest
(connection 17 writes its logoff once the connect settles) and is refused to its caller then
(`refuseWhenClosed`).

**The process's logoffs** (`logOffAtOnce()`, lib's `shutdownSequence.ts`): `forceClose()` — the
logoff of every connection the process owns, background runs' included, joined where one is under
way — and `interrupt()` of every live call, in one tick. Every launcher's shutdown begins with it
(stdio's on the end of stdin too): nothing waits for a running tool. stdio's launcher runs it too
before the exit `1` of a start that fails after its logon, and before its launch rejects (the
bin's exit follows the rejection). It does await each logoff —
these and any a site wrote before — until SAP answered it or its transport failed (the
connection's `flushGoodbye()`, no timer, the answer not read): SAP ends a security session, and
every user session in it, only once it has received the logoff request whole
(`CL_HTTP_EXT_LOGOFF`), and a socket closed before that ends nothing (measured on premise
2026-10-19: sessions whose logoff went out right before the process ended stayed in SM05 until
their timeout). A logoff that is never answered keeps the process until it is killed
(`SIGKILL`) or forced. Its triggers (lib's `shutdownSequence.ts`): the signals of
`SHUTDOWN_SIGNALS` (`SIGTERM`, `SIGINT`, `SIGHUP`, `SIGQUIT`, `SIGBREAK`), for stdio the end of
stdin and a broken pipe (`EPIPE`) on stdin or stdout, `beforeExit`, and a crash outside a tool
(`uncaughtException`, `unhandledRejection`): one fixed-words line naming the failure by its class,
the same orderly sequence, exit `1`; a crash during a shutdown lets it finish and exits `1`.
**The forced close** (`forceClose()` again, without waiting for the sequence's last steps) serves
the two escapes only: a second signal and `--shutdown-timeout`. It is the one end that does not
wait for SAP's answers, a deliberate exception: it exits once each logoff is written, so a session
whose logoff SAP had not received whole can stay until SAP's security-session timeout. On stdio
such a session keeps its runtime file: a file is deleted only once its connection's logoff
completed — written, and its `flushGoodbye()` settled (`LeftoverSessions.track`,
`whenLogoffCompleted`) — which the forced close does not wait for; it is marked `logoff:
"written"` once the logoff was written (`whenLogoffWritten`, run before the write's promise
settles, so the forced close's await covers it) and listed `written-unanswered`. So, like a logoff whose write
failed — stdio, HTTP connections only (an RFC connection has none) — it is there for
`ListLeftoverSessions` and `LogoffLeftoverSession` of a later stdio process of the same
destination, or for that process's start to take up when it is the destination's only one.
Streamable HTTP keeps no runtime files. A server run from source through
`tsx` (the integration tests' served servers) gets only `SIGINT` and `SIGTERM` from it: `tsx`
forwards those two to the script it runs, and `SIGHUP` or `SIGQUIT` reach the wrapper, not the
server (measured 2026-10-19) — send them to the server's own process. An installed bin runs on
node directly and gets every signal. A killed process (`SIGKILL`, out
of memory, a crash of the runtime, a power loss) cannot log off: SAP's idle timeout ends its sessions and locks,
unless a later stdio process of the same destination starts on it, or the user logs them off
(below).

**One main flow per instance**: the registered tool wrapper runs the calls that work on
the instance's connection one after another (`enterMainFlow`), whatever the client sends at once;
a background run, a listed long read and the debugger tools that work on the debugger's own
connections (`ownConnectionTools.ts`: every `Debug*`, `AmdpDebug*`, `HandlerDebug*` tool) take no
place in it. A connection's **parameters** — the responsible and master system its calls take, which also name
the debugger's request user — are made once, with the connection,
per destination (the resolved credential and its target system: a new session of them — a
replacement after a lost session, a new logon after a gone leftover — keeps them): on stdio at the
start (`bornAtStart`, or the leftover session's file), a failure ending the process; on Streamable HTTP when the pooled instance's connection is created
(`buildConnection` → `requireSystem`), a failure that call's answer — the connection ends, nothing
is kept, and the next call that creates one asks again. Only a host's (injected) connection, or a
lookup whose parameters were not kept, is asked by the first call on it (`systemBeforeTool` →
`requireSystem`), inside the flow — a call outside the flow takes a turn in it for the lookup
alone. With no resolver (`systemContextResolver`, default none) nothing is looked up. The lookup
(`parametersOnce`: one in flight per connection) answers the information, no information, or a
credential failure — passed through as it came; what the parameters are is the host's rules'
(`SystemContextRules.parametersFor`, `src/lib/requestSystemResolution.ts`): every server (server-runtime's launchers) passes
`@mcp-abap-adt/responsible-rules` (the information wins; ABAP Cloud one step to its error,
on-premise the stated responsible, else the login, else `system_user_unknown`; no kind
`system_type_required`), lib applies none — without rules the information is applied, no
information leaves the configured values, and nothing is refused for it; only parameters the rules
made, or the information, are kept. `withResolvedSystemContext` is the same mechanism for
`HandlerExporter`'s handlers and a group registered on its own, each with the resolver and rules
its host passes. No tool runs twice: the parameters come before the tool. The lookup is awaited to
its end whatever the call's signal says; the instance's close and the shutdown do not wait for it
— they log the connection off under it. The wrapper applies them (`withKnownSystemContext`) and sends nothing. A send on the instance's connection made
outside a tool's own run goes through `onMainConnection` — also handed to
handlers as `HandlerContext.onMainConnection(send)` — directly from a call that holds the flow, on
the connection that call holds, else in turn, on the connection `getConnection` hands inside the
flow (a session the call ahead lost already replaced), given back when the send is done; a holder
that holds no mark sends on the connection taken inside its turn. A queued call re-checks the
connection it took before it waited (`isStaleBuilt`): a spent one is given back and the current one
taken. `send` is
handed that connection and must capture none of its own (`context.connection` may be the spent
one). A caller is its destination's parameters, answered without entering the flow when known
(else made with the instance's connection, through the flow). The leftover tools ask nothing of SAP: their caller is the instance's destination. The wait has no timeout; a call whose signal aborts while it waits leaves at once and never
reaches its tool. An embedder's own registry that is not a `CompositeHandlersRegistry`
(`registerAllTools(trackingRegistrations())`) takes its turn too: the server it is handed is the
instance itself (every member bound, `getConnection` and `onMainConnection` among them) and a
subclass's registry may call its protected members, so its callbacks can reach the instance's
connection. Every call enters the flow before its callback runs and leaves it when the callback
settled, whatever its name or arguments: the list a handler group's tools are read by
(`worksOnOwnConnection`) exempts none of them, since a name cannot prove a callback works on a
connection of its own. Inside its turn the instance's connection is taken and its parameters made
before the callback runs when it has none (`systemBeforeTool`), as for a handler group's tool: a
failure is that call's answer, the callback does not run, and
the next call asks again. The callback runs in the same system context scope
(`withDestinationSystemContext`, `withKnownSystemContext`), and the turn is marked held on that
connection (`inHeldFlow`): a send through `onMainConnection` from inside it runs at once on it
instead of queueing behind its own call. An instance with no connection source has nothing to
reach: the callback runs in its turn alone (`inHeldTurn`), nothing looked up. The instance close and the process shutdown interrupt every call — the queued ones
leave without sending — and log the connection off at once, under the running call. Once in the flow, a queued call
checks its connection again (`isStaleBuilt`): when the call ahead found the session lost, it gives
the spent connection back (`connectionReleased`) and takes the replacement (`getConnection`)
before its tool runs, so only the call that met the loss fails; it is not replayed.

**A connection is replaced only when SAP lost its session**, or when a new credential
arrives where the credential is the request's (http); stdio's source answers the same
provider for the process's life: `getConnection` builds a new instance for the next call, and the replaced one is logged
off once no call works on it any more — each call's use is counted when `getConnection` hands the
connection out, before any await, and ends with `connectionReleased(connection)` — called
**exactly once per `getConnection`** (the tool wrapper calls it; a subclass that calls
`getConnection` itself calls it too; a missing release keeps a replaced connection open until the
terminal close, a second one ends it under another call). A tool call cannot be cancelled, and
the end of a call's session causes no logoff of its own. The forced close also awaits, to its write, every logoff an orderly end already began.

### Leftover sessions: the runtime files

What a killed process leaves behind is the next stdio process's to start on — the one leftover
session of its destination, at its start — and otherwise the user's to see and log off, through
two explicit tools; with several the server picks none.

- **The owner** (`LeftoverSessions`, `src/lib/leftoverSessions/`): one per process, created by the
  host — core's launcher (stdio); http's creates none, since one such server holds the
  sessions of many users; an embedder decides whether to give one — and handed to the instances as
  `leftoverSessions`. It holds no module global. The directory is `runtimeDirectory(base?)`:
  `<config dir>/runtime`, the same config dir as `sessions/` (`--auth-broker-path`, else
  `AUTH_BROKER_PATH`'s first entry, else the platform's).
- **One file per owned HTTP connection that holds a session**, named by a random 128-bit handle:
  `getConnection`'s connection once connected (`track(connection, 'built', identity)`) and each
  debugger connection (`openStateful` → `trackSibling(connection, 'debugger', origin)`, the
  origin's identity). Contents (`format: 3`; another format is not read): pid and start time
  (`ProcessProbe`: `/proc` on Linux, the pid alone elsewhere), role, the destination's name and
  where it points (URL, client, system kind, wire), the backend user the destination states
  (`null` for a token credential, shown and never matched), `system` (the system information the
  session was looked up with — `describeSystem(connection, system)`, written once known; `null`
  until then and while an on-premise system gives no information), `sessionCookies()`. The settings and the credential a resume needs
  come from the destination the process serves; the file adds the cookies and the system
  information, so a resume asks SAP nothing more. Directory `0700`, file `0600`, written atomically (a `.partial` renamed).
  Rewritten after a request whose answer changed the cookies (the owner wraps
  `makeAdtRequest`); deleted only once the connection's logoff completed — its `disconnect()`
  resolved (written) and then its `flushGoodbye()` resolved — from inside the answer's follow-up
  (`whenLogoffCompleted` in `ownedConnections.ts`), before it settles, so whoever awaits the answers
  (`logoffsAnswered`: the orderly end, an instance's terminal close) awaits the deletion too. The
  terminal close, a replacement and the orderly end delete it; the forced close, which exits after
  the writes, a logoff that failed, and a flush that did not complete keep it. Once the logoff is
  written (`whenLogoffWritten`; never for a connection without `disconnect()`) the file is written
  again with `logoff: "written"` and `logoff_written_at`, `written_at` kept as the session's last
  write, so the list tells a session whose logoff went out (`written-unanswered`) from one not
  marked (`unwritten`: never logged off, or a record written before 2026-12-16). No timer.
  `LogoffLeftoverSession` deletes the claimed file the same way: only once `logoffCompleted`
  answered `true`; else the file is given back as a leftover. Never
  logged, never in an answer. RFC keeps no file, and neither does an instance that serves no
  destination (`ConnectionContext.destination`, set by `StdioServer`). Nothing is asked of SAP
  to write it (`sessionOf` → `sessionIdentity(destination, settings, login)`).
- **The tools** (`ListLeftoverSessions` / `LogoffLeftoverSession`; compact
  `HandlerLeftoverSession{List,Logoff}`) — in every stdio binary, none in an http binary
  (`ToolSet.groups(context, transport, served)`), and no resume tool anywhere — are
  `connectionless` entries: the tool wrapper calls them without `getConnection` (a list or a
  logoff must not log on) and hands them the instance's port (`HandlerContext.leftoverSessions`). The port
  resolves the caller from the instance's source (`resolveCaller`) and destination
  (`leftoverCaller`), sending nothing to SAP and building no connection, and a file is the
  caller's when it names the same destination pointing to the same place (the user is not
  read); an unknown handle, another destination's file, a live process's file and one another live process claimed are refused alike
  (`leftover_session_not_available`).
- **Claims.** Before acting, `claim` renames the file to `<handle>.claimed.<pid>.<start>` — the
  atomic step two processes race on; the loser finds nothing (a start that loses logs on). `adopt` (taken up), `forget` (logged off) or `release` (anything else: back to `<handle>`) ends the claim; a claimed file
  whose claimer died is listed and claimable again. Off Linux liveness is the pid alone.
- **The start** (stdio only): `StdioServer.connectAtStart(destination)`, called by the launcher
  before it opens the transport, runs `bornAtStart(signal)`: the source resolved, then
  `claimTheOne(identity)` — the one dead process's file of the destination with role `built`
  (debugger files are not counted), claimed; none, or more than one, is `undefined` and the
  start logs on (`buildConnection(credential, logOn)`), leaving several untouched. With one,
  `buildConnection(credential, resumedSession)`: `resumedSession` builds the connection with
  `createAbapConnection(…, session)`, owns it as `built`, connects (connection 17's takeover: one
  request in the session, without the credential), makes the file this process's (`adopt`, same
  handle), and takes the file's system information when it carries it. SAP's "gone" — `401`, or
  an answer not the session's (a `2xx`), read by status from connection's error (`sapAnswerOf`,
  `sessionGone`) — ends the spent takeover instance (it logged nothing on) and builds a new one
  with the normal logon (`connectedLogon`, connection's "a new session is a new instance"),
  adopted under the same handle: `{ session: 'new', handle }` (else `'picked_up'`; a logon is
  `{ session: 'logged_on' }`). The file's system information is reused for the session picked up
  and for the new one (the same destination), read by the rules. Else `requireSystem` makes the
  parameters (core passes `@mcp-abap-adt/responsible-rules`: a refusal ends the start).
  Any failure rejects the start — the launcher ends the process with exit `1` before the transport
  opens: another answer from the old session (a redirect included) or the new logon's failure
  gives the file back; a failed system lookup logs off a logon made for the start and leaves a
  picked-up session as it is. A tool call afterwards gets this connection from `getConnection`
  (the source answers the same credential). The list and the logoff take no turn — neither
  touches the instance's connection. After a start on a leftover session the server checks and
  repairs nothing (no lock probing, no replay): an ended session or lost locks reach the model as
  SAP answers. An embedder's instance has no start: it connects at its first tool call.
- **Logoff** builds a connection on the session (role `fresh`) and disconnects it without
  `connect()` (connection 17.1): one request, the ICF logoff, with the session's cookies but no
  `sap-contextid`, no credential (its `prepare()` is never called) and no CSRF fetch before it;
  resolved once written, its answer not read. Then the claimed file is deleted.

### Background runs: the strategy contract

A run of ABAP code cannot be cut (a running request dies with its socket or its session), so
`RuntimeRunClass`, `RuntimeRunProgram` and compact `HandlerProfileRun` take `background: true`:
the call answers at once with a handle and the run goes on (background-runs spec). Where runs and
their answers are kept is the host's: a strategy.

- **`SearchSource`'s strategies** (DO22, DO24): `sapAnswerStrategy` (what a SAP
  answer to a failed read leads to; only SAP answers reach it — a credential
  refusal ends the call, a failed envelope and anything else are thrown) and
  `lineMatchStrategy` (which lines are hits), options of `BaseMcpServer`
  (and `StdioServer`, `StreamableHttpServer`, whose launchers pass
  the shipped `skipSapAnswers` and `substringLineMatch`), put by `BaseMcpServer`
  into every context it builds and kept in every derived one (a long call's
  own connection, a background run's). The context fields are internal;
  absent, the handler's default is the shipped one. Contracts and shipped
  strategies: `@mcp-abap-adt/lib/embeddable`.
- **The contract** (`IBackgroundRuns`, `src/lib/backgroundRuns/contract.ts`, exported from
  `@mcp-abap-adt/lib/embeddable`; keyed by session since 26.5.1): `start(key, { tool, object,
  started_at })` → `{ handle }` (opaque, at least 128 random bits) or `{ refused: 'limit', limit }`
  at the session's limit of running runs; `finish(key, handle, answer, finishedAt)`, called once
  per started run by the library, from then on the run counts nothing; `get(key, handle)` → the
  run or `undefined`; `list(key)` (no output); `discard(key, handle)` → `'discarded'` |
  `'running'` | `'not-available'`; `endSession(key)` → every record of the session dropped, called
  by the server's own end sequence alone, after the session's running runs were cut and its store
  operations in flight settled. `key` is the long session's `SessionKey` (`@mcp-abap-adt/lib/embeddable`),
  an opaque value the server mints and never shows a caller; `get` and `discard` answer an unknown
  handle and another session's alike. Every method but `endSession` may answer a promise. The
  strategy decides only where runs are kept and how a handle is found (an embedder: its store, its
  routing between replicas); it needs no lifecycle logic beyond `endSession` and no record of
  ended keys — the server calls it only with a live key, through its live-key port. 26.5.0's
  caller (`BackgroundRunCaller`, `{ system, client, user }`) is gone.
- **lib ships no implementation.** An embedder implements `IBackgroundRuns`, or takes the
  servers' store from its own package, `@mcp-abap-adt/background-runs-memory` (an entry-surface
  test keeps every lib entry free of one).
- **The servers' implementation** (`InMemoryBackgroundRuns({ prefix? })`, package
  `@mcp-abap-adt/background-runs-memory`, `background-runs-memory/`): the process's memory,
  keyed by session; 16 running per session (`BACKGROUND_RUNS_PER_SESSION`; a kept answer counts
  nothing), no process-wide limit, no TTL; the handle is the host's
  `prefix` (an instance id) and 128 random bits as hex. Created by each launcher and handed to its
  instances (`backgroundRuns` on `StdioServer`, `StreamableHttpServer`,
  `BaseMcpServer`); no module global, and no default: an instance without
  one answers `background_runs_unavailable` to `background: true` (checked before any connection)
  and to the three tools.
- **The run** (`startBackgroundRun`, `src/lib/backgroundRuns/run.ts`), from the tool wrapper:
  refused at once without a fresh connection to be had (`freshConnectionAvailable`; its fixed words);
  bound to the call's long session (`sessionBackgroundRuns`, the store under the session key, every
  call through the live-key port): without a long session (Streamable HTTP without a
  `state_handle`) `background: true` is refused `long_session_required` before anything is sent,
  and once the session has ended its calls are refused `state_unavailable`. No caller is resolved
  for it any more (26.5.0's `backgroundCaller` and its `system_user_unknown` are gone), so a start
  reads nothing from SAP to decide whose it is;
  registered in the registry of live tools under the calling instance (`"<tool> (background)"`) —
  refused there once the shutdown latched; its own connection opened by `openFreshConnection` and
  re-owned by the **strategy** (role `background`), stateless; `strategy.start` (a limit refusal
  closes that connection: `background_run_limit`, `16 runs are executing in this session; wait for
one to end or stop one`); a start that settles after its session ended runs nothing, its
connection logged off; then the
  handler runs on that connection without the call waiting, inside its own request-signal scope.
  When SAP answers, the connection is logged off (`closeQuietly`), the answer — as the wrapper
  answers a tool, the failure reader's answer included — goes to `finish`, and the run leaves the
  registry. A group registered on its own `McpServer` (no instance, no strategy) refuses
  `background: true` instead of running in the foreground.
- **Its ends.** Owned by the strategy, the connection is not reached by any instance's terminal
  close (`closeOwnedConnections`). The run is its long session's: the session's end — `closeInstance`
  (stdio's transport, a Streamable HTTP `SessionClose`, an embedder's
  session-ending transport) or a Streamable HTTP long session's idle end — retires the key, cuts
  the session's running runs (`cutBackgroundRuns()`: each run's connection logged off at once,
  which cuts it), waits for the store calls in flight, then calls `endSession(key)`; another
  session's runs are untouched. The process's logoffs (`logOffAtOnce` → `forceClose`,
  process-wide: every launcher's shutdown, stdio's client close) log every run off at once; the
  forced close names it. A cut run's `finish` after its key was retired is refused and quiet:
  nothing of it is kept.
- **The tools** (`GetBackgroundRun` / `ListBackgroundRuns` / `DiscardBackgroundRun`; compact
  `HandlerBackgroundRun{Get,List,Discard}`) are `connectionless` entries beside the run tools —
  the full set's `readonly` (with the system group, in `HandlerExporter` too), compact's `rw` —
  and read the instance's port (`HandlerContext.backgroundRuns`: the strategy bound to the call's
  session key; outside a long session `get` finds nothing, `list` answers `[]`, `discard` answers
  not available, and nothing is sent to SAP). A handle that is not a non-empty string of at most 512 characters names no run.

### Script runs: the owner (26.2.0)

A script run ([Script runs](../../../docs/user-guide/SCRIPT_RUNS.md)) is a model's JavaScript
program run in a child process of its own (QuickJS) that calls the session's tools. lib holds the
contracts and the run's machinery; the store and the runner are `@mcp-abap-adt/script-runs`,
which an embedder installs only to offer scripts (it installs on Node 22; scripts run on Node
22.13 or later, for `--permission`).

- **The owner of a process's runs** is one `ScriptRunOwner` (`@mcp-abap-adt/lib/embeddable`),
  built from a store (`IScriptRuns`, keyed by session since 26.5.1: `reserve(key, startedAt)`,
  `begin(key, handle)`, `finish(key, handle, answer)`, `get(key, handle)`, `list(key)`,
  `discard(key, handle)`, `endSession(key)`; every method but `endSession` may answer a promise;
  `get` and `discard` answer an unknown handle and another session's alike; 26.5.0's
  `ScriptRunOwnerKey` is gone) and a runner
  (`ScriptRunner`: how a child is launched and its messages read). Build it **once per process**
  and hand the same one to every instance, so a run started on one instance is read and stopped
  on another. `@mcp-abap-adt/script-runs`' `scriptRunOwner({ prefix? })` builds it over its
  `InMemoryScriptRuns` (16 runs executing per session, `SCRIPT_RUNS_PER_SESSION` — a run counts from
  its reservation until it ends, a kept answer nothing —, the handle the `prefix` and 128 random
  bits) and its
  runner, the launch configuration resolved once, there; it answers `undefined` on a Node that
  cannot launch the runner (`scriptRunsSupported()`), and an instance without an owner lists no
  script tool. An owner over a store of your own: `new ScriptRunOwner({ store, runner:
  scriptRunner(launchConfiguration()) })`.
- **A run's sessions: the bound and the keys.** `ScriptRunOwner`'s option `parallelCalls`
  (`scriptRunOwner({ parallelCalls })` hands it on) is how many SAP sessions a run has: a whole
  number of at least 1, `DEFAULT_PARALLEL_CALLS` (16) when absent; any other value makes the
  constructor throw a `RangeError` in fixed words (`parallelCallsRefusal`, the value never
  repeated). A script names a session with `mcp.call(tool, args, { session: n })`, `n` a whole
  number from 0 to `parallelCalls` − 1, session 0 when it names none; a key outside the range is
  an `isError` answer and nothing opens. `RunScript` / `HandlerScriptRun` state the bound in their
  description. Calls on one key run one at a time in the order made; keys run in parallel. A
  key's connection is opened by its first call, calling your `freshConnection` (the server's, or
  the exporter's `freshConnection(from)`) or `openFreshConnection` — possibly several times
  concurrently, for different keys, so the factory must be safe to call in parallel — and once
  more for each replacement of a connection whose session SAP ended. Key 0 is the run's main
  connection. A run's long read runs on its key's connection. A failed open leaves nothing: the
  key's next call opens again. Each run has its own keys: a server carries up to 16 runs per long
  session, each with up to `parallelCalls` sessions.
- **Locks belong to their key.** A lock taken by compact `HandlerLock` lives in the SAP session of
  its key's connection. From the lock until its unlock that key takes any call, another lock of a
  different object included (SAP refuses a second lock of the same object, and its refusal reaches
  the script as it is; the server counts no locks); a handle held by another key is refused in its turn
  (`LOCK_ON_ANOTHER_SESSION_WORDS`), an unknown one as before. Another key takes any call. No
  timer: every lock ends with the run at the latest.
- **The cleanup releases what a script left locked**, each session on its own and all at once:
  each held lock through the release its tool registered (`HeldLocks.hold(handle, session,
  release)` — compact `HandlerLock` passes its own unlock), in its own session, **only in that
  session's turn** — after the call still in flight on it settles, as a routed call waits —, then
  that session is logged off. The cleanup waits for a session's call in flight only when that
  session holds a lock or is taking one (a call whose entry declares `takesLock`, compact
  `HandlerLock`'s lock); every other session is logged off at once, whatever another session
  waits for, which ends a call held at SAP there — a session's connection still connecting too
  (`openConnection(born)` hands it over once owned). The run's other connections are logged off
  once every session ended. Only the host's shutdown cuts that wait — its interruption, or your
  `owner.killAll()`, also when a stop's cleanup is already under way (the run keeps its
  `stopped_by`) — and it also cuts a release already running: the release is no longer awaited,
  and `LockRelease` receives the signal, checking it right before its UNLOCK is sent (compact
  `HandlerLock`'s does, after its function module group check too); then nothing more is sent and
  the logoff ends the lock. A logoff the server sent itself (the process's shutdown) does not
  count as SAP ending the session: the lock left is recorded as not released. A release that fails or is
  not sent, and a lock held with no release (`hold(handle)`), is recorded in the run's
  `cleanup_failures`, and the logoff still runs; a lock whose session SAP ended went with it and
  is not recorded. The same holds on the exporter paths.
- **A run belongs to the long session that started it** (26.5.1): the instance's session, by its
  session key. Runs are kept, read and stopped per session — give each of your users an instance
  (a session) of its own; two sessions never see each other's runs, whatever their SAP user.
  `scriptRunPrincipal` is `@deprecated` and not read. Beside it, the SAP user the injected
  connection authenticates as (`systeminformation`) is read at the start — the run's connection
  identity, never its owner —, and the run's own connection, from `freshConnection`, must
  authenticate as the same SAP user — else the run fails `script_owner_mismatch`; a SAP user that
  cannot be read refuses the start (`script_owner_unknown`). Without `freshConnection` a run fails
  `fresh_connection_unavailable`.
- **What a script may call** is the session's tools as the instance registered them from its
  registry's entries, less the exclusions (session-bound, batch, envelope, debugger-batch,
  background-run and script tools, but for the wait-mode `RunScript`; `background` refused, and
  `state_handle` too except on a debugger tool, where it must be the run's own). **A registry's own
  tools** — ones it registers itself in `registerAllTools`, with no `HandlerEntry` — are not in
  that map, so no script reaches them, unless the embedder's strategy lists and runs them
  ([`embedderTools`](#script-runs-the-exporters-channels-and-the-strategy-2630), 26.3.0).
- **Failures read your way.** A script's calls read failures with the instance's
  `failureReader()`, taken at the run's start: a server that overrode `readFailure` overrides
  `failureReader()` now, which `readFailure` calls too, so both paths read them its way.
- **Ends.** The end of the instance's long session (`closeInstance`: its transport's close, or
  yours) retires its key, stops the runs it started (`stopped_by: 'session_closed'`), waits for
  the store calls in flight and calls `endSession(key)` on the run store, which drops their
  records; a run's own connections are not the instance's, so nothing else of the instance ends
  them. A run's own call after the retirement is refused `state_unavailable` (`the session this
  run belonged to has ended`). **The process's shutdown is
  yours**: call `owner.killAll()` — every run stopped (`host_shutdown`) and every child killed,
  synchronously, idempotent — or hand the owner to lib's shutdown, `installShutdownSequence({
  scriptRuns: owner, … })` or `logOffAtOnce(owner)` (`@mcp-abap-adt/lib/state`), which kill the
  children at the shutdown's start and again at the forced close.
- **A connection without `flushGoodbye()`.** A run tracks each of its connections' logoff to its
  completion, and keeps one whose logoff did not complete owned; a logoff that failed is recorded
  in `cleanup_failures`, the run's SAP session then ends by SAP's own timeout, and its locks with
  it — the server does not send it again. A
  connection you give without `flushGoodbye()` cannot show its completion: it is released from
  the run's ownership once its logoff is written and answered, with no `cleanup_failures` entry,
  while that logoff may still be in flight.

**Changed — script runs: sessions by key (26.6.0)**
- `mcp.call(tool, args, { session: n })` runs the call on the run's SAP session `n`, a whole number from 0 to the bound − 1. Calls on one session run in order; sessions run in parallel. A call without the third argument runs on session 0, so existing scripts keep their order.
- The bound is a whole number of at least 1, default 16. It is set by `--script-parallel-calls` / `MCP_SCRIPT_PARALLEL_CALLS` / YAML `script-runs.parallel-calls` / `ScriptRunOwner`'s `parallelCalls`. `RunScript` and `HandlerScriptRun` state it in their description.

**Added — `RunScripts` and `readOnlyHint` (26.6.0)**
- `RunScripts` (compact `HandlerScriptRuns`) runs several scripts in parallel inside one call, outside the session's runs: no place of its run limit, no record in the host's store, no handle. Its bound is `scriptRunsParallel` on `ScriptRunOwner`'s options (a whole number of at least 1, default 16 — `DEFAULT_SCRIPT_RUNS_PARALLEL` —, apart from `parallelCalls`). See [`RunScripts`](../../../docs/user-guide/SCRIPT_RUNS.md#runscripts).
- **New exports:** `callScriptRuns(session)` (the session's store as a call's run reaches it: no reservation in the host's store), `DEFAULT_SCRIPT_RUNS_PARALLEL`, and the types `CallScope` (`ScriptRunOwner.openCall(key, instance)` answers one, or `CallRefusal` once the shutdown began; `stopped`, `stop(by?)`, `onStop(listener)` — answering its take-off —, `close()`), `CallStopListener`, `ScriptRunStoppedBy`, `SessionScriptRuns`, and the ports a custom `HandlerContext` carries, `ScriptRunTools` and `ScriptRunBatchTools`. A `RunScripts` call whose session already ended is refused `state_unavailable`, as `RunScript`'s start is.
- `registerOnServer` joins the SDK's signal of the request for the tools it registers with `scriptRuns` (the four script-run tools and, with a resource store, the resource tools; not the library tools), so on any transport a client's cancellation stops a `RunScripts` call's scripts and, over HTTP, so does a disconnect; the embedder owns the transport. `transportCloseEndsSession` belongs to the server classes (`BaseMcpServer` and its subclasses), not to the exporter.
- `HandlerExporter` takes `toolAnnotations: { readOnlyHint?: readonly string[] }`: tool-name patterns (`Tool`, `Prefix*`, `*`; a value pattern is refused at construction), `[]` for none. Not given: the tools tagged `[read-only]`, without those whose calls stand in an order or change what the server keeps, and never our sets' script-run tools, since a script can run code under either set. Read-only means the ABAP system only. See [The `readOnlyHint` setting](../../../docs/user-guide/SCRIPT_RUNS.md#the-readonlyhint-setting). A server's own `toolAnnotations` reaches a `handlersRegistry` that registers its tools itself: each tool the list names gets `readOnlyHint: true` merged into its annotations at registration; the list adds there, never removes a hint the registry gave.
- Access: `RunScripts` / `HandlerScriptRuns` takes `RunScript`'s / `HandlerScriptRun`'s verdict unless an entry names the plural and not its base ([Access restrictions](../../../docs/user-guide/ACCESS_RESTRICTIONS.md#the-script-run-tools)).

**Migrating — scripts**
- **A third argument of `mcp.call`** used to be ignored. Anything other than `{ session: n }` now rejects with a `TypeError`.
- **A lock the script leaves** is now released by an UNLOCK at the run's end, before the logoff. A failed release appears in `cleanup_failures`.
- **A long read inside a run** runs on its session's connection, no longer on a connection of its own.

**Migrating — hosts and embedders**
- **Update together.** Update `@mcp-abap-adt/lib`, `@mcp-abap-adt/script-runs`, `@mcp-abap-adt/server-runtime` and `@mcp-abap-adt/compact-modify` together to 26.6.0. The runner's wire changed: `start` carries `parallelCalls`, and `call` carries `session`. A mixed pair fails every run as a malformed message.
- **A `ScriptRunner` of your own** must return `session` on `call` from `readMessage`. Its child must honour `parallelCalls` from `start`: at most that many calls in flight, with ids rising by one.
- **`freshConnection`** (the server's and the exporter's) is called once per session key a script uses, up to `parallelCalls`, possibly concurrently. Each call must return a new connection. Plan for up to 16 runs × `parallelCalls` SAP sessions per long session, plus a session of its own for each PACKAGE lock.
- **`ScriptRunOwner`** throws a `RangeError` for a `parallelCalls` that is not a whole number of at least 1.
- **Internal signatures changed,** for code that reached them:
  - `detachedContext(snapshot, run, parallelCalls, front?)`;
  - `DetachedRun.site` is now `callSite()`;
  - `ScriptRunSnapshot.readOnlyTools` is required, and `openConnection(born?)` hands `born` the connection once owned;
  - a start's `context` builder receives `(run, parallelCalls)`.
- **New exports:**
  - `DEFAULT_PARALLEL_CALLS`, `isParallelCalls`, `parallelCallsRefusal`;
  - `HeldLocks.hold(handle, session?, release?)`, `HeldLocks.releaseHeld(signal)`, `LockRelease` — `(signal: AbortSignal) => Promise<boolean>`: check `signal` right before your UNLOCK is sent, and send nothing once it aborted.
- **compact-modify 26.6.0** registers the release that the run's cleanup uses, and holds a PACKAGE lock over HTTP as the caller's session's (`packageLockSession`, a new export of `@mcp-abap-adt/lib/handlers/write`; over RFC it lives in a session of its own). With an older compact-modify, a left lock ends only with the logoff and is recorded in `cleanup_failures`.
- **An embedder tool's call** now takes its session's turn as a library call's does: two calls on one session reach your `call` one after another, in the script's order.

<a id="script-runs-nesting-and-the-debugger-2660"></a>
**Added — script runs: nesting and the debugger (26.6.0)**

What a script may call grows by two things; the user's view is
[Script runs](../../../docs/user-guide/SCRIPT_RUNS.md#a-script-runs-scripts).

- **`scriptNestingDepth`** on `ScriptRunOwner`'s options (and on `scriptRunOwner({ scriptNestingDepth })` of `@mcp-abap-adt/script-runs`): a whole number of at least 0, default `DEFAULT_SCRIPT_NESTING_DEPTH` (1), a `RangeError` otherwise. A script's `RunScript` / `HandlerScriptRun` in wait mode starts a sub-run down to that depth; deeper, the call is refused `script_nesting_depth`. `RunScripts`, `GetScriptRun` and `StopScript` (and the compact forms) stay out of scripts. A sub-run takes no place of the session's limit and has no handle; stopping a run, its session's end and `killAll()` stop the tree, deepest first, and the shutdown's join waits for it (`joinScriptRuns`). On the exporter's paths a script's start of a sub-run takes no SAP connection of its own.
- **The debugger in a script.** The debugger tools (core and compact; not the debugger batch) are callable from a script under the allow and deny lists. A run owns its debug session: one `DebuggerInstance` made by its first debugger call, its `state_handle` the only one the run's calls accept. Its cleanup runs at the run's end (every end but the host's shutdown, which sends nothing extra) before the run's connections are logged off, and is the model's `DebugStop` for the state it holds plus the releases above. The run's answer carries SAP's final notes in `cleanup_notes` (`ScriptRunAnswer`, beside `cleanup_failures`). `HandlerExporter`'s scripts reach no debugger, as it serves none to the model.
- **`debuggerOptions()`** is the protected method of `BaseMcpServer` where a subclass states the breakpoint-conflict policy (`{ breakpointConflict? }`) for its debuggers: the instance's own (`debuggerFor()`) and each run's. An override of `debuggerFor()` alone is not followed by runs.
- **Migrating.** Nothing changes without the new calls: default depth 1 lets a script run scripts, so an embedder that must not allow it sets `scriptNestingDepth: 0`. A script's call of `RunScript` or of a debugger tool, refused before, is now served. A compact `listen` that SAP refuses (a 409, or the user refused) with nothing armed adds no `stopListener` obligation at the debug state's stop, for the model's debugger as for a run's; a stop may still be owed from an earlier accepted listen, from something armed, or from a failure that left the system unknown.

**Changed — resources: descriptions (26.6.0)**
- `WriteResource` and `WriteScript` take an optional `description`: what the resource holds, beside its URI, in one line (which object or part, at which level). It must be printable text on one line (`isPrintableResourceText`). The server passes it to the store as given and never parses it; descriptions may repeat.
- `ResourceInput` and `ResourceReference` gain the optional `description`. The tools answer it as the store kept it, never echoed from the input.
- `ListResources` takes an optional `query` (below, "resource providers") and lists every resource the caller reaches with `uri`, `description`, `kind`, `scope` and `bytes`, a key present only when it has a value. Its answer is one message: very large descriptions can make it exceed one transport frame (about 9 MiB on stdio by default), the effective ceiling, as there is no bound of our own on a description.
- The transport frame bounds `ReadResource` too: JSON encodes the answer twice, so a resource whose text or description escapes heavily (quotation marks, backslashes, control characters) can make the read answer exceed the frame, as large texts could before 26.6.0. Keep descriptions short and resources well below the frame; an HTTP transport or a client that allows larger messages carries more.
- `WriteResource` and `WriteScript` answer `uri`, `kind`, `scope` and `bytes`: no description, so a committed write always returns its URI within one frame, whatever its description. `ListResources` and `ReadResource` answer the description; `ReadResource` answers the whole reference with the text.
- The bound of one resource covers the UTF-8 bytes of its text and description together (`resourceContentBytes`). `bytes` in a reference stays the text's size.

**Migrating — hosts and embedders**
- **A store of your own** needs no change in the common case: the field is optional and the interface has no new method. Its resources list undescribed.
- **A store whose reference type already has a `description` field of another type** (a number, an object) no longer compiles against the new optional `description?: string`: rename that field in your type, or give it the meaning and type of the new one.
- **A store whose reference already has its own `description: string` that means something else** — an internal note, a key — still compiles, but the field now reaches the model: `ListResources` and `ReadResource` show it as the resource's description. Rename it in what `write`, `read` and `list` answer. The library checks nothing about it at run time: a store's answers are typed values, the store's own.
- **To keep descriptions,** store `description` from the input and answer it in `write`, `read` and `list`, only when present.
- **A store calling `resourceInputProblem`** now also refuses a `description` that is not printable text (`outside-domain`), and counts it in the bound (`too-large`). Its words (`RESOURCE_INPUT_OUTSIDE_DOMAIN_WORDS`) and `resourceTooLargeWords` name the new rule.
- **Code reading `ResourceReference`** sees one optional field.
- **New exports:** `isPrintableResourceText`, `isAbsentOrPrintable`, `descriptionOf`, `resourceContentBytes` and `RESOURCE_DESCRIPTION_WORDS` (`@mcp-abap-adt/lib/resources`, also `@mcp-abap-adt/lib/embeddable`). Printable means at least one visible character (not only white space, zero-width, format, variation-selector or other default-ignorable characters) and no control character, line or paragraph separator, bidi mark or bidi control.

**Migrating — scripts**
- **`ListResources` entries and the answers of `WriteResource` and `WriteScript` no longer carry `mime_type`**, and a write's answer carries no description. Read them with `ReadResource`; the listing shows the description.
- **`--resource-max-mb`** (`MCP_RESOURCE_MAX_MB`, YAML `resources.max-mb`) now bounds a resource's text and description together.

**Added — resource providers (26.6.0)**

The user's view is [Script runs](../../../docs/user-guide/SCRIPT_RUNS.md#resources-for-scripts).

- **`resourceProviders?: readonly ResourceProvider[]`** on `BaseMcpServer`'s options and on `HandlerExporterOptions`: read-only resources served beside the store. A `ResourceProvider` has a `prefix` (every URI it serves starts with it), `list(view)` answering its `ProviderEntry`s (`uri`, `kind`, `description`, `bytes`, `mime_type`), `read(uri, view)` answering `{ entry, text }` or `undefined`, an optional `instructionLines(setKind, scope)` (`scope`: an `InstructionScope` — whether the model is served a run, a start page — so a provider names nothing switched off), and an optional `scriptInterfaces(view)`: the scripts it serves in `view` to be run by their URI, each with its group, URI, typed header and, where it declares `@route`, `here`: what a run of it does in `view` (`view.temporaryObjects`, `{ allowed, package, prefix }`, states whether script runs may create a temporary class). An optional `prompts(kit)` answers the prompts it offers (`ProvidedPrompt`: `name`, `description`, `argsSchema`, `instruction(args)`); `kit` (`PromptKit`) carries the view, `stateHandle`, the analysis clients, the `client` argument, the launch, read and explain paragraphs and `refuse(words)`. No server registers them yet. `BaseMcpServer` puts them, once its tools are registered, into the descriptions of the model's run tools (`RunScript`, `RunScripts`, compact `HandlerScriptRun`, `HandlerScriptRuns`) as a library section (`librarySection`) that names `FindScript`, which lists each script's URI and `@description`, its args in full with their modes, what it returns and its `here`, and for one script found its `how` and `arg_descriptions`; none where no provider serves one. A registry that registers its own tools keeps its run tools' descriptions; `HandlerExporter` does not add the section.
- **What the resource tools do with them.** `ListResources` lists the store's resources, then every provider's entries, each with `scope` `provider`. `ReadResource` reads a URI under a provider's prefix from that provider; `undefined` is `resource_not_available`. `DiscardResource` of such a URI is `resource_not_available`, from the model and from a script. `WriteResource` is unchanged: its `kind` stays `RESOURCE_KINDS`, so a provider's own kind `catalog` (`PROVIDER_KINDS` = `RESOURCE_KINDS` plus `catalog`) is never writable. A provider entry of kind `script` runs by its URI as `script_uri` (`RunScript`, `HandlerScriptRun`, and nested from a script), under the conditions a stored script runs under: `ReadResource` in either view for the model's run, in the script view for a nested one.
- **No store, providers given.** Both paths serve `ListResources` and `ReadResource` for the providers alone (`ResourceHandlersGroup` in its `providers-only` mode, the port `resourceTools({ mode: 'providers-only', … })`), and no `WriteResource`, `WriteScript` or `DiscardResource`. Without a store and without providers nothing changes: no resource tool.
- **`ListResources`' `query`** (optional): split on white space, an entry matches when every word occurs, case-insensitively, in its URI or its description (`matchesQuery`, plain code). An absent, empty or blank query lists everything.
- **`ProviderView`** is what a provider is asked with: `setKind` (`core` or `compact`: on `BaseMcpServer` the one family resolved at construction — `toolSetKind`, which a host holding the registry fills with `toolSetKindOf(registry)`, the family `registryOf` declares from `ToolSet.kind`; absent, the family of the script-run tools the host stated, `scriptRunTools.tools`, else `core` —, the same family its instructions name; `core` for the exporter), `modelTools` (the model's effective tools after access), `scriptTools` (a script's, after access and `scriptEligible`; tools a script may call and the model may not — tiny, script-only — are there with their schemas; empty where no script runs are served), each a map of `ViewTool` (`name`, the listed `description`, the listed JSON `inputSchema`, and the `search` texts of its `_meta`), `may(caller, tool, value?)` (`toolAccess`'s decision restricted to the tools of the caller's map, per value for a compact `object_type` / `action`), `ceiling` (true on tiny), `sessionKeys` (the owner's `parallelCalls`) and `nestingDepth` (the owner's `scriptNestingDepth`), both only where the final surface serves a tool that starts a run, for the model or for a script, else `undefined`. `systemKind` is the kind the path states — `BaseMcpServer`'s `systemType` (`legacy` read as `onprem`), the exporter's `systemType` — and `undefined` where none is stated. Each path builds its view once its tools are registered: `BaseMcpServer` from what it registered and its runs' map, `HandlerExporter`'s `registerOnServer()` from the tools it registers on that server and `getHandlerEntries()` from the entries it hands out, each with the schema its calls are checked against on the exporter's stated kind. A registry that registers its own tools (`registerAllTools`) on a `BaseMcpServer` given providers gets the resource tools beside it, and its own tools are in `modelTools` as it registered them. A resource tool name the registry registered itself (`ReadResource`, `ListResources`) stays its own: the server adds only the others, and the registry's tool serves that name. The view is a snapshot taken at registration: a tool the registry later renames or disables through its SDK handle keeps its registered name in the view. A schema that is not a zod 4 schema (zod 3, say) is in the view as an empty object schema, and a `_meta` of the registry's own is not read; the view carries the search texts of `tools/tool-search.json` for that name. `providerViewOf` builds one from its parts; `uriRunnable(view, caller)` answers the host's conditions of a run by `script_uri`; `offersValue(tool, value)` whether a `ViewTool`'s registered schema offers a value in one of its dispatch fields (`DISPATCH_FIELDS`: `object_type`, `action`, `operation`, `target_type`) — a value the access decision denies is cut from the schema; `isReadTool(tool)` whether a `ViewTool` is a read: its description opens with `[read-only]`, the one classification of a tool as a read (the guides' analysis and support profiles grant a hint's reads alone). A registry carries the access decision's predicate beside its filters (`CompositeHandlersRegistry.accessMay()`, `hasModelCeiling()`; `registryOf` and `HandlerExporter.createRegistry()` set them).
- **Migrating.** Nothing changes without `resourceProviders`, but `ListResources`' new optional argument. The resource port's answers (`ResourceTools.read`, `list`) are typed `ReadResourceRecord` / `ListedResource`, whose `kind` is a `ProviderKind`; code of yours that reads a `HandlerContext.resources` answer as a `ResourceRecord` needs the wider kind. `ResourceToolsOptions` is a union now: a store with its `keys`, or `mode: 'providers-only'` without one.

**Added — instructions and native resources (26.6.0)**

The user's view is [Guides and the script library](../../../docs/user-guide/GUIDES_AND_LIBRARY.md).

- **`instructionsFor(setKind, providers, scope?): string`** (`@mcp-abap-adt/lib/embeddable`): the server's `instructions` — an opening line (where resources are listed, searched and read, and, where `scope.scriptRuns` (default `true`), that the run tool of `setKind`, `RunScript` or `HandlerScriptRun`, runs a script by `script_uri`), then each provider's `instructionLines(setKind, scope)`, one per line. `BaseMcpServer` passes its `instructionScope` option (default: a run where it has a `scriptRunOwner`); `StdioServer` and `StreamableHttpServer` state it from their registry's access decision (`modelRunServed`) and the tool profile of the start with its purpose (`scope.profile`), which the line after the opening one names. The SDK fixes `instructions` when the server is constructed, so it is built from constructor inputs only, never from the access view: no tool list.
- **`BaseMcpServer`** sends them at initialize: from its new option **`toolSetKind?: 'core' | 'compact'`** and `resourceProviders`. The family is resolved once, at construction — `toolSetKind`; absent, compact when `scriptRunTools.tools` is, else core — and both the instructions and the provider view name it. Give `toolSetKind` the registry's family, **`toolSetKindOf(registry)`** (`@mcp-abap-adt/lib/handlers`: the family `registryOf` declares, else `undefined`): `registerHandlers` runs after construction, so the instructions cannot read it there. A `BaseMcpServer` subclass and the server-runtime classes pass their registry's family themselves. Every server now answers initialize with `instructions`; without providers it is the opening line alone. A server that takes no provider gets no new option.
- **`registerNativeResources(server, port, view, transport)`**: the protocol's `resources/list` and `resources/read` on `server`, answered through `port()` (a `ResourceTools`, `resourceTools(…)`, made per request inside the request's signal) — `resources/list` as `{ uri, name: uri, description, mimeType }` per entry, `resources/read` as the entry's text and MIME type. `resources/list` is registered only where `ListResources` is in `view.modelTools`, `resources/read` only where `ReadResource` is; otherwise the method answers "method not found" (`-32601`), and with neither no resources capability is declared. A URI nobody serves is `RESOURCE_NOT_FOUND` (`-32002`). No subscription, no paging, no templates. `transport` is `'stdio' | 'http'` (`NativeResourcesTransport`): on `http` hand it a `providers-only` port; only provider entries (`scope` `provider`) are listed or read there whatever the port holds. Call it after the tools are registered and before the server connects (the SDK takes capabilities only before).
- **`BaseMcpServer`** registers them itself after `registerHandlers`, where it serves resources (a store or providers), through its tools' port; its new option **`nativeResources?: 'stdio' | 'http' | false`** says how. Absent or `http`: the providers' entries alone — a native request names no session (over Streamable HTTP a session is named only by its `state_handle`), so no written resource is listed or read, session, global or operator, even to a request with a valid `x-mcp-state-handle`. `stdio` is an explicit opt-in for a host whose instance is one session: the native methods are then answered inside it — the session's written resources and the providers' entries, as `ListResources` answers. `false`: none. A method is served only where the model's tool of that name is the server's own — a `ResourceHandlersGroup` tool answering through the port the native methods use (`answersThroughPort`) —, decided for list and read separately: a `ListResources` or `ReadResource` a registry serves itself (a handler group of its own, or `registerAllTools`) answers as that registry decides, so its native method is not served. A server that takes no provider serves no native resources, and gets no new option. The server-runtime classes: stdio passes `stdio`, Streamable HTTP `http`; their options (`StdioServerOptions`, `StreamableHttpServerOptions`) take `resourceProviders`.
- **`HandlerExporter`** gains **`instructions(): string`** (`instructionsFor('core', resourceProviders)`) and **`registerNativeResources(server, transport)`**: after `registerOnServer(server, …)`, it registers the native methods on that server with that registration's view and its session-bound port — the session key kept inside, never handed to you. Nothing is registered where `registerOnServer` registered no resource tool on that server. Pass `instructions()` as `instructions` to your `McpServer`'s constructor:

```typescript
const exporter = new HandlerExporter({ resourceProviders, scriptRuns, systemType: 'onprem' });
const server = new McpServer(
  { name: 'my-server', version: '1.0.0' },
  { instructions: exporter.instructions() },
);
exporter.registerOnServer(server, connectionProvider);
exporter.registerNativeResources(server, 'stdio');
await server.connect(transport);
```

- `resourceTools`, `ResourceTools`, `ResourceToolsOptions`, `ListedResource`, `ReadResourceRecord` and `PROVIDER_SCOPE` are exported for a port of your own.

### Script resources

Supply a store to `scriptRunOwner({ resources: store })` and use that owner in
`HandlerExporterOptions.scriptRuns`. A `BaseMcpServer` given `createRegistry()` then serves
the resource tools; since 26.5.2 so do the exporter's own paths — `getHandlerEntries()` hands
them out and `registerOnServer()` registers them (asking no connection provider), each call bound
to the long session that entry list or server began, `RunScript` takes `script_uri` where
either view, the model's or a script's, serves `ReadResource`, and a script's resource calls reach the store under its run's session.
The `IResourceStore` contract
(`@mcp-abap-adt/lib/resources`, also `@mcp-abap-adt/lib/embeddable`; keyed by session since
26.5.1, 26.5.0's `ResourceOwner` gone) is:

- `scopes?` → the scopes the store offers (`ResourceScopeInfo`: `name`, `description`, `kinds`);
  absent or empty, `WriteResource` has no `scope` argument;
- `write(key, input)` → the reference (`uri`, `kind`, `scope`, `mime_type`, `bytes`; `scope` is
  the one the write actually got, a name of the store's; an optional `description`, as the
  store kept it, since 26.6.0 — a write tool answers `uri`, `kind`, `scope` and `bytes` of it),
  `{ refused: 'too-large', maxMegabytes }` or `{ refused: 'scope', scope }`; `input.scope`
  absent, the store decides where it goes; `input.description` is optional, printable text on
  one line (`isPrintableResourceText`), never parsed and not unique;
- `read(key | undefined, uri)` → the record the caller reaches, or `undefined`;
- `list(key | undefined)` → the resources the caller reaches;
- `discard(key | undefined, uri)` → whether a resource the caller reaches was discarded;
- `endSession(key)` → the session of the key ended: what the store kept for it alone may go.

**The scope contract (#474).** Where a resource goes, who reaches it, how long it is kept and what
its URI looks like are each store's: the library routes nothing and parses no URI. It only shows
the store's scopes — `WriteResource` lists an optional `scope` argument, the enum of their names
with each name's description in the schema — passes `scope` to `write` as given, and answers a
`{ refused: 'scope' }` as `resource_scope_refused` in fixed words, never stating why (no such
scope, the kind is not taken there, the caller is refused: the store's reason). The scopes are read
when the server (or the exporter) is built, and again when a prompt is written without a `scope`, to see where it will
be kept: keep them the same (`offeredResourceScopes`). They are a list of distinct
non-empty string names, each with a string description and kinds among the six (`RESOURCE_KINDS`);
anything else refuses the construction in fixed words
(`RESOURCE_SCOPES_REFUSAL_WORDS`) — no other rule on names. A script's own `WriteResource` carries
`scope` the same way. `RESOURCE_SCOPES` and `ResourceScope` stay exported, deprecated, as the names
this project's servers use; nothing in the library depends on them.

This project's servers (`standaloneResourceStore`, `@mcp-abap-adt/server-runtime`) offer `session`
(the long session's alone, in memory; every kind) and, where the operator configured a directory,
`global` (every caller of the instance, on disk; every kind but `transfer`); an `operator` script
is a read-only catalog entry, never written. Without `scope` they route by kind, as before: a
`transfer` in the session, any other kind global where a directory is configured.

**Migrating (patch, 26.5).** A store implemented against the earlier contract still compiles and
behaves as before: `scopes` is optional, and without it `WriteResource` has no `scope` argument.
Two widened types change what code *reading* the contract must handle:

- `ResourceReference.scope` is now `string`: code that assigns it to `ResourceScope` (or relies on
  it being one of `session`, `global`, `operator`) needs a `string` type, or a check of its own.
- `IResourceStore.write` may now answer `{ refused: 'scope', scope }` besides
  `{ refused: 'too-large', maxMegabytes }`: code that reads `maxMegabytes` after `'refused' in
  result` must first distinguish `refused === 'too-large'` from `refused === 'scope'`.

To offer scopes, set `scopes` on the store and honour `input.scope` in `write`: answer the
reference with the scope the write got, or `{ refused: 'scope', scope }`.

The store checks its input domain on every write (`kind` one of the six, `mime_type` absent or
1–127 UTF-16 code units, `text` a string, `description` absent or printable text, and the UTF-8
bytes of the text and the description together within the bound —
`resourceContentBytes`; `resourceInputProblem`), since an embedder's values are not schema-checked. The library calls the store only through its live-key
port, with the key the server resolved for the call: a store needs no
lifecycle logic beyond `endSession` and no record of ended keys. A store given to a host must
also be in the host's live-key registry (`LiveSessionKeys`'s `stores`; `sessionStoresOf({
scriptRunOwner, backgroundRuns })` lists the stores an owner and a background-run strategy hold), so
a session's end drops its records; the shipped hosts' own registries hold theirs. The tools'
policy is the channel's for all five (`WriteResource`, `WriteScript`, `ReadResource`,
`ListResources`, `DiscardResource`). A script URI is resolved on the server before it starts the
run. Outside a long session `WriteResource` and `WriteScript` are refused `long_session_required`;
reads, lists and discards ask the store without a key (in this project's servers: global resources
and operator scripts only).

### Own guides, tool profiles and prompts (26.6.0)

A user's guides, tool profiles and prompts are resources of three more kinds. What they are, with examples:
[Your own profiles, prompts and guides](../../../docs/user-guide/OWN_PROFILES_PROMPTS_GUIDES.md).

**What your resource store has to do.** The library judges the documents and reads them; the store keeps them.

- **Take the wider `ResourceKind`**: `guide`, `profile` and `prompt` beside `transfer`, `script` and `checkpoint`. Code
  typed for the three, such as a `switch` over them, no longer compiles until it handles six.
- **Say in `scopes` which kinds it takes.** A store that offers scopes is asked to write the kinds its scopes list and no
  other. `WriteResource` offers those alone: another is refused with the tool's arguments, or `resource_kind_not_kept` by the
  resource port, the store not asked either way. To keep the three earlier kinds only, list them. No `scopes` and an empty
  list are the same: the store is asked for all six, so one that cannot keep the new kinds should offer scopes. Scopes
  that list no kinds offer none: neither `WriteResource` nor `WriteScript` is served. `WriteScript` needs a scope that
  lists `script`.
- **Answer `list` with every resource the caller reaches and its `kind`.** The stored profiles, prompts and guides are
  found by it, and each text is then taken with `read`.
- **Answer `list(undefined)` and `read(undefined, uri)` with what every session reaches**, and nothing a session owns. The
  library tells the two apart by it: a session's own document wins its name over a shared one, a shared prompt may name
  only shared guides and profiles, and a change of a shared prompt is told to every session.
- **Reject when it cannot read.** The answer is then `resource_store_unavailable`. An empty list would say that there are
  no documents.
- Nothing else: no check of a document, of its name or of what names it. A `discard` of a guide or a profile does not
  reach the store where a stored prompt the caller reaches needs it (`resource_in_use`). This is looked at only where the
  store is asked for the kind `prompt`.

**What your host states.**

| Option | Of | What it gives | Not given |
|---|---|---|---|
| `profileRules` | `BaseMcpServer`, `HandlerExporter` | what a profile and a prompt are judged by when they are written: `profileRulesOf(toolSets, { configured, isShippedGuide })` of `@mcp-abap-adt/lib/tool-set`, with the names of the profiles you configure and the URIs of the guides you serve | the tools of the server's family, the names of the shipped profiles and prompts as taken, and no guide but the stored ones |
| `ownPrompts` | `BaseMcpServer` | the stored prompts in `prompts/list` and `prompts/get`: `new OwnPromptsHost({ store })`, one for all instances of a server, so that a change made in one is told to the others | they are stored and not listed |
| `profileSwitch` | `BaseMcpServer` | `UseProfile` and `choose-profile`: `profileSwitchOf(…)` of `@mcp-abap-adt/lib/tool-set`, whose last argument `{ store, rules }` adds the stored profiles | no switch |
| `instructionScope.profile` | `BaseMcpServer` | the name of the profile for the instructions, `{ name, purpose }`, and, with no `profileSwitch`, for which prompts are listed. It narrows no tool: the server registers what your registry gives, so apply the profile there (`registryOf`, or the exporter's `profile`) | the instructions name none |

Own guides need no option: where your host serves the guide tools and has a store, `FindGuide` and `ReadGuide` read the
stored ones too. The names of the shipped prompts and profiles stay taken even where you serve none of them, since another
server may read the same store. At a start of your own, `storedOwn(store, undefined, rules)` and
`storedPrompts(store, undefined, rules)` of `@mcp-abap-adt/lib/embeddable` answer the shared documents and the faults of the
faulty ones; whether a fault stops your start is your decision. `promptText` writes a prompt of your own in the same sections.

**What changed for an embedder since 26.5.14**: [the migration note](../../../docs/MIGRATION-26.6.md#for-embedders).

### Script runs: the exporter's channels and the strategy (26.3.0)

`HandlerExporterOptions.scriptRuns` is the one place that turns script runs on for everything the
exporter serves; nothing else is set on any path. A run is the same run on every channel, with the
same owner, state machine, wire and limits as above (16 executing per long session, no timeout, no
step limit, no memory limit); only the run's context and its session differ per channel.

```typescript
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';
import { scriptRunOwner } from '@mcp-abap-adt/script-runs';

const owner = scriptRunOwner(); // once per process; undefined before Node 22.13

const exporter = new HandlerExporter({
  systemType: 'onprem',
  ...(owner !== undefined && {
    scriptRuns: {
      owner,
      tools: {
        // Only narrows: asked for a library tool the library's own rules let through.
        admit: (call, { signal }) =>
          call.readOnly || call.caller.user === 'RELEASE_MGR'
            ? { allowed: true }
            : { allowed: false, words: 'writes are for the release manager' },
        // The embedder's own tools, reachable as mcp.call(name, args): asked at
        // each run's start, inside the starting call, for that run's tools and
        // that run's dispatcher.
        embedderTools: {
          list: async (caller, { signal }) => {
            const rights = myRequestRights(); // the starting call's own context
            return {
              tools: rights.tickets
                ? [{ name: 'MyTicketLookup', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } }]
                : [],
              call: async (name, args, { signal }) =>
                // You check args against your schema; a refusal is an isError answer in your words.
                lookupTicket(args, rights)
                  ? { content: [{ type: 'text', text: '{"id":"T-1","state":"open"}' }] }
                  : { content: [{ type: 'text', text: 'no such ticket' }], isError: true },
            };
          },
        },
      },
      // Optional; see "The run's own connections".
      freshConnection: async (from) => buildMyConnectionLike(from),
    },
  }),
});
```

Given, `getHandlerEntries()` hands out `RunScript`, `StopScript` and `GetScriptRun` (full names;
the exporter has no compact groups) — and, with `owner.resources`, the resource tools
([Script resources](#script-resources)) —, `registerOnServer(server, connectionProvider)` registers them,
and `createRegistry()` carries the configuration (`scriptRunConfiguration()`), so an
`BaseMcpServer` given that registry serves them with this owner and strategy.
`createRegistry().registerAllTools(mcpServer)` on a plain `McpServer` registers none: it has no
connection provider, so it keeps no runs. Absent, no path offers a script tool. `deniedActions`, `allowedActions` and `defaultAction`
apply to the three as to any tool while no `scriptOnlyActions` are given; beside a script-only
list, script-only never hides them, a deny pattern (`Run*`, `*`) or an allowlist's implicit
default leaves them open, and only an exact deny or a stated `defaultAction: 'deny'` closes
them ([The script-run tools](../../../docs/user-guide/ACCESS_RESTRICTIONS.md#the-script-run-tools)).
A denied `RunScript` leaves `GetScriptRun` and `StopScript` to
read and end runs started elsewhere. `RunScript` is `[read-only]` when every tool of the path is
read-only and the strategy has no `embedderTools` — their presence alone, never what a run's
`list` answers —, else scope `all`; the other two are
`[read-only]` everywhere. `registerOnServer` throws `a script tool could not be registered: the
server already has a tool of its name` when the server has a tool of one of the three names — or,
with `owner.resources`, of one of the resource tools' names (registered first) —, after
removing the resource and script tools it had registered in that step; a session key minted for
that registration is retired. A second `registerOnServer` on the same server meets its own first
registration's names: it throws the same way (with the library tools listed, the SDK's duplicate-name
error first), keeps the first registration's session and leaves its tools and resources in place.

- **The strategy** (`IScriptTools`, `@mcp-abap-adt/lib/embeddable`). `admit(call,
  { signal })` answers `{ allowed: true }` or `{ allowed: false, words }` for **a library tool the
  channel serves** — the call carries `name`, `args` (as the script sent them, after the JSON rule),
  `readOnly` and the `caller` (`{ system, client, user }`, the SAP identity read from the starting
  call's connection, never anything stated). It is asked for every call, with the call's signal,
  aborted when the run is stopped; a throw or rejection refuses the call. **A strategy only
  narrows.** It is never asked for a tool the library excludes (session-bound, debugger batch,
  background-run and script tools but for an eligible nested `RunScript`, which it is asked for like
  any other; `background`, and a `state_handle` other than the run's own on a debugger tool), and `allowed` lifts nothing: the
  schema, the exporter's access checks, the tool policy and the kind check run at execution
  whatever it says. `words` are yours; the library puts them verbatim inside a fixed sentence.
  `defaultScriptTools()` admits every call that reaches it and offers no embedder tools — "the
  exporter's own rules", which the library applies on every path around `admit`. Compose over it:
  `{ admit: (call, o) => mine(call) ?? defaultScriptTools().admit(call, o), embedderTools }`.
- **What a run keeps of the strategy.** `admit`, and what `embedderTools.list` answered at its start
  (the run's tools and the run's `call`, with its receiver), are read once and used for the run's
  whole life: replacing a method or the property afterwards changes no running run. What those
  methods read is yours and may change; `admit` is asked per call for that. The exporter takes
  `embedderTools` once, at its construction (the `RunScript` scope depends on its presence alone,
  never on which tools a run is offered), and `admit` at each run's start; `defaultScriptTools` is exported from
  `@mcp-abap-adt/lib/embeddable`.
- **The embedder's tools** (`IEmbedderScriptTools`), bound to each run at its start (26.5.12).
  `list(caller, { signal })` is asked once, at the run's start, inside the starting call's context
  (its request scope, an `AsyncLocalStorage` of yours), and answers that run's reach:
  `{ tools, call }` (`EmbedderScriptRunTools`). `tools` are the tools this run's script may call,
  each `{ name, inputSchema }` (the schema is metadata: the library neither validates against it
  nor shows it to the script); `[]` reaches none, whatever other runs of the same exporter got.
  `call(name, args, { signal })` is this run's dispatcher: a listed name is reached with
  `mcp.call(name, args)` like any other and goes to it, `admit` not asked, and to nothing else — so
  callers with different rights on one exporter each get their own tools and their own policy,
  and you keep no state per run (nothing to release at its end). `call` may run after the starting
  call has answered, when that call's request is over: capture in `list` what `call` needs of it
  (who calls, with what rights) instead of reading an ambient context. Before 26.5.12 `list` answered the tools alone and
  one `call(name, args, { signal, caller })` of `IEmbedderScriptTools` dispatched every run's calls;
  an implementation of that contract moves its `call` into `list`'s answer, beside the tools (an
  answer of the tools alone now refuses the start `script_tools_unavailable`). **You
  list, run and check them**: validate `args` yourself, and answer a refusal or a failure as
  `isError: true` with your own words, which reach the script as they are and leave the run going.
  A throw or rejection is answered in fixed words naming the tool, your text reaching neither the
  script nor a log line — answer your words rather than throw them. Your call takes its session's
  turn as a library call does (`mcp.call(tool, args, { session: n })`, session 0 by default): calls
  on one session reach you one at a time, in the order the script made them, after the library
  calls before them on that session; calls on different sessions may be in flight together, up to
  the owner's `parallelCalls`.
  **No timeout is applied** — your tools are external and their time is yours: a slow tool keeps
  the script waiting for as long as it takes. `StopScript` and the host's `owner.killAll()` end the
  run regardless: they abort `signal`, the run ends at once (its connections logged off, its
  reservation released) without waiting for your call, and a late answer or rejection is ignored.
  Honour `signal` in your tool, so your own work stops with the run. Your call is never run in the
  run's scope, so a connection it opens is never the run's; on a server it runs in the scope of the
  session that started the run, so such a connection ends with that session. A name that is also a library tool of the
  channel (the three script tools and the excluded tools included), an empty or repeated name, a
  `list` that throws, or an answer whose `tools` is not an array or whose `call` is not a function
  refuses the start with nothing reserved (`script_tool_name_conflict`,
  `script_tools_unavailable`). While `list` is pending, on the exporter paths the starting request's
  cancellation ends the start `The request was cancelled.`; on a server (`BaseMcpServer`) a tool call
  is not cancelled by the client (as for every tool there), so a pending `list` ends with the session's
  close or the process's shutdown. Nothing is reserved either way. Reaching other systems is your tools' matter, on your own authority.
- **`ScriptToolAnswer`** is what every library tool gives a script: `{ content: { type: 'text'; text
  }[], isError?: true, structuredContent? }`. Richer MCP content (images, resources) is yours to
  render to text; the library carries only text entries, and an optional `structuredContent` that is
  a JSON object. The answer comes from outside the library's type
  system, so it is **checked at run time**: the library builds a fresh answer from the recognised
  fields only (`content` entries' `type` and `text`, `isError`, `structuredContent`) and drops every
  other field unread,
  so an extra key holding a function, a `bigint` or a cycle does no harm. A malformed recognised
  field (no `content` array, a non-text entry, a non-string `text`, an `isError` that is not `true`,
  a `structuredContent` that is not a JSON object)
  is answered `isError` in fixed words naming the tool, and the run goes on; a field that cannot be
  read counts as absent.
- **What a script's call meets**, in order: a name your `list` gave goes to your `call`; a name not
  in the channel's map (exactly the tools it hands out or lists) is refused `<tool> is not a tool of
  this channel; nothing was sent`; the library's exclusions, in 26.2.0's words; your `admit` (a
  refusal: `<tool> cannot be called from this script: <words>; nothing was sent`; a throw: `the
  admission of <tool> could not decide; nothing was sent`); then the execution as the channel
  executes a model's call. A stop during `admit`, the system-context resolution or an access check
  runs no handler. The user guide lists the words a script sees
  ([Script runs](../../../docs/user-guide/SCRIPT_RUNS.md)).
- **Who is the caller, and whose run it is.** The caller is read from the starting call's
  connection; it is the connection identity the strategy is told and the run's own connection is
  checked against. Whose run it is, is the long session's (26.5.1): no owner key is built from
  the caller any more.

  | Channel, connection | Caller `system` / `client` |
  |---|---|
  | exporter paths, a connection the library built | its destination key / its settings' client |
  | exporter paths, any other | `["http", URL, ""]` from `getBaseUrl()` / `''` |
  | server, a connection it built | the destination target / its client |
  | server, an injected connection | its URL, else the stated `system` / `''` |

  The user is always SAP's (`systeminformation`, upper case). **The exporter paths have no
  stated-system fallback**: a connection the library did not build whose URL cannot be read is
  refused `script_runs_unavailable`; SAP naming no user is `script_owner_unknown`. A handle is
  not authorization on any path: `GetScriptRun` and `StopScript` look the handle up under the
  call's session key alone — they resolve no caller and send nothing to SAP —, and an unknown
  handle and another session's answer `script_run_not_available`. Two sessions of one technical
  SAP user never see each other's runs.
- **Identity: 26.2.0's check, nothing more.** The first connection's SAP user is compared with the
  starting user (`script_owner_mismatch`); no system or client is compared, and a replacement or a
  connection the run opens beside it is used as 26.2.0 uses it. **The factory's contract is an
  expectation of yours, not a check of the library's:** every connection `freshConnection` returns
  must authenticate as the caller's SAP user on the caller's system and client. A connection that
  breaks it is your matter; where the backend refuses it, its error (or the library's existing one)
  is the answer, as it comes.
- **The run's own connections.** A connection the library built opens the run's own ones from its
  record, as on the server. Any other needs the exporter's `freshConnection(from)`, bound to the run
  and never registered on `from`, which is the starting connection, an identity reference only; the
  run's main connection, its replacements, a lock session and a long read all come from it, and it is
  dropped at the run's cleanup. It must return **a new connection object of its own for every
  call** — never one shared with another run or session. The library refuses only what it sees: `from`
  itself, or one already owned when it is handed over, fails the start `fresh_connection_unavailable:
  the connection factory returned a connection that is not a new one`. A connection the library
  refuses (not a new one, or of another system kind) is left to you — the library neither uses nor
  closes it. With neither a library-built connection nor
  `freshConnection`, `RunScript` is refused before anything is reserved (`fresh_connection_unavailable`:
  `the run cannot open a connection of its own: the connection is not one the library built and no
  freshConnection was given; nothing was started`). On a server given `createRegistry()` the server's
  own `freshConnection` applies. A run's long reads run on their key's connection, in that key's
  turn — no connection of their own, on the server too. The run's keys (see [the bound and the
  keys](#script-runs-the-owner-2620)) call `freshConnection(from)` once per key a script uses, up
  to the owner's `parallelCalls`, possibly concurrently; each must be a new connection of its own.
- **Sessions on the exporter paths** (26.5.1). Each `registerOnServer(server)` and each
  `getHandlerEntries()` call is one long session, its key minted in `scriptRuns.keys` (a
  `LiveSessionKeys` you give, which must hold `owner.store` and `owner.resources`; absent, the
  exporter makes its own over them). The runs started through that server or entry list are that
  session's alone. The session ends when the server closes (its protocol's `onclose`, chained
  after one set before; an `onclose` set later replaces the hook) or at
  `exporter.endSession(server | entries)` — idempotent, never rejects: its key retired, its
  executing runs stopped (`session_closed`), then its records dropped. Entries from
  `getHandlerEntries()` live until `endSession(entries)`: call it when your consumer's session
  ends. A second `registerOnServer` on the same server reuses its key. **The shutdown is the
  host's**: call `owner.killAll()` (idempotent, reaches every run of the owner, whichever path
  started it) or hand the owner to `installShutdownSequence({ scriptRuns: owner, … })`. **A SAP
  session ending is not the run's end**: the main connection is replaced on the next call, the
  locks held in the ended session are gone, and SAP's answer reaches the script as it reaches a
  model. Before 26.5.1 runs on the exporter paths were bound to no session and any channel of the
  same owner read them.
- **The server channel and precedence.** A `BaseMcpServer` given a registry whose
  `scriptRunConfiguration()` answers a configuration reads it once, before its base constructor, and
  that owner and strategy decide; a script then reaches the tools its registry registers in
  `registerAllTools` that a run's `embedderTools.list` offers — the 26.2.0 limit that no script reaches a
  registry's own tools is lifted for a strategy that lists and runs them, and stands without
  `embedderTools`. A registry whose three tools were all denied lists none, and no option restores
  one. The server's `scriptRunPrincipal` is deprecated and not read (26.5.1): a run is its
  instance's session's.
- **The 26.2.0 option is gone.** The server option `scriptRuns` (`{ owner, tools, scope }`) of 26.2.0,
  deprecated in 26.3.0, left with the server class that took it. Give `{ owner, tools: defaultScriptTools() }`
  (or your strategy) to `HandlerExporter({ …, scriptRuns })`; `tools: 'full' | 'compact'` and `scope` fall
  away (the exporter serves the full names, and the scope follows the registry). `scriptRunPrincipal` is
  not read since 26.5.1: drop it.

### Batch mode: the owner

Batch mode records each single-request tool call instead of sending it, and sends the recorded calls
together at the batch end (batch-mode spec). Its state is one instance's, held by an owner the host
creates.

- **The owner** (`InstanceBatch`, `src/lib/batch/InstanceBatch.ts`, exported from
  `@mcp-abap-adt/lib/embeddable`): `new InstanceBatch({ keepRawParts })`, one per instance, never
  shared (a script run makes its own, with the instance's settings); no module global, nothing in `src/lib/batch` a singleton. It holds the mode (`mode()`:
  `'off'`, `'communication'` or `'debugger'` — one batch at a time), the open batch (`begin(kind,
  { connection, recorded })`, the batch's `AdtBatchConnection` and the record of its calls,
  `opened()`), its counter (`nextNumber()`: 1, 2, … in the order taken), its signal (`signal()`,
  aborted only when the batch is dropped), and the answers of the last executed batch
  (`end(answers)` replaces them, `answer(n)` reads one), kept until the next `end` or the
  instance's end. `begin` while a batch is open is refused `batch_mode_on` (the same kind) or
  `batch_mode_other` (the other kind); `nextNumber()` and `signal()` with none open,
  `batch_mode_off`. `drop()` lets the open batch go with nothing sent, aborts its signal and
  forgets the answers. The owner sends nothing itself.
- **Held state.** `InstanceBatch` is a `StatePart`, attached to the instance's `InstanceState` at
  construction (`BaseMcpServer`'s `batch` option): `holdsState()` is true while a batch is open or
  answers are kept — what keeps an HTTP instance in the pool between requests — so batch state is
  under the idle bound wherever the host states one (Streamable HTTP; stdio states none), the
  one clock that touches it. `dispose()` (the pool's
  undo, the idle bound) is `drop()`.
- **The instance's end.** The instance close (`closeInstance`) lets go of the state without
  `dispose()`, so it drops the batch itself: `BaseMcpServer.dropBatch()`, in the tick the close
  begins, beside the logoffs and `cutBackgroundRuns`. Nothing recorded is sent. A recorded
  handler waits for parts adt-clients never settles once the batch is let go (it has no discard),
  so the recorder races every part it hands back against the batch's signal: the drop aborts it,
  each waiting handler ends with `RequestAbortedError`, and its answer is built and let go with
  the batch; no part's rejection is left unhandled.
- **Who creates it.** core's launcher, one for its one instance (`StdioServer`'s `batch`);
  `StreamableHttpServer` takes `batch?: { keepRawParts }` and creates one per pooled
  instance (`createPerRequestServer`); a `BaseMcpServer` takes the
  embedder's. `keepRawParts` is `--batch-keep-raw-parts` / `MCP_BATCH_KEEP_RAW_PARTS` / YAML
  `batch.keepRawParts` (`BATCH_KEEP_RAW_PARTS_ROW`, in every binary's table; default `false`).
  Absent, the batch tools answer `batch_mode_unavailable`.

## The servers

### StdioServer (`@mcp-abap-adt/core`)

```typescript
const server = new StdioServer(registry, destinations /* IDestinations, or undefined */, options);
await server.start('trial'); // the destination the process serves; undefined: inspection-only
```

- **Destinations.** `IDestinations` is core's `AuthBrokerFactory`, built by the launcher. Per
  request it gives `settingsFor(destination)` and `getProvider(destination, { signal })`: the
  broker's cached provider while the destination is unchanged.
- **Inspection-only.** Without destinations the tools are listed, and a tool call answers
  `inspection_only` before any connection is built.
- **No retry of a login.** A login ends with its result, the server (the bound, the shutdown) or
  the session — never by another call's cancel — so a request that joined it answers its outcome.
- **The 2026-07-28 era.** `start` wraps its transport in server-runtime's shim (`ModernEraShim`)
  unless `protocol: 'legacy'` (`--protocol legacy`): the connection's first deciding request pins
  its era — `initialize` the earlier ones, served byte for byte as before; `server/discover` or a
  `_meta` claim of `2026-07-28` the new one, where the shim answers `server/discover` and stamps
  the SDK's results. The bounded stdio transport stays inside it. The shim asks the instance two
  things, both on `BaseMcpServer` for any host: `discovery()` — its `serverInfo`, `instructions`
  and the capabilities the SDK registered, what `initialize` answers — and `setRequestEra(era)`,
  called once at the pin (default `'legacy'`). The wire constants and `_meta` readers
  (`claimedVersion`, `namesTasksExtension`) are exported from `@mcp-abap-adt/lib/embeddable`.
- **Script runs as tasks.** On the 2026-07-28 era the registered callback of `RunScript` /
  `HandlerScriptRun` (`TASK_TOOLS`) runs a call whose `_meta` names the tasks extension inside
  `runAsTaskRequest`; `answerScriptStarted` then starts the run as `wait: false` does and answers
  the start document with a server-private marker (`_meta["mcp-abap-adt/script-task"]`, kept by
  `plainToolAnswer` and `CallAnswer`). The shim answers that call as a task and strips the marker
  from every other answer; it answers `tasks/get`, `tasks/cancel` and `tasks/update` from the
  instance's `scriptRunTasks()` — the owner's runs under the instance's session key, the task id
  the run's handle, a cancel `ScriptRunOwner.cancel` (a stop that never discards), each counted as a
  call for the idle bound — and names the extension in `server/discover` only where
  `servesScriptTasks()`. No TTL, no timer.

### StreamableHttpServer (`@mcp-abap-adt/http`)

```typescript
const server = new StreamableHttpServer(registry, { host, port, path, app, tls, ... });
await server.start(); // standalone, or registers its routes on `app` (registerRoutes)
```

- **Per request.** Each `POST` to `path` is checked:
  - `x-mcp-destination` is refused `400`;
  - the request's source is read from its `x-sap-*` headers, and a request without credentials is
    answered `400`.

  A new `StreamableHTTPServerTransport` then serves the request on an instance from the pool.
- **The instance pool.** A request without a `state_handle` gets an instance of its own, disposed
  after its request; a call in it that would create state is refused `long_session_required`. One
  that names a `state_handle` — in the `x-mcp-state-handle` header, else a `tools/call`'s
  `state_handle` argument — is routed to the instance of that open long session, checked at routing
  and again at its turn; a handle naming no open long session gets `state is not available`,
  never a new instance. An instance is kept only while its long session is open (26.5.1). It goes back to the pool only after
  `idle()`. Each handle is unique among those the pool holds.
- **The declared `state_handle`.** Each instance is built with `stateHandleArgument: true`: every
  tool's input schema gets an optional string `state_handle` (a tool declaring its own keeps it),
  taken out of the arguments before a handler that did not declare it. Every tool's `inputSchema`
  is a `z.object(...)`, and the handle is added to it with `.extend`, so a tool of yours gets it
  as the server's own do.
- **The long session.** Each instance carries a `LongSession` state part; the tool sets of
  `@mcp-abap-adt/lib/tool-set` give the `http` transport `SessionOpen` / `SessionClose` (compact:
  `HandlerSession`; `streamableHttpSurface` lists what HTTP adds). Open holds the instance in the pool; once a close call's answer is
  written the pool takes the instance out of its index and runs lib's `closeInstance` on it (every
  owned connection logged off — awaited to the logoff's answer, no timer —, an open batch dropped,
  the MCP server closed), outside its routing; `stop()` and the shutdown await a close still
  running.
- **Leaving the pool.** An instance that leaves the pool — nothing held after its request, the
  idle bound, shutdown; a long session's close is the instance close above —
  goes through the awaited `dispose()` and then the terminal
  close. One whose undo failed is kept for a retry (it has not left); when it leaves, the terminal
  close runs whatever the retry answered. After the idle bound's stop a pooled instance's
  connections are closed even when the undo failed.
- **A dropped request** closes nothing and ends no call: each instance is built with
  `transportCloseEndsSession: false`, so the request transport's close aborts no call signal — an
  admitted call waiting for its connection, its system lookup or its turn in the order, or
  running, runs to its end, its tool once — and its instance leaves the pool as above (after its
  work when it holds nothing; a pooled instance at its state's end).
- **The 2026-07-28 era** (`protocol`, absent `'auto'`; `'legacy'` serves every POST as before).
  The era is decided per POST from its body (`postEraOf`, `server-runtime/src/http/modernRoute.ts`):
  a body is modern when its method is `server/discover` or its `_meta` claims a version; anything
  else is served exactly as before, the instance told `setRequestEra('legacy')` on every POST. A
  claim of another version is `-32022` in band (HTTP `200`), before any header is read; a JSON-RPC
  batch holding a modern element is `400` `-32600`. A modern request then needs the binding's
  headers (`bindingFault`): `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method` equal to its method,
  and `Mcp-Name` equal to `params.name` (`tools/call`, `prompts/get`), `params.uri`
  (`resources/read`) or `params.taskId` (`tasks/*`), plain or as a `=?base64?…?=` sentinel
  (`decodeMcpName`); a fault is `400` `-32020` in fixed words that echo no value sent. A modern
  POST does not go through `StreamableHTTPServerTransport` (SDK 1.32 refuses the `2026-07-28`
  header):
  - `server/discover` is answered from a fresh instance built like a call's, never pooled and
    closed after the answer, without `x-sap-*` headers;
  - `tasks/get`, `tasks/cancel` and `tasks/update` are routed by the task id alone to the instance
    whose call started the task (`InstancePool.recordTask` / `taskInstance`), and answered from its
    `scriptRunTasks()` without taking its turn — no `x-sap-*` header, no state handle, no SAP call;
    the long session checks the task, and an unknown task and a task of an ended session answer
    the same `-32602`;
  - any other message goes through the pool as before (the headers, `state_handle`, the lease), on
    a one-exchange transport (`ExchangeTransport`) behind the shim (`ModernEraShim`, era
    `'modern'`, `onTaskCreated` recording the task's route); its answer is written as JSON (a
    notification: `202`), then the exchange is closed, so the instance can be connected again.

  A task's route goes with its instance: a long session's close, the idle bound, an eviction, the
  shutdown. A run `StopScript` discarded keeps its route: the owner keeps a trace per discarded
  run (`ScriptRunOwner.discardedTask`: the handle, the session's store it was discarded under and
  the task's times, never the result), checked by the caller's session as a held run is, so
  `tasks/get` answers it `cancelled` with `DISCARDED_TASK_WORDS` as `statusMessage` until the
  session ends; a trace goes once its session is no longer live (checked at every use of the
  traces and at a session's cut). No timer, no limit. A `tasks/*` counts as a call for the idle bound.
- **Shutdown** (`beginShutdown()`, `stopListening()`, `releaseConnections()`, driven by lib's
  `installTransportShutdown`): the pool stops admitting (`503`) in the latch's tick, the listener
  closes, every connection of the process is logged off at once and every running tool
  interrupted (`logOffAtOnce`; no state undo, no tool awaited), then the client connections left
  are closed; exit `0`. `stop()`, for an embedder, is the pool's own shutdown instead: the
  requests awaited, every instance's state undone, then logged off, what could not be undone
  reported by ordinal.

### The consumer's connection (`@mcp-abap-adt/lib`)

An application that has its own connection hands it to `HandlerExporter`:

```typescript
exporter.registerOnServer(mcpServer, () => connection); // used as given
```

The connection is used exactly as it is. The library does not build a credential, wrap the
connection or call `connect()` on it, and every tool call works on it; its lifetime is the
application's. A server instance (a `BaseMcpServer` subclass) that holds a connection the host gave
takes it as `{ kind: 'injected', connection }` (`ConnectionContext`), with an optional `system`: it is
read only when `getBaseUrl()` answers `undefined` (RFC), and names the system of the connection's
background runs. Without it such a connection's background runs are refused
`background_runs_unavailable` ("… the connection the host gave answers no URL, and the host stated no
`system` …"); give two systems two keys, since runs are kept per system, client and user. A consumer
that gives credentials per request builds a server instance per request with its connection.
Alternatively it mounts `StreamableHttpServer` on its own app (the `app` option),
where the header rules above hold.

#### The long session (`stateHandleArgument` and `longSession`)

An embedder whose instances last one request each — its own Streamable HTTP host, say — gives the
model the long session as the `http` transport does for its pooled instances (26.5.6):

```typescript
import { closeInstance, HeldLocks, LongSession } from '@mcp-abap-adt/lib/embeddable';

// The options a `BaseMcpServer` subclass passes to its base constructor. The registry
// it serves must hold the session tools: the `http` tool sets carry
// SessionOpen / SessionClose (compact: HandlerSession).
const options = {
  systemType: 'onprem',
  stateHandleArgument: true,                              // every tool declares `state_handle`
  longSession: new LongSession(),                         // this instance's alone
  heldLocks: new HeldLocks({ routedByStateHandle: true }), // its refusals name `state_handle`
  transportCloseEndsSession: false,                       // a transport per request
};

// Before each request is dispatched: whether it carried a handle
// (the `x-mcp-state-handle` header, or the `tools/call`'s `state_handle`).
server.useRequestHandle(handle !== undefined);
```

- **What the instance does.** `stateHandleArgument: true` adds an optional string `state_handle` to
  every tool's input schema (a tool declaring its own keeps it as declared); it reaches no handler
  that did not declare it. With a `LongSession`, `SessionOpen` (compact `HandlerSession`
  `action: 'open'`) opens the session and answers the instance's `state_handle` (`stateHandle`); a
  call that creates state on a request that carried no handle is refused `long_session_required`,
  nothing sent; `SessionClose` asks for the instance's close (`closeAsked()`). Absent, both options
  change nothing: the instance is its long session, as before.
- **What the host does** — the instance routes nothing, as the `http` transport's pool does it for
  its own:
  - reads the request's handle: the `x-mcp-state-handle` header first, else the `tools/call`'s
    `state_handle` argument;
  - routes a request with a handle to the instance whose `stateHandle` is that handle and which is
    `inLongSession()`, re-checked at its turn (the handle may rotate when the state ends); a tool
    call whose handle names none is answered by the host itself as a tool error, `state is not
    available`, with no instance made; one request at a time per instance;
  - states on the instance, before the request is dispatched, whether it carried a handle
    (`useRequestHandle(handle !== undefined)`; `false`, the default, refuses a call that creates
    state);
  - after the request, once `idle()` resolved: an instance whose `closeAsked()` is `true` leaves
    the routing at once and is closed (`closeInstance(server)`); one that is `inLongSession()` is
    kept under its `stateHandle`; any other is let go (`closeInstance(server)`);
  - gives each instance its own injected connection — the long session's SAP session — and ends it
    itself: `closeInstance` never closes an injected connection (it is the host's), so after closing
    an instance the host logs that connection off (`disconnect()`), which ends the SAP session and
    with it anything SAP still holds on it (a lock left by a failed unlock included).
- **`HeldLocks({ routedByStateHandle: true })`.** Give each instance its own: a lock refusal then
  tells the caller to send the session's `state_handle`, as the `http` transport's instances do.

#### Fresh connections

Some operations need an ABAP session of their own:

- `CreatePackage` (high, and compact's `HandlerCreate` PACKAGE) and compact's `HandlerLock`
  PACKAGE over RFC;
- the high `DeletePackage` with `force_new_connection`;
- a debug session's own connections.

A package can be saved only once per ABAP session (PAK/058), which is why these cannot share the
caller's session. Such a fresh connection never comes from the injected connection's
configuration.

- **Where a fresh connection comes from** (`openFreshConnection`, `src/lib/packageSessions.ts`) is
  decided from a registry keyed by the connection object:

  | The connection | A fresh one comes from |
  |---|---|
  | built by the server (`createAbapConnection`: a destination, `x-sap-*` headers, a `SapConfig`) | the factory's record: the same settings and the same credential object |
  | injected, with `freshConnection` | `await freshConnection()`: the consumer's factory, called with no argument |
  | injected without it, or set through `setAbapConnectionOverride` | refused with `fresh_connection_unavailable`: "This operation needs an ABAP session of its own; the connection was given by the host, which supplied no fresh-connection factory (`freshConnection`)". Nothing is sent. |

  The registry is a `WeakMap`, so a connection the host drops is not kept. The latest injection of
  a connection object decides: a second server instance given the same object without
  `freshConnection` clears the earlier factory.
- **Ownership passes to the server**. Once the factory returns a connection, the server
  treats it exactly like one it built:
  - it calls `connect()` on it, and if that fails it closes it and answers the failure. The same
    holds for a fresh connection the server builds from its record;
  - it holds it for the operation, or under the package lock's handle until the unlock;
  - it closes it with `disconnect()` when the operation, the lock or the debug session ends, and a
    failed close is logged in fixed words.

  What the consumer keeps is what it built into the connection: its credential.
- **The factory receives no signal.** A fresh connection is made inside a started tool, which runs
  to its end, and nothing in the chain takes a signal (connection 16). A package lock's connection
  and a debug session's connection outlive the request that opened them.
- **`DeletePackage` no longer falls back** to the caller's connection when no fresh connection can
  be had. The refusal is the answer, never a delete on the session the caller asked to avoid.

## Tools: handlers, groups and tool sets

A handler takes the context the wrapper built and the tool's arguments:

```typescript
interface HandlerContext {
  connection: IAbapConnection;
  logger?: ILogger;
  state?: InstanceState;               // what the instance holds between calls
  debugger?: () => DebuggerInstance;   // the instance's debugger, created on first use
}

export async function handleCreatePackage(context: HandlerContext, args: CreatePackageArgs) {
  const { connection, logger } = context;
  return answer(
    { tool: 'CreatePackage', detail },
    () => createAdtClient(connection, logger).getPackage(/* … */).create(/* … */),
    project(detail, terseWrite),
  );
}
```

- **Registry and groups.** `IHandlersRegistry` is the registry a server takes;
  `CompositeHandlersRegistry` is the one built from handler groups (`IHandlerGroup`:
  `getName()`, `getHandlers()`, each entry `defineTool(TOOL_DEFINITION, handler)` — the
  definition with its zod schema, and its `call(context, args)`). The groups are
  `ReadOnlyHandlersGroup`, `HighLevelHandlersGroup`, `SystemHandlersGroup`,
  `SearchHandlersGroup` and `DebugHandlersGroup` (`LowLevelHandlersGroup` is gone since 19.0.0).
- **Tool sets.** A binary is handed its family's two sets, a `ToolSets` (`@mcp-abap-adt/lib/tool-set`: `coreToolSets`,
  `compactToolSetsOf(…)`): `ro` and `rw`, of which `--set` chooses one, the TOOLS section of its help (`toolsHelp`) and
  its removed `--exposition` (`expositionRemoved`). A `ToolSet` is its groups and whether it serves background runs and
  script runs. `fullToolSet` (`rw`) covers readonly, high, debug,
  search, background runs and, on stdio, the leftover sessions; `fullReadOnlyToolSet` (`ro`) the same
  without high: it changes no development object, and it runs and debugs code; `compactToolSetOf({ readOnly, data, modify })`
  is the compact facade's, `compactReadOnlyToolSetOf({ readOnly, data, run })` its `ro`: the read-only half, the
  debugger, and the runs where `run` is given. The
  transport is a set's other dimension: `groups(context, transport, served)` builds the
  leftover-session group for `'stdio'` only, and `registryOf(toolSet, transport, served)` builds the
  registry. `served` (`ServedTools`, `{ dataTools }`, required) adds the data tools —
  `DataHandlersGroup` (`GetSqlQuery`, `GetTableContents`), compact `compactDataEntries`
  (`HandlerGetData`) — only when the binary was started with `--enable-data-tools`; off by default
  (SAP API Policy FAQ v1.3, Q33; whether to enable them is the customer's decision).
- **Embedders.** `HandlerExporter` hands the data tools out only with `includeData: true`;
  `CompactReadOnlyHandlersGroup` serves no `HandlerGetData`, `CompactDataHandlersGroup` does.
  `HandlerExporter` hands out the abapGit tools only with `includeAbapGit` (`true`: all,
  `'reads'`: the reads; since 26.5.4), and admits every call on its own paths with the server's
  admission (`admitAbapGitCall`), its `abapGitEndpoints` and `abapGitRestrictions` options; a
  `createRegistry()` registry handed to a server is admitted by that server
  ([HANDLER_EXPORTER](../../../docs/architecture/HANDLER_EXPORTER.md#what-is-listed)).
- **Availability.** A tool is registered only if its `available_in` includes the instance's
  system type: the `systemType` option, else `SAP_SYSTEM_TYPE` — not required by lib (an
  embedder or `HandlerExporter` constructs without one); the binaries require it
  (`@mcp-abap-adt/responsible-rules`' `SYSTEM_TYPE_ROW`): stdio and the http binaries do not
  start without one, stdio's inspection-only mode included. A base server with none stated (an
  embedder's own transport host) filters nothing — every tool of its set is listed, no `cloud`
  default — and refuses every call that would reach the system (`system_type_required`).

### Structured answer delivery

`BaseMcpServer` accepts `structuredContent?: boolean`
(default false). The switch is applied at the SDK registration boundary: off
omits both the listed `outputSchema` and returned `structuredContent` over MCP.
On pairs the variant/access-narrowed schema with its structured result, including
explicit background, envelope and batch acknowledgment arms where served. Admission,
direct handler calls, recording, background storage and script dispatch keep both
channels internally, preserving the legacy content and error flag. A registry
exported by `HandlerExporter.createRegistry()` follows the receiving server's
option; `HandlerExporter.registerOnServer` follows the exporter's option. Library
hosts set these options explicitly, without an environment lookup.

An entry from `getHandlerEntries()` exposes the intrinsic Zod `outputSchema`
when defined, regardless of delivery; import `outputJsonSchema` and
`scriptEligible` from `@mcp-abap-adt/lib/handlers` or the root package. A script
receives `{ content, structuredContent?, isError? }` through the same admission
and call path, not through SDK registration. See
[handler contracts](../../lib/handlers/README.md#structured-answers).

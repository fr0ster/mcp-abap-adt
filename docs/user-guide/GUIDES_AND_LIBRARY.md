# Guides and the script library

A server can serve read-only resources beside the ones a session writes: guides on what to call and
how (`mcp-abap://guide/…`) and a library of ready scripts (`mcp-abap://library/…`). Each comes from a
*resource provider* registered on the server (lib's `resourceProviders`). The model reads them the
way it reads any resource, and runs a library script by its URI, so the script's code never has to
enter its context.

## How the model finds things

The model has three ways in, and needs no tool list to use them.

- **The server's instructions**, sent once at initialize. The first line says where resources are:
  `ListResources` lists them, its `query` keeps those whose URI or description holds every word,
  `ReadResource` reads one, and the run tool (`RunScript`; `HandlerScriptRun` on the compact
  binaries) runs a script by its URI (`script_uri`). Each provider adds its own lines after it, for
  example where the guides' index is. The instructions are fixed when the server starts: they name
  no tool the access configuration might deny. What a server actually offers is in the guides.
- **`ListResources` with a `query`.** The listing holds the session's resources, then every
  provider's entries (`scope` `provider`). Words in `query` narrow it, case-insensitively, against
  each entry's URI and description: `ListResources({ query: "guide" })`.
- **Native MCP resources.** A client that shows resources itself reads them with the protocol's own
  `resources/list` and `resources/read`, which answer what `ListResources` and `ReadResource`
  answer. See below.

A provider's resources are never written or discarded: `DiscardResource` of one answers
`resource_not_available`, and a write always gets a URI of the store's own.

## Native resources

`resources/list` answers one entry per resource: its `uri`, `name` (the URI again — resources carry
a description, not a name), `description` and `mimeType`. `resources/read` answers the resource's
text and MIME type. There is no subscription and no paging. A URI nobody serves answers MCP's
"resource not found" (`-32002`).

The two methods follow the access configuration: `resources/list` is served only where
`ListResources` is one of the model's tools, and `resources/read` only where `ReadResource` is. A
server that denies the tool answers the method "method not found" (`-32601`), so the protocol is
never a way around a deny.

A provider may serve a URI it does not list. A library script, for example, appears only in its
group's description, not in the listing, and `resources/read` of its URI still returns it, as
`ReadResource` does.

### On stdio: everything the session reaches

On the stdio binaries the process is one session, and the native methods are answered inside it:
the resources the session wrote, then the providers' entries, exactly as `ListResources` lists them.
An embedded server serves the session's resources natively only where its host opts in.

### Over Streamable HTTP and SSE: the providers only

Over Streamable HTTP a session is named only by its `state_handle` (the long session `SessionOpen`
opens). The server keeps no session of its own between requests, so a request that carries no
handle reaches no session's state. The protocol's `resources/list` and `resources/read` have no
place for a handle, so the server does not take one from them, not even from an
`x-mcp-state-handle` header: there the native methods serve the providers' entries alone — no
resource a session wrote, the session's or a global one. SSE does the same. The written resources
stay where they always were: `ListResources` and `ReadResource` with the `state_handle`.

## For embedders

`BaseMcpServer` sends the instructions and serves the native resources itself. An embedder with its
own `McpServer` uses `instructionsFor` and `registerNativeResources` from
`@mcp-abap-adt/lib/embeddable`, or `HandlerExporter`'s `instructions()` and
`registerNativeResources(server, transport)`: see [the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md).

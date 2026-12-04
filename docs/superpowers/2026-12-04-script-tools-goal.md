# Goal: script runs on every channel an embedder serves, its own tools included

## Goal

An embedder offers a model's scripts on every channel it serves the tools on — an MCP server
(`EmbeddableMcpServer`), its own agent that calls handler entries itself
(`HandlerExporter.getHandlerEntries()`), a plain `McpServer` (`registerOnServer`) — with the
same three tools and the same behaviour. Which tool a script may call is the embedder's
decision, through a strategy; the library ships a default that applies the exporter's own rules.
A script may also call the embedder's own tools, which the embedder runs.

## Why

Script runs (26.2.0) are served where a `BaseMcpServer` hosts the session: its admission path
decides and executes each call. A channel without such a server — an embedder's agent calling
the exported handlers directly — has no script tools at all, so the same model gets scripts on
one channel and not on another. And a script reaches only the library's tools: an embedder's own
tools, including the ones its own registry registers, are out of a script's reach.

## What changes

- **A strategy decides which tool a script may call.** A contract the embedder implements answers,
  for a tool of the library and its arguments and the caller, whether a script may call it, and
  in words why not. The library ships a default implementing the exporter's rules (its entries,
  its denied actions, its access checks, the table of tools a script may call). The embedder
  plugs its own where its channel has its own policy.
- **The library executes its own tools.** A call the strategy admits runs through the exporter's
  entry on a connection the run owns, as a script's call runs in a server: one call in flight,
  stopped by StopScript, the answer the tool's MCP result as it is.
- **The embedder's own tools.** The same strategy may list the embedder's tools (their names and
  input schemas, for the caller) and run them: a script calls them by name like any other tool,
  and the embedder executes each call, with the run's stop as an abort signal. A name of the
  embedder's that is also a library tool's refuses the run's start, in words.
- **One place to configure.** The exporter takes the strategy and the process's owner of script
  runs; `getHandlerEntries()`, `registerOnServer()` and `createRegistry()` then hand out the
  script tools, and a server given that registry serves them with the same strategy. The server's
  own option of 26.2.0 is deprecated.

## Holds throughout

- A script never reaches more than the strategy admits; without a strategy no channel offers
  script tools from the exporter.
- The caller handed to the strategy is the SAP user the run's connection authenticates as (its
  system and client), as for the server's own runs; possession of a handle is never authorization.
- Everything 26.2.0 guarantees for a run stays: its own connection and locks, no timeouts, no
  step or memory limits, the JSON rule for results, the run ending by its result, StopScript, its
  session's end or the host's shutdown.
- The library writes no policy of the embedder's: it neither guesses what an embedder's channel
  offers nor executes an embedder's tool itself.

## Scope

- `HandlerExporter` (all three paths), `EmbeddableMcpServer` given an exporter's registry, the
  contract and its default in the library, the script-runs owner as in 26.2.0.

## Out of scope

- Portable builds (they serve no script runs).
- A tool from another MCP server reached by the library itself: an embedder that wants it
  implements its own tools' part of the strategy over its own MCP client.

## Decided

- The server option `EmbeddableMcpServer.scriptRuns` (26.2.0) is deprecated in favour of the
  exporter's: it keeps working for an embedder that states it, and the docs and its JSDoc point
  to the exporter's option.

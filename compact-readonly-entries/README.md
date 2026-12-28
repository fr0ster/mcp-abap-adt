# @mcp-abap-adt/compact-readonly-entries

Compact read-only tools that change nothing: 17 by default, 18 with the data tool `HandlerGetData` on (`--enable-data-tools`).

`HandlerRead` (its history parts `versions`, `version_source` and `version_diff` included) and `HandlerSearch` are part of this read-only group. See [Compact repository reads](../docs/user-guide/COMPACT_REPOSITORY_READS.md).

> **A library, not a server.** To run the compact server, install [`@mcp-abap-adt/compact`](https://www.npmjs.com/package/@mcp-abap-adt/compact) (`mcp-abap-adt-compact`); with `--set ro`, its default, it serves these tools beside those that run and debug code; see [Installation variants](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/INSTALLATION.md#installation-variants).
>
> **Renamed in 19.0.0** from `@mcp-abap-adt/compact-readonly`, so it is not taken for a server. The exports are unchanged.

## What compact is

A different decomposition of the same ABAP ADT surface: the **operation** is the
tool and the object moves into the arguments. Where the object-oriented surface has
`CreateClass`, `CreateDomain`, `CreateDdl` and so on, compact has one
`HandlerWrite` `create` with `object_type`. A few dozen tool schemas instead of hundreds.
Each `object_type` enum, and each tool's description, is the declared system type's: its
members are those the system type's ADT type table serves (22.0.0) — on cloud the writes offer
no `PROGRAM` and no `INCLUDE` — and a member outside them is refused naming the list, before
anything is sent.

It exists for a host that **cannot build a retrieval pipeline of its own** — a small
context, no tool-RAG, no way to select tools per request — and must still drive ABAP
through MCP reliably. A consumer that does select per request has no use for it and should take `@mcp-abap-adt/lib` instead.

## Why two library packages

Capability is decided by what you import, not by a flag a caller can pass. A tool
list assembled from `@mcp-abap-adt/compact-readonly-entries` has **no route to a write
handler in its module graph** — asserted against the graph, not against a list of
names, in `compact/src/__tests__/compactCapabilitySplit.test.ts`. The read-only
half depends on `@mcp-abap-adt/lib/handlers/read`; the modifying half on
`@mcp-abap-adt/lib/handlers/write`.

Note what this is not: both halves depend on `@mcp-abap-adt/lib`, so this is not a
smaller install, and it is not a sandbox — code that deliberately reaches into
`lib` can still call anything. It is a facade that offers no way to write.

## The routes entry point

`@mcp-abap-adt/compact-readonly-entries/routes` exports the read routes `HandlerRead`'s object
parts dispatch by: `compactSourceEntries` and the part routes (`includePartRoute`, `typeGroupPartRoute`,
`mainProgramsRoute`, `transportRoute`, `tableTypeRoute`), each with the definition of the tool it
calls, and the calls kept under their earlier names (`compactSourceRoutes`, `readIncludePart`,
`readTypeGroupPart`, `readMainPrograms`, `readTransport`, `readTableType`).
`compactReadRouterMap`, the map `HandlerRead`'s object parts dispatch through, is **read-only from
26.5.12**: typed read-only and frozen, so the routes `HandlerRead` calls are the ones its `listing` is
walked from. A consumer that replaced an entry of it wraps `HandlerRead` instead.

## Licence

Apache-2.0. See LICENSE.

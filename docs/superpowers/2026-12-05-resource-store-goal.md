# Goal: resources follow the rules of server state

## Goal

A resource a caller writes is state the server keeps for that caller. It lives by the same rules
as every other piece of server state: it stays until its owner discards it, the server process
ends, or the operator removes it from the disk; its owner can list what it holds and discard any
of it; and what one owner keeps cannot stop another owner from keeping anything. Resources kept
on disk are read only as what the store wrote, inside the directory the operator named.

## Why

Resources (26.5.0) break three rules every other kind of state the server keeps already follows:

- **Nothing expires on the server's clock.** A resource kept in memory disappears an hour after
  it was written, whatever its kind. A script or checkpoint saved without `MCP_RESOURCE_DIR` is
  lost while its owner still relies on it.
- **A limit is per owner.** The memory store refuses a write when the whole process holds 1,024
  resources or 64 MiB, so one owner can fill it and every other owner's write is refused.
- **Forgotten state does not pile up.** The disk store has no limit, and no owner can list or
  discard a resource, so every write stays on disk for good.

And a stored record is read whole before anything checks it: a damaged or oversized file is
loaded into memory before it is refused.

## What changes

- **No expiry.** No resource ends by time. A resource ends when its owner discards it, when the
  process ends (memory), or when the operator removes it (disk).
- **The owner can list and discard.** A tool lists the caller's own resources (URI, kind, MIME
  type, size); a tool discards one of them. Both follow the tool policy and ownership as
  `ReadResource` does: an unknown URI and another owner's URI get the same answer.
- **A limit per owner, not per process.** The number of resources one owner holds is bounded,
  in memory and on disk alike; a write past it is refused, naming the bound and how to free a
  place (discard). One owner's resources never count against another's.
- **A stored record is checked before it is read.** A record on disk is opened only as a regular
  file inside the store's directory, not through a link, and is read no further than the largest
  record the store can write; anything else is not available.
- **The docs say what holds.** The user guide's resource section states the lifetime, the
  per-owner bound, listing and discarding, and the disk layout; the access-restriction guide
  describes how an allowlist narrows a compact tool's forms (left over from 26.4.1).

## Holds throughout

- Possession of a URI is not authorization: every call checks the owner.
- No timer, TTL or expiry anywhere in the store.
- The storage directories are the operator's (process variables), never a tool argument.
- A resource is never read or written outside the directory the operator named.
- Inline scripts, `script_uri` runs and the operator's script catalog (`MCP_SCRIPT_DIR`) behave
  as in 26.5.0.

## Scope

- `@mcp-abap-adt/server-runtime`: the memory and file stores.
- `@mcp-abap-adt/lib`: the store contract (`IResourceStore`), the resource tools and their group.
- Docs: `docs/user-guide/SCRIPT_RUNS.md`, `docs/user-guide/ACCESS_RESTRICTIONS.md`, the
  embedder architecture doc, CHANGELOG.
- Tests that prove each rule, including the access-policy parity cases the 26.4.1 review found
  missing (direct, script and background calls under one mixed policy).

## Out of scope

- Moving transfers to disk, sharing resources between owners, or a quota by bytes on disk.
- The operator's script catalog's own contents and permissions.

## Open questions

- The bound per owner: a fixed number stated in the docs, as script runs keep 16 per owner, or
  a number the operator sets with no default.
- The size of one resource (4 MiB today) and the memory store's total: whether they stay the
  server's numbers, or become the operator's.
- Release: 26.5.1 as a fix of 26.5.0's design (two tools added to restore the rules), or 26.6.0.

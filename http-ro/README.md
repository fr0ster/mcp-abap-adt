# @mcp-abap-adt/http-ro

The read-only MCP server for SAP ABAP ADT over **Streamable HTTP**:
the `mcp-abap-adt-http-ro` command. **The binary fixes the tool set** (19.0.0): there is no `--exposition`;
installing this package is how you choose the tools that change nothing.

It is [`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the read-only tool set (`fullReadOnlyToolSet` of `@mcp-abap-adt/lib/tool-set`) and nothing else: the same options, credentials, failures and shutdown as `mcp-abap-adt-http`; only the tools differ. It depends on no other server package (not on `@mcp-abap-adt/http`, not on `@mcp-abap-adt/core`).

## The tools

- the **readonly** tools — `Get*`, `List*`, `ReadTransport*`: the read operations of every object type, one `Get<Type>` per type (`part: source | metadata` where the type has a source), the reads of a class's local includes (`GetLocalDefinitions`, `GetLocalTypes`, `GetLocalMacros`, `GetLocalTestClass`), the per-type syntax checks (`Check<Type>`) and version history (`Get<Type>Versions`, `…VersionSource`, `…VersionDiff`), `ListServiceBindingTypes`, `ValidateServiceBinding` and the memory snapshot reads (`MemorySnapshotList`, `…Get`, `…Delta`) — the same tools as `mcp-abap-adt`;
- the **system** tools — where-used, type and object information, the object outline and
  structure, dumps, profiler traces and their analysis, and the ABAP Test Cockpit
  (`RunATC`, `GetATCRunStatus`, `GetATCFindings`, and the stored results:
  `ListATCResults`, `GetATCResult`);
- **search** (`SearchObject`);
- the background-run tools of the long reads (`GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun`): a long read called with `background: true` runs in the background and is read, listed and cancelled by them (without it, the call answers its result);
- the **long session** (`SessionOpen`, `SessionClose`): an instance and its SAP connection kept
  for every call carrying the `state_handle` open answers, until close or the idle bound
  ([`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http#held-state-and-the-long-session)).
  Every tool declares the optional `state_handle` argument.

140 tools in all (the data tools aside; listed against an on-premise system; `--system-type` leaves out what a system does not offer). **Not here:** the high tools (create, update, delete, activate), the class and program runs, the trace schedule and the debugger — those are
`mcp-abap-adt-http`'s ([`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http)).

**Nothing here changes the system.** No tool of this binary runs code or changes data: the class
and program runs (`RuntimeRunClass`, `RuntimeRunProgram`) and the profiler trace parameters they run
under (`RuntimeCreateProfilerTraceParameters`) are `mcp-abap-adt-http`'s, since the code a run executes can
change data. The ATC run stays: a check run changes nothing.

**No leftover-session tools, no session files (19.0.0).** One server holds the sessions of many
users, so it writes no runtime session file and serves no leftover-session tool; those are the
stdio binaries' (they list, the full ones log off too, and a stdio process takes up its destination's one leftover session at its start). Resuming a SAP session here is yours to do if you hold what it takes;
otherwise SAP ends it on its own timeout, which releases its locks: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#stdio-leftover-sap-sessions-of-a-killed-process).

## Running it

```bash
npm install -g @mcp-abap-adt/http-ro
mcp-abap-adt-http-ro --host=127.0.0.1 --port=3000 --system-type=onprem
mcp-abap-adt-http-ro --help        # every option, from this binary's table
mcp-abap-adt-http-ro --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it, or a
config file's `exposition`, stops the start with a sentence naming the binary that serves what you
asked for — for example `--exposition=high` names `mcp-abap-adt-http` (`@mcp-abap-adt/http`).

**Credentials** come only from each request's `x-sap-*` headers — `x-sap-url`, `x-sap-client`, and `x-sap-jwt-token` or `x-sap-login` with `x-sap-password`; nothing is stored, shared or cached across requests. A request without them is answered `400`; so is one carrying `x-mcp-destination` (destinations are served only over stdio). No auth broker, no stores: `@mcp-abap-adt/auth-broker` and `auth-stores` are installed with `server-runtime` and never loaded.

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
from 18.x: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#every-binary---exposition-is-gone--the-binary-fixes-its-tool-set).

## Licence

AGPL-3.0-only. See LICENSE.

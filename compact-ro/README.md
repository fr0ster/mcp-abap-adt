# @mcp-abap-adt/compact-ro

The read-only compact MCP server for SAP ABAP ADT over **stdio**:
the `mcp-abap-adt-compact-ro` command. **The binary fixes the tool set** (19.0.0): there is no `--exposition`;
installing this package is how you choose the tools that change nothing.

It is [`@mcp-abap-adt/core`](https://www.npmjs.com/package/@mcp-abap-adt/core)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the read-only compact tool set (`compactReadOnlyToolSetOf` of `@mcp-abap-adt/lib/tool-set` over the half that changes nothing) and nothing else: the same options, credentials, failures and shutdown as `mcp-abap-adt-compact`; only the tools differ. It depends on no other server package (not on `@mcp-abap-adt/core`).

## The tools

- the **18 compact tools that change nothing**, one per operation with the object in
  `object_type`: `HandlerGet`, `HandlerGetPartial`, `HandlerGetData` (a data
  tool: served only with `--enable-data-tools`, off by default),
  `HandlerValidate`, `HandlerCheckRun`, `HandlerDeletionCheck`, the unit-test and CDS unit-test status and result, the
  profiler list and view, the dump list and view, the service-binding type list and validation;
  and `HandlerSystem`, the system-wide reads by `action` (source search, object search,
  where-used, package tree, transports, ATC findings and results), and `HandlerAbapGitGet`, the abapGit reads
  (repositories, an external repository, modified objects, staging, checks, a file, the error log)
  (from [`@mcp-abap-adt/compact-readonly-entries`](https://www.npmjs.com/package/@mcp-abap-adt/compact-readonly-entries));
- the **leftover-session list** (`HandlerLeftoverSessionList`): the SAP sessions a killed server
  process left open, only the caller's own. Their logoff (`HandlerLeftoverSessionLogoff`)
  releases every lock a session holds, so it is `mcp-abap-adt-compact`'s;
- the **background-run tools** (`HandlerBackgroundRunGet`, `HandlerBackgroundRunList`, `HandlerBackgroundRunDiscard`): a long read called with `background: true` runs in the background and is read, listed and cancelled by them (without it, the call answers its result);
- **`HandlerBatch`** (`action: 'begin' | 'end' | 'answers'`): batch mode.

22 tools in all (one more, `HandlerGetData`, with `--enable-data-tools`) (listed against an on-premise system). No create, update, delete, activate, lock, unlock, unit-test run, trace schedule, profiler run or leftover-session logoff
is in the tool list at all, so a client cannot call one; nor the four debugger tools — those are `mcp-abap-adt-compact`'s ([`@mcp-abap-adt/compact`](https://www.npmjs.com/package/@mcp-abap-adt/compact)).

## Running it

```bash
npm install -g @mcp-abap-adt/compact-ro
mcp-abap-adt-compact-ro --env-path=./mcp.env --system-type=<onprem|cloud> # a .env written by mcp-auth (or --mcp=<destination>)
mcp-abap-adt-compact-ro --help        # every option, from this binary's table
mcp-abap-adt-compact-ro --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it, or a
config file's `exposition`, stops the start with a sentence naming the binary that serves what you
asked for — for example `--exposition=rw` names `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`).

**One destination per process** through the auth broker, exactly as `mcp-abap-adt`: a service key, a session, an `--env` file, the browser login. It connects to the ABAP system over HTTP (basic or JWT), RFC (basic) or SNC (passwordless, over RFC); **RFC and SNC need the SAP NW RFC library when the server runs** — SAP GUI's 64-bit `sapnwrfc.dll` on Windows, else the SAP NW RFC SDK; the RFC module comes prebuilt for Linux x64 (glibc), Windows x64 and macOS ARM64 (see [RFC Setup](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/RFC_SETUP.md)).

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
from 18.x: [MIGRATION-19.0](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/MIGRATION-19.0.md#every-binary---exposition-is-gone--the-binary-fixes-its-tool-set).

## Licence

AGPL-3.0-only. See LICENSE.

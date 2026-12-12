# @mcp-abap-adt/tiny-ro

The read-only tiny MCP server for SAP ABAP ADT over **stdio**: the `mcp-abap-adt-tiny-ro` command.
**The model sees a fixed, small list of tools** — the script runs and the resources —
and reaches the read-only ABAP ADT tools through the scripts it runs.

It is [`@mcp-abap-adt/core`](https://www.npmjs.com/package/@mcp-abap-adt/core)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the tiny set `tinyReadOnlyToolSet` of `@mcp-abap-adt/lib/tool-set`: `fullReadOnlyToolSet`'s tools under a fixed model ceiling. The same options, credentials, failures and shutdown as `mcp-abap-adt`; only what the model sees differs. It depends on no other server package.

## The tools

**The model's list is fixed:** `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`, `ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`. No `--allow-actions` or `--deny-actions` entry adds a tool to it or removes one from it.

**Scripts reach the set:** the tools of [`mcp-abap-adt-ro`](https://www.npmjs.com/package/@mcp-abap-adt/core-ro) — its script-eligible tools: the readonly tools (with system and search), not the background-run tools; nothing that changes the system, so a script's write is refused. `--allow-actions`, `--deny-actions` and `--default-action` decide which of them a script may call, with the usual syntax and precedence.

**No script-only list.** `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and a config file's `restrictions.script-only-actions` (an empty one included) stop the start: the model sees only the script and resource tools here.

**No prompts.** The MCP prompts call ADT tools the model does not see, so none is listed.

## Running it

```bash
npm install -g @mcp-abap-adt/tiny-ro
mcp-abap-adt-tiny-ro --env-path=./mcp.env --system-type=<onprem|cloud> # a .env written by mcp-auth (or --mcp=<destination>)
mcp-abap-adt-tiny-ro --help        # every option, from this binary's table
mcp-abap-adt-tiny-ro --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it stops the start with a sentence naming the binary that serves what you asked for.

**One destination per process** through the auth broker, exactly as `mcp-abap-adt`. It connects to the ABAP system over HTTP (basic or JWT), RFC (basic) or SNC (passwordless, over RFC); **RFC and SNC need the SAP NW RFC library when the server runs** (see [RFC Setup](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/RFC_SETUP.md)).

The tiny binary whose scripts also write, run and debug: [`mcp-abap-adt-tiny`](https://www.npmjs.com/package/@mcp-abap-adt/tiny). Every tool to the model: [`mcp-abap-adt-ro`](https://www.npmjs.com/package/@mcp-abap-adt/core-ro).

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
scripts: [Script runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md).

## Licence

AGPL-3.0-only. See LICENSE.

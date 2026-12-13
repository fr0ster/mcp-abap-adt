# @mcp-abap-adt/tiny

The tiny MCP server for SAP ABAP ADT over **stdio**: the `mcp-abap-adt-tiny` command.
**The model sees a fixed, small list of tools** — the script runs and the resources —
and reaches every ABAP ADT tool through the scripts it runs.

It is [`@mcp-abap-adt/core`](https://www.npmjs.com/package/@mcp-abap-adt/core)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the tiny set `tinyToolSet` of `@mcp-abap-adt/lib/tool-set`: `fullToolSet`'s tools under a fixed model ceiling. The same options, credentials, failures and shutdown as `mcp-abap-adt`; only what the model sees differs. It depends on no other server package.

## The tools

**The model's list is fixed:** `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`, `ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`. No `--allow-actions` or `--deny-actions` entry adds a tool to it or removes one from it.

**Scripts reach the set:** the tools of [`mcp-abap-adt`](https://www.npmjs.com/package/@mcp-abap-adt/core) — its script-eligible tools: readonly (with system and search) and high (reads, writes, runs); not the debugger or the background-run tools ([which tools a script may call](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md#which-tools-a-script-may-call)). `--allow-actions`, `--deny-actions` and `--default-action` decide which of them a script may call, with the usual syntax and precedence.

**No script-only list.** `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and a config file's `restrictions.script-only-actions` (an empty one included) stop the start: the model sees only the script and resource tools here.

**Prompts for scripts.** The nine MCP prompts of the other binaries call ADT tools the model does not see, so none of them is listed. Instead `analyse-object`, `where-used-impact` and `change-object` tell the model to read the script guide (`mcp-abap://guide/scripts`) and the library's catalog, to run a fitting library script by its URI or write one, and to pass data through resources — never to call a tool directly ([MCP Prompts](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/PROMPTS.md#tiny-binaries-prompts-for-scripts)).

**Guides and the script library.** `ListResources` lists the guides (`mcp-abap://guide/…`) and the script library's catalogs (`mcp-abap://library/…`); a library script runs by its URI. `--script-library=off` (`MCP_SCRIPT_LIBRARY=false`, YAML `script-library.enabled: false`) hides the library ([Guides and the script library](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/GUIDES_AND_LIBRARY.md#on-our-binaries)).

## Running it

```bash
npm install -g @mcp-abap-adt/tiny
mcp-abap-adt-tiny --env-path=./mcp.env --system-type=<onprem|cloud> # a .env written by mcp-auth (or --mcp=<destination>)
mcp-abap-adt-tiny --help        # every option, from this binary's table
mcp-abap-adt-tiny --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it stops the start with a sentence naming the binary that serves what you asked for.

**One destination per process** through the auth broker, exactly as `mcp-abap-adt`. It connects to the ABAP system over HTTP (basic or JWT), RFC (basic) or SNC (passwordless, over RFC); **RFC and SNC need the SAP NW RFC library when the server runs** (see [RFC Setup](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/installation/RFC_SETUP.md)).

The tiny binary that changes nothing: [`mcp-abap-adt-tiny-ro`](https://www.npmjs.com/package/@mcp-abap-adt/tiny-ro). Every tool to the model: [`mcp-abap-adt`](https://www.npmjs.com/package/@mcp-abap-adt/core).

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
scripts: [Script runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md).

## Licence

AGPL-3.0-only. See LICENSE.

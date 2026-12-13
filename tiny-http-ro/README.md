# @mcp-abap-adt/tiny-http-ro

The read-only tiny MCP server for SAP ABAP ADT over **Streamable HTTP**: the `mcp-abap-adt-tiny-http-ro` command.
**The model sees a fixed, small list of tools** — the script runs and the resources, and the long session —
and reaches the read-only ABAP ADT tools through the scripts it runs.

It is [`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the tiny set `tinyHttpReadOnlyToolSet` of `@mcp-abap-adt/lib/tool-set`: `fullReadOnlyToolSet`'s tools under a fixed model ceiling. The same options, credentials, failures and shutdown as `mcp-abap-adt-http`; only what the model sees differs. It depends on no other server package.

## The tools

**The model's list is fixed:** `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`, `ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`, and the long session `SessionOpen` and `SessionClose`. No `--allow-actions` or `--deny-actions` entry adds a tool to it or removes one from it.

**Scripts reach the set:** the tools of [`mcp-abap-adt-http-ro`](https://www.npmjs.com/package/@mcp-abap-adt/http-ro) — its script-eligible tools: the readonly tools (with system and search), not the background-run tools; nothing that changes the system, so a script's write is refused. `--allow-actions`, `--deny-actions` and `--default-action` decide which of them a script may call, with the usual syntax and precedence.

On Streamable HTTP a script keeps its instance in a long session: `SessionOpen` answers a `state_handle`, `RunScripts` (and the other run tools) take it, and `SessionClose` ends it. An ADT tool called directly is refused.

**No script-only list.** `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and a config file's `restrictions.script-only-actions` (an empty one included) stop the start: the model sees only the script and resource tools here.

**Prompts for scripts.** The nine MCP prompts of the other binaries call ADT tools the model does not see, so none of them is listed. Instead `analyse-object` and `where-used-impact` (no `change-object`: its scripts change nothing) tell the model to read the script guide (`mcp-abap://guide/scripts`) and the library's catalog, to run a fitting library script by its URI or write one, and to pass data through resources — never to call a tool directly ([MCP Prompts](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/PROMPTS.md#tiny-binaries-prompts-for-scripts)).

**Guides and the script library.** `ListResources` lists the guides (`mcp-abap://guide/…`) and the script library's catalogs (`mcp-abap://library/…`); a library script runs by its URI. `--script-library=off` (`MCP_SCRIPT_LIBRARY=false`, YAML `script-library.enabled: false`) hides the library ([Guides and the script library](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/GUIDES_AND_LIBRARY.md#on-our-binaries)).

## Running it

```bash
npm install -g @mcp-abap-adt/tiny-http-ro
mcp-abap-adt-tiny-http-ro --host=127.0.0.1 --port=3000 --system-type=onprem
mcp-abap-adt-tiny-http-ro --help        # every option, from this binary's table
mcp-abap-adt-tiny-http-ro --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it stops the start with a sentence naming the binary that serves what you asked for.

**Credentials** come only from each request's `x-sap-*` headers — `x-sap-url`, `x-sap-client`, and `x-sap-jwt-token` or `x-sap-login` with `x-sap-password`; nothing is stored, shared or cached across requests. No auth broker, no stores.

The tiny binary whose scripts also write and run: [`mcp-abap-adt-tiny-http`](https://www.npmjs.com/package/@mcp-abap-adt/tiny-http). Every tool to the model: [`mcp-abap-adt-http-ro`](https://www.npmjs.com/package/@mcp-abap-adt/http-ro).

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
scripts: [Script runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md).

## Licence

AGPL-3.0-only. See LICENSE.

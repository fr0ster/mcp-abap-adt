# @mcp-abap-adt/tiny-http

The tiny MCP server for SAP ABAP ADT over **Streamable HTTP**: the `mcp-abap-adt-tiny-http` command.
**The model sees a fixed, small list of tools** — the script runs and the resources, and the long session —
and reaches every ABAP ADT tool through the scripts it runs.

It is [`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http)'s launcher — the one in [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) — with the tiny set `tinyHttpToolSet` of `@mcp-abap-adt/lib/tool-set`: `fullToolSet`'s tools under a fixed model ceiling. The same options, credentials, failures and shutdown as `mcp-abap-adt-http`; only what the model sees differs. It depends on no other server package.

## The tools

**The model's list is fixed:** `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`, `ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`, and the long session `SessionOpen` and `SessionClose`. No `--allow-actions` or `--deny-actions` entry adds a tool to it or removes one from it.

**Scripts reach the set:** the tools of [`mcp-abap-adt-http`](https://www.npmjs.com/package/@mcp-abap-adt/http) — its script-eligible tools: readonly (with system and search) and high (reads, writes, runs); not the debugger or the background-run tools ([which tools a script may call](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md#which-tools-a-script-may-call)). `--allow-actions`, `--deny-actions` and `--default-action` decide which of them a script may call, with the usual syntax and precedence.

On Streamable HTTP a script keeps its instance in a long session: `SessionOpen` answers a `state_handle`, `RunScripts` (and the other run tools) take it, and `SessionClose` ends it. An ADT tool called directly is refused.

**No script-only list.** `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and a config file's `restrictions.script-only-actions` (an empty one included) stop the start: the model sees only the script and resource tools here.

**Prompts for scripts.** The nine MCP prompts of the other binaries call ADT tools the model does not see, so none of them is listed. Instead `analyse-object`, `where-used-impact` and `change-object` tell the model to read the script guide (`mcp-abap://guide/scripts`) and the library's catalog, to run a fitting library script by its URI or write one, and to pass data through resources — never to call a tool directly ([MCP Prompts](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/PROMPTS.md#tiny-binaries-prompts-for-scripts)).

**Guides and the script library.** `ListResources` lists the guides (`mcp-abap://guide/…`) and the script library's catalogs (`mcp-abap://library/…`); a library script runs by its URI. `--script-library=off` (`MCP_SCRIPT_LIBRARY=false`, YAML `script-library.enabled: false`) hides the library ([Guides and the script library](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/GUIDES_AND_LIBRARY.md#on-our-binaries)).

## Running it

```bash
npm install -g @mcp-abap-adt/tiny-http
mcp-abap-adt-tiny-http --host=127.0.0.1 --port=3000 --system-type=onprem
mcp-abap-adt-tiny-http --help        # every option, from this binary's table
mcp-abap-adt-tiny-http --version
```

There is no `--transport` (a binary is its transport) and no `--exposition`: passing it stops the start with a sentence naming the binary that serves what you asked for.

**Credentials** come only from each request's `x-sap-*` headers — `x-sap-url`, `x-sap-client`, and `x-sap-jwt-token` or `x-sap-login` with `x-sap-password`; nothing is stored, shared or cached across requests. No auth broker, no stores.

The tiny binary that changes nothing: [`mcp-abap-adt-tiny-http-ro`](https://www.npmjs.com/package/@mcp-abap-adt/tiny-http-ro). Every tool to the model: [`mcp-abap-adt-http`](https://www.npmjs.com/package/@mcp-abap-adt/http).

Every binary and its tools:
[Handler sets](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/HANDLERS_MANAGEMENT.md);
scripts: [Script runs](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/SCRIPT_RUNS.md).

## Licence

AGPL-3.0-only. See LICENSE.

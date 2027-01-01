# <img src="logo.png" alt="mcp-abap-adt logo" width="36" align="absmiddle" /> mcp-abap-adt: Your Gateway to ABAP Development Tools (ADT)
[![Stand With Ukraine](https://raw.githubusercontent.com/vshymanskyy/StandWithUkraine/main/badges/StandWithUkraine.svg)](https://stand-with-ukraine.pp.ua)

`mcp-abap-adt` is an MCP server for ABAP ADT in SAP ECC/S/4HANA (on-premise) and SAP BTP ABAP Cloud systems. It gives agents controlled access to real ABAP repositories through ADT, so analysis and changes are grounded in system data instead of assumptions. It is built for AI-assisted pair programming (AIPNV: AI Pairing, Not Vibing), not autopilot vibe coding.

Ask the agent to write a script for a task, then review the code and its result. You decide which
scripts to keep. The agent can reuse and improve the scripts you keep, and you can review the
changes and ask it to run them again. That is how work on one task carries forward to the next.

## What it does

What you can do, grouped by what you want; each item links to its page. Where it matters, an item
names its set and systems: `--set ro` (the default) changes no development object, `--set rw` does, compact is the
compact tool set, onprem an ECC or S/4HANA system, cloud SAP BTP ABAP Cloud. What is **new in 25.0.0**, **new in 26.0.0** or **new in 26.1.0** is marked.

**Analyse code and its impact**
- **Where-used and impact analysis**: find every object that uses a class, table, CDS view, function module or text element before you change it — [GetWhereUsed](docs/user-guide/AVAILABLE_TOOLS.md#read-only-system).
- **Search objects and source text**: find objects by name and type, and search ABAP source inside packages when the location of the text is unknown — `SearchObject`, `SearchSource`, [Read-only tools](docs/user-guide/AVAILABLE_TOOLS_READONLY.md).
- **Read any repository object**: source and metadata of classes, interfaces, programs, includes, function groups and modules, DDIC, CDS, RAP behavior, service definitions and bindings, message classes, enhancements, type groups (**new in 25.0.0**) — [Read-only tools](docs/user-guide/AVAILABLE_TOOLS_READONLY.md).
- **Compact repository reads and version history**: browse repository trees and DDIC types, or list, read and compare historical versions, including enhancement versions. See [Compact repository reads](docs/user-guide/COMPACT_REPOSITORY_READS.md).
- **Structure and outline**: an object's components with the source lines each occupies, package trees and contents, includes and main programs (onprem and cloud) — `GetObjectOutline`, `GetObjectStructure`, `GetPackageTree`.
- **Source code in parts** (**new in 25.0.0**): an object's size without its text (`part: "size"`), its outline by element kind or element with each piece's interface (`GetObjectOutline` `view`), and one element at a time (`GetSourcePart`). Compact reads them with `HandlerRead` parts `outline` and `elements` (`HandlerGetPartial` before 26.6.0): the structure, browsed, and selected code — [Source Parts](docs/user-guide/SOURCE_PARTS.md).
- **ABAP keyword documentation** (**new in 25.0.0**): the connected system's own documentation, a page for a word or a topic a link names — `GetAbapKeywordDocumentation`, compact `HandlerSearch` `keyword_documentation`.
- **Versions and diffs**: list an object's versions, read an old version, compare two — [Common tools](docs/user-guide/AVAILABLE_TOOLS.md#high-level-common).
- **Enhancement analysis**: Compact reads active bindings, named implementation source and BAdI spot metadata. See [Enhancements in Compact](docs/user-guide/HANDLERS_MANAGEMENT.md#enhancements-in-compact).
- **Draft detection**: see whether an object holds an unactivated change, and whose — `GetObjectDraft` (compact `HandlerRead` `part: 'draft'`), [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md#getobjectdraft-and-handlerread-part-draft).

**Develop and change**
- **Full CRUD**: create, read, update, delete, check and activate classes (with their local includes), interfaces, programs and includes (onprem), function groups and modules, packages, domains, data elements, tables, structures, table types, CDS views, RAP behavior definitions and implementations, metadata extensions, service definitions and bindings, message classes, type groups (onprem, **new in 25.0.0**) — [High-level tools](docs/user-guide/AVAILABLE_TOOLS_HIGH.md), compact `HandlerWrite` `create` / `HandlerWrite` `update` / `HandlerWrite` `delete`. Message classes and single messages in compact: [Message classes in compact](docs/user-guide/HANDLERS_MANAGEMENT.md#message-classes-in-compact).
- **Change source code in parts** (**new in 26.1.0**): a unified diff of a part the model read, or of its whole include, applied under the object's lock after its hash is compared — classes (and their local includes), interfaces, function group includes and function modules, and programs and includes on premise; nothing outside the diff is sent by the model — `UpdateSourcePart`, compact `HandlerWrite` `update` with `part: "edits"` (under the model's `HandlerWrite` `lock`) — [Changing a part](docs/user-guide/SOURCE_PARTS.md#changing-a-part).
- **Activation**: activate one object or a list together — `ActivateObjects`, compact `HandlerWrite` `activate`.
- **Table settings and text elements**: read and write a table's technical settings, and the text symbols, selection texts and headings of a program, function group or class (onprem and cloud) — [Text elements](docs/user-guide/AVAILABLE_TOOLS.md#high-level-text-elements).
- **Packages with no super package**: a structure package or a local (LOCAL) package can be created, locked and unlocked with no super package — `CreatePackage`, compact `HandlerWrite` `create` `PACKAGE`.
- **abapGit**: find a package's repository, link it, pull, see what changed, stage, commit and push, switch branches and read the run log — on premise and on ABAP Cloud, full and compact, with any git host over HTTPS, the git credential bound to approved endpoints and kept out of every argument, log line and answer — [abapGit](#abapgit-the-git-loop-on-a-package).

**Test and quality**
- **ATC**: run the ABAP Test Cockpit over several objects, read its findings, list and read the stored ATC results, read the ATC setup, and keep check variants of your own — [ATC](docs/user-guide/ATC.md).
- **ABAP Unit**: create, update and run the tests of a class, program (onprem), function group, function module or CDS view, or run every test of a package — [Unit test tools](docs/user-guide/AVAILABLE_TOOLS.md#high-level-unit-test).
- **Syntax checks**: check an object before activation — the `Check*` tools, compact `HandlerTest` (`action: syntax`).

**Transports**
- **Transport requests**: create requests and tasks, list a user's requests, read a request's objects and action log, add, remove and move objects, sort and compress a task — [Transport tools](docs/user-guide/AVAILABLE_TOOLS.md#high-level-transport); the read half under `--set ro` too.

**Debug and runtime**
- **ABAP and AMDP debugger**: breakpoints, stack, variables, watchpoints, steps and memory snapshots, a session kept between calls — [Debugger](docs/user-guide/DEBUGGER.md).
- **Run and profile**: run a class (and a program, onprem), with a profiler trace if asked, and read the traces — `RuntimeRunClass`, `RuntimeRunProgram`, the `Runtime*Profiler*` tools.
- **Dumps and feeds**: read short dumps, system messages and (onprem) the gateway error log — `RuntimeListFeeds`, `RuntimeGetDumpById`.

**Govern and secure**
- **Access restrictions**: allow or deny tools and actions (`--allow-actions`, `--deny-actions`, `--default-action`), hide tools from the model but not from scripts (`--script-only-actions`), and allow only listed packages, transport requests or tables (`--allowed-packages`, `--allowed-requests`, `--allowed-tables` / `--denied-tables`), set at start in every binary — [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md).
- **Set and profile** (**new in 26.6.0**): `--set ro|rw` says whether the server may change development objects, `--profile` which tools the model sees; without them a start is `ro` and `tiny` — [Three layers](docs/user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).
- **Data tools off by default**: freestyle SQL and table preview (`GetSqlQuery`, `GetTableContents`, compact `HandlerGetData`) are not listed unless the server is started with `--enable-data-tools` — [The data tools](#the-data-tools-off-unless-enabled).
- **SAP authorization stays the boundary**: every call runs as the connected SAP user, and the restrictions only take away — [Security](SECURITY.md).

**Work with agents**
- **MCP prompts**: with the guides, the prompt catalog — prompts that state a goal and name the profile it needs, one per workaround and one per library script — that a client shows as slash commands; with `--tool-prompts=on` (off by default since 26.6.0) also nine operation prompts — `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport` — each answering the tools to call in order, on onprem and cloud — [MCP Prompts](docs/user-guide/PROMPTS.md).
- **Guides and the script library** (new in 26.6.0): every binary serves guides on what to call and how (`mcp-abap://guide/…`) and a library of ready scripts the model runs by their URI (`mcp-abap://library/…`), found through `ListResources` and the server's instructions; `--script-library=off` hides the library and `--guides=off` the guides — [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md).
- **Tool profiles** (new in 26.6.0) select the tools of one kind of work: `read-code`, `model`, `changes`, `quality`, `support`, `debug` or `development`. Start with `--profile read-code`, for example. The set and the access lists govern what scripts can call. [Tool profiles](docs/user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).
- **Your own profiles, prompts and guides** (new in 26.6.0), kept in the server and written by the model on request — [Your own profiles, prompts and guides](docs/user-guide/OWN_PROFILES_PROMPTS_GUIDES.md).
- **Terse answers**: every tool answers what the next call needs — TSV for a list, every row answered — and `detail` (`terse`, `medium`, `full`, `raw`) chooses the reading before the call — [Answers](#answers).
- **Batch mode**: record independent calls and send them to SAP together in one ADT batch request (compact binaries) — [Batch Mode](docs/user-guide/BATCH_MODE.md).
- **Read envelopes** (**new in 25.0.0**): collect independent read calls under an `envelope_handle` and send them to SAP together (core binaries) — [Envelopes in the core binaries](docs/user-guide/BATCH_MODE.md#envelopes-in-the-core-binaries).
- **Background long reads**: where-used, search, package walks and other long reads answer their result in the call by default; with `background: true` they answer a handle at once and are read or cancelled later, in every binary — [Background runs](docs/user-guide/README.md#background-runs-of-the-long-reads).
- **Tool search texts**: every tool carries keywords for BM25 and a sentence for vector search beside its description — [Tool Search](docs/user-guide/TOOL_SEARCH.md).
- **The long session**: every call runs in a long session, and every piece of state a call creates (a lock, a read envelope, a debug session, a session resource, a script or background run) is that session's — on stdio the process, over Streamable HTTP the session `SessionOpen` (compact `HandlerSession`) opens, named by its `state_handle` — [Held state and the long session](http/README.md#held-state-and-the-long-session).
- **Full or compact**: the full set has one tool per action and object type; the compact set has one tool per operation with the object type in the arguments — [Compact tools](compact/docs/AVAILABLE_TOOLS.md).
- **Embeddable**: the tools as a library, `@mcp-abap-adt/lib` (Apache-2.0) — [Embeddable server](#2-embeddable-server-for-integration).

**Connect and run**
- Works with **On-Premise (ECC/S/4HANA)** and **ABAP Cloud (BTP)** systems; legacy systems (BASIS < 7.50) are **not supported at present**: that support is parked on the `parked/legacy-support` branch until it can be tried against a live legacy system
- Three authentications over stdio: **basic** (HTTP or RFC), **SNC** (passwordless, RFC), **JWT with browser login** (service key, ABAP or XSUAA); a **JWT you already hold** goes in the `x-sap-jwt-token` header of `mcp-abap-adt-http`
- Multiple transports: **stdio**, **Streamable HTTP**
- Several installation variants: the **full** server (`@mcp-abap-adt/core`) or the **compact** one (`@mcp-abap-adt/compact`), each connecting to the system over **HTTP**, **RFC** or **SNC** — see [Installation variants](docs/installation/INSTALLATION.md#installation-variants)

**Authorization & Destinations (Important):** A *destination* is the filename of a service key stored locally. You place service keys in the service-keys directory, and use `--mcp=<destination>` to select which one to use. This is the primary auth model for on‑prem and BTP systems. See [Authentication & Destinations](docs/user-guide/AUTHENTICATION.md).

You can configure MCP clients either manually (JSON/TOML) or via the configurator CLI (`@mcp-abap-adt/configurator`, repo: [`mcp-abap-adt-conf`](https://github.com/fr0ster/mcp-abap-adt-conf)).

## Table of Contents

1. [What it does](#what-it-does)
2. [Getting Started](#getting-started)
3. [Architecture](#architecture)
4. [Quick Start](#quick-start)
5. [Use Cases](#use-cases)
6. [Target Users](#target-users)
7. [Capabilities (High-Level Focus)](#capabilities-high-level-focus)
8. [Terminology](#terminology)
9. [Authorization & Destinations](#authorization--destinations)
10. [Registries](#registries)
11. [Features](#features) — [abapGit](#abapgit-the-git-loop-on-a-package)
12. [Documentation](#documentation)
13. [Dependencies](#dependencies)
14. [Running the Server](#running-the-server)

## Getting Started

Pick a variant first — full or compact server, and HTTP, RFC or SNC to the system. HTTP needs nothing but Node.js 22 or 24; **RFC and SNC need the SAP NW RFC library when the server runs** — SAP GUI's 64-bit `sapnwrfc.dll` on Windows, else the SAP NW RFC SDK; the RFC module comes prebuilt for Linux x64 (glibc), Windows x64 and macOS ARM64, and `npm install` compiles nothing. [Installation variants](docs/installation/INSTALLATION.md#installation-variants) has the table and the commands; [RFC Setup](docs/installation/RFC_SETUP.md) the steps. To run without Node.js on a machine, build your own [portable executable](docs/installation/PORTABLE.md) — Node.js and your SAP NW RFC SDK inside.

Install the server and configure your client using the configurator:

```bash
npm install -g @mcp-abap-adt/core
npm install -g @mcp-abap-adt/configurator

# stdio (destination)
mcp-conf --client cline --name abap --mcp TRIAL

# HTTP (streamable HTTP)
mcp-conf --client copilot --name abap --transport http --url http://localhost:3000/mcp/stream/http
```

Full configurator usage (separate repo): [CLIENT_INSTALLERS.md](https://github.com/fr0ster/mcp-abap-adt-conf/tree/main/docs/CLIENT_INSTALLERS.md).

## Terminology

**Destination**: a local service key filename. You store service keys in the standard `service-keys` directory, and pass the filename (without extension) via `--mcp=<destination>` to select which system to use.

See [docs/user-guide/TERMINOLOGY.md](docs/user-guide/TERMINOLOGY.md) for the full list.

## Authorization & Destinations

Destination-based auth is the default. Drop service keys into the standard platform folder and use the filename as your destination:

```bash
mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

Standard service key paths:
- Unix (Linux/macOS): `~/.config/mcp-abap-adt/service-keys/<destination>.json`
- Windows: `%USERPROFILE%\\Documents\\mcp-abap-adt\\service-keys\\<destination>.json`

`mcp-abap-adt` (stdio) supports exactly three authentications, each a destination stated in a service key, a `.env`, or both; a JWT you hold is sent in headers to the HTTP server:

| Authentication | `.env` keys |
|----------------|-------------|
| Basic (HTTP or RFC) | `SAP_AUTH_TYPE=basic`, `SAP_USERNAME`, `SAP_PASSWORD` |
| SNC (RFC only, passwordless) | `SAP_AUTH_TYPE=snc`, `SAP_SNC_PARTNERNAME`, optional `SAP_SNC_QOP`, `SAP_SNC_LIB`, `SAP_SNC_MYNAME` — no user, no password |
| JWT, browser login | `SAP_AUTH_TYPE=jwt`, `SAP_GRANT_TYPE=authorization_code`, a service key (ABAP or XSUAA) or `SAP_UAA_*` |
| JWT you hold | the `x-sap-jwt-token` header of `mcp-abap-adt-http` (stdio serves none) |

A `jwt` `.env` must state `SAP_GRANT_TYPE`. The `mcp-auth` command that writes such a `.env` comes from
`@mcp-abap-adt/auth-broker-cli`. The browser login listens on port `61001` unless `--browser-auth-port` says otherwise.

A created object always carries its responsible person and, where known, its master system. The
servers name them once per destination — its credentials and its ABAP system — when its connection
is created, by the rules of `@mcp-abap-adt/responsible-rules`: the system's `systeminformation`
answer (its user, its system id) wins, on-premise and on ABAP Cloud alike; a tool argument that
names the value (a transport's `owner`, say) still states it for that call. When the system gives
no information, ABAP Cloud is an error (`cloud_without_systeminformation` for a `404`, else
`system_lookup_failed`); on-premise the responsible is `SAP_RESPONSIBLE` / `x-sap-responsible` if
stated, else the login (`SAP_USERNAME`, `x-sap-login`), and the master system
`SAP_MASTER_SYSTEM` / `x-sap-master-system` when stated; with no user at all the call is refused
`system_user_unknown`, and a stdio start ends with exit `1`. A `401` is answered as it came. The
library applies no rules unless an embedder passes them. See
[Authentication & Destinations](docs/user-guide/AUTHENTICATION.md).

On supported SAP HTTP connections, 24.1.1 can retry a standalone syntax check
such as `CheckClass` in the same MCP call after SAP returns a CSRF 403 and the
connector detects session replacement. See
[Syntax checks after session loss](docs/user-guide/AUTHENTICATION.md#syntax-checks-after-session-loss).

Coming from 26.5? See the [26.6 migration note](docs/MIGRATION-26.6.md) — **a start without parameters serves less than before: `--set rw --profile full` gives every former tool back**; the `-ro` packages became `--set ro`; the HTTP+SSE transport and its four packages are removed (use `mcp-abap-adt-http` or `mcp-abap-adt-compact-http`, one `POST` endpoint, state in a long session), the MCP 2026-07-28 era is served on stdio and Streamable HTTP (`--protocol legacy` keeps 26.5's wire), and `RunScript` can be a task.

Coming from 26.5.0? See the [26.5 migration note](docs/MIGRATION-26.5.md) — breaking changes delivered in the 26.5.1 patch by the owner's decision: over Streamable HTTP a call that creates state (a lock, an envelope, a debug session, a resource, a run) needs `SessionOpen` and its `state_handle`; runs and session resources belong to the long session, not to the SAP user; resources on disk are global; the resource, script-run and background-run store contracts take a session key; `RuntimeRunClass` loses its trace search; the read buffer has no default bound.
Coming from 25.x? See the [26.0 migration note](docs/MIGRATION-26.0.md) — compact `HandlerGet` no longer reads an outline or source parts: use `HandlerGetPartial`.
Coming from 24.x? See the [25.0 migration note](docs/MIGRATION-25.0.md) — the server chooses no limit of its own: `row_number` / `max_rows` of the data tools, `max_objects` of the memory snapshots and `row_number` of the AMDP data preview are required, and a call that relied on a default count or depth (`maxResults`, `max_results`, `max_depth`, `maxDepth`, `max_includes`, `top`, `max_findings`, `max_item_count`) or on 8 requests in flight (`--requests-in-flight`) passes it; the read-only binaries list every read.
Coming from 23.x? See the [24.0 migration note](docs/MIGRATION-24.0.md) — an RFC destination states its address (`SAP_ASHOST` and `SAP_SYSNR`, or the message-server keys), `SAP_CLIENT` and `SAP_LANGUAGE`, and no `SAP_URL`; over MCP two arguments become required (`CreateDomain`'s `package_name`, compact `HandlerCreate` `BEHAVIOR_IMPLEMENTATION`'s `behavior_definition`) and a few tools declare arguments their handlers already read; compact `HandlerSearch` and `HandlerWhereUsed` became `HandlerSystem`'s `search_object` and `where_used`, beside six reads compact did not have; an embedder writes a tool's `inputSchema` in zod, builds an entry with `defineTool`, calls it as `entry.call(context, args)` and registers it with `registerTool(server, entry)`.
Coming from 22.x? See the [23.0 migration note](docs/MIGRATION-23.0.md) — `CreateProgram` no longer offers `include` (create an include with `CreateInclude`); an embedder registering the `./handlers` groups on its own `McpServer` states `systemType` (`SAP_SYSTEM_TYPE` is not read there), and `HandlerExporter` serves no background run and no debugger.
Coming from 21.x? See the [22.0 migration note](docs/MIGRATION-22.0.md) — the tools, their enums and the object types each argument accepts are the declared system type's (onprem or cloud), inspection needs `--system-type` too, `function` / `func` are the function module, main types stand for their one code, `RunATC` on cloud offers no program, and `ValidateServiceBinding` requires `package_name`.
Coming from 19.x? See the [20.0 migration note](docs/MIGRATION-20.0.md) — RFC on connection 19 and sap-rfc-lite 0.3.2: nothing compiled on install, a prebuilt binding for Linux x64, Windows x64 and macOS ARM64 only; over Streamable HTTP `state_handle` is an argument of every tool, and a long session keeps one SAP session across calls.
Coming from 18.x? See the [19.0 migration note](docs/MIGRATION-19.0.md) — the server split into a
package per transport and tool set, the system type required, the low set gone, the auth chain on
6.0. Coming from 17.x? See the [18.0 migration note](docs/MIGRATION-18.0.md) — the debugger's embedder surface moved to adt-clients 29, and a debugger start needs at least one breakpoint. From 16.x, the [17.0 note](docs/MIGRATION-17.0.md) first.

For full details (paths, `.env`, direct headers), see [Authentication & Destinations](docs/user-guide/AUTHENTICATION.md).

## Architecture

The project ships a **library and the servers** — and a compact variant of each server — because the two usage patterns want
different licences. Embedding the tools in a network service should not drag in
the obligations of a server that service never runs.

| Package | Licence | What it is |
|---|---|---|
| [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib) | Apache-2.0 | The ADT tool handlers (`HandlerExporter`) and the server base (`BaseMcpServer`) an application builds its own server on. No transport: the host supplies one. |
| [`@mcp-abap-adt/core`](https://www.npmjs.com/package/@mcp-abap-adt/core) | AGPL-3.0-only | The standalone stdio server, `mcp-abap-adt`: one destination through the auth broker. Depends on the library. |
| [`@mcp-abap-adt/http`](https://www.npmjs.com/package/@mcp-abap-adt/http) | AGPL-3.0-only | The Streamable HTTP server, `mcp-abap-adt-http`: credentials from each request's `x-sap-*` headers. |
| [`@mcp-abap-adt/compact`](https://www.npmjs.com/package/@mcp-abap-adt/compact) | AGPL-3.0-only | The compact server over stdio, `mcp-abap-adt-compact`: one tool per operation, the object type in the arguments. `core`'s launcher and configuration (from `server-runtime`) with the compact tool set. |
| [`@mcp-abap-adt/compact-http`](https://www.npmjs.com/package/@mcp-abap-adt/compact-http) | AGPL-3.0-only | The compact server over Streamable HTTP, `mcp-abap-adt-compact-http`: `http`'s launcher and configuration (from `server-runtime`) with the compact tool set. |
| [`@mcp-abap-adt/server-runtime`](https://www.npmjs.com/package/@mcp-abap-adt/server-runtime) | AGPL-3.0-only | The launch code of every server: the stdio and Streamable HTTP launchers and servers, and the destination layer. **No command of its own**: every server package depends on it, so it is installed with each server; you never install it yourself. |
| [`@mcp-abap-adt/background-runs-memory`](https://www.npmjs.com/package/@mcp-abap-adt/background-runs-memory) | Apache-2.0 | The in-memory store of background runs (`IBackgroundRuns` of the library): the servers' store, for an embedder that keeps runs in its process. Every server package depends on it. |
| [`@mcp-abap-adt/script-runs`](https://www.npmjs.com/package/@mcp-abap-adt/script-runs) | Apache-2.0 | Script runs (new in 26.2.0): the runner of a model's JavaScript program over QuickJS in a child process, and the in-memory store of runs (`IScriptRuns` of the library). Every server package depends on it; an embedder installs it only to offer scripts. Installs on Node 22 like the servers; scripts run on Node 22.13 or later. |
| [`@mcp-abap-adt/guides`](https://www.npmjs.com/package/@mcp-abap-adt/guides) | Apache-2.0 | The guides (`mcp-abap://guide/…`): one resource provider serving an index by layer, the script hint, the tool-search index, tool hints by object class and workaround guides, each following the server's access configuration. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-guides). |
| [`@mcp-abap-adt/script-library`](https://www.npmjs.com/package/@mcp-abap-adt/script-library) | Apache-2.0 | The script library (`mcp-abap://library/…`): one resource provider serving ready scripts in a core and a compact version, run by their URI, and one catalog per group; a script is shown only where every tool it calls is a script's on that server. See [its README](script-library/README.md). |
| [`@mcp-abap-adt/responsible-rules`](https://www.npmjs.com/package/@mcp-abap-adt/responsible-rules) | Apache-2.0 | The rules that name a call's responsible, user and system from `systeminformation` (`SystemContextRules` of the library), and the system type the binaries require. Every server package passes them; the library applies none, so an embedder opts in. |
| [`@mcp-abap-adt/compact-readonly-entries`](https://www.npmjs.com/package/@mcp-abap-adt/compact-readonly-entries), [`compact-modify`](https://www.npmjs.com/package/@mcp-abap-adt/compact-modify) | Apache-2.0 | The compact tools as libraries, split into the half that changes nothing and the half that writes (`compact-readonly-entries` was `compact-readonly` before 19.0.0). |

Thirteen packages, four binaries: core and compact, each on stdio and on Streamable HTTP. Install the one for your
transport and the tools you want. What it then serves is chosen at the start, by the
[set and the profile](#the-set-and-the-profile).
Install `@mcp-abap-adt/lib` to embed the tools in your own application. Every binary and its
tools: [Handler sets](docs/user-guide/HANDLERS_MANAGEMENT.md).

**Each server is installed on its own** (`npm install -g @mcp-abap-adt/compact`): a server
package brings everything it runs on — `server-runtime`, `lib` and the rest — and depends on
no other server package, so installing two servers, in one command or in two, is fine and
neither needs the other. Since 19.2.0 a process that loads two copies of `@mcp-abap-adt/lib`
anyway does not start: it prints `Two copies of @mcp-abap-adt/lib are loaded in this process
(<copy>, <copy>): reinstall <package> (npm install -g <package>).` — each copy by its version
and label, an earlier one as `a copy before 24.0.0` — and exits `1` — see
[One `lib` per server process](docs/architecture/README.md#one-lib-per-server-process-1920).

### 1. Standalone MCP Server (Default)
Run as a standalone MCP server; a binary is its transport (there is no `--transport` option):
```bash
mcp-abap-adt --mcp=TRIAL --system-type=cloud # stdio (@mcp-abap-adt/core): one destination
mcp-abap-adt-http --system-type=<onprem|cloud> # Streamable HTTP (@mcp-abap-adt/http): x-sap-* headers per request
mcp-abap-adt-compact --mcp=TRIAL --system-type=cloud # the compact tool set over stdio (@mcp-abap-adt/compact)
mcp-abap-adt-compact-http --system-type=<onprem|cloud> # ... over Streamable HTTP (@mcp-abap-adt/compact-http)
```

#### The set and the profile

Two parameters say what a start serves. Without them it is `--set ro --profile tiny`: the server changes no development
object, and the model works through scripts.

```bash
mcp-abap-adt --mcp=TRIAL --system-type=cloud --set rw                               # development objects may be changed
mcp-abap-adt --mcp=TRIAL --system-type=cloud --profile read-code                    # the tools of one kind of work
mcp-abap-adt --mcp=TRIAL --system-type=cloud --set rw --profile full                # every tool in the model's list
```

`ro` runs and debugs code; what a program writes is decided by the SAP user's authorizations. How the set, the profile
and the access lists work together:
[Three layers](docs/user-guide/ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).

### 2. Embeddable Server (For Integration)
Embed MCP server into existing applications (e.g., SAP CAP/CDS, Express).
This needs `@mcp-abap-adt/lib` only — not the AGPL server:
```bash
npm install @mcp-abap-adt/lib
```
```typescript
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';

const exporter = new HandlerExporter({
  systemType: 'onprem',    // The SAP system kind the tools are listed and called on
  logger,                  // Optional logger
  includeReadOnly: true,   // Handler groups to expose
  includeHighLevel: true,  // A tool both groups serve under one name (Get<Type>) is listed once.
});
// Your own McpServer; every call runs on the connection you hold.
exporter.registerOnServer(mcpServer, () => connection);
```

See [Handler Exporter](docs/architecture/HANDLER_EXPORTER.md) for the options, and [Handlers Management → Readonly dedup strategies](docs/user-guide/HANDLERS_MANAGEMENT.md#readonly-dedup-strategies) for how readonly tools are deduped against high and how to plug a custom `IReadOnlyDedupStrategy` for role-based rules.

## Quick Start

1. **Install server**: pick the [installation variant](docs/installation/INSTALLATION.md#installation-variants) — full or compact, HTTP, RFC or SNC — and follow the [Installation Guide](docs/installation/INSTALLATION.md)
2. **Configure client (auto)**: Use `mcp-conf` from `@mcp-abap-adt/configurator` (repo: [`mcp-abap-adt-conf`](https://github.com/fr0ster/mcp-abap-adt-conf), docs: [CLIENT_INSTALLERS.md](https://github.com/fr0ster/mcp-abap-adt-conf/tree/main/docs/CLIENT_INSTALLERS.md))
3. **Configure client (manual)**: See [Client Configuration](docs/user-guide/CLIENT_CONFIGURATION.md)
4. **Use**:
   - [Read-Only Tools](docs/user-guide/AVAILABLE_TOOLS_READONLY.md)
   - [High-Level Tools](docs/user-guide/AVAILABLE_TOOLS_HIGH.md)
   - [Compact Tools](compact/docs/AVAILABLE_TOOLS.md) — the single-step operations (lock, write under the lock, unlock, check, activate) the low set had; the low set left `mcp-abap-adt` / `-http` in 19.0.0 ([MIGRATION-19.0](docs/MIGRATION-19.0.md#the-low-set-leaves-the-full-binaries))

## Use Cases

Each kind of work below has a profile with its tools, and the [prompt catalog](docs/user-guide/PROMPTS.md#the-prompt-catalog) has a prompt for each goal.

- **Code** — explain a development, write a specification, find where a business rule is decided, the
  enhancements of a process or the authorization checks.
- **Model** — trace a field, find a reusable API, describe a package, and check stored data.
- **Changes** — examine a change of an object or a whole transport.
- **Quality** — read what the syntax check and the stored ATC results say of an object, a package or a transport.
- **Development** — write or change code, build a data model or a RAP service, test code, correct what a
  check reports, prepare a transport, restore an earlier version, delete objects, and work with abapGit.
- **Support** — analyze a short dump, how a program ran or a failing request, and find where a message
  comes from or which authorization a user is missing.
- **Debug** — follow a running program with the debugger.

See the [profile names, scopes and availability](docs/user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

## Target Users

- ABAP developers and ABAP architects
- RAP developers
- Team leads and tech leads who need fast repository visibility
- Teams building RAG/agent workflows for SAP landscapes

## Capabilities (High-Level Focus)

Key examples of high-value workflows and tools:

- **Repository and impact analysis**: `GetWhereUsed`, `DescribeByList`, `GetObjectStructure`, `GetObjectInfo`, `SearchObject`, `GetPackageTree`, `GetPackageContents`
- **Code structure, as SAP states it**: `GetObjectOutline` (an object's components with the source lines each occupies), the `Get<Type>` source reads with `start_line`/`end_line` for just those lines; a program's includes are its outline's `PROG/I` elements
- **RAP development**: `CreateBehaviorDefinition`, `UpdateBehaviorDefinition`, `CreateBehaviorImplementation`, `UpdateBehaviorImplementation`, `CreateServiceDefinition`, `UpdateServiceDefinition`, `CreateMetadataExtension`, `UpdateMetadataExtension`
- **CDS development**: `CreateDdl`, `UpdateDdl`, `GetDdl`, `DeleteDdl`, `CheckDdl`, `ActivateDdl`
- **ABAP OO CRUD**: `CreateClass`, `UpdateClass`, `GetClass`, `DeleteClass`, `CreateInterface`, `UpdateInterface`, `GetInterface`, `DeleteInterface`
- **Function module/group CRUD**: `CreateFunctionGroup`, `UpdateFunctionGroup`, `GetFunctionGroup`, `DeleteFunctionGroup`, `CreateFunctionModule`, `UpdateFunctionModule`, `GetFunctionModule`, `DeleteFunctionModule`
- **Transport and activation support**: `CreateTransport`, `CreateTransportTask`, `GetTransport` (a transport request or a task, by its number: a request's header and tasks, a task's header, parent request and objects with their positions), `ListTransports`, `ReadTransportObjects`, `AddTransportObject`, `MoveTransportObjects`, `ActivateObjects`
- **Quality and testing**: `RunATC`, `GetATCRunStatus`, `GetATCFindings` (ABAP Test Cockpit — one run over several objects, findings read back by worklist), `ListATCResults`, `GetATCResult` (the stored ATC results — central and users' runs — listed by user, kind and age, one read by its Display ID, with SAP's full finding texts through a worklist, whole or a range of its findings), the ATC setup and check variants of your own ([ATC](docs/user-guide/ATC.md)), ABAP Unit per test carrier — `CreateUnitTest`/`UpdateUnitTest`/`DeleteUnitTest`/`RunUnitTest` for a class, `CreateCdsUnitTest`/`RunCdsUnitTest` for a CDS view, `CreateProgramUnitTest`/`RunProgramUnitTest` for a report, `CreateFunctionGroupUnitTest`/`RunFunctionGroupUnitTest`/`RunFunctionModuleUnitTest` for a function group (`runner: 'async'`, the default, starts the run; with `wait: true`, the default, the call reads the run's status at once and long-polls it while SAP answers it running, and once more when SAP answers that first read `NOT_STARTED` (the run it just started may not have begun yet), and answers the result of a run SAP answers finished, lasting as long as the run, or the `run_id` and `NOT_STARTED` when the long-polled read still answers it; `GetUnitTestResult`, given a `run_id`, answers `NOT_STARTED` at once; with `wait: false` it answers the `run_id` right after the start, which `GetUnitTestResult` reads — the way to start a long run under a client with a request time limit; `runner: 'sync'` is one request to `/abapunit/testruns` answering the finished result — for a system that has that endpoint alone; a function module's synchronous run takes `function_group_name` and covers every test of its group), and `RunAbapUnit` (with the same `wait`) for any ABAP Unit run target: an object of any type of the run registry (`CLAS/OCL`, `DDLS/DF`, …) or a package, with or without its subpackages; a CDS view's tests are assigned tests and execute with `scope.foreign_tests: true` — `CheckClass` and the rest of the `Check*` family

### Long reads answer in the call

The long reads on an approved list (where-used and search, `SearchSource`, package walks, data
preview, the dump feed, profiler traces, … — `tools/long-handlers.json`) run on an ABAP session
of their own. Since 26.5.15 a call **without** `background` answers the result in the call,
however long the read takes (from 24.0.0 to 26.5.14 it answered a `run_handle`). `background:
true` answers a `run_handle` at once, and the result is read with `GetBackgroundRun` (compact
`HandlerScript` `run_get`). `DiscardBackgroundRun` (compact `HandlerScript` `run_discard`) on a
running read cancels it: its session is logged off, and nothing was changed. No tool takes a
`timeout`: a read ends when SAP answers or when you cancel it. Once Get answers a finished or cancelled read, that read is gone: a Get response lost on the way cannot be recovered, `ListBackgroundRuns` no longer shows it, and the read must be started again. Every binary serves the background-run tools. A server without background runs (an embedder without a store) lists a long tool without
`background` and answers its read in the call.
See [MIGRATION-24.0](docs/MIGRATION-24.0.md#callers-of-the-long-tools-background-by-default-no-timeout).

### Script runs

New in 26.2.0: the model writes a JavaScript program and hands it to `RunScript` (compact
`HandlerScript` `run`); the server runs it in a process of its own, and the program calls the
session's tools by name — `await mcp.call('GetWhereUsed', { object_type: 'CLAS', object_name:
'ZCL_X' })` resolves to the tool's result — and returns what it found. Loops and the processing of
answers move out of the conversation: walking a transport and collecting every object's
where-used edges is one script. By default the call answers once the run ended, with its state,
result and `console.log` lines; with `wait: false` it answers a handle at once, `GetScriptRun`
(`HandlerScript` `get`) reads the run, and `StopScript` (`HandlerScript` `stop`) stops it or discards
it once ended. A script goes through the model's admission, tool policy and
access lists, in a view of its own (script-only actions and a profile leave tools to scripts
that the model does not see), and never calls the session-bound, batch, debugger-batch or
background-run tools. It may run scripts itself (`RunScript`, to a nesting
depth, default 3) and use the debugger, which it owns for the run's length — [Script
runs](docs/user-guide/SCRIPT_RUNS.md). Runs are their long session's, 16 executing at once
per session, with no timeout. The installed servers serve the tools on Node 22.13 or later; a portable
(single-executable) build does not serve them — see [Portable build](docs/installation/PORTABLE.md#running-it).
Use `WriteScript` to save a script once and run it by its URI (`script_uri`) with other `args`,
`WriteResource` and `ReadResource` to pass data between requests and scripts by URI (its optional
`scope` chooses where a resource is kept among the scopes the server's store offers; an optional
`description` says what it holds), and `ListResources` — every resource with its description —
and `DiscardResource` to find and end what is kept.
To run saved source, pass `script_uri` in place of inline `script`. Either takes `args`, a JSON
object the program reads as its global `args` (`{}` when absent), so one saved script runs for
many inputs.
See [Script runs](docs/user-guide/SCRIPT_RUNS.md).

On an RFC destination a script also calls a remote-enabled function module itself,
`mcp.rfcCall(module, parameters)` beside `mcp.call` — no MCP tool. Only the modules the operator
names under `rfc.allow` in the config file are called; without the list, none. See [RFC Setup](docs/installation/RFC_SETUP.md#calling-function-modules-from-a-script).

An application embedding the library (`@mcp-abap-adt/lib`) serves script runs on every channel it
exposes since 26.3.0 — `getHandlerEntries()`, `registerOnServer()` and a server instance — by one
`HandlerExporter` option, `scriptRuns`, and may let a script call its own tools, decided for each
run at its start from the call that started it; a strategy it gives
can only narrow what the library allows. See [the embedder's guide](src/embeddable/docs/ARCHITECTURE.md#script-runs-the-exporters-channels-and-the-strategy-2630).

### Answers

A tool answers what the next call needs. What it answers is the reading the tool hands to its
adt-clients call, chosen by `detail` before the request is sent; the answer is never cut — every
row SAP answered is answered. `detail` has four levels:

- `terse` (the default): compact, what the next call needs. A list answers TSV: one header line,
  one row per item, and a `# <field> <value>` line where a value would repeat on every row (a
  package, a task, an object). An item's details come from that item's own tool. `GetWhereUsed`,
  `SearchObject` and `GetPackageContents` open with their distinct-object counts — `# objects`,
  `# unidentified`, one `# by_type TYPE objects N usage_rows N unidentified N` line per type, and
  `# untyped …` when a result has no type — exactly the numbers of their structured `totals`,
  each object told apart by its URI ([Structured answers](docs/user-guide/AVAILABLE_TOOLS.md#structured-answers)).
- `medium`: every field the reading read, without the document's leftovers (URIs, namespaces).
- `full`: the whole parse, the answer as it was before `detail` where a tool did not take it.
- `raw`: what ADT sent. The shape is the tool's, not the call's, and each tool's `detail`
  description names it. A tool that reads one document answers that document as is. A tool that
  assembles reads — package contents and tree, the other repository walks (`GetObjectInfo`,
  `GetNodeStructureLow` included), `SearchSource`,
  `DescribeByList`, the include, structure and function group lists, `GetEnhancements`,
  `GetWhereUsed`, `GetUnitTest`, `GetCdsUnitTest`, `GetUnitTestResult`, `GetCdsUnitTestResult`, the
  unit-test runs, `RuntimeListFeeds`, `CreateTransport`, `CreateTransportTask`, `CreateTableType`,
  `UpdateTableType`, `ActivateObjectLow` — always answers a JSON array of every response the call got, in read order, each as
  `{ "status", "body" }` as ADT sent it, an array even when the call read one: no parse, no
  projection, nothing of ours mixed in. A body the connection hands over as an object is its JSON
  text, bytes their UTF-8 text. When `full` is an error, or reports a read that failed or could not
  be read — an `error` member, a non-empty `failures`, `unreadable`, `append_candidates_unread` or
  `includes_unread`, or `appends_unavailable: true` — `raw` answers `full`'s answer as an error. A
  parse failure is the one exception: `full` an error while every exchange was answered `2xx` (every
  part of a batch envelope included) and our reading refused what came — then `raw` still gives the
  documents. `CreateTransport` answers a read-back that failed — with SAP's response or with none —
  as `{ "responses", "read_back" }`, the responses beside the same note `full` gives. Otherwise `raw`
  is the documents, and a failed exchange `full` neither refuses nor reports (the probe of a batch
  endpoint a destination does not serve) is there as its failed response, never as a gap.

An answer is the complete result or an error, never a partial one. A terse or medium list is
written from the reading's own lists, by construction: each tool states a column schema for every
list its reading holds — a list without one does not compile — and the writer takes the lists from
the reading itself and writes one row (or line, or entry) per item, every cell from that item, so no
formatter chooses its items. A kind of item the approved answer leaves out by definition (the
package and container nodes of a where-used tree, a separator line of an action log, a branch
repeating a transport request already listed, a component's links in an outline) is named with its
reason in the tool's schemas, every item still visited. What a reading cannot show — a node SAP
could not load, an include or a probe SAP refused, a read that failed — is a typed list of the
reading and is written like any other. Every value is escaped: a tab or any line terminator in SAP's
text adds no column and no line. Terse
lists what SAP returned: no row says that something asked for is absent — a consumer reads that with
its own call, or asks `medium` or `full` where a tool states it — while what SAP itself returned stays,
incomplete objects and nodes SAP could not load included (a node SAP could not load is its
`not loaded by SAP` row at terse, medium and full; at raw, SAP's XML carries it).

JSON answers are minified. A compact tool answers as the full tool it reads through, at every
level.

**Migration (24.2.0):** a caller that parsed a tool's default JSON asks for `detail: 'full'`,
which gives the former shape where the tool had no `detail` before; where it had one, the former
terse JSON is `detail: 'medium'`. See the [CHANGELOG](CHANGELOG.md).
The same holds for the tools that moved after it (`GetObjectInfo`, `GetNodeStructureLow`,
`ListATCResults`; `GetSqlQuery`, `GetTableContents` and `HandlerGetData`, whose former terse JSON
is `detail: 'medium'`).

### Batch mode

Calls can be recorded and sent together, in ADT batch envelopes, instead of one request each.
A call's own requests are the server's: a call whose later request is built from an earlier answer
is recorded too, each later step in a later envelope. The server checks nothing between calls:
calls that need each other's answers are the caller's to order, one batch per step. Batch mode is the compact binaries',
on every transport, one tool, `HandlerBatch`: `action: 'begin'` switches
the server into batch mode, every such call is then recorded, answers nothing and takes the next
number (from 1, in the order made), `action: 'end'` sends them all and leaves batch mode whatever
happens, and `action: 'answers'` reads each call's answer by its number — the answer the tool
gives outside batch mode for what SAP answered. The full binaries serve no batch mode; their
debugger batch reads its answers with `DebugBatchAnswers`.

The core binaries batch reads by an explicit handle instead:
`CreateReadEnvelope` answers an `envelope_handle`; a read called with it is recorded under the
next number and sends nothing; `ExecuteReadEnvelope` sends every recorded read together (a read's
own later steps, such as a function module's version list after its metadata, in later envelopes)
and answers each by its number; `DiscardReadEnvelope` and `ListReadEnvelopes` end or list the open
envelopes. See [Envelopes in the core binaries](docs/user-guide/BATCH_MODE.md#envelopes-in-the-core-binaries).

A call the batch table does not list is refused in batch mode — a high-level create or update,
a fallback after a `404`, a poll; its words say what to do. Run such work as phases, each its own batch,
with the single-step tools: create (compact `HandlerWrite` `create`, one request), lock (`HandlerWrite` `lock`;
the handles read with `HandlerBatch` `action: 'answers'`), write (`HandlerWrite` `update` with `lock_handle`, one request;
the whole metadata document in `source_code` for PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE, and for INCLUDE with `part: 'metadata'`), unlock
(`HandlerWrite` `action: unlock`), read back (`HandlerRead`, one request per part: `source` or `metadata`), activate (`HandlerWrite` `activate`, one request; one object, or parts of one class alone, answers its verdict; any other list or `object_adt_type`, and the types the per-object activation leaves to a run, answer `{ run_id }`), and the run's state (`HandlerWrite` `activation_status`, then `activation_results`, by `run_id`; with `with_long_polling: true` the status read is one request SAP holds until the run ends, without it a read answered at once, as often as you choose); a unit-test run is one request with the synchronous runner (`HandlerRun` `unit_run` with `runner: 'sync'`, answering the finished result) or, with the asynchronous runner (`runner: 'async'`, the default), its start (`HandlerRun` `unit_run`, answering `run_id`; by `tests`, or by a run `target` — an object of any run type or a package — which takes this runner), its status (`HandlerTest` `unit_status`, as often as you choose, until `FINISHED`) and its result (`HandlerTest` `unit_result`, one request); a profiled run is its schedule (`HandlerRun` `schedule`, answering `profiler_id`), the run under it (`HandlerRun` `run` with that `profiler_id`) and its trace (`HandlerRead` of a `RUNTIME_PROFILE`: part `traces`, as often as you choose, then a view); a deletion is a deletion check (`HandlerWrite` `delete_check`, one request) and then
the delete (`HandlerWrite` `delete`, the deletion request alone). A message class's or a message's update and delete, and a message's create, are recorded with their own chain (lock, write, unlock, each step in a later envelope). Calls are recorded in the order made, whatever their kind: the server checks
nothing between them, and adt-clients sends consecutive requests of one session type (LOCK and
UNLOCK stateful, the rest stateless) in one envelope and the next run in the next. A transport create (`HandlerTransport`
`create_request`, `create_task`) and a function module's syntax check are recorded the same
way: the task typed from the create's answer, the check built from the module's metadata, each
step in a later envelope. SAP's answer to each request comes back under its call's number as SAP sent
it. Over Streamable HTTP, send the `state_handle` `HandlerBatch` `action: 'begin'` answers as the
`state_handle` argument (or in the `x-mcp-state-handle` request header) on every call of the batch. See
[Batch Mode](docs/user-guide/BATCH_MODE.md), with the list of every recordable call.

Tools that read several objects at once (`GetEnhancements`, `SearchSource`, the package listings
and walks, …) also send their independent reads in ADT batch envelopes. Every envelope — a
step's reads, a batch end, `ExecuteReadEnvelope` — holds at most 100 parts by default, because
large envelopes load the system; `--batch-parts-per-envelope=<parts>`
(`MCP_BATCH_PARTS_PER_ENVELOPE`, YAML `batch.partsPerEnvelope`) sets another bound: the most parts
(requests) in one envelope, each read's (each call's) requests kept together. 24.2.1 and earlier split at 300 reads in some of
those tools; `--batch-parts-per-envelope=300` gives about that size.

Where such a tool reads one request at a time instead (`SearchSource` on a destination without an
ADT batch, the package walks with descriptions), the server keeps one request in flight unless the
consumer sets more: `--requests-in-flight=<requests>` (`MCP_REQUESTS_IN_FLIGHT`, YAML
`requests.inFlight`). On this path `SearchSource` honors that setting with `max_hits` too.
At the limit it stops starting targets and finishes those already in flight. Over RFC it is
always one. 24.2.2 and earlier kept 8.

A model that reads a large object in parts (`GetSourcePart`, `GetObjectOutline`, compact
`HandlerRead` parts `outline` and `elements`) reads the same includes again and again. The read buffer keeps what those
reads fetched — every source on the `ETag` SAP answered with it, a class's source and outline
on its metadata's `ETag` — and the next read asks SAP with `If-None-Match`: a text SAP answers
`304 Not Modified` for comes from what was kept; a `200` is answered as SAP gave it and, with an
`ETag`, replaces the kept text; a failure is answered as it is and drops it (a class SAP does not
answer is read whole and answers as without the buffer). Nothing kept is used without SAP's `304`
on that read. In the server binaries it is on by default and only over HTTP (RFC reads whole).
Each instance has its own, and every call of the instance reads the same kept texts (a long
session, the stdio process; within a long session a renewed password or token
changes nothing). An embedder that builds a server instance per request holds one buffer
per long session and hands its scope to every instance of the session (`readBuffer`); without
it, no buffer — see [The read buffer](docs/architecture/HANDLER_EXPORTER.md#the-read-buffer). Over Streamable HTTP it serves kept instances only (a long session, a call reaching
one by its `state_handle`); a one-request call reads whole. `--read-buffer=false`
(`MCP_READ_BUFFER`, YAML `read-buffer.enabled`) turns it off, `--read-buffer-mb=<megabytes>`
(`MCP_READ_BUFFER_MB`, YAML `read-buffer.mb`) bounds each instance's buffer, so N instances hold
up to N times it; without it the buffer is unbounded and drops nothing (since 26.5.1; 26.5.0 and
earlier bounded it at 64 MB). See [CLI options: Read Buffer](docs/user-guide/CLI_OPTIONS.md#read-buffer).

## Prompts

Every binary lists MCP prompts beside its tools: ready-made requests an MCP client offers the
user. In [Claude Code's words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "Claude Code lists each MCP prompt as
`/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." For a
server named `abap`: `/abap:get (MCP)` in the list, `/mcp__abap__get class ZCL_DEMO` typed.
Other clients show prompts in their own pickers. A prompt answers with an
instruction that names the tools to call, in order, with the user's values filled in; the model
follows it with the tools of the same binary. Nine operation prompts, plain names, each the start of
one tool's work — listed only with `--tool-prompts=on` (`MCP_TOOL_PROMPTS=true`, YAML
`tool-prompts.enabled: true`); off by default since 26.6.0, when only the prompt catalog below is
listed ([CLI options](docs/user-guide/CLI_OPTIONS.md)):

| Prompt | Arguments | Asks the model to |
|---|---|---|
| `create` | `object_type`, `name`, `package_name`, `description`, `transport_request` | create the object |
| `get` | `object_type`, `name` | read the object |
| `update` | `object_type`, `name`, `change`, `transport_request` | read the object, write it with the change described in words (compact: lock, write, unlock) |
| `delete` | `object_type`, `name`, `transport_request` | delete the object |
| `activate` | `object_type`, `name` | activate the object |
| `check` | `object_type`, `name` | check the object |
| `unit_test` | `object_type`, `name`, `include_subpackages` | run the unit tests of a class, program, function group, function module (its whole function group's), CDS view or package |
| `where_used` | `object_type`, `name`, `container` | list the objects that use the object |
| `transport` | `action`, `number`, `description`, `user`, `object_type`, `name`, `target_number` | work with transport requests: create, create a task, list, get a request or a task, list objects, read the log, add, remove or move an object, sort and compress |

`object_type`, `transport`'s `action` and `where_used`'s `container` complete in lower case and
are accepted in any case. A function module also takes `function_group` (not in `unit_test`: a
run names the module alone and covers the ABAP Unit tests of its whole function group); given
for another type, it is refused, not dropped. Each start lists the prompts its tools serve, with the `object_type` values
its tools serve on the system kind; a denied tool or value removes its `object_type` values,
and a prompt with none left is not listed. [PROMPTS.md](docs/user-guide/PROMPTS.md) lists the
prompts and values per binary and kind.

With the guides, the prompt catalog follows the nine (or stands alone, the default): a prompt per
goal (`changes-examine-change`: the goal, your values and the profile whose tools reach it), per workaround a
tools prompt (`workaround-logs`: the steps with the tools the model calls) and, where it has a library script, a
scripts prompt (`workaround-logs-script`: one run of the script, its `client` argument picking how the long run is
launched), and one prompt per analysis script (`analysis-corpus`, …), each listed only where what it needs is
served. The profile `tiny` offers all but the workarounds' tools prompts. Where profile switching is available, the
catalog also offers `choose-profile`. With `--guides off`, operation prompts still follow `--tool-prompts`. See
[The prompt catalog](docs/user-guide/PROMPTS.md#the-prompt-catalog).

One example per family. `/get class ZCL_DEMO` on a full binary answers:

```
Get the CLASS "ZCL_DEMO".
1. Call GetClass with class_name: "ZCL_DEMO".
```

On a compact binary the same prompt answers:

```
Get the CLASS "ZCL_DEMO".
1. Call HandlerRead with object_type: "CLASS", object_name: "ZCL_DEMO", background: false.
```

A value of several words does not fit a slash command, whose arguments Claude Code splits on
whitespace; a client that asks for the arguments in a form, or a `prompts/get`, takes it whole.
`update` with these arguments on a compact binary:

```json
{
  "name": "update",
  "arguments": {
    "object_type": "class",
    "name": "ZCL_DEMO",
    "change": "add a method that returns the current date"
  }
}
```

answers a four-step instruction: read with `HandlerRead`, lock with `HandlerWrite` `lock`, write with
`HandlerWrite` `update` (`lock_handle` from the lock), unlock with `HandlerWrite` `action: unlock`. A value the user did
not give is listed in the instruction as still to fill.

`object_type` and `transport`'s `action` are optional. With the other required arguments given
(`name`; an absent one is refused invalid-params by the SDK's argument check), a `prompts/get`
without one, or with a value the binary does not serve, answers no error but one line naming the values it takes and
telling the model to ask the user, e.g. `No action was given. The transport prompt takes: create,
create_task, list, …. Ask the user which one they want, then call it again.` `BaseMcpServer`
registers the prompts after the tools; the option `prompts: false` registers none. A plain
registration on an SDK `McpServer` registers none of its own accord;
`registerAbapPrompts(server, registry)` adds them
([HANDLER_EXPORTER.md](docs/architecture/HANDLER_EXPORTER.md)).

## Registries

Published in the official MCP Registry and listed on Glama.ai.

- MCP Registry: [docs/deployment/MCP_REGISTRY.md](docs/deployment/MCP_REGISTRY.md)
- Glama.ai:
  <a href="https://glama.ai/mcp/servers/@fr0ster/mcp-abap-adt">
    <img width="380" height="200" src="https://glama.ai/mcp/servers/@fr0ster/mcp-abap-adt/badge" />
  </a>
- DuoM:
  [![DuoM](https://duom.cloud/badge/io.github.fr0ster/mcp-abap-adt)](https://duom.cloud/servers/io.github.fr0ster/mcp-abap-adt)

## Features

The tools of the full binaries (`mcp-abap-adt`, `-http`) by family, as the generated
[tool reference](docs/user-guide/AVAILABLE_TOOLS.md) lists them; the compact binaries serve the
same operations with the object type in the arguments ([Compact tools](compact/docs/AVAILABLE_TOOLS.md)).
A family on one system kind says so; the rest are onprem and cloud.

**Repository objects** — each with `Get`, `Create`, `Update`, `Delete`, and where SAP has them `Check` and `Activate`:
- **🎓 Classes**: `GetClass`, `CreateClass`, `UpdateClass`, `DeleteClass`, `CheckClass`, `ActivateClass`, and the local includes: `Get`/`Update`/`Delete` of `LocalDefinitions`, `LocalTypes`, `LocalMacros`, `LocalTestClass`
- **🔌 Interfaces**: `GetInterface`, `CreateInterface`, `UpdateInterface`, `DeleteInterface`, `CheckInterface`, `ActivateInterface`
- **📝 Programs**: `GetProgram` and `CheckProgram` on premise and in ABAP Cloud. `CreateProgram`, `UpdateProgram`, `DeleteProgram` and `ActivateProgram` on premise.
- **📋 Includes**: `GetInclude` (source or metadata), `GetMainPrograms` (onprem and cloud); writes onprem: `CreateInclude`, `UpdateInclude`, `UpdateIncludeMetadata`, `DeleteInclude`, `ActivateInclude`
- **🧩 Function groups and modules**: `GetFunctionGroup`, `CreateFunctionGroup`, `UpdateFunctionGroup`, `DeleteFunctionGroup`, `CheckFunctionGroup`, `ActivateFunctionGroup`; `GetFunctionModule`, `CreateFunctionModule`, `UpdateFunctionModule`, `DeleteFunctionModule`, `CheckFunctionModule`, `ActivateFunctionModule`; function includes: `GetFunctionInclude`, `CreateFunctionInclude`, `UpdateFunctionInclude`, `DeleteFunctionInclude`, `ListFunctionGroupIncludes`, `ListFunctionModules`
- **📦 Packages**: `GetPackage`, `GetPackageContents`, `GetPackageTree`, `CreatePackage` (a structure package or a local (LOCAL) package needs no `super_package`), `UpdatePackage`, `DeletePackage`, `CheckPackage`
- **🏗️ Domains and data elements**: `GetDomain`, `CreateDomain`, `UpdateDomain`, `DeleteDomain`, `CheckDomain`, `ActivateDomain`; `GetDataElement`, `CreateDataElement`, `UpdateDataElement`, `DeleteDataElement`, `CheckDataElement`, `ActivateDataElement`
- **🗄️ Tables and structures**: `GetTable`, `CreateTable`, `UpdateTable`, `DeleteTable`, `CheckTable`, `ActivateTable`; `GetStructure`, `GetStructuresList`, `CreateStructure`, `UpdateStructure`, `DeleteStructure`, `CheckStructure`, `ActivateStructure`
- **🧾 Table types**: `GetTableType`, `CreateTableType`, `UpdateTableType`, `DeleteTableType`, `CheckTableType`, `ActivateTableType` — the create and the update take the definition (row type, access, key) and answer the definition SAP stored
- **📋 Field lists**: `GetDdicFields` (compact `HandlerRead` part `fields`) — every field of a table, structure or database view in one call, the fields of its includes and append structures resolved
- **⚙️ Table technical settings**: `GetTableSettings`, `UpdateTableSettings` — the settings given are written, the rest kept as stored; the update activates the table when asked
- **🔤 Text elements**: `GetTextElements` reads program and function group text symbols, selection texts and headings, and class text symbols, on premise and in ABAP Cloud. `UpdateTextElements` writes each supplied part as a complete list. Program text writes are available on premise. Function group and class text writes are available on both system types.
- **👁️ CDS data definitions**: `GetDdl`, `CreateDdl`, `UpdateDdl`, `DeleteDdl`, `CheckDdl`, `ActivateDdl`
- **🔧 RAP behavior**: `GetBehaviorDefinition`, `CreateBehaviorDefinition`, `UpdateBehaviorDefinition`, `DeleteBehaviorDefinition`, `CheckBehaviorDefinition`, `ActivateBehaviorDefinition`; `GetBehaviorImplementation`, `CreateBehaviorImplementation`, `UpdateBehaviorImplementation`, `DeleteBehaviorImplementation`
- **📋 Metadata extensions**: `GetMetadataExtension`, `CreateMetadataExtension`, `UpdateMetadataExtension`, `DeleteMetadataExtension`, `CheckMetadataExtension`, `ActivateMetadataExtension`
- **🌐 Service definitions and bindings**: `GetServiceDefinition`, `CreateServiceDefinition`, `UpdateServiceDefinition`, `DeleteServiceDefinition`, `ActivateServiceDefinition`; `GetServiceBinding`, `CreateServiceBinding`, `UpdateServiceBinding`, `DeleteServiceBinding`, `ActivateServiceBinding`, `ValidateServiceBinding`, `ListServiceBindingTypes`; `GetServiceBindingPreviewUrl` — the browser URL of a published binding's Fiori preview, beside its OData service and `$metadata` URLs (OData V2 and V4)
- **✉️ Message classes**: `GetMessageClass`, `CreateMessageClass`, `UpdateMessageClass`, `DeleteMessageClass`, and one message: `GetMessageClassMessage`, `CreateMessageClassMessage`, `UpdateMessageClassMessage`, `DeleteMessageClassMessage`
- **🔣 Type groups** (new in 25.0.0): `GetTypeGroup` (source or metadata) and its version tools on onprem and cloud; `CreateTypeGroup`, `UpdateTypeGroup`, `DeleteTypeGroup`, `ActivateTypeGroup` onprem (ABAP Cloud refuses a type group's create)
- **🔍 Enhancements**: `GetEnhancements`, `GetEnhancementSpot`, `GetEnhancementImpl` (ABAP Cloud answers its read `403`, passed on as SAP gave it)
- **⚡ Activation**: `ActivateObjects` — one object or a list, together, text elements included; `GetInactiveObjects` lists what waits for activation
- **🕓 Versions and drafts**: `GetObjectVersions`, `GetObjectVersionSource`, `GetObjectVersionDiff`, and per type (`Get<Type>Versions`, `…VersionSource`, `…VersionDiff`); `GetObjectDraft` — whether an object holds an unactivated change, and whose

**Analysis and search**:
- **🔎 Where-used and search**: `GetWhereUsed`, `SearchObject`, `SearchSource` (locate text in ABAP source inside packages), `GetObjectsByType`, `GetObjectsList`
- **🧭 Structure and metadata**: `GetObjectOutline` (components with their source lines; its `kinds` and `parts` views new in 25.0.0), `GetSourcePart` (one element's source, new in 25.0.0), `UpdateSourcePart` (a part changed by a unified diff, new in 26.1.0), `GetObjectStructure`, `GetObjectInfo`, `DescribeByList`, `GetObjectNodeFromCache`, `GetTypeInfo`, `GetAdtTypes`, `GetTransaction`
- **📖 ABAP keyword documentation**: `GetAbapKeywordDocumentation` (the system's own documentation: a page for a word or phrase, or a topic a link names), compact `HandlerSearch` `keyword_documentation`

**Test and quality**:
- **✅ ATC**: `RunATC`, `GetATCRunStatus`, `GetATCFindings` — one run over several objects, findings read back by worklist; `ListATCResults`, `GetATCResult` — the stored ATC results, central and users' runs; the ATC setup and check variants of your own — [ATC](docs/user-guide/ATC.md)
- **🧪 ABAP Unit**: per test carrier — `CreateUnitTest` / `UpdateUnitTest` / `DeleteUnitTest` / `RunUnitTest` for a class, `CreateCdsUnitTest` / `UpdateCdsUnitTest` / `DeleteCdsUnitTest` / `RunCdsUnitTest` for a CDS view, `CreateProgramUnitTest` / `UpdateProgramUnitTest` (onprem) / `RunProgramUnitTest` for a report, `CreateFunctionGroupUnitTest` / `UpdateFunctionGroupUnitTest` / `RunFunctionGroupUnitTest` / `RunFunctionModuleUnitTest` for a function group; `RunAbapUnit` for any run target, a package with or without its subpackages; `GetUnitTestResult` reads a run by its `run_id`. A run waits for its result by default (`wait`), or answers the `run_id` at once with `wait: false`

**🚚 Transports**: `CreateTransport`, `CreateTransportTask`, `GetTransport`, `ListTransports` (a user's requests), `ReadTransportObjects`, `ReadTransportActionLog`, `AddTransportObject`, `RemoveTransportObject`, `MoveTransportObjects`, `SortAndCompressTransportTask`

**Debug and runtime**:
- **🐞 Debugger** (in both sets): ABAP and AMDP — breakpoints (line, exception, statement, message; a line breakpoint may carry a condition), a background run of a class or report caught at them, another user's requests and terminal mode, stack, variables, watchpoints, steps, leaving a debuggee running, the debugger settings, memory sizes and snapshots (`Debug*`, `AmdpDebug*`, `MemorySnapshot*`). A debug session is named by a `state_handle` and survives between tool calls on every transport. In user mode a breakpoint catches every request of the request user (the connected SAP user unless another is named): where that must not be possible, deny the debugger. See [Debugger](docs/user-guide/DEBUGGER.md)
- **▶️ Runs and profiling**: `RuntimeRunClass`, `RuntimeRunProgram` (onprem), each optionally under a profiler trace, and `RuntimeCreateProfilerTraceParameters`; the trace reads `RuntimeListProfilerTraceFiles`, `RuntimeGetProfilerTraceData`, `RuntimeAnalyzeProfilerTrace`
- **📡 Dumps and feeds**: `RuntimeListFeeds` (dumps — filtered by user, runtime error, exception, object, package or component, and read past SAP's 100 entries per request — system messages, gateway errors), `RuntimeGetDumpById`, `RuntimeListSystemMessages` (SM02), `RuntimeGetGatewayErrorLog` (onprem)

**Server and sessions**:
- **⏳ Background runs**: `GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun` — a long read called with `background: true` answers a `run_handle` at once (see [Long reads answer in the call](#long-reads-answer-in-the-call)); a class or program run may go on in the background too
- **🔗 Long session**: on stdio the process is the long session; over Streamable HTTP (`mcp-abap-adt-http`, `-compact-http`) `SessionOpen` / `SessionClose` (compact: `HandlerSession`) open and close one, every tool takes an optional `state_handle` argument that routes the call to it, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) without one is refused `long_session_required`, nothing sent; the session keeps one instance and its SAP session for a run of calls and logs it off at the close, or at the idle bound. See [`@mcp-abap-adt/http`](http/README.md#held-state-and-the-long-session)
- **🧹 Leftover sessions** (stdio binaries): `ListLeftoverSessions`, `LogoffLeftoverSession` (compact: `HandlerSession` `leftover_list`, `leftover_logoff`) — the SAP sessions an ended process left
- **📦 Batch mode** (compact binaries): `HandlerBatch` — see [Batch mode](#batch-mode)
- **💬 MCP prompts**: nine prompts beside the tools — see [Prompts](#prompts)
- **🛡️ Access restrictions**: `--allow-actions`, `--deny-actions`, `--default-action`, `--script-only-actions`, package, request and table lists — see [Access restrictions](#access-restrictions)
- **🚀 SAP BTP Support**: JWT/XSUAA authentication with browser-based token helper
- **🔑 Destination-Based Authentication**: Service key-based authentication with automatic token management (see [Client Configuration](docs/user-guide/CLIENT_CONFIGURATION.md#destinations))
- **💾 Data tools, off unless enabled**: `GetSqlQuery` (freestyle ABAP SQL), `GetTableContents` (the data preview), compact `HandlerGetData` — see [The data tools](#the-data-tools-off-unless-enabled)

- **🌿 abapGit**: `ListAbapGitRepos`, `CheckAbapGitExternalRepo`, `LinkAbapGitRepo`, `UnlinkAbapGitRepo`, `PullAbapGitRepo`, `GetAbapGitModifiedObjects`, `GetAbapGitStaging`, `PushAbapGitRepo`, `CheckAbapGitRepo`, `GetAbapGitFile`, `SwitchAbapGitBranch`, `GetAbapGitErrorLog`; compact `HandlerAbapGit` - The git loop on a package, see [abapGit](#abapgit-the-git-loop-on-a-package)

### abapGit: the git loop on a package

The abapGit tools drive the abapGit service SAP serves through ADT (`/sap/bc/adt/abapgit/…`): on
ABAP Cloud SAP's own, on premise the open-source abapGit ADT backend installed in the system. Each
operation is offered where that system's abapGit serves it:

| Operation | Full tool | Compact | On premise | ABAP Cloud | Under `--set ro` |
|---|---|---|---|---|---|
| List the linked repositories (key, package, branch, remote URL; on cloud the run state and its log key) | `ListAbapGitRepos` | `HandlerAbapGit` `repos` | yes | yes | yes |
| Check a remote before linking: access mode and branches | `CheckAbapGitExternalRepo` | `HandlerAbapGit` `external_repo` | yes | yes | yes |
| Link a package to a remote | `LinkAbapGitRepo` | `HandlerAbapGit` `link` | yes, and imports the branch | yes, the link only | no |
| Unlink (the objects stay) | `UnlinkAbapGitRepo` | `HandlerAbapGit` `unlink` | yes | yes | no |
| Pull | `PullAbapGitRepo` | `HandlerAbapGit` `pull` | yes, in the call | yes, as SAP's job | no |
| The objects a pull would change, with SAP's action for each | `GetAbapGitModifiedObjects` | `HandlerAbapGit` `modified_objects` | — | yes | yes |
| Stage: what changed, with its files, and the proposed author and committer | `GetAbapGitStaging` | `HandlerAbapGit` `staging` | yes | yes | yes |
| Commit and push the chosen objects | `PushAbapGitRepo` | `HandlerAbapGit` `push` | yes, in the call | yes, as SAP's job | no |
| Check that the system reaches the remote | `CheckAbapGitRepo` | `HandlerAbapGit` `checks` | yes (see below) | yes | yes |
| Read one file, local or remote | `GetAbapGitFile` | `HandlerAbapGit` `file` | yes | yes | yes |
| Switch the branch, or create it in the remote | `SwitchAbapGitBranch` | `HandlerAbapGit` `switch_branch` | yes | — | no |
| Read a pull's or a push's run log | `GetAbapGitErrorLog` | `HandlerAbapGit` `error_log` | — | yes | yes |

- **Always listed; served where the system serves abapGit.** `tools/list` lists the abapGit tools
  without any request to SAP (no logon, no discovery; `--deferred-logon` included). Whether the
  system serves abapGit is decided when a tool is called: a system whose discovery does not list
  `/sap/bc/adt/abapgit/repos` (an on-premise system without the abapGit ADT backend, say) answers
  the call `abapgit_not_served` and nothing else is sent. The server reads the discovery once per
  system when its connection logs on, and an abapGit call uses that answer; where the logon's read
  failed, or the connection is a host's own, the call reads the discovery itself, keeps it for the
  process, and keeps nothing of a failed read: the next call reads it again.
- **Any git host over HTTPS** — GitHub, GitLab, Bitbucket, Azure DevOps, Gitea, a self-hosted
  server on a port of its own. SAP's abapGit connects to the host, not this server: it chooses
  Basic or Digest from the host's answer and sends a token as the password, and the host's
  certificate must be trusted in the system.
- **Git credentials come from approved endpoints, never from a tool argument.** An approved
  endpoint is an exact remote URL with its user and token, and its optional aliases: over stdio
  the destination's `<name>.abapgit.yaml` beside its `<name>.env`; over Streamable HTTP the
  request's `x-abapgit-remote`, `x-abapgit-user` and `x-abapgit-token` headers, for that request
  only; an embedder's
  `HandlerExporter` or `BaseMcpServer` takes them as its `abapGitEndpoints` option, for that instance. A credential is
  attached only to the remote that matches exactly; any other remote is sent without one. The
  credential reaches SAP's abapGit request and nothing else: no log line, no answer, no error, no
  background-run record. See
  [Authentication: abapGit remotes](docs/user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints).
- **Answers are facts only.** A tool answers the facts SAP's document states — statuses, object
  lists, SAP's message class and number — never SAP's message texts, bodies or headers, and
  nothing is cut. The tools that answer lists (`ListAbapGitRepos`, `CheckAbapGitExternalRepo`,
  `GetAbapGitModifiedObjects`, `GetAbapGitStaging`,
  `GetAbapGitErrorLog`; the compact actions alike) take `detail`: `terse` (the default: TSV of
  the identifiers and a short description), `medium` (TSV of every fact field) or `full` (the
  whole facts object as JSON); there is no `raw`. A refusal from SAP is its fixed words and its
  facts (`status`, `messageClass`, `messageNumber`, on cloud `CheckAbapGitRepo`'s
  `gitHttpStatus`) as JSON.
- **Long runs end on SAP's answer; nothing runs on the server's clock.** No abapGit tool takes a
  timeout. On premise, link, pull and push are SAP's synchronous writes: the call ends on SAP's
  answer, and the caller's cancel does not cut it; with `background: true` (on premise only; full
  `LinkAbapGitRepo`, `PullAbapGitRepo`, `PushAbapGitRepo`, compact `HandlerAbapGit` `link`, `pull`,
  `push`) it runs as a [background run](docs/user-guide/README.md#background-runs-of-a-class-or-a-program)
  on an ABAP session of its own, which `DiscardBackgroundRun` cannot cut; without a background-run
  store or a fresh connection `background: true` is refused, never run in the call. On ABAP Cloud,
  pull and push are SAP's own job: the call answers `accepted` at once, no route cancels the job,
  `ListAbapGitRepos` shows its run state and `GetAbapGitErrorLog` its log.
- **A cloud pull can overwrite only the objects it names.** `GetAbapGitModifiedObjects` (compact
  `modified_objects`) lists what a pull would change: every changed object of the repository, its
  own package left out, with SAP's action — `2` update (changed only in the remote), `3` overwrite
  (changed in the system), and add, delete, re-create, package move — and as package warnings the
  objects whose package in the system differs from the one their path maps to. On ABAP Cloud a pull
  without a selection hands SAP's job the whole list, and the job brings each object to its remote
  version, a package warning with action `5` excepted (SAP sets it to not imported whatever is
  selected). `PullAbapGitRepo` (compact `pull`) takes `overwrite`, on the cloud only: the listed
  objects to overwrite, each once, by its type and name as the list answers them. The server reads
  the list and sends the named entries as it answered them. SAP's job then recomputes the list when
  it runs and selects by **name** alone. Of the objects not named, a remote-only add or update is
  imported, and every other one keeps its system state: a change in the system, a remote deletion
  (SAP deletes only selected entries) and an object of another package (SAP leaves every unselected
  package warning out). A package warning with action `5` (delete and re-create) cannot be selected:
  SAP sets it to not imported. A change made between the read and the job is judged by SAP the same
  way, unseen by the server. Refused: `overwrite` on premise (`abapgit_overwrite_not_declared`,
  nothing sent; SAP's on-premise pull takes no selection and overwrites them all), an object named
  twice (`abapgit_overwrite_duplicate`, nothing sent), and after the repository list and the
  modified-objects read, an object the list does not hold (`abapgit_overwrite_not_listed`) or a
  name it holds under two types, in one list or across both (`abapgit_overwrite_ambiguous`: SAP
  selects by name within each list, the server refuses any collision).
- **An on-premise import whose SAP request is lost: unverified.** Stopping a stdio
  server logs its connections off, a running background run's included. When that loses an
  on-premise link's or pull's SAP request or its response, what SAP does is **unverified**: it has
  been neither read in SAP's code nor measured, and the server does not learn the outcome. Do not
  assume the import finished or was rolled back: read the repository's staging with the tool's own
  read, `GetAbapGitStaging` (compact `HandlerAbapGit` `staging`); it shows the current
  differences and cannot tell which writes came from the interrupted pull (on ABAP Cloud also
  `GetAbapGitModifiedObjects` and the run log, `GetAbapGitErrorLog`). On ABAP Cloud a pull or push
  is SAP's job, accepted before the call answers: closing the connection does not stop it. A
  Streamable HTTP disconnect leaves calls and runs going.
- **What an import writes** (read in SAP's code): an on-premise link imports the whole remote
  branch, and an on-premise pull the branch the repository is linked on, both with every overwrite
  and every "object of another package" decision set to yes — objects changed in the system are
  overwritten, subpackages are created as the folder logic derives them, and objects held by other
  packages are written too. A cloud link writes the link only. A cloud pull imports as inactive objects, and, given a transport request, creates a task in it
  for the user who has none. A push writes a commit in the remote and nothing in the system;
  `SwitchAbapGitBranch` with `create: true` creates the branch in the remote. A cloud pull given
  `overwrite` imports, of the listed objects outside the selection, the remote-only adds and updates
  only (measured for an update; the rest read in SAP's code); see the entry above.
- **Link and pull are refused under access restrictions.** While any `allowed-packages` or
  `allowed-requests` entry is configured, link and pull (full and compact) are refused
  `abapgit_import_not_allowed`, nothing sent: what they write is not bounded by the packages and
  requests they name. Push, unlink and branch switch are checked against the repository's
  package, read from SAP's repository list first. See
  [Access restrictions: abapGit](docs/user-guide/ACCESS_RESTRICTIONS.md#abapgit).
- **The run log is cloud's.** On-premise abapGit keeps no run log in its repository list, so
  `GetAbapGitErrorLog` (compact `error_log`) is cloud only; its `app_log_key` must be the one the
  repository list shows for that repository.
- **On premise, `CheckAbapGitRepo` meets SAP's fault.** The on-premise backend answers the check
  with SAP's runtime error `SYNTAX_ERROR` (measured); the call returns SAP's answer as it is.
- **Reads under `--set ro`, writes under `--set rw` alone.** Each tool and each compact
  action can be denied with `--deny-actions` (`HandlerAbapGit.push`).
- **No tool reads a remote branch's settings for a package.** SAP answers that only after linking
  the repository to the package, reading its settings and removing the link — a write to read, so
  no tool does it. The library's workaround script `abapgit-branch-info` (ABAP Cloud, under
  `--allow-workaround`) takes that route in the open: it links, reads and removes only the link it
  made. `CheckAbapGitExternalRepo` (compact `external_repo`) reads the remote's branches with no link.
- The abapGit tools need the MCP server's admission (the repository-list read, the endpoint
  binding): an embedder's plain registration (`HandlerExporter`) registers none of them.

> ℹ️ **ABAP Cloud limitation**: Direct ADT data preview of database tables is blocked by SAP BTP backend policies. The server returns a descriptive error when attempting such operations. On-premise systems continue to support data preview.

## Documentation

### For Users
- **[Docs Index](docs/README.md)** - Full documentation index
- **[Installation Guide](docs/installation/README.md)** - Installation variants (full or compact; HTTP, RFC or SNC) and platform guides
- **[RFC Setup](docs/installation/RFC_SETUP.md)** - RFC and SNC: the SAP NW RFC library at run time, the prebuilt RFC module and where to build one
- **[User Guide](docs/user-guide/README.md)** - End-user docs (auth, config, tools)
- **[Authentication & Destinations](docs/user-guide/AUTHENTICATION.md)** - Destination-based auth and service keys
- **[Script Runs](docs/user-guide/SCRIPT_RUNS.md)** - A model's JavaScript program calling the session's tools (`RunScript`, `RunScripts`, `GetScriptRun`, `StopScript`; compact `HandlerScript*`): what a script may call, the JSON rule, whose run it is, how it ends, Node 22.13 or later (not in a portable build), a worked example
- **[Batch Mode](docs/user-guide/BATCH_MODE.md)** - The compact binaries' `HandlerBatch`: record independent calls, send them together in batch envelopes at the batch's end, read their answers by number; which calls are recorded
- **[MCP Prompts](docs/user-guide/PROMPTS.md)** - The nine prompts (`create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`) per binary and kind, their `object_type` values, how a client shows them, the refusal
- **[Tool Search](docs/user-guide/TOOL_SEARCH.md)** - The three texts each listed tool carries — `description` for the model, `keywords` for BM25, `semantic` for vector search — and where a client reads them
- **[abapGit](#abapgit-the-git-loop-on-a-package)** - The git loop on a package: the tools per system, any git host over HTTPS, approved endpoints per transport ([credentials](docs/user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints)), long runs, what an import writes, the refusal under [access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md#abapgit)
- **[Debugger](docs/user-guide/DEBUGGER.md)** - Debug sessions and their handle, the SAP ids, what keeps a session alive on each transport, what ends it
- **[Handlers Management](docs/user-guide/HANDLERS_MANAGEMENT.md)** - The four binaries and the tools each serves in either set
- **Configurator**: `@mcp-abap-adt/configurator` (repo: [`mcp-abap-adt-conf`](https://github.com/fr0ster/mcp-abap-adt-conf)) provides the `mcp-conf` CLI to auto-configure clients
- **Tools by level**
  - [Read-Only Tools](docs/user-guide/AVAILABLE_TOOLS_READONLY.md)
  - [High-Level Tools](docs/user-guide/AVAILABLE_TOOLS_HIGH.md)
  - [Compact Tools](compact/docs/AVAILABLE_TOOLS.md) (the low set's analogue since 19.0.0)

### For Administrators
- **[Security](SECURITY.md)** - Never more secure than its host: who may call the server, HTTPS, TLS to SAP, credentials and state handles, a deployment checklist
- **[Deployment Docs](docs/deployment/README.md)** - MCP Registry, Docker, release notes
- **[Server Configuration](docs/configuration/YAML_CONFIG.md)** - YAML config reference

### For Developers
- **[Architecture Documentation](docs/architecture/README.md)** - System architecture and design decisions
- **[Development Documentation](docs/development/README.md)** - Testing guides and development resources
- **[CHANGELOG.md](CHANGELOG.md)** - Version history and changes
- **[docs/MIGRATION-26.6.md](docs/MIGRATION-26.6.md)** - 26.5 to 26.6.0: SSE removed, each SSE binary's Streamable HTTP twin, the 2026-07-28 era and `--protocol legacy`
- **[docs/MIGRATION-26.5.md](docs/MIGRATION-26.5.md)** - 26.5.0 to 26.5.1: state only inside a long session (on Streamable HTTP `SessionOpen` first), ownership by the long session instead of the SAP user, global resources on disk, the store contracts keyed by session, `RuntimeRunClass`'s profile answer, the header correction's resend, the read buffer's bound
- **[docs/MIGRATION-24.0.md](docs/MIGRATION-24.0.md)** - Static types: a tool's schema is zod, an entry carries its typed `call`, `registerTool` takes the entry, the args-only form and its helpers are gone, typed handler arguments; `CreateDomain` requires `package_name`, compact `HandlerCreate` `BEHAVIOR_IMPLEMENTATION` `behavior_definition`; the low-to-compact table as it stands
- **[docs/MIGRATION-23.0.md](docs/MIGRATION-23.0.md)** - Includes are created by `CreateInclude`, not `CreateProgram`; the include and table-type tools; a plain `./handlers` registration lists and calls on its stated system type; `ToolHandler` is either call form; `HandlerExporter` without background runs and the debugger; compact cloud schemas; the search table's shape
- **[docs/MIGRATION-22.0.md](docs/MIGRATION-22.0.md)** - The system type decides the tools and the object types each argument accepts (the ADT type tables of interfaces-adt 24, adt-clients 39); inspection needs the system type; friendly names and main types; the search filter's names; RunATC per system type; arguments now required
- **[docs/MIGRATION-20.0.md](docs/MIGRATION-20.0.md)** - RFC on connection 19 and sap-rfc-lite 0.3.2: nothing compiled on install, prebuilt bindings for three platforms, the RFC library at run time, the portable build on 0.3 only; Streamable HTTP: held state by the `state_handle` argument, and the long session
- **[docs/MIGRATION-19.0.md](docs/MIGRATION-19.0.md)** - A package per transport and tool set (seventeen packages, twelve binaries), the system type required, the low set gone, the auth chain on 6.0, logoff at every session end
- **[docs/MIGRATION-18.0.md](docs/MIGRATION-18.0.md)** - The debugger on adt-clients 29: what an embedder of lib/debugger changes; a start needs a breakpoint
- **[docs/MIGRATION-17.0.md](docs/MIGRATION-17.0.md)** - The HTTPS certificate is verified; a message class needs a responsible
- **[docs/MIGRATION-16.0.md](docs/MIGRATION-16.0.md)** - Authentication on auth-broker 4: four authentications, destinations
- **[docs/MIGRATION-14.0.md](docs/MIGRATION-14.0.md)** - The compact facade moved to its own
  packages and `--exposition=compact` became the `mcp-abap-adt-compact` command
- **[docs/MIGRATION-13.0.md](docs/MIGRATION-13.0.md)** - What a consumer on the 12.x contract changes
- **[docs/MIGRATION-12.0.md](docs/MIGRATION-12.0.md)** - What a consumer on the 11.x contract changes

## Dependencies

Two packages do the work:

- **[@mcp-abap-adt/connection](https://www.npmjs.com/package/@mcp-abap-adt/connection)** – connection/auth/session layer
- **[@mcp-abap-adt/adt-clients](https://www.npmjs.com/package/@mcp-abap-adt/adt-clients)** – Builder-first ADT clients

and six packages declare the contracts both of them and this project are written against — `@mcp-abap-adt/interfaces-adt`, `-adt-connection` (where `IAbapConnection` and `IAdtWireResponse` live), `-network`, `-auth`, `-auth-sap` and `-utils`. They replace the single `@mcp-abap-adt/interfaces` umbrella, which is no longer published: a consumer naming a contract package directly gets one copy of it in the tree and takes its majors one domain at a time.

The verdict on an ADT answer is a strategy, not a default: since `adt-clients` 23 no member judges its own answer, and the readings this project passes to every call are its own code (`src/lib/readings/` of `@mcp-abap-adt/lib`, internal: no export). They came from `@mcp-abap-adt/adt-strategies` 0.30.7, which is no longer a dependency. That is what keeps a refusal ADT embeds in an HTTP `200` — an activation that did not activate, a delete that was refused — from reaching a caller as success.

Everything above is installed by `npm install` and published to npm. `@mcp-abap-adt/sap-rfc-lite` is optional and only needed for the RFC transport (and so for SNC). It has no install script: it carries a prebuilt binding for Linux x64 (glibc), Windows x64 and macOS ARM64 and compiles nothing on install; elsewhere a binding is built by hand. At run time it needs the SAP NW RFC library — SAP GUI's 64-bit `sapnwrfc.dll` in `System32` on Windows, else the SAP NW RFC SDK. Check it is installed with `npm ls -g @mcp-abap-adt/sap-rfc-lite`. See [RFC Setup](docs/installation/RFC_SETUP.md).

---


## Running the Server

### Global Installation (Recommended)
After installing globally with `npm install -g`, you can run from any directory:

```bash
# Show help
mcp-abap-adt --help

# Default stdio mode (for MCP clients; the destination comes from --mcp, or from a .env file named with --env or --env-path: a .env in the working directory is read only when named)
mcp-abap-adt --system-type=<onprem|cloud>

# Streamable HTTP on a custom port (@mcp-abap-adt/http; credentials from x-sap-* headers)
mcp-abap-adt-http --port=8080 --system-type=<onprem|cloud>

# Use stdio mode with auth-broker (--mcp parameter)
mcp-abap-adt --mcp=TRIAL --system-type=cloud

# Use env destination from platform sessions store
mcp-abap-adt --env=trial --system-type=cloud

# Use explicit .env file path
mcp-abap-adt --env-path=/path/to/my.env --system-type=<onprem|cloud>


# The compact servers take their full counterpart's options
mcp-abap-adt-compact --env-path=/path/to/my.env --system-type=<onprem|cloud> # npm install -g @mcp-abap-adt/compact
mcp-abap-adt-compact-http --port=8080 --system-type=<onprem|cloud> # npm install -g @mcp-abap-adt/compact-http

# Every server: the set (ro by default) and the profile (tiny by default)
mcp-abap-adt --env-path=/path/to/my.env --system-type=<onprem|cloud> --set rw --profile full
```

### Development Mode
```bash
npm install
npm run build
npm test
```

The checkout is not runnable as a server by itself: `server/` takes `@mcp-abap-adt/lib` as a package. To run a build, pack both and install the tarballs together — see [From source](docs/installation/INSTALLATION.md#from-source-development).

### Environment Configuration

Env resolution:
1. `--env-path=<path|file>` (or `MCP_ENV_PATH`) for explicit `.env` file.
   - Absolute path: used as-is.
   - Relative path or file name only (e.g. `my.env`): resolved from current working directory.
2. `--env=<destination>` for destination file in standard sessions store:
   - Unix: `~/.config/mcp-abap-adt/sessions/<destination>.env`
   - Windows: `%USERPROFILE%\\Documents\\mcp-abap-adt\\sessions\\<destination>.env`

Nothing is looked up in the working directory: a server started inside someone else's project must not
take their settings. A `.env` there is read only when you name it (`--env-path=./.env`).

Whichever file is chosen is read **and written back** with a renewed token, whatever `--unsafe` says. A destination is read once per process: a change to its `.env` from outside takes effect on restart. `.env` and environment variables hold secrets and the session; a YAML config file holds configuration only and refuses a secret-looking key.

**Example .env file:**
```bash
SAP_URL=https://your-sap-system.example
SAP_CLIENT=100
SAP_AUTH_TYPE=basic
SAP_CONNECTION_TYPE=http
SAP_USERNAME=your-username
SAP_PASSWORD=your-password
```

A destination states its connection type: `SAP_CONNECTION_TYPE` (`http` or `rfc`) in its `.env`, `--connection-type`, the process environment or YAML `connection-type`. There is no default; a destination that states none is refused at startup, naming the places it can be set. A service key carries none, so a `--mcp` destination read from one takes it from the command line, the environment or YAML.

A JWT you already hold is not served over stdio: send it in the `x-sap-jwt-token` header to
`mcp-abap-adt-http` (`@mcp-abap-adt/http`), or create
the session with `mcp-auth`.

For RFC connection — the destination states its address, its client and its logon language, and no `SAP_URL`:
```bash
SAP_ASHOST=your-application-server.example
SAP_SYSNR=00
SAP_CLIENT=100
SAP_LANGUAGE=EN
SAP_AUTH_TYPE=basic
SAP_USERNAME=your-username
SAP_PASSWORD=your-password
SAP_CONNECTION_TYPE=rfc
```

`SAP_CONNECTION_TYPE=rfc` in the destination's `.env` (the `--env` / `--env-path` file, or `<auth-broker-path>/sessions/<name>.env` for `--mcp=<name>`) selects RFC, as do `--connection-type=rfc`, the process environment and YAML `connection-type: rfc`; the connection type is decided before anything else of the destination is read. An RFC destination states exactly one address — an application server (`SAP_ASHOST` and `SAP_SYSNR`, its two-digit system number) or a message server (below) — and `SAP_CLIENT` and `SAP_LANGUAGE`. Nothing is derived from a URL and nothing has a default. Each key is also a CLI option and a YAML key of its name (`--ashost`, `--sysnr`, `--client`, `--language`, …, YAML `ashost`, …), read in one order: the CLI, then the process environment, then the destination's own `.env` (or a service key's fallback), then YAML. The destination's `.env` does not feed the process environment for them. A destination that states a URL over RFC, two addresses, none, an incomplete one, or no client or language is refused at startup, naming the keys. See [RFC Setup Guide](docs/installation/RFC_SETUP.md) for prerequisites (the SAP NW RFC library at run time).

**Through a message server and a logon group** (load-balanced logon): instead of `SAP_ASHOST` and `SAP_SYSNR`, state `SAP_MSHOST` with `SAP_MSSERV` or `SAP_SYSID` (or both) and `SAP_GROUP` (the logon group). `SAP_SAPROUTER` goes with either address. Each is also `--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter`, or the YAML key of that name, in the order above. The server passes the fields as stated and adds nothing. Logon through a message server is implemented and unit-tested, but not yet measured on a live system (as of 2026-10-20): if the SDK refuses `SAP_MSSERV` without `SAP_SYSID`, add `SAP_SYSID`.

```bash
SAP_MSHOST=your-message-server.example
SAP_SYSID=ABC
SAP_GROUP=<logon group>
SAP_CLIENT=100
SAP_LANGUAGE=EN
SAP_AUTH_TYPE=basic
SAP_USERNAME=your-username
SAP_PASSWORD=your-password
SAP_CONNECTION_TYPE=rfc
# Optional: SAP_MSSERV=sapmsABC, SAP_SAPROUTER=/H/your-router.example/S/3299/H/
```

An embedder of `@mcp-abap-adt/lib` that reads a configuration from outside the type system (an env file, the environment, YAML) validates it before it builds an `ISapConfig` — the union of `ISapHttpConfig` and `ISapRfcConfig`, narrowed on `connectionType`; a typed `SapConfig` it hands to the server is used as typed. Over RFC `getBaseUrl()` answers `undefined`: `GetServiceBindingPreviewUrl` answers paths, and an injected connection's background runs need the `system` the host states (`ConnectionContext`).

For SNC (passwordless logon over RFC, no user or password):
```bash
SAP_ASHOST=your-application-server.example
SAP_SYSNR=00
SAP_CLIENT=100
SAP_LANGUAGE=EN
SAP_CONNECTION_TYPE=rfc
SAP_AUTH_TYPE=snc
SAP_SNC_PARTNERNAME='p:CN=<system>, O=<org>, C=<country>'
# Creates need a responsible person; over SNC no login is known
SAP_RESPONSIBLE=<your ABAP user>
# Optional: SAP_SNC_QOP, SAP_SNC_LIB, SAP_SNC_MYNAME
```
The credential of the installed SNC product (for example a Secure Login Client) is mapped to an ABAP user by its SNC name. `SAP_CONNECTION_TYPE=rfc` (or `--connection-type=rfc`) is required: SNC logs on over RFC only, and an SNC destination with HTTP is refused. SNC needs the SAP NW RFC library (SAP GUI's on Windows, else the SDK) and `@mcp-abap-adt/sap-rfc-lite`, an optional dependency — see [RFC Setup](docs/installation/RFC_SETUP.md).

> **Not supported since 16.0:** `SAP_AUTH_TYPE=certificate` and `kerberos`, `saml`, and a `jwt` grant other than `authorization_code` and `none`, in a `.env` or service key are refused at startup, naming the authentication (a `saml` destination with no grant: `cannot be used: grantType`). See the [migration note](docs/MIGRATION-16.0.md) for what to do instead.

**Generate a `.env` (JWT):**
```bash
# Install the CLI globally (one-time setup) — it ships mcp-auth
npm install -g @mcp-abap-adt/auth-broker-cli

# Log in and write a .env that states its authentication and grant (--type xsuaa for an XSUAA key)
mcp-auth --service-key ./service-key.json --output ./mcp.env --type abap
# or a destination: mcp-auth --destination TRIAL --type abap   (`mcp-auth --help` lists the rest)
```

The `.env` states `SAP_AUTH_TYPE` and `SAP_GRANT_TYPE`; a `jwt` `.env` without a grant is refused at startup.

**.env comments rule:** only full-line comments are supported (lines that start with `#`).  
Inline comments are not parsed, so keep comments on separate lines.

**Claude recommendation:** place the service key in the service-keys directory and use `--mcp=<destination>` (avoid manual JWT tokens).

### Command-Line Options

**Authentication:**
- `--mcp=<destination>` - Named destination: `service-keys/<destination>.json` and `sessions/<destination>.env`, field by field
- `--auth-broker-path=<path>` - Custom path for auth-broker service keys and sessions
- `--browser=<name>` - Browser for a login: `system` (default), `auto`, `chrome`, `edge`, `firefox`, `none`, `headless` — mapped by the platform; `none` / `headless`: the URL on stderr ([Authentication](docs/user-guide/AUTHENTICATION.md))
- `--browser-program=<program>` - The program that opens the login URL instead (excludes `--browser`)
- `--renewal=<mode>` - `refresh-then-login` (default) or `refresh-only` (never a login)
- `--browser-auth-port=<port>` - Browser login callback port, 1-65535 (default: `61001`); an invalid value is refused at startup
- `--login-timeout=<seconds>` - Ends a browser login not finished after this many seconds, 1-86400; no default (a login ends on its answer, the IdP's refusal or the end of its session; a cancel ends nothing)
- `--stdio-message-limit=<bytes>` - The server's assumption about the most bytes the MCP client buffers for one stdio message (`MCP_STDIO_MESSAGE_LIMIT`, YAML `stdio-message-limit`), a whole number from 2097152; not given or blank: the MCP SDK client's default, 10 MiB. Raising it changes nothing in the client: above the client's real buffer the disconnect comes back. No message longer than this less 1 MiB (one client read: verified for Node, Python MCP and the TS SDK on Bun) is written; a longer answer is answered an error naming both sizes
- `--connection-type=<http|rfc>` - SAP connection transport: `http` or `rfc`; required for a destination unless its `.env`, the environment or YAML states it (no default)
- `--ashost`, `--sysnr` - RFC to an application server (`SAP_ASHOST`, `SAP_SYSNR` — see above)
- `--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter` - RFC through a message server and a logon group (`SAP_MSHOST`, … — see above)
- `--client`, `--language` - The client and the logon language (`SAP_CLIENT`, `SAP_LANGUAGE`); both required over RFC
- `--unsafe` - Write named destinations' sessions to disk. By default they are kept in memory (one login per process). A `.env` you name is written back either way

When `--mcp=<destination>` is specified, automatic fallback loading of `./.env` is skipped.

For script resource persistence, set `MCP_RESOURCE_DIR` (`--resource-dir`, YAML `resources.dir`) to a private
directory: its resources are global, read, listed and discarded by every caller who can reach the
server, so it is recommended for stdio or a single-user container only; `WriteResource` then
offers the scopes `session` and `global`, `session` alone without it. `MCP_RESOURCE_MAX_MB`
(`--resource-max-mb`, YAML `resources.max-mb`, at least 4, default 4) bounds one resource. Set
`MCP_SCRIPT_DIR` (`--script-dir`, YAML `resources.script-dir`) to load existing `.js` files by name.
See [Resources for scripts](docs/user-guide/SCRIPT_RUNS.md#resources-for-scripts).

#### Access restrictions

Every binary takes a tool policy (`--allow-actions`, `--deny-actions`, `--default-action`,
`--script-only-actions`) and
optional package, request and table lists. Each also has an `MCP_*` variable and a `restrictions.*`
key in the `--conf` file. An allowlist can expose just the named tools without listing every denial.
An entry of the three action lists that names nothing among the core or the compact tools stops the start.
Package, request and table restrictions are formal checks of a call's
arguments; SAP's authorization remains the boundary. The server names what it read in one start
line (`[MCP] Access restrictions: …`). See
[Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md), which also describes
`GetObjectDraft` (compact: `HandlerRead` `part: 'draft'`): whether an object holds an
unactivated change, and whose.

#### The data tools: off unless enabled

`GetSqlQuery` (a freestyle ABAP SQL `SELECT`) and `GetTableContents` (the rows of a table or CDS
view), and their compact form `HandlerGetData`, read business data through ADT's data preview.
`GetLongText` (compact: `HandlerRead` with `object_type` `FORM`, `STYLE`, `STANDARD_TEXT` or
`LONG_TEXT`) reads SAPscript texts through the same preview — the headers from `STXH` and the
lines from `STXL`, whose compressed cluster it decodes itself; a text it cannot decode is named
first, with its key and the reason — but it is no data tool: it is listed without the flag, every
text object included; `STXH` and `STXL` stay under `--denied-tables` / `--allowed-tables`.
`GetApplicationLog` (compact: `HandlerRead` with `object_type` `APPLICATION_LOG`) reads application
logs (SLG1) the same way — the headers from `BALHDR`, the messages from the `BALDAT` cluster it
decodes itself, their texts from `T100`; a log it cannot decode is named first, with its number and
the reason — and is no data tool either: `BALHDR`, `BALDAT` and `T100` stay under the table lists.
`GetProgramVariant` (compact: `HandlerRead` with `object_type` `PROGRAM_VARIANT`) reads a program's
variants the same way — the headers from `VARID`, their texts from `VARIT`, the values from the
`VARI` cluster it decodes itself; a variant it cannot decode is named first, with the reason — and
is no data tool either: `VARID`, `VARIT` and `VARI` stay under the table lists.
From 24.0.0 every binary, under either set, over stdio and Streamable HTTP,
leaves the data tools out unless it is started with the flag, in any of its three forms (the CLI
wins over the environment, which wins over the configuration file):

- `--enable-data-tools` (or `--enable-data-tools=false`),
- `MCP_ENABLE_DATA_TOOLS=true`,
- `enable-data-tools: true` in the `--conf` YAML file.

`false` in a higher form turns them off again. A value other than empty, null, `true` or `false`
stops the start; an empty value or YAML null counts as not given, as for every parameter, and the
next form decides.

**How many records.** The count is the consumer's, and required: `row_number` (`GetSqlQuery`),
`max_rows` (`GetTableContents`, `HandlerGetData`), sent to SAP as given. SAP refuses `0` (and a
negative count) with `400`, and 2147483646 is the largest count it accepts (measured on the BTP
ABAP environment, 2026-11-27). When fewer records come back than the selection holds, the answer
says so in its head — `# rows 50 of 899, cut at row_number 50` — and at `medium` / `full` in
`rows_listed` against `total_rows`, with `cut_by`.

**How the statement's lines are sent.** SAP's data preview reads a statement line by line, each
line at most 255 characters, so the server breaks a longer line (at blanks or after a comma, never
inside a literal) and sends every line break — those and the caller's own — as **CRLF** by
default. Every release reads CRLF; SAP_BASIS 751 reads only CRLF as the end of a line, while newer
releases read CR, LF and CRLF alike. Whoever configures the destination can change it — never the
model, it is no tool argument:

- `--sql-line-break=lf` (or `crlf`),
- `SAP_SQL_LINE_BREAK=lf` — the environment, or (stdio) the destination's `.env`,
- `sql-line-break: lf` in the `--conf` YAML file,
- an embedder's `sqlLineBreak: 'lf'` (`HandlerExporter`, `BaseMcpServer`).

Not given, nothing is passed and CRLF is sent. There is no need to set it on a system that treats
CR, LF and CRLF alike; set `lf` only for a system that needs it. A value other than `crlf` or `lf`
stops the start.

On Streamable HTTP it is a start parameter of the server; no request header turns it on.
Without it the tools are not listed, and a call of one is answered that the tool is not found.
An embedder states it too: `includeData: true` (`HandlerExporter`), or `DataHandlersGroup` / `CompactDataHandlersGroup`.

The reason is SAP's API Policy FAQ, version 1.3 (June 2026), question 33, which SAP marks as
informational and non-binding ([PDF](https://d.dam.sap.com/x/UL9AiqH/SAP_API_Policy_FAQ_v1.3_June.pdf)): "ADT APIs are not intended for programmatic reading of application tables or export of business data, SQL execution against SAP backend systems, business data integration or runtime orchestration, agentic AI workflows operating on business data, or substitution for business APIs."
**Whether to enable the data tools is the customer's decision**; the server leaves them off
until the customer makes it.

Other tools can reach business data too and are served as before; reviewing them is a separate,
later task: the debugger's variable reads and its AMDP table preview (`DebugGetVariables`,
`AmdpDebugGetTable`, compact `HandlerDebug` `get_variables` / `get_data_preview`), memory
snapshots, short dumps (`RuntimeGetDumpById`, `HandlerFeed` `view`), the gateway error log, profiler
traces, and the runs of a class or a program.

**Examples:**
```bash
# Named destination, session kept in memory (default)
mcp-abap-adt --mcp=TRIAL --system-type=cloud

# Named destination, session persisted to sessions/TRIAL.env
mcp-abap-adt --mcp=TRIAL --unsafe --system-type=cloud

# Custom base directory for service-keys/ and sessions/
mcp-abap-adt --mcp=TRIAL --auth-broker-path=~/prj/tmp/ --unsafe --system-type=cloud

# Browser login on another callback port
mcp-abap-adt --mcp=TRIAL --browser-auth-port=61005 --system-type=cloud
```

See [Client Configuration](docs/user-guide/CLIENT_CONFIGURATION.md) for complete configuration options.

### Handler logging switches
- `AUTH_LOG_LEVEL=error|warn|info|debug` — sets base log level for handler logger; `DEBUG_AUTH_LOG=true` also enables `debug`.
- `HANDLER_LOG_SILENT=true` — fully disables handler logging.
- `DEBUG_CONNECTORS=true` — verbose connection logging in high-level handlers.

## Development

### Testing
```bash
npm test                  # the unit run on node:test — no SAP system, no outside service
npm run test:install      # packs and installs the release (the npm registry): the install suites
npm run test:integration  # the live suites, against the system tests/test-config.yaml names
```

How each run selects, skips and is interrupted: [the testing guide](docs/development/tests/TESTING_GUIDE.md) and [the integration tests' README](src/__tests__/integration/README.md).

#### Test logging switches
- `TEST_LOG_LEVEL=error|warn|info|debug` — controls test logger verbosity (DEBUG_TESTS/DEBUG_ADT_TESTS/DEBUG_CONNECTORS force `debug`).
- `TEST_LOG_FILE=/tmp/adt-tests.log` — writes test logs to a file (best-effort).
- `TEST_LOG_SILENT=true` — disables test logging pipeline (console output muted).
- `TEST_LOG_COLOR=true` — adds colored/prefixed tags to test log lines.
- All `console.*` in tests are routed through the test logger with a `[test]` prefix.

### Building
```bash
npm run build
```

### Developer Tools
```bash
# Generate tool documentation
npm run docs:tools

# See tools/README.md for more developer utilities
```

## Contributors

Thank you to all contributors! See [CONTRIBUTORS.md](CONTRIBUTORS.md) for the complete list.

---

**Acknowledgment**: This project was originally inspired by [mario-andreschak/mcp-abap-adt](https://github.com/mario-andreschak/mcp-abap-adt). We started with the core concept and then evolved it into an independent project with our own architecture and features.

## License

**Two licences: the libraries Apache-2.0, the servers AGPL.** Which one applies depends on which
package you install.

| Packages | Licence | |
|---|---|---|
| `@mcp-abap-adt/lib`, `background-runs-memory`, `script-runs`, `guides`, `script-library`, `responsible-rules`, `compact-readonly-entries`, `compact-modify` | Apache-2.0 | [`LICENSE`](LICENSE), [`NOTICE`](NOTICE); each package's own `LICENSE` |
| `@mcp-abap-adt/server-runtime`, `core`, `http`, `compact`, `compact-http` | AGPL-3.0-only | [`server/LICENSE`](server/LICENSE); each package's own `LICENSE` |

All thirteen are published from this repository with one command, in dependency
order ([Release](docs/deployment/RELEASE.md)):

```bash
npm run release:dry        # rehearses every package, touches nothing
npm run release:publish    # @mcp-abap-adt/lib first, then the packages that depend on it
npm run release:verify     # the published release: registry, clean install, every bin's --version
```

`release:publish` publishes only a verified release: before any package it
refuses unless the working tree is clean, `HEAD` is `origin/main` after a fetch,
`HEAD` carries the tag `v<version>` of `package.json`, and that tag's Release
workflow run concluded `success` (`release:dry` checks only the clean tree and
says what it skipped). This guards against an accidental publication, not a
deliberate `npm publish` by hand. It skips a version already on the registry,
so re-running after a failure resumes rather than starting over. It aborts on the first failure
instead of publishing a package on top of one that is not there.

Note that `npm publish` and `npm run` are different commands. `npm publish
release` asks npm to publish a package *named* `release`, which is somebody
else's package on the registry.

Copyright © 2025–2026 Oleksii Kyslytsia

All are distributed in the hope that they will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE.

**What this means.** Running any of them, on your own data, carries no conditions.

Embedding the library in your own application carries no obligation to open your
application: Apache-2.0 asks for the notice and the licence text to travel with
it, and nothing more.

Distributing the standalone server, or running a modified version of it as a
network service, means passing on the same freedoms under AGPL section 13 —
including the source. That is why the two are separate packages: installing the
library never puts the server in your dependency tree.

**The packages underneath are LGPL-3.0-only** — `@mcp-abap-adt/adt-clients`,
`connection`, `logger`, `auth-broker`, `auth-providers`,
`auth-stores` and the contract packages `interfaces-adt`,
`interfaces-adt-connection`, `interfaces-network`, `interfaces-auth`,
`interfaces-auth-sap` and `interfaces-utils` — and the library links them at
runtime. It was four of them when this paragraph was written; the rule is the
whole scope now, libraries LGPL and servers AGPL or GPL, and the MIT that a few
of the auth packages still carried was an oversight rather than an offer. LGPL
does not reach your own code, but its terms do travel with those packages
whatever this project is licensed as. Plan for that, not for the notice on this
repository.

**Other terms are possible.** Apache-2.0 is what the library is offered under
publicly, not the only way it can be offered. The copyright holder may license
the same code separately to a party who needs different terms; that takes
nothing away from anyone who received it under Apache-2.0, which is permanent.
[`CONTRIBUTORS.md`](CONTRIBUTORS.md#licensing) records what keeps that option
open, including the rule that no LGPL code from the packages underneath is ever
copied into this tree.

**History.** Releases through 8.13.0 were MIT and stay MIT; 9.x was
`GPL-3.0-only`. A licence change is not retroactive — anyone may still take an
earlier release under the licence it carried. See [`CONTRIBUTORS.md`](CONTRIBUTORS.md#licensing)
for the full account of how the relicensing was lawful.

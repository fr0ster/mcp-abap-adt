# Command Line Interface (CLI) Reference

Complete reference for the MCP ABAP ADT Server's command line options, per binary.

## The binaries

A binary is its transport; there is no `--transport` option (19.0.0). Each binary reads
**only its own parameters**: an option of another binary, in its CLI or YAML form, stops the start,
naming the binary that serves it.

Another binary's **environment variables are not read** — ignored, with no refusal and no warning:
an environment is inherited, so one shell profile or one `EnvironmentFile` can serve several binaries.
`MCP_TRANSPORT` is the one variable every binary refuses.

| Binary | Package | Transport | Credentials |
|---|---|---|---|
| `mcp-abap-adt` | `@mcp-abap-adt/core` | stdio | one destination through the auth broker (`--mcp`, `--env`, `--env-path`) |
| `mcp-abap-adt-http` | `@mcp-abap-adt/http` | Streamable HTTP | each request's `x-sap-*` headers only |
| `mcp-abap-adt-compact` | `@mcp-abap-adt/compact` | stdio | as `mcp-abap-adt`, with the compact tool set |
| `mcp-abap-adt-compact-http` | `@mcp-abap-adt/compact-http` | Streamable HTTP | as `mcp-abap-adt-http`, with the compact tool set |

**Two parameters choose the tools**, the same in every binary: `--set` (`ro` or `rw`: may development objects be
changed) and `--profile` (`tiny`, `full`, a kind of work or your own: what the model sees). A start without them is
`--set ro --profile tiny`. [How the set, the profile and the restrictions work together](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions).
There is no `--exposition`; see [`--exposition` is gone](#handler-exposition).

Each binary's `--help` lists exactly its own table; `--version` prints its version.

```bash
mcp-abap-adt --help
mcp-abap-adt-http --help
```

## Options of every binary

These rows are lib's shared rows: each binary's table holds them, with the same forms and meaning.

| CLI | Environment | YAML | Value | Meaning |
|-----|-------------|------|-------|---------|
| `--conf=<path\|@name>` (alias `--config`) | — | — | path, or `@` and a name | The YAML config file of this binary. `@<name>` reads `conf/<name>.yaml` of the folder that holds `sessions/` (written by `--init-conf <name>`), and a missing one stops the start; the folder is the one `--auth-broker-path` (stdio) or `AUTH_BROKER_PATH` names at the start, never the file's own key. A path where no file is gets the same file `--init-conf` writes, every setting commented out, its `Start:` line naming that path, and the start ends (26.5 and earlier: a shorter template, its values stated) |
| `--init-conf <name>` | — | — | letters, digits, `-`, `_` | Writes `conf/<name>.yaml` in the folder that holds `sessions/` — every setting of this binary commented out, each with its whole help, with the tools, actions, tables and (stdio) function modules to choose from, and the debug switches that are environment only — and exits; an existing file is never overwritten. Its `Start:` line, and the line it writes on stderr, say how to start with it: `--conf @<name>`, with `--auth-broker-path <folder>` (stdio) or `AUTH_BROKER_PATH=<folder>` (HTTP) when a form named the folder. The HTTP binaries refuse `--auth-broker-path` here as at a start. New in 26.6.0 |
| `--system-type=<type>` | `SAP_SYSTEM_TYPE` | `system-type` | `onprem`, `cloud`, `legacy` | SAP system type, **required** (no default, never guessed): the tools offered, the connector and how the system's answers are read. stdio: a destination without it does not start; http: the binary does not start (exit `1`, nothing listens). Inspection-only stdio needs it too and lists that system type's tools |
| `--batch-keep-raw-parts` | `MCP_BATCH_KEEP_RAW_PARTS` | `batch.keepRawParts` | `true`, `false` | Batch mode: each answer of a batch (`HandlerBatch` `answers`, `DebugBatchAnswers`) also carries the raw part it came in — SAP's status, status text, headers and body, as they came. Default `false`; any other value is refused at startup |
| `--requests-in-flight=<requests>` | `MCP_REQUESTS_IN_FLIGHT` | `requests.inFlight` | a positive whole number | The most requests one tool call keeps in flight at once where it reads several objects one request each (`SearchSource` on a destination without an ADT batch, including with `max_hits`; on one with a batch and no `--batch-parts-per-envelope`, how many objects the first round of `SearchSource` with `max_hits` reads, each next round twice as many; the package listings and walks with descriptions, …). Default (not given or empty): one at a time. Over RFC always one at a time: one RFC session answers one call at a time. Anything else is refused at startup, the value not repeated. Until 24.2.2 the server kept 8 in flight (`SearchSource` capped a caller's at 16) |
| `--batch-open-envelopes=<envelopes>` | `MCP_BATCH_OPEN_ENVELOPES` | `batch.openEnvelopes` | a positive whole number | The most read envelopes one long session holds open (the core binaries' `CreateReadEnvelope`; 26.5.0 and earlier: one server instance): a create at the bound is refused `envelope_limit`, and nothing is evicted — execute or discard one first. Default (not given or empty): no bound. Anything else is refused at startup, the value not repeated. See [Envelopes in the core binaries](BATCH_MODE.md#envelopes-in-the-core-binaries) |
| `--batch-parts-per-envelope=<parts>` | `MCP_BATCH_PARTS_PER_ENVELOPE` | `batch.partsPerEnvelope` | a positive whole number | The most parts (requests) one ADT batch envelope carries — when one tool call reads several objects at once (`GetEnhancements`, `SearchSource`, the package listings and walks, the function module group checks, …), at a batch end (`HandlerBatch` `end`) and at `ExecuteReadEnvelope`: the parts go in consecutive envelopes of balanced size (302 one-request reads at 300 are 151 and 151; 101 at 100 are 51 and 50); a read's (a recorded call's) requests always go together in one envelope, and one that needs more parts than the bound is answered an error naming both numbers, nothing of it sent. Default (not given or empty): 100, because large envelopes load the system; the start log names the bound in force. An envelope SAP refuses or fails is answered as SAP answered it. It is also how many objects `SearchSource` with `max_hits` reads per round; without it the rounds start at `--requests-in-flight` and double. Walks over many packages can be much faster with a bound: see the measured table. Anything else is refused at startup, the value not repeated. See [Batch mode](BATCH_MODE.md#reads-of-several-objects-inside-one-call) |
| `--read-buffer` | `MCP_READ_BUFFER` | `read-buffer.enabled` | `true`, `false` | Keeps, per server instance, the sources the partial reads fetched (`GetSourcePart`, `GetObjectOutline`, compact `HandlerRead` `outline` / `elements`), so a later read of the same object asks SAP whether each text changed and downloads only what did. Default `true`; `false`: every partial read reads whole. See [Read buffer](#read-buffer) |
| `--read-buffer-mb=<megabytes>` | `MCP_READ_BUFFER_MB` | `read-buffer.mb` | a whole number from 1 | The most megabytes one instance's read buffer holds; what does not fit drops the entries used longest ago first. Default (not given or empty): no bound — the buffer keeps what it reads and drops nothing (26.5.0 and earlier: `64`). Refused at startup beside `--read-buffer=false` (in any form), naming both; any other value refused, the value not repeated. See [Read buffer](#read-buffer) |
| `--resource-dir=<directory>` | `MCP_RESOURCE_DIR` | `resources.dir` | a directory | The directory of the global resources: what `WriteResource` keeps for every session, and the own profiles and prompts kept as global resources. Default (not given or empty): none — no global resources. Created at the start when missing (mode 0700); one reached through a link stops the start, naming the form it came from. New in 26.6.0: before, `MCP_RESOURCE_DIR` only. See [Resources for scripts](SCRIPT_RUNS.md#resources-for-scripts) |
| `--script-dir=<directory>` | `MCP_SCRIPT_DIR` | `resources.script-dir` | a directory | The directory of the operator's scripts, served read-only as resources beside the script library. Default (not given or empty): none. New in 26.6.0: before, `MCP_SCRIPT_DIR` only |
| `--resource-max-mb=<megabytes>` | `MCP_RESOURCE_MAX_MB` | `resources.max-mb` | a whole number from 4 to 1431655765 | The largest text and description one resource (`WriteResource`) may hold together, in MiB; a larger write is refused `resource_too_large`, naming the bound and this setting. Default (not given or empty): `4`. The bound can be raised, not lowered; any other value is refused at startup, the value not repeated (`Invalid <form>: must be a whole number of megabytes from 4 to 1431655765`). New in 26.5.1. See [Resources for scripts](SCRIPT_RUNS.md#resources-for-scripts) |
| `--guides=<on\|off>` | `MCP_GUIDES` | `guides.enabled` | `on`, `off`, `true`, `false` | Whether the guides are served (`mcp-abap://guide/…`: what to call and how, found and read through `ListResources`, `ReadResource`, `FindGuide`, `ReadGuide` and `FindTool`). `on` (default, not given or empty): served. `off` or `false`: nothing of them is listed, read or found — no guide tool, no guide resource, no prompt catalog, a URI of theirs answers `resource_not_available`, and the server's instructions and tool descriptions do not point to a guide. [Guides of your own](OWN_PROFILES_PROMPTS_GUIDES.md#a-guide) are still read with `ReadResource`. In any case. Independent of `--script-library`: the library is served either way. Any other value is refused at startup in fixed words (`Invalid --guides: must be on, off, true or false`), the value not repeated. New in 26.6.0, for the release-gate matrix's guides-off arm. See [Guides and the script library](GUIDES_AND_LIBRARY.md#on-our-binaries) |
| `--tool-prompts=<on\|off>` | `MCP_TOOL_PROMPTS` | `tool-prompts.enabled` | `on`, `off`, `true`, `false` | Whether the operation prompts are listed: `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used` and `transport`, each the start of one tool's work. `off` (default, not given or empty): only the prompts that run a script or state a goal are listed (the guides' prompt catalog) and your own, and `prompts/get` answers an operation prompt as an unknown prompt; with `--guides=off` as well, only your own and, where `UseProfile` is served, `choose-profile` are listed. `on` or `true`: listed before the catalog, as before 26.6.0. In any case. Independent of `--guides`. Any other value is refused at startup in fixed words (`Invalid --tool-prompts: must be on, off, true or false`), the value not repeated. New in 26.6.0. See [MCP Prompts](PROMPTS.md) |
| `--set=<ro\|rw>` | `MCP_SET` | `set` | `ro`, `rw` | Whether development objects may be changed, by the model, its scripts and its background runs alike. `ro` (default, not given or empty): reads, the debugger, class and program runs, unit tests, profiling and ATC; no development object changes. It is no promise that no data changes: what a program writes when it runs is the program's, under the SAP user's own authorizations. `rw`: development objects are also created, changed, activated, deleted and transported. Fixed while the server runs: `UseProfile` never changes it. Any other value is refused at startup. New in 26.6.0 |
| `--profile=<name>` | `MCP_PROFILE` | `profile` | `tiny`, `full`, `read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`, one of `profiles`, or a [profile kept in the server](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile) | What the model sees within the set (`--set`) and `restrictions`; scripts reach the whole set under any profile. `tiny` (default, not given or empty): script runs, guides, resources and `UseProfile`, which switches the profile. `full`: every tool of the set and no switching; a long tool list makes it harder for a model to choose, so prefer `tiny` or a kind of work. `analysis`, `development`, `support`: the tools of that kind of work, with the supporting guide, resource and run tools; under `--set ro`, `development` has no writing tools. Or your own: an entry of YAML `profiles`, or a profile kept as a resource of scope `global`. An unknown name, a profile none of whose tools this launch serves ([the access lists are not counted](ACCESS_RESTRICTIONS.md#a-profile-with-no-tool-left)), or a profile of your own with a shipped name stops startup (`Tool profile "<name>": <reason>; the server did not start`). New in 26.6.0. See [Tool profiles](ACCESS_RESTRICTIONS.md#tool-profiles) |
| `--script-library=<on\|off>` | `MCP_SCRIPT_LIBRARY` | `script-library.enabled` | `on`, `off`, `true`, `false` | Whether the script library is served (`mcp-abap://library/…`: ready scripts the model runs by their URI, and a catalog per group listed by `ListResources`). `on` (default, not given or empty): served. `off` or `false`: nothing of it is listed, read or run — a read or a run of a library URI answers `resource_not_available`. In any case. The guides are served either way (`--guides` hides them). Any other value is refused at startup in fixed words (`Invalid --script-library: must be on, off, true or false`), the value not repeated. New in 26.6.0. See [Guides and the script library](GUIDES_AND_LIBRARY.md#on-our-binaries) |
| `--script-nesting-depth=<levels>` | `MCP_SCRIPT_NESTING_DEPTH` | `script-runs.nesting-depth` | a whole number of at least 0 | How many levels of scripts a script may start below the run the model started, with `RunScript` (compact `HandlerScript` `run`) in wait mode. `3` (default, not given or empty): three levels of scripts below the model's run; `1`: a script may run scripts and those may not; `0`: no script runs a script. A call beyond it is refused `script_nesting_depth`, naming the depth in effect. Any other value is refused at startup, the value not repeated. New in 26.6.0. See [A script runs scripts](SCRIPT_RUNS.md#a-script-runs-scripts) |
| `--allow-workaround` | `MCP_ALLOW_WORKAROUND` | `script-runs.allow-workaround` | flag, default off | Serves the library's workaround scripts (the group `workaround`), whatever each does — SQL or RFC reads, temporary objects, temporary links; without it none is listed, found, run or offered as a prompt. On top of any `--set` and `--profile`. It also lets a script run create a temporary class in `$TMP` under the server's prefix `ZCL_TMP_`, and change, activate, run and delete only the classes that same run created; under `--set ro` the class tools are added to the scripts' tools alone, bound to that rule. A class a run leaves is deleted by its cleanup, or named in its `cleanup_failures`. Script runs only, never the model's own calls; ABAP Cloud has no `$TMP`, so no temporary class there. The start log names it when it is on. New in 26.6.0. See [Temporary objects](SCRIPT_RUNS.md#temporary-objects) |
| `--script-answer-max-kb=<kilobytes>` | `MCP_SCRIPT_ANSWER_MAX_KB` | `script-runs.answer-max-kb` | a whole number of at least 1 | The size, in KiB of the result's JSON text, above which a script run's answer is not handed to the model whole: a result `{ summary, data }` arrives as its summary and `data_stored` (session resources holding the data, read with `ReadResource`), any other as `data_stored` with its shape; if the store refuses, the answer stays whole with a `warning`. Default (not given or empty): `32`. Any other value is refused at startup, the value not repeated. See [A large answer](SCRIPT_RUNS.md#a-large-answer) |
| `--script-parallel-calls=<calls>` | `MCP_SCRIPT_PARALLEL_CALLS` | `script-runs.parallel-calls` | a whole number of at least 1 | How many SAP sessions one script run (`RunScript`) has: a call names one with `{ session: n }`, n from 0 to the bound minus 1, and the calls of one session run in order; sessions run in parallel. The bound is stated in the description of `RunScript` (compact `HandlerScript` `run`). Default (not given or empty): `16`. Any other value is refused at startup, the value not repeated (`Invalid <form>: must be a whole number of at least 1`). See [Script runs](SCRIPT_RUNS.md) |
| `--script-runs-parallel=<scripts>` | `MCP_SCRIPT_RUNS_PARALLEL` | `script-runs.parallel` | a whole number of at least 1 | How many scripts of one `RunScripts` call (compact `HandlerScript` `run`) run at once; the rest wait and start as they end. Apart from the session's run limit and from `--script-parallel-calls`. Default (not given or empty): `16`. Any other value is refused at startup, the value not repeated. New in 26.6.0. See [`RunScripts`](SCRIPT_RUNS.md#runscripts) |
| `--read-only-hint-actions=<entries>` | `MCP_READ_ONLY_HINT_ACTIONS` | `annotations.read-only-hint` | `Tool`, `Prefix*`, `*`, comma-separated; `none` (YAML `[]`) for no tool | Tools registered with the `readOnlyHint` annotation, which some clients need to run calls in parallel. Default (not given): the tools that only read. `none` switches it off; a value pattern (`Tool.VALUE`) is refused at startup. Read-only means the ABAP system only. A writing tool in the list drops approval prompts in some clients. New in 26.6.0. See [The `readOnlyHint` setting](SCRIPT_RUNS.md#the-readonlyhint-setting) |
| `--enable-data-tools` | `MCP_ENABLE_DATA_TOOLS` | `enable-data-tools` | `true`, `false` | Serves the data tools: `GetSqlQuery` and `GetTableContents` (compact: `HandlerGetData`). Default `false`: without it no binary lists them. A value other than empty, `true` or `false` is refused at startup; an empty value (or YAML null) counts as not given and the next form decides, as for every row. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to turn this on is the customer's decision. On HTTP a start parameter, never a header; see [README, The data tools](../../README.md#the-data-tools-off-unless-enabled) |
| `--structured-content` | `MCP_STRUCTURED_CONTENT` | `structured-content` | `true`, `false` | Default `false`: no `structuredContent` is sent over MCP. Enabled, tools with structured answers send it; `tools/list` carries no `outputSchema`, on or off (26.6.0); direct handler calls and scripts retain the structured value regardless. CLI overrides environment, then YAML; explicit false wins, blank/null count as not given, and malformed values refuse startup. A server-start option on every transport, not a header or session override |
| `--sql-line-break=<break>` | `SAP_SQL_LINE_BREAK` | `sql-line-break` | `crlf`, `lf` | How the data tools (`GetSqlQuery`, `GetTableContents`, compact `HandlerGetData`) send every line break of an SQL statement — the caller's own and the ones the server inserts to keep each line within SAP's 255 characters. The destination's setting, made by whoever configures the server, never a tool argument. Default (not given or empty): `crlf`, which every release reads. A system that treats CR, LF and CRLF alike (newer on-premise releases, measured) needs nothing; SAP_BASIS 751 ends a statement's line only at CRLF, so `lf` there makes a multi-line statement one line — refused as longer than 255, or its conditions read otherwise. Set `lf` only for a system that needs it. stdio also reads `SAP_SQL_LINE_BREAK` from the destination's `.env` (below the process environment, as `SAP_SYSTEM_TYPE`); on HTTP a start parameter, never a header. A value other than `crlf` or `lf` is refused at startup; see [README, The data tools](../../README.md#the-data-tools-off-unless-enabled) |
| `--session-keep-alive-minutes=<minutes>` | `MCP_SESSION_KEEP_ALIVE_MINUTES` | `session-keep-alive-minutes` | 0–35791 | The session keep-alive of the server's long-lived connection to SAP, which holds its session (HTTP or RFC); fresh connections for background runs and long reads are not pinged: once no request in its stateful session has gone over it for a whole tick (stateless requests run in sessions of their own and do not count), one stateful discovery request (`GET /sap/bc/adt/discovery`) is sent in the server's own session — over HTTP with the stateful session header and its context, over RFC on the persistent conversation; the connection's session mode is put back after — to keep the SAP session active during idle periods. If SAP still replaces the session, see [Syntax checks after session loss](AUTHENTICATION.md#syntax-checks-after-session-loss). The timer ticks every this many minutes and a tick pings only when no request in the stateful session went out since the previous tick, so the first ping comes one to two intervals (10–20 minutes by default) after the last request in the stateful session. Default `10`; `0` turns it off; a whole number, anything else is refused at startup; an empty value counts as not given. It starts when the connection logs on and stops when it is logged off, ended, spent or closed, or the server closes; it never opens a connection, is never sent on a connection the host injected or before the first logon (`--deferred-logon`), and waits for a running tool call (one flow per instance). The tick sends it once; a failure is a `debug` line with its status. Per MCP transport (which instance holds the connection to SAP): stdio, the one instance; Streamable HTTP, each pooled instance while it holds state (an instance that holds nothing leaves the pool after its request) |
| `--protocol=<era>` | `MCP_PROTOCOL` | `protocol` | `auto`, `legacy` | Which MCP protocol eras the server answers. Default `auto`: a client that asks for the 2026-07-28 era (its first request is `server/discover`, or claims `2026-07-28` in `_meta`) is served in it — `server/discover` answered, every result stamped `resultType`, the cacheable lists with `ttlMs: 0` and `cacheScope: "private"`, a server notification only on the client's `subscriptions/listen` stream, another claimed version `-32022` — and every earlier era (`initialize`) as before, byte for byte. `legacy`: only the eras before 2026-07-28, nothing of the newer one installed; `server/discover` is refused (`-32601` on stdio). On stdio the era is pinned per connection by its first request, and pinned again to the earlier era when an `initialize` follows `server/discover` (a client that fell back); over Streamable HTTP it is decided per POST, and `legacy` leaves a 2026-07-28 POST to the SDK transport's own `400` ([client configuration](CLIENT_CONFIGURATION.md#the-2026-07-28-era-over-streamable-http)). A value other than `auto` or `legacy` is refused at startup |
| `--allow-actions=<entries>` | `MCP_ALLOW_ACTIONS` | `restrictions.allow-actions` | Exact `Tool` or `Tool.value`, comma-separated | Grants matching actions over denials and defaults other actions to deny. An entry that names nothing among the core or the compact tools stops the start: [A mistake in an action list](ACCESS_RESTRICTIONS.md#a-mistake-in-an-action-list) |
| `--default-action=<decision>` | `MCP_DEFAULT_ACTION` | `restrictions.default-action` | `allow` or `deny` | Decision for actions that match neither list |
| `--deny-actions=<entries>` | `MCP_DENY_ACTIONS` | `restrictions.deny-actions` | `*`, `Tool`, `Prefix*`, `Tool.value`, `Tool.CODE`, `Tool.prefix*`, comma-separated | Tools and values not registered at start; see [Access restrictions](ACCESS_RESTRICTIONS.md). An entry or a pattern that names nothing among the core or the compact tools stops the start: [A mistake in an action list](ACCESS_RESTRICTIONS.md#a-mistake-in-an-action-list) |
| `--script-only-actions=<entries>` | `MCP_SCRIPT_ONLY_ACTIONS` | `restrictions.script-only-actions` | `*`, `Tool`, `Prefix*`, `Tool.value`, `Tool.CODE`, `Tool.prefix*`, comma-separated | Tools hidden from the model's tool list and refused on a direct call, still callable from a script with `mcp.call`. Wins over `--deny-actions`; an exact `--allow-actions` entry opens the tool to the model too. Never hides the script-run tools; an entry naming one exactly stops the start, and so does an entry or a pattern that names nothing among the core or the compact tools. See [Script-only actions](ACCESS_RESTRICTIONS.md#script-only-actions) |
| `--allowed-packages=<entries>` | `MCP_ALLOWED_PACKAGES` | `restrictions.allowed-packages` | `ZFOO`, `Z*`, `ZFOO/**`, comma-separated | A call naming a package runs only when it matches; a `/**` entry reads the package tree |
| `--allowed-requests=<entries>` | `MCP_ALLOWED_REQUESTS` | `restrictions.allowed-requests` | numbers or prefixes, comma-separated | A call naming a transport request runs only when it matches; a task is matched as given |
| `--denied-tables=<entries>` | `MCP_DENIED_TABLES` | `restrictions.denied-tables` | names or prefixes, comma-separated | The data tools refuse these tables, by name and inside a free SQL query (`GetSqlQuery`, `HandlerGetData`'s `sql_query`; a query that cannot be parsed is refused); not with `--allowed-tables`. See [ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md#denied-tables-allowed-tables) |
| `--allowed-tables=<entries>` | `MCP_ALLOWED_TABLES` | `restrictions.allowed-tables` | names or prefixes, comma-separated | The data tools read only these tables, by name and inside a free SQL query (`GetSqlQuery`, `HandlerGetData`'s `sql_query`; a query that cannot be parsed is refused); not with `--denied-tables`. See [ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md#denied-tables-allowed-tables) |
| `--shutdown-timeout=<seconds>` | `MCP_SHUTDOWN_TIMEOUT` | `shutdown-timeout` | 1-86400 | Forces a shutdown not finished after this many seconds (default: none); see [Shutdown](#shutdown) |
| `--help`, `-h` | — | — | — | The binary's help |
| `--version`, `-v` | — | — | — | The binary's version |

**CLI wins over the environment, which wins over YAML.** `.env` files and environment variables
hold secrets and the session; YAML holds configuration only. An invalid port, enum value or flag
value is **refused at startup**, naming the parameter in the form you used
(`Invalid --browser-auth-port: "abc". Must be a port between 1 and 65535`), instead of being
ignored.

**A flag is `--flag` (true) or `--flag=true` / `--flag=false`.** Its value follows `=`:
`--flag false` in two words is refused at startup with the form to write
(`--auth-debug false: a flag's value follows "=" — write --auth-debug=false`); before 24.0.0
the bare flag turned the option on and the `false` was left unread.

**Every argument is read.** An argument no parameter of the binary reads (`--unsfe`), a
positional word (`stray`, a value with no option before it) and a parameter given twice
(`--port=3000 --port=4000`, or `--port` beside `--http-port`) stop the start, naming them — with
the option a misspelling may mean (`--sytem-type is not an argument of mcp-abap-adt; did you mean
--system-type?`). Before 24.0.0 they were left unread, and the first of two values won.

### `--transport` is gone

`--transport`, `MCP_TRANSPORT` and the YAML key `transport`, with any value, stop every binary with
its sentence:

- `mcp-abap-adt` (and `mcp-abap-adt-compact`): "`--transport` is gone: `mcp-abap-adt` serves
  stdio; for Streamable HTTP run `mcp-abap-adt-http` (compact: `mcp-abap-adt-compact-http`)"
- `mcp-abap-adt-http` (and `mcp-abap-adt-compact-http`): "`--transport` is gone: `mcp-abap-adt-http` serves Streamable HTTP; for
  stdio run `mcp-abap-adt`"

### YAML configuration file

```bash
mcp-abap-adt --init-conf dev # writes conf/dev.yaml in the stores' folder, every setting commented out
mcp-abap-adt --conf @dev # reads it
mcp-abap-adt --conf=config.yaml --system-type=<onprem|cloud> # when missing: the file --init-conf writes, for that path
mcp-abap-adt-http --conf=http.yaml --system-type=<onprem|cloud> # the same, mcp-abap-adt-http's
mcp-abap-adt --conf=config.yaml --mcp=TRIAL --system-type=cloud # the CLI overrides the file
```

Each binary writes and validates its own file: a key of another binary is refused naming the binary
that serves it. See [YAML Configuration](../configuration/YAML_CONFIG.md).

## `mcp-abap-adt` (stdio)

### Destination and login

| CLI | Environment | YAML | Value | Meaning |
|-----|-------------|------|-------|---------|
| `--mcp=<name>` | — | `mcp` | name | The destination this start serves: `service-keys/<name>.json` and `sessions/<name>.env`, field by field. One start serves one destination: `--mcp`, or the env file (`--env` / `--env-path`), never both |
| `--env=<name>` | — | `env` | name | One env file, `sessions/<name>.env` |
| `--env-path=<path>` | `MCP_ENV_PATH` | `env-path` | path | One env file by path or file name (relative to the working directory) |
| `--auth-broker-path=<dir>` | `AUTH_BROKER_PATH` | `auth-broker-path` | path | Base directory of `service-keys/` and `sessions/` (default: the platform paths) |
| `--unsafe` | `MCP_UNSAFE` | `unsafe` | flag | Write named destinations' sessions to disk instead of keeping them in memory |
| `--browser=<name>` | `MCP_BROWSER` | `browser` | `system`, `auto`, `chrome`, `edge`, `firefox`, `none`, `headless` | Browser for a login (default `system`), mapped by the platform; excludes `--browser-program` |
| `--browser-program=<program>` | `MCP_BROWSER_PROGRAM` | `browser-program` | a program | The program that opens the login URL; excludes `--browser` |
| `--renewal=<mode>` | `MCP_RENEWAL` | `renewal` | `refresh-then-login`, `refresh-only` | How an expired session is renewed (default `refresh-then-login`); `refresh-only` never logs in |
| `--browser-auth-port=<port>` | `MCP_BROWSER_AUTH_PORT` | `browser-auth-port` | 1-65535 | Login callback port (default `61001`) |
| `--deferred-logon` | `MCP_DEFERRED_LOGON` | `deferred-logon` | flag | Start without contacting the SAP system: the tools are listed at once, the first tool call logs on (default: off — the start logs on and exits `1` when it fails). See [--deferred-logon](#--deferred-logon) |
| `--restore-session` | `MCP_RESTORE_SESSION` | `restore-session` | flag | With `--deferred-logon`: the first tool call takes up the destination's one leftover session instead of logging on. Refused without `--deferred-logon` |
| `--login-timeout=<seconds>` | `MCP_LOGIN_TIMEOUT` | `login-timeout` | 1-86400 | Ends a browser login not finished after this many seconds (default: none) |
| `--stdio-message-limit=<bytes>` | `MCP_STDIO_MESSAGE_LIMIT` | `stdio-message-limit` | a whole number of bytes from 2097152 | The server's assumption about the most bytes the MCP client buffers for one stdio message. It changes nothing in the client: a value above the client's real buffer brings the disconnect back. Default (not given, or blank — a blank value counts as not given and the next form decides): 10485760 (10 MiB), the MCP SDK client's default read buffer (`STDIO_DEFAULT_MAX_BUFFER_SIZE`). The server writes no message longer than this less 1048576 bytes (1 MiB, room for one read of the client: verified for Node, at most 65,536 bytes a chunk through libuv; Python MCP over AnyIO, `StreamReader.read(65536)`; the TS SDK on Bun, as Claude Code runs it, 262,144 bytes a chunk, measured on Bun 1.3.13). A client that reads larger chunks needs a correspondingly lower value, so a message and the start of the next never pass the client's buffer. A longer answer is answered the JSON-RPC error `InternalError` naming both sizes; a longer notification is dropped with a stderr line. The smallest value, 2097152, leaves 1 MiB per message: room for the largest tool list (about 397 KB). Any other value stops the start, in fixed words that do not repeat it |
| `--auth-debug` | — | `auth-debug` | flag | Auth debugging: the token providers' debug lines go to stderr, and a refused token request's line names the first and last four characters of each secret it sent (default: off). **No environment variable** |
| `--connection-type=<type>` | `SAP_CONNECTION_TYPE` | `connection-type` | `http`, `rfc` | SAP connection type, required for a destination: no default. With `--mcp=<name>` the destination's `.env` may state it; a service key does not |
| `--ashost=<host>` | `SAP_ASHOST` | `ashost` | host | RFC: the application server host; with `--sysnr`, the application-server address |
| `--sysnr=<NN>` | `SAP_SYSNR` | `sysnr` | two digits | RFC: the application server's system number |
| `--mshost=<host>` | `SAP_MSHOST` | `mshost` | host | RFC: the message server host; with `--msserv` or `--sysid` and `--group`, the message-server address |
| `--msserv=<service>` | `SAP_MSSERV` | `msserv` | name or port | RFC: the message server service |
| `--sysid=<SID>` | `SAP_SYSID` | `sysid` | system id | RFC: the system id |
| `--group=<group>` | `SAP_GROUP` | `group` | logon group | RFC: the logon group, required with `--mshost` |
| `--saprouter=<string>` | `SAP_SAPROUTER` | `saprouter` | SAProuter string | RFC: the SAProuter string, with either address |
| `--client=<client>` | `SAP_CLIENT` | `client` | client | The SAP client; required over RFC |
| `--language=<language>` | `SAP_LANGUAGE` | `language` | language | The logon language (required over RFC) and the master language of created objects |

The environment forms `MCP_DESTINATION` and `MCP_ENV` do **not** exist; use `--mcp` and `--env`
(or their YAML keys).

**What `mcp-abap-adt` refuses** (each stops the start, naming the form you used):

| Parameter | Words |
|---|---|
| `--transport`, `MCP_TRANSPORT`, YAML `transport` | the stdio sentence above |
| `--exposition`, YAML `exposition`, with any value | the sentence of its word, naming the binary of this transport that serves it (see [Handler Exposition](#handler-exposition)) |
| `--sse-host`, `--sse-port`, `--sse-path`, `--post-path`, `--sse-allowed-*`, `--sse-enable-dns-protection`, YAML `sse` | ``<form>: SSE was removed in 26.6.0; use mcp-abap-adt-http`` (in every binary; for a compact one the twin is `mcp-abap-adt-compact-http`) |
| `--host`, `--port`, `--path`, `--http-*`, YAML `http` | ``<form>: Streamable HTTP is served by `mcp-abap-adt-http` (`@mcp-abap-adt/http`)`` |
| `--tls-*` | ``<form>: TLS is an option of `mcp-abap-adt-http` `` |
| `--allow-destination-header`, YAML `allow-destination-header` | ``<form> is gone: `mcp-abap-adt` serves the destination it is started with (--mcp, --env, --env-path); the HTTP binaries take credentials only from `x-sap-*` headers`` |
| `--restore-session`, `MCP_RESTORE_SESSION`, YAML `restore-session` (any value) without `--deferred-logon` | ``<form> needs --deferred-logon: a start without it takes up the destination's leftover session on its own`` |

`MCP_SSE_*`, `MCP_HTTP_*` and `MCP_TLS_*` are not read by `mcp-abap-adt`.
| `--auth-broker`, `MCP_USE_AUTH_BROKER`, YAML `auth-broker` (16.0.0) | `<form> was removed in 16.0.0 — remove it from the configuration` |

### Environment file

**--env=\<destination\>** uses the platform sessions store; **--env-path=\<path|file\>** an
explicit `.env` file path (or relative file name).

```bash
mcp-abap-adt --env=trial --system-type=cloud # sessions/trial.env
mcp-abap-adt --env-path=/opt/config/sap-prod.env --system-type=<onprem|cloud> # explicit path
mcp-abap-adt --env-path=../configs/dev.env --system-type=<onprem|cloud> # relative to the current directory
```

The server reads the env file one of two ways — give one of them:
1. `--env-path=<path|file>` (or `MCP_ENV_PATH`)
2. `--env=<destination>` -> platform sessions path:
   - Unix: `~/.config/mcp-abap-adt/sessions/<destination>.env`
   - Windows: `%USERPROFILE%\\Documents\\mcp-abap-adt\\sessions\\<destination>.env`

`--env` with `--env-path` (or `MCP_ENV_PATH`), and `--mcp` with either, are refused at startup
(24.0.0), naming both: before, the path won over the name, and `--mcp` was served while the env
file's credentials and URL were ignored.

**Nothing is looked up in the working directory.** A server started inside someone else's project
must not take their settings, so a `.env` there is read only when you name it
(`--env-path=./.env`). Without `--env`, `--env-path` or `--mcp` there is no default destination.

A file you name that does not exist is refused at startup, naming the parameter and the path.

The chosen file is read **and written back** with a renewed token, whatever `--unsafe` says.
It is read once per process: a change made from outside takes effect on restart.

### abapGit endpoints file

The git credentials of the abapGit tools come from the destination's **approved endpoints**, never
from a tool argument: over stdio, the file `<name>.abapgit.yaml` beside the destination's
`<name>.env` — beside the `--env-path` file (`sap-prod.abapgit.yaml` for `sap-prod.env`), or in
the sessions directory for `--mcp=<name>` and `--env=<name>`
(`~/.config/mcp-abap-adt/sessions/<name>.abapgit.yaml`, `Documents\mcp-abap-adt\sessions\…` on
Windows). It is read once at the start; without it no endpoint is approved and every abapGit
request goes without a credential. A file that cannot be read, or an entry that cannot be an
endpoint, stops the start (`[MCP] <file>: endpoint <n> …; the server did not start`), naming the
entry and never a value. Any git host over HTTPS:

```yaml
endpoints:
  - url: https://github.com/acme/zabap.git           # GitHub
    user: <user>
    token: <personal access token>
  - url: https://gitlab.com/acme/abap/zabap.git      # GitLab
    user: <user>
    token: <access token>
    aliases:
      - https://gitlab.com/acme/abap/zabap           # the same remote without .git
  - url: https://dev.azure.com/acme/sap/_git/zabap   # Azure DevOps
    user: <user>
    token: <token>
  - url: https://git.example.internal:8443/team/zabap.git   # self-hosted, its own port
    user: <user>
    token: <token>
```

- A `url` or alias is an exact `https` URL: host without letter case, a non-default port kept, the
  path exact (`.git` and a trailing `/` make other endpoints); a user or password in the URL, a
  query, a fragment or a dot segment stops the start.
- **The alias rule:** a tool given an alias as its `url` sends SAP the configured `url`, with the
  credential; a repository whose stored URL is an alias gets the credential, and no URL is sent.
- SAP's abapGit, not this server, connects to the git host: the host's certificate is trusted in
  the SAP system; `NODE_EXTRA_CA_CERTS` trusts the SAP system's own CA for this server.

Details: [AUTHENTICATION: abapGit remotes](AUTHENTICATION.md#abapgit-remotes-approved-endpoints).

### --mcp=\<destination\>

The destination the process serves. One start serves one destination: `--mcp`, or the env file
(`--env` / `--env-path`), never both — the start is refused naming both. For several systems,
start one process per system, each with its own config (`--init-conf a`, `--init-conf b`).

```bash
mcp-abap-adt --mcp=TRIAL --system-type=cloud
```

- An XSUAA service key needs `XSUAA_MCP_URL` in `sessions/<name>.env` (the key carries the UAA,
  not the system).
- Without `--unsafe` the session is kept in memory: one browser login per process.

### --connection-type=\<type\>

How the server communicates with the SAP system: `http` (HTTP/HTTPS) or `rfc` (via the SAP NW RFC
SDK, any system it supports). **Required for a destination: there is no default.** Without it a
stdio destination does not start (exit `1`, naming the places it can be set). It may be set as
`--connection-type`, in the process environment, in the destination's own `.env` (the `--env` /
`--env-path` file, or `sessions/<name>.env` for `--mcp=<name>`; read below the process environment,
never copied into it) or as YAML `connection-type`. Precedence: the CLI flag, then the environment,
then YAML. A service key carries no connection type.

```bash
mcp-abap-adt --connection-type=rfc --env-path=my-system.env --system-type=<onprem|cloud>
```

RFC requires the SAP NW RFC library at run time — SAP GUI's 64-bit `sapnwrfc.dll` on Windows,
else the SAP NW RFC SDK installed and on the library search path. See
[RFC Setup Guide](../installation/RFC_SETUP.md). The same option can be set with
`SAP_CONNECTION_TYPE=rfc` in the process environment or in the `--env` / `--env-path` `.env`
(read below the process environment, never copied into it), or YAML `connection-type: rfc`.
Precedence: the CLI flag, then the environment, then YAML.

### --ashost, --sysnr, --mshost, --msserv, --sysid, --group, --saprouter, --client, --language

An RFC destination states its own address, its client and its logon language, and no `SAP_URL`:
an application server, or a message server and a logon group (load-balanced logon):

```bash
mcp-abap-adt --connection-type=rfc --env-path=my-system.env --system-type=onprem \
  --ashost=<application server host> --sysnr=<NN> --client=<client> --language=<language>

mcp-abap-adt --connection-type=rfc --env-path=my-system.env --system-type=onprem \
  --mshost=<message server host> --sysid=<SID> --group=<logon group>
```

- One address: `--ashost` with `--sysnr`, or `--mshost` with `--msserv` or `--sysid` (or both) and
  `--group`. Keys of both, none, or an incomplete one stop the start, naming the keys.
- `--client` and `--language` are required over RFC; there is no default client, language or group,
  and nothing is derived from a URL. An RFC destination stating `SAP_URL` is refused.
- `--saprouter` works with either address.
- Over HTTP (`--connection-type=http`) the same keys beside `SAP_URL` state where a script's
  `mcp.rfcCall` goes; ADT requests stay on HTTP. They are checked the same way. See
  [RFC Setup](../installation/RFC_SETUP.md#calling-function-modules-from-a-script).
- Each has an environment form (`SAP_ASHOST`, `SAP_SYSNR`, `SAP_MSHOST`, `SAP_MSSERV`, `SAP_SYSID`,
  `SAP_GROUP`, `SAP_SAPROUTER`, `SAP_CLIENT`, `SAP_LANGUAGE`), which the destination's `.env` may
  also state, and a YAML key of the option's name. Precedence: the CLI flag, then the process's own
  environment, then the destination's `.env` (then a service key's fallback), then YAML; the `.env`
  does not join the environment for them.
- Logon through a message server is implemented and unit-tested, but not yet measured on a live
  system (as of 2026-10-20); see [RFC Setup](../installation/RFC_SETUP.md#through-a-message-server-and-a-logon-group).

See [RFC Setup](../installation/RFC_SETUP.md#through-a-message-server-and-a-logon-group).

### --browser=\<name\>, --browser-program=\<program\>

The browser of a login (JWT / `authorization_code`), mapped by the platform:

| `--browser` | Linux | macOS | Windows | another platform |
|---|---|---|---|---|
| `system` (default), `auto` | `xdg-open` | `open` | the default browser | none: a `jwt` / `authorization_code` destination is refused at start (use `--browser=none` or `--browser-program`); other destinations start |
| `chrome` | `google-chrome` | `Google Chrome` | `chrome` | none (as above) |
| `edge` | `microsoft-edge` | `Microsoft Edge` | `msedge` | none (as above) |
| `firefox` | `firefox` | `Firefox` | `firefox` | none (as above) |
| `none`, `headless` | no browser: the URL on stderr; the login waits | the same | the same | the same |

A name outside the table is refused at start on every platform. On another platform only a
destination that logs in (`jwt` / `authorization_code`) is refused for the missing browser, at the
startup check; the others start. `--browser-program` runs the program you name (an executable on
Linux, an application on macOS, a program on Windows; elsewhere run as on Linux); it excludes
`--browser`.

```bash
mcp-abap-adt --mcp=TRIAL --browser=firefox --system-type=cloud
mcp-abap-adt --mcp=TRIAL --browser-program=/opt/browsers/my-browser --system-type=cloud
mcp-abap-adt --mcp=TRIAL --browser=none --system-type=cloud # open the URL from stderr yourself
```

### --renewal=\<mode\>

How the provider renews an expired or refused token: `refresh-then-login` (the default) refreshes,
then logs in when there is no refresh token or the refresh is refused; `refresh-only` never logs
in — a destination that would need a login answers `renewal-declined` with "Logins are off
(`--renewal=refresh-only`): log in with `mcp-auth`, or start without it."

### --browser-auth-port=\<port\>

Callback port of the browser login (JWT / `authorization_code`). The default is **`61001`**;
`0`, `70000`, `-1` or `abc` are refused at startup. Set it when the port is taken or the redirect
is registered elsewhere.

```bash
mcp-abap-adt --mcp=TRIAL --browser-auth-port=61005 --system-type=cloud
```

### --deferred-logon

By default `mcp-abap-adt` logs on at its start, before the MCP transport opens, and a start
that cannot reach the system ends with exit `1` (since 19.0.0). With `--deferred-logon`
(`MCP_DEFERRED_LOGON=true`, YAML `deferred-logon: true`) the start contacts no SAP system: the
configuration is still checked as before — the connection type and the system type are still
required — and the tools of the declared system type are listed at once. The first tool call
that needs the connection logs on (a browser login included).

While the system cannot be reached, such a call answers

```json
{ "error": "no_connection",
  "message": "no connection to the SAP system: the connection failed (ECONNREFUSED); the next tool call tries again" }
```

naming the cause by the same code the start line names (`ECONNREFUSED`, `ECONNRESET`,
`EPIPE`, `ENOTFOUND`, `EAI_AGAIN`, `ETIMEDOUT`, `EHOSTUNREACH`, `ENETUNREACH`, or a TLS failure
code; `EPIPE` is the system cutting the connection while the request was written, as macOS
reports a connection reset at accept) —
never the URL, the host, the port or a credential. The next call tries once more: there is no
retry, no polling and no timer. A refused credential, an answer of SAP and an RFC logon that
fails (named by its RFC key) are answered as before. A request on a connection already made
that reaches no answer — the system stopped after the logon — answers `no_connection` too, with
the network code adt-clients names on its failure (one of the seven above; a TLS failure on a
connection already made is answered as before): one attempt, the next call sends again.

The parameter beats the variable, and the variable beats the configuration file; the
destination's `.env` is not read for it.

**Leftover sessions.** With `--deferred-logon` the destination's leftover session (see the user
guide) is not taken up on its own: the first call logs on, and the leftover stays for
`ListLeftoverSessions` / `LogoffLeftoverSession`. With `--restore-session` as well, the first
tool call takes it up, as a start without the flag does. `--restore-session` (any value) without
`--deferred-logon` stops the start.

```bash
# Two systems, one server each, never up at the same time: neither fails at the start.
mcp-abap-adt --env=system-a --system-type=onprem --deferred-logon
mcp-abap-adt --env=system-b --system-type=onprem --deferred-logon
```

### Shutdown

On `SIGTERM`, `SIGINT` (Ctrl+C), `SIGHUP` (the terminal closed, an SSH session dropped; on
Windows the console window closed), `SIGQUIT`, on Windows `SIGBREAK` (Ctrl+Break) — and, for
`mcp-abap-adt`, the end of stdin or a broken pipe on stdin or stdout (your client closed the
transport, or is gone) — a binary stops taking calls — a call arriving from then on is answered "The server is
shutting down." and reaches no tool —, **logs off every ADT session it opened at once** — the
logoff is what releases any lock a tool holds — and interrupts the running tools: **nothing waits
for a running tool**, a queued call never starts, and a write whose `UNLOCK` was still to come
never sends it (its lock goes with the logoff). **Each logoff is let finish**: the process stays
until SAP answered it (any answer) or its connection failed — SAP ends a session only once it
received the logoff whole, so a process that ended first would leave the session open until
SAP's timeout. No state undo is sent: the logoff ends the held
state (a debug session included). Then — `mcp-abap-adt` only — it writes the pending session
secrets. It exits `0`, or `1` with one stderr line per fact not done. **There is no deadline**
(18.x gave up after 30 s). Over Streamable HTTP a client that drops its request closes nothing.

`--shutdown-timeout=<seconds>` (`MCP_SHUTDOWN_TIMEOUT`, YAML `shutdown-timeout`; a whole number
from 1 to 86400, **no default**) ends the waiting after that long, and so does a second signal:
the forced close. Nothing more is waited for — not a session write, not a flush —
but each ADT session's logoff, which is still written (a logoff whose write never completes, a
system that never takes the bytes, keeps the process until it is killed), and the exit is `1`, naming each tool
still running (`Still running at the forced close: <tool>`) and the step cut short.
**What it costs**: a session write lost — a refresh token the token endpoint refused can come back
on the next start. It is also the one end that does not wait for SAP's answers to the logoffs, a
deliberate exception: a session whose logoff SAP had not received whole can stay until SAP's
security-session timeout. On stdio it keeps its runtime file (a file is deleted only once its
logoff completed, which the forced close does not wait for), as a logoff whose write failed does,
for `ListLeftoverSessions` and `LogoffLeftoverSession` of the next process of the destination
(listed `logoff: "written-unanswered"`: its logoff written, SAP's answer not seen — very probably
ended already; a session no logoff of which was written, and any record written before
2026-12-16, is listed `logoff: "unwritten"`);
Streamable HTTP keeps no runtime files, so there nothing lists it. Set it against the time your supervisor waits before it kills the process (a
container's stop grace, a service manager's `TimeoutStopSec`), a few seconds below it.

A crash outside a tool (an uncaught exception, an unhandled promise rejection) writes one stderr
line naming the failure by its class and runs the same orderly shutdown — every ADT session
logged off, each logoff let finish — then exits `1`; a crash during a shutdown lets it finish and
exits `1`. An emptied event loop runs it too. What cannot be caught cannot log off: a process
killed with `SIGKILL` or for lack of memory, a crash of the runtime itself, a power loss, Windows
ending the process after its console closed before the logoffs finished — SAP's security-session
timeout ends their sessions and their locks, unless you act first. On stdio its HTTP sessions are
recorded in `<config dir>/runtime/` (`--auth-broker-path` moves it), and a later stdio server
process of the same destination starts on the one it finds (with several it logs on normally),
lists them (`ListLeftoverSessions`, compact `HandlerSession` `leftover_list`) and logs off the one you
choose: [Leftover SAP sessions](README.md#leftover-sap-sessions-of-a-killed-process).
An http server records none: one such server holds the sessions of many users.

```bash
mcp-abap-adt-http --shutdown-timeout=25 --system-type=<onprem|cloud>
```

### --login-timeout=\<seconds\>

A bound on each browser login, opt-in: a login that has not finished after this many seconds is
ended `aborted`, and the tool call answers the chain's words with the server's sentence "The login
was ended by the server's login timeout (`--login-timeout=<n>`)." — naming the bound in the form
you set it (`MCP_LOGIN_TIMEOUT=<n>`, or `login-timeout: <n>` in the configuration file). A whole
number from 1 to
86400; `0`, `86401`, `1.5` or `abc` are refused at startup. **There is no default**: without it a
login ends when the browser answers, the identity provider refuses, or the session of the request
that waits for it ends — a client that closes its connection ends the login it started when no
other request waits for it. A tool call cannot be cancelled: a cancel ends no login.

```bash
mcp-abap-adt --mcp=TRIAL --login-timeout=300 --system-type=cloud
```

### --auth-debug

Off by default. With it, `mcp-abap-adt` builds every broker with `authDebug: true`, routes the
broker's and the token providers' log lines to **stderr** (never stdout), and prints one warning
line at start: a refused token request's debug line then names the first and last four characters
of each secret the request carried (a secret shorter than sixteen characters is shown by its
length only). It is read from the command line or the configuration file (`auth-debug: true`) and
**from no environment variable** — neither `DEBUG_*` nor `MCP_AUTH_DEBUG` turns it on. Without it a
secret reaches no line at all. The authorization server's `error_description` is read by nothing,
with or without it.

```bash
mcp-abap-adt --mcp=TRIAL --auth-debug --system-type=cloud
```

The startup summary shows a secret by its presence only (`Password: set`), whatever the flag says.

See [Authentication & Destinations](AUTHENTICATION.md) for the supported authentications.

### Held state

stdio has no idle bound: the stdio server's life and its held state (a debug session, a batch)
are the client's. They end by their stop tool, the client closing stdin, the backend's answer or
the process's shutdown — never on the server's clock. `--state-idle-minutes` and the YAML key
`state-idle-minutes` were removed from `mcp-abap-adt` in 20.1.1: each stops the start, naming the
form used. `MCP_STATE_IDLE_MINUTES` is the HTTP binaries' variable and is not read by stdio: an
inherited one changes nothing, and stdio starts with no bound. See [Held State](#held-state).

### The debugger's ids

`SAP_DEBUG_TERMINAL_ID` / `SAP_DEBUG_IDE_ID` (stdio, where the debugger is served): first found, the
destination's `.env`, then the process environment; else random per instance. Streamable HTTP
takes them from the `x-sap-debug-*` headers only (24.0.0). See
[Debugger](DEBUGGER.md#the-sap-ids-and-when-to-share-one).

`SAP_DEBUG_BREAKPOINT_CONFLICT` (`replace`, the default, or `refuse-if-held`): whether a take-over
of the debugger, and every later change of its breakpoints, first asks if another debugger
listens for the same SAP user, and refuses if so. The header (or the destination's `.env`), then an
embedder's `breakpointConflict` option, then — on stdio only — the environment. See
[Debugger](DEBUGGER.md#the-breakpoint-set-and-its-key).

## `mcp-abap-adt-http` (Streamable HTTP)

No destination, no login: each request's credentials come from its `x-sap-url`, `x-sap-client`,
and `x-sap-jwt-token` or `x-sap-login` + `x-sap-password` headers. A request without them is
answered `400`; a request with `x-mcp-destination` is answered `400` ("destinations are served
only by mcp-abap-adt (stdio); send x-sap-* headers").

| CLI | Environment | YAML | Value | Meaning |
|-----|-------------|------|-------|---------|
| `--host=<host>` (alias `--http-host`) | `MCP_HTTP_HOST` | `http.host` | host | Host to listen on (default `127.0.0.1`; `0.0.0.0` for every interface) |
| `--port=<port>` (alias `--http-port`) | `MCP_HTTP_PORT` | `http.port` | 0-65535 | Port to listen on (default `3000`); `0` binds a free port the system chooses, and the listening line (`[StreamableHttpServer] Server started on <host>:<port>`) names it |
| `--path=<path>` (alias `--http-path`) | `MCP_HTTP_PATH` | `http.path` | path | The MCP endpoint path: a client's URL is `http(s)://<host>:<port><path>` (default `/mcp/stream/http`). New in 26.6.0: the environment and YAML forms |
| `--http-json-response` | `MCP_HTTP_ENABLE_JSON_RESPONSE` | `http.json-response` | flag | Answer each request with one JSON response (`true`, the default); `false` answers with an SSE stream |
| `--http-allowed-hosts=<list>` | `MCP_HTTP_ALLOWED_HOSTS` | `http.allowed-hosts` | list | Host header values accepted with DNS-rebinding protection (exact, with the port) |
| `--http-allowed-origins=<list>` | `MCP_HTTP_ALLOWED_ORIGINS` | `http.allowed-origins` | list | Origin header values accepted with DNS-rebinding protection (exact, with the scheme) |
| `--http-enable-dns-protection` | `MCP_HTTP_ENABLE_DNS_PROTECTION` | `http.enable-dns-protection` | flag | Enable DNS-rebinding protection, with `--http-allowed-hosts` and/or `--http-allowed-origins`: either without the other is refused at startup (it would check nothing) |
| `--tls-cert=<path>` | `MCP_TLS_CERT` | `http.tls.cert` | path | TLS certificate (PEM); with `--tls-key`, HTTPS |
| `--tls-key=<path>` | `MCP_TLS_KEY` | `http.tls.key` | path | TLS private key (PEM); with `--tls-cert`, HTTPS |
| `--tls-ca=<path>` | `MCP_TLS_CA` | `http.tls.ca` | path | Intermediate CA certificate(s) (PEM) the server sends with its own certificate, completing the chain clients verify; optional, beside cert and key. Not a trust store for clients — no client certificate is requested — and a root CA given here is not sent |
| `--state-idle-minutes=<minutes>` | `MCP_STATE_IDLE_MINUTES` | `state-idle-minutes` | 30–35791 | The idle bound on held state; see [Held State](#held-state) |

Per request, the system context comes from the headers `x-sap-responsible`,
`x-sap-master-system`, `x-sap-language`, and the debugger's `x-sap-debug-terminal-id` /
`x-sap-debug-ide-id` / `x-sap-debug-breakpoint-conflict` — from the headers only: the process's
`SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM` and `SAP_DEBUG_*` are not read (24.0.0). Held state is reached again with its `state_handle`, on
the instance that holds it.

**abapGit remotes:** a request's `x-abapgit-remote` (an exact `https` remote URL),
`x-abapgit-user` and `x-abapgit-token` headers are its one approved endpoint, for that request
only — no alias, nothing kept on the `state_handle`. There is no endpoints file over HTTP. Headers
that state no endpoint are refused `abapgit_endpoint_refused`. See
[AUTHENTICATION: abapGit remotes](AUTHENTICATION.md#abapgit-remotes-approved-endpoints).

**What `mcp-abap-adt-http` refuses** (each stops the start, naming the form you used):

| Parameter | Words |
|---|---|
| `--transport`, `MCP_TRANSPORT`, YAML `transport` | the http sentence above |
| `--exposition`, YAML `exposition`, with any value | the sentence of its word, naming the binary of this transport that serves it (see [Handler Exposition](#handler-exposition)) |
| `--mcp`, `--env`, `--env-path`, `--auth-broker-path`, `--allow-destination-header`, `--unsafe`, `--connection-type`, `--ashost`, `--sysnr`, `--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter`, `--client`, `--language`, `--browser*`, `--login-timeout`, `--renewal`, `--auth-debug`, and their YAML keys | ``<form>: destinations and logins are served only by `mcp-abap-adt` (stdio); send `x-sap-*` headers`` |
| `--sse-host`, `--sse-port`, `--sse-path`, `--post-path`, `--sse-allowed-*`, `--sse-enable-dns-protection`, YAML `sse` | ``<form>: SSE was removed in 26.6.0; use mcp-abap-adt-http`` (in every binary; for a compact one the twin is `mcp-abap-adt-compact-http`) |

`MCP_ENV_PATH`, `MCP_UNSAFE`, `MCP_BROWSER*`, `MCP_LOGIN_TIMEOUT`, `MCP_RENEWAL`,
`AUTH_BROKER_PATH`, `SAP_CONNECTION_TYPE`, `SAP_ASHOST`, `SAP_SYSNR`, `SAP_MSHOST`, `SAP_MSSERV`,
`SAP_SYSID`, `SAP_GROUP` and `SAP_SAPROUTER` are not read by `mcp-abap-adt-http`.

TLS needs `--tls-cert` and `--tls-key` together; one without the other (or `--tls-ca` alone) is
refused at start.

### Held state

`--state-idle-minutes` bounds each pooled instance's held state — a long session (`SessionOpen`)
and everything in it: a lock, a batch, a debug session, a read envelope, its session resources and
runs — reached again by its `state_handle` (the `state_handle` argument every tool declares, or the
`x-mcp-state-handle` header). State is created only inside a long session: a call that would
create it without a `state_handle` is refused `long_session_required`, nothing sent (since
26.5.1); see [Held State](#held-state) and
[`@mcp-abap-adt/http`](../../http/README.md#held-state-and-the-long-session).

### DNS-rebinding protection

A Host + Origin allowlist; NOT browser CORS — no Access-Control-Allow-Origin headers are emitted.
Only effective when `--http-enable-dns-protection` is set AND at least one allowlist is non-empty.
A non-allowlisted Host/Origin gets HTTP 403.

```bash
mcp-abap-adt-http --system-type=<onprem|cloud> \
  --http-enable-dns-protection \
  --http-allowed-hosts=localhost:3000 \
  --http-allowed-origins=https://app.example.com
```

### Example

```bash
mcp-abap-adt-http --host=0.0.0.0 --port=8080 --system-type=<onprem|cloud>
mcp-abap-adt-http --host=0.0.0.0 --port=8080 --system-type=<onprem|cloud> --set=rw --profile=full # every tool
```

## Handler Exposition

**`--exposition` is gone (19.0.0).** The binary chooses the family of tools, core or compact, and the transport;
`--set` and `--profile` choose the tools. What each set serves: [Handlers Management](HANDLERS_MANAGEMENT.md).

`--exposition` in either spelling, with any value or none, and the YAML key `exposition`, stop
every binary before anything is read, with one sentence per word naming the binary of the same
transport and the parameters that serve what the word asked for — for example, on `mcp-abap-adt-http`:

```text
[MCP] --exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the readonly tools (with system and search), beside the runs and the debugger, are served by `mcp-abap-adt-http` (`@mcp-abap-adt/http`) with --profile full
```

`low` keeps that sentence in the full binaries: *"the low set is gone from mcp-abap-adt / -http; use mcp-abap-adt-compact (or -compact-http)"*; a compact binary, which already
serves the low set's analogue, says to remove the flag. Every word and its sentence:
[Handlers Management](HANDLERS_MANAGEMENT.md#--exposition-is-gone).

The debugger is in both sets: in user mode a breakpoint or a listener
catches every request of the request user (the connected SAP user unless another is named). Where
that must not be possible, deny its tools (`--deny-actions='Debug*,AmdpDebug*'`, compact
`--deny-actions='HandlerDebug*'`). See [Debugger](DEBUGGER.md).

## Held State

**--state-idle-minutes=\<minutes\>** (env `MCP_STATE_IDLE_MINUTES`, YAML `state-idle-minutes`), on
the HTTP binaries (`mcp-abap-adt-http` and `mcp-abap-adt-compact-http`). stdio has none (see below).

State an instance holds between tool calls — a debug session: breakpoints, the listener, a
stopped debuggee — ends after this many minutes without a tool call on that instance: a complete
stop, the same as `DebugStop`, and its `state_handle` is no longer available. Default **30**,
and never less; at most **35791** (about 24.8 days, the longest a timer can hold). A value
under 30 or over 35791, a fraction or a non-number is refused at startup
(`Invalid --state-idle-minutes: "29". Must be a whole number of minutes, at least 30`). CLI wins
over the environment, which wins over YAML.

What counts as activity: a tool call on the instance. The bound counts from the end of the last
call and is paused while any call is in flight, so a wait on the SAP system is never timed; the
listener's own background re-polls do not count. It exists because the listener re-polls by
itself, so SAP's own session timeout never ends an abandoned debug session.

- `mcp-abap-adt-http`: each pooled instance's held state, reached again with its `state_handle`;
  a long session left open ends here, its SAP session logged off, its session resources
  discarded and its runs stopped.

```bash
mcp-abap-adt-http --state-idle-minutes=60 --system-type=<onprem|cloud>
```

**stdio (`mcp-abap-adt` and `mcp-abap-adt-compact`) has no idle bound.** The stdio
server's life and its state are governed only by the LLM client that started it: held state ends
by its stop tool (`DebugStop`, `DebugBatchEnd`, `HandlerBatch` `end`, …), the client closing stdin (the server then shuts down
and logs off), the backend's answer, or the process's shutdown — never on the server's clock.
`--state-idle-minutes` and the YAML key `state-idle-minutes` were removed from the stdio binaries
in 20.1.1: each stops the start, naming the form used, so a configuration that states a bound is
never silently ignored. `MCP_STATE_IDLE_MINUTES` is the HTTP binaries' variable and is not read by stdio: an
inherited one changes nothing, and stdio starts with no bound.

## Read Buffer

**--read-buffer** (env `MCP_READ_BUFFER`, YAML `read-buffer.enabled`) and
**--read-buffer-mb=\<megabytes\>** (env `MCP_READ_BUFFER_MB`, YAML `read-buffer.mb`), on every
binary.

A model reads a large object in parts — its outline, one method, then another. Each server instance
keeps what those reads fetched (`GetSourcePart`, `GetObjectOutline`, compact `HandlerRead` `outline` / `elements`):

- each source on its own — a program's, an include's, an interface's, a function group's and each
  of its includes', a function module's, a class's local includes' — on the `ETag` SAP answered
  with it;
- a class's own source and its outline, on the `ETag` of the class's metadata.

The next read of the same object sends each read with `If-None-Match: <that ETag>`. SAP answers
`304 Not Modified` with no body for a text it still holds unchanged, and the kept text is used.
A `200` is returned as SAP gave it and replaces the kept text when it carries an `ETag` (without one,
nothing is kept); a failure is returned as it is and drops the kept text. A class whose metadata SAP
does not answer (a `404` for a class that is gone, any other failure) drops its kept texts and is read
whole, so it answers exactly as without the buffer. A kept text is never used
without SAP's `304` on that read: nothing by age, nothing on trust. Every other outline (a
program's, an include's, a function group's, an interface's) and every whole read (`HandlerRead`'s other parts,
the `Get<Type>` tools) read whole, as before; no answer changes.

A stored ATC result read whole (`GetATCResult`, compact `HandlerTest` `atc_result`, without `from` /
`count`) is kept too, by its display ID, as answered — its findings with SAP's full texts from the
worklist it was loaded into (#497). A call with `from` / `count` answers its range from the kept
result and sends nothing; without a kept one it reads the result from SAP and keeps it. A whole read
always goes to SAP and replaces what is kept; without the buffer every call reads from SAP.

- **Whose:** in the server binaries an instance's buffer is its own, never shared, and every call
  of the instance reads the same kept texts: a kept Streamable HTTP instance (a long session), the stdio process. Within a long session a renewed password or token changes
  nothing. (An embedder holds its buffer per long session instead; these options do not apply to
  it — see [The read buffer](../architecture/HANDLER_EXPORTER.md#the-read-buffer).)
- **Where:** only over the call's own HTTP connection. RFC, ADT batch envelopes, batch mode and
  read envelopes read whole.
- **How long:** no timer and no expiry. It ends with its instance: on stdio the process, on Streamable HTTP the pooled instance. Over Streamable HTTP it serves kept instances
  only: a call reads through it when its instance already holds state at the call's start (a long
  session, a call reaching a kept instance by its `state_handle`); a request without one gets an
  instance of its own for that request and reads whole, as in 26.0.0, sending no class metadata
  request.
- **How much:** not set, the buffer is unbounded: it keeps what it reads and drops nothing until
  its instance ends (since 26.5.1; 26.5.0 and earlier bounded it at 64 MB). `--read-buffer-mb`
  bounds each instance's buffer: a new entry that does not fit drops the entries used longest ago
  first, and an entry larger than the bound is not kept. The bound is per instance: N instances
  (kept Streamable HTTP instances) hold up to N times it.

`--read-buffer=false` turns it off: every partial read reads whole. `--read-buffer-mb` beside it is
refused at startup.

```bash
mcp-abap-adt --mcp=<destination> --system-type=<onprem|cloud> --read-buffer-mb=128
mcp-abap-adt-http --system-type=<onprem|cloud> --read-buffer=false
```

## Environment Variables

### SAP Connection (`mcp-abap-adt`)

These are typically set in the destination's `.env` file:

#### What the start reads from the destination's `.env`

Of the destination's `.env` (the `--env` / `--env-path` file, or `<auth-broker-path>/sessions/<name>.env`
for `--mcp=<name>`), the start itself reads three settings: `SAP_CONNECTION_TYPE`,
`SAP_SYSTEM_TYPE` and `SAP_SQL_LINE_BREAK`. Each is resolved as the CLI flag first
(`--connection-type`, `--system-type`, `--sql-line-break`), then the process environment or, where
the environment has none, the `.env`, then YAML. The file is read as a file: nothing of it is
copied into the process environment, and the resolved values are passed to the server. The client,
the language and the RFC address (`SAP_CLIENT`, `SAP_LANGUAGE`, `SAP_ASHOST`, `SAP_SYSNR`,
`SAP_MSHOST`, `SAP_MSSERV`, `SAP_SYSID`, `SAP_GROUP`, `SAP_SAPROUTER`) are the destination's own,
read from the file by its store and ranked after the CLI and the process's own environment and
before YAML; everything else in the file is the destination's credential and session.

The variables:

**Basic Authentication:**
- `SAP_URL` - SAP system URL (required over HTTP; an RFC destination states none, and one that does is refused)
- `SAP_CLIENT` - SAP client number (required over RFC)
- `SAP_AUTH_TYPE` - Authentication type: `basic`, `snc` or `jwt` (**required**: a `.env` without it is refused with `Destination "X" cannot be used: authType`). `saml`, `certificate` and `kerberos` are not supported
- `SAP_SYSTEM_TYPE` - SAP system type: `cloud`, `onprem` or `legacy` (same as `--system-type`). **Required (19.0.0): there is no default** — not for the tools offered (e.g., a program's writes require `onprem`), not for the connector (a `jwt` destination is no longer taken for cloud), and the kind is never guessed from the URL. Without it a stdio destination does not start (exit `1`, naming the parameter), and neither does Streamable HTTP (exit `1` before anything listens). Inspection-only stdio (no destination) needs it too: it lists the tools of that system type's ADT type table, and without it the start is refused (exit `1`). It may be set in the process environment or in the `--env` / `--env-path` `.env` (read below the process environment, never copied into it), as `--system-type` or as YAML `system-type`. No binary writes the value it resolved into the process environment (24.0.0): it is passed to the server. Precedence: the CLI flag, then the environment, then YAML. `legacy` is accepted as a value but no tool declares that environment: support for legacy systems (BASIS < 7.50) is parked on the `parked/legacy-support` branch until it can be tried against a live one.
- `SAP_USERNAME` - SAP username (for basic auth). On-premise, also the login the responsible of created objects falls back to when no `SAP_RESPONSIBLE` is stated (the destination's own first, then the process environment's); not on a cloud system, whose login is the system's user. The environment is read once: a change while the server runs is not picked up
- `SAP_PASSWORD` - SAP password (for basic auth)
- `SAP_CONNECTION_TYPE` - Connection transport: `http` or `rfc`. **Required for a destination: there is no default** (see [--connection-type](#--connection-typetype)). Process environment, or the destination's own `.env` (the `--env` / `--env-path` file, or `sessions/<name>.env` for `--mcp=<name>`)
- `SAP_ASHOST`, `SAP_SYSNR` - RFC to an application server: its host and two-digit system number
- `SAP_MSHOST`, `SAP_MSSERV`, `SAP_SYSID`, `SAP_GROUP`, `SAP_SAPROUTER` - RFC through a message server and a logon group: `SAP_MSHOST` with `SAP_MSSERV` or `SAP_SYSID` (or both) and `SAP_GROUP` (required), and a SAProuter string with either address. One address per RFC destination; the CLI, the process environment, the destination's `.env`, YAML, in that order; see [--ashost, …](#--ashost---sysnr---mshost---msserv---sysid---group---saprouter---client---language)
- `SAP_LANGUAGE` - Logon language (required over RFC) and the master language of created objects (e.g., EN, DE)
- `SAP_SQL_LINE_BREAK` - How the data tools send an SQL statement's line breaks: `crlf` or `lf` (same as `--sql-line-break`). Not set: `crlf`. The destination's own: read from the process environment or the `--env` / `--env-path` `.env` (below the process environment, never copied into it). Precedence: the CLI flag, then the environment or the `.env`, then YAML. Set `lf` only for a system that needs it; SAP_BASIS 751 needs CRLF.
- `SAP_MASTER_SYSTEM` - Master system of created objects (the system id), optional; no tool takes it as an argument. In the destination's own `.env` (the `--env` / `--env-path` file, or `sessions/<destination>.env`) or the process environment; the destination's `.env` wins over the environment. Used only where an on-premise system has no `systeminformation` (`404`): elsewhere the system id the system names wins; with neither, the attribute is left out of the request and the system applies itself. Never refused
- `SAP_RESPONSIBLE` - Responsible person of created objects, optional, and used only where an on-premise system has no `systeminformation` (it answers `404`): elsewhere the user the system names is the responsible, on every kind. Same order; when none is stated, the login (`SAP_USERNAME` of the destination, then of the environment). A create that finds none (SNC) is refused naming `SAP_RESPONSIBLE`, nothing sent. A message class is created with the system's own default responsible (the one exception)
- `SAP_DEBUG_TERMINAL_ID`, `SAP_DEBUG_IDE_ID` - The debugger's terminal id and IDE id, optional, each on its own. In the destination's own `.env` or the process environment, the `.env` first. Read when an instance's debugger is first used; when none is stated, each is random per instance. The system keys its listener conflict by the IDE id: a shared one means shared catches and no conflict — your choice, see [Debugger](DEBUGGER.md#the-sap-ids-and-when-to-share-one). Terminal mode catches the requests that carry both ids, and the runs the server starts carry them; it needs neither stated. Not validated by the server
- `SAP_DEBUG_BREAKPOINT_CONFLICT` - `replace` (default) or `refuse-if-held`: whether a take-over of the debugger, and every later change of its breakpoints, first asks if another debugger listens for the same SAP user, and refuses if so (a start without take-over always asks). Same order (on `mcp-abap-adt-http`, the `x-sap-debug-breakpoint-conflict` header first). An unknown value is refused. See [Debugger](DEBUGGER.md#the-breakpoint-set-and-its-key)

On `mcp-abap-adt-http` the system context comes from the request's headers
(`x-sap-responsible`, `x-sap-master-system`, `x-sap-language`, `x-sap-debug-terminal-id`,
`x-sap-debug-ide-id`, `x-sap-debug-breakpoint-conflict`), then `SAP_RESPONSIBLE`,
`SAP_MASTER_SYSTEM`, `SAP_DEBUG_TERMINAL_ID`, `SAP_DEBUG_IDE_ID`, `SAP_DEBUG_BREAKPOINT_CONFLICT`
of the environment; with `x-sap-login`, the login is the responsible when none
is stated.

**SNC (RFC only, no user, no password):**
- `SAP_AUTH_TYPE=snc`; start with `--connection-type=rfc`
- `SAP_SNC_PARTNERNAME` - The system's SNC name (required)
- `SAP_SNC_QOP`, `SAP_SNC_LIB`, `SAP_SNC_MYNAME` - Optional

**JWT/OAuth2 Authentication:**
- `SAP_GRANT_TYPE` - `authorization_code` (**required** with `SAP_AUTH_TYPE=jwt`). A token you hold is not served over stdio: send it in the `x-sap-jwt-token` header to `mcp-abap-adt-http`, or create the session with `mcp-auth`.
- `SAP_JWT_TOKEN` - The session's token, written by `mcp-auth` or the server (never by hand)
- `SAP_REFRESH_TOKEN` - Refresh token for automatic token renewal
- `SAP_UAA_URL` - UAA URL for OAuth2 (alternative: `UAA_URL`)
- `SAP_UAA_CLIENT_ID` - UAA Client ID (alternative: `UAA_CLIENT_ID`)
- `SAP_UAA_CLIENT_SECRET` - UAA Client Secret (alternative: `UAA_CLIENT_SECRET`)

### Auth-Broker (`mcp-abap-adt`)

- `AUTH_BROKER_PATH` - Base directory of `service-keys/` and `sessions/` (see the table above)
- `DEBUG_AUTH_LOG` - Enable debug logging for auth-broker (true|false)

### Debug

- `DEBUG_CONNECTORS` - Enable connector debug logging (true|false): the
  connection's own lines on stderr, `[CONN <prefix>] …`, with the prefix of the
  wire lines below; a body in a line's meta no longer than the wire's limit
  (no body and no size without the wire log, or at a limit of `0`). It turns on no other switch. A
  script's `mcp.rfcCall` writes its call and its answer as `[CONN <prefix>]`,
  without the JSON
- `DEBUG_HTTP_WIRE` - Every HTTP exchange on stderr (true|1), each line
  prefixed `[WIRE conn=<id> x=<n> try=<k>|- rid=<id>|- call=<n>|- rpc=<id>|- run=<handle>|- run_call=<n>|- run_phase=…|-]`
  naming its connection, its exchange and the wire request under way in it,
  and the tool call (its number in the process and its JSON-RPC id) or script
  run that made it; bodies clipped at `DEBUG_HTTP_BODY_CHARS` (default 2000);
  one record per line, line breaks escaped. The form:
  [Debugging](../development/tests/DEBUGGING.md#debug_http_wiretrue)
- `DEBUG_CONNECTION_MANAGER` - Enable connection manager debug logging (true|false)
- `HANDLER_LOG_SILENT` - Disable all handler logs (true|false)
- `DEBUG_RFC_WIRE` - Put the RFC request headers and both bodies on the debug
  channel (true|1). **RFC only**, off by default, and the only way to see a
  payload that was mis-serialised before it reached `SADT_REST_RFC_ENDPOINT`.
  Setting it is enough: every line goes to **stderr** — stdout carries JSON-RPC
  in stdio transport and must stay clean — as `[WIRE <prefix>] …`, with the
  prefix `DEBUG_HTTP_WIRE` uses (connection, exchange, tool call, script run).
  A script's `mcp.rfcCall` is logged too, as an exchange of its own:
  `RFC CALL <module> (<n> chars) <parameters>` and `RFC ANSWER <module> ok
  (<n> chars) <outputs>` (or `failed <reason>`), the JSON clipped at
  `DEBUG_RFC_BODY_CHARS`.
  A logger the caller supplied still gets every line as well, so a caller who
  supplies one that writes to stdout is responsible for that choice.
  Credential header values are replaced with `[redacted]` by
  `@mcp-abap-adt/connection`, so the output is safe to paste into an issue —
  but bodies are clipped, not redacted, so treat a body carrying a secret
  accordingly.
- `DEBUG_RFC_BODY_CHARS` - Ceiling on a logged body, in characters (default
  2000). `0` logs the size alone, `Infinity` the whole body.

## Priority Order

When the same option is specified multiple ways, this is the priority order (highest to lowest):

1. **Command line arguments** (`--port=8080`)
2. **Environment variables** (`MCP_HTTP_PORT=8080`)
3. **YAML config file** (configuration only; secrets are refused there)
4. **Default values**

```bash
# Port 9000 wins (command line)
export MCP_HTTP_PORT=8080
mcp-abap-adt-http --port=9000 --system-type=<onprem|cloud>
```

## Common Usage Patterns

### Development Setup

```bash
cd ~/dev/my-abap-project
cat > .env << EOF
SAP_URL=https://dev.sap.company.example
SAP_CONNECTION_TYPE=http
SAP_CLIENT=100
SAP_AUTH_TYPE=basic
SAP_SYSTEM_TYPE=onprem
SAP_USERNAME=developer
SAP_PASSWORD=dev-password
EOF

# A .env in the current directory is read only when named
mcp-abap-adt --env-path=./.env --system-type=<onprem|cloud>
```

### RFC Connection Setup

```bash
cat > rfc-system.env << EOF
SAP_ASHOST=sap.company.example
SAP_SYSNR=00
SAP_CLIENT=100
SAP_LANGUAGE=EN
SAP_AUTH_TYPE=basic
SAP_SYSTEM_TYPE=onprem
SAP_USERNAME=developer
SAP_PASSWORD=dev-password
EOF

mcp-abap-adt --connection-type=rfc --env-path=rfc-system.env --system-type=<onprem|cloud>
# Or from the process environment
SAP_CONNECTION_TYPE=rfc mcp-abap-adt --env-path=rfc-system.env --system-type=<onprem|cloud>
```

### A shared HTTP server

```bash
# Every client sends its own x-sap-* headers; the server holds no credential
mcp-abap-adt-http --host=0.0.0.0 --port=8080 --system-type=<onprem|cloud> \
  --tls-cert=/etc/mcp/server.crt --tls-key=/etc/mcp/server.key
```

### Multi-Environment

```bash
# Structure
~/sap-configs/
├── dev.env
├── test.env
└── prod.env

alias mcp-dev='mcp-abap-adt --env-path=~/sap-configs/dev.env --system-type=<onprem|cloud>'
alias mcp-test='mcp-abap-adt --env-path=~/sap-configs/test.env --system-type=<onprem|cloud>'
```

## Troubleshooting

### Server Won't Start

The start stops with one line on stderr naming the parameter: an invalid value, an option of
another binary (naming the binary that serves it), or `--transport`. A named file that does not
exist is refused, naming the parameter and the path:
```bash
ls -la ~/configs/sap.env
```

### Port Already in Use

```bash
lsof -i :3000
mcp-abap-adt-http --port=3002 --system-type=<onprem|cloud>
```

### No Destination, or the Wrong One

`mcp-abap-adt` reads only the file you name — never a `.env` it happens to find in the working
directory. Name it with `--env-path=<path>` (`--env-path=./.env` for the current directory),
`--env=<name>` (`sessions/<name>.env`), or use `--mcp=<name>`. The startup summary on stderr names
the destination and the file it serves.

## See Also

- [Installation Guide](../installation/INSTALLATION.md)
- [Client Configuration](CLIENT_CONFIGURATION.md)
- [YAML Configuration](../configuration/YAML_CONFIG.md)
- [Available Tools](AVAILABLE_TOOLS.md)

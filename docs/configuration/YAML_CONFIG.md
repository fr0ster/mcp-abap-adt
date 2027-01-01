# YAML Configuration File

Each binary of the MCP ABAP ADT server reads a YAML configuration file of its own (`--conf`):
`mcp-abap-adt` (stdio) and `mcp-abap-adt-http` (Streamable HTTP). The
file holds only that binary's parameters — its template is written from the binary's table, and
its validation is the table's: a key of another binary is refused naming the binary that serves
it (19.0.0). A binary never reads another binary's environment variables.

## Quick Start

1. **Write the config** — the binary you will run writes every setting it reads, commented out,
   into `conf/<name>.yaml` of the folder that holds `sessions/` and `service-keys/`
   (`--auth-broker-path`, else `AUTH_BROKER_PATH`, else `~/.config/mcp-abap-adt` on Linux and
   macOS, `Documents/mcp-abap-adt` on Windows), and exits:
   ```bash
   mcp-abap-adt --init-conf dev        # stdio: the destination and login keys
   mcp-abap-adt-http --init-conf web   # Streamable HTTP: the http: keys too
   ```
   A file of that name already there is never overwritten: the start stops, naming it. The name
   is letters, digits, `-` and `_`. The HTTP binaries keep no stores, so they refuse
   `--auth-broker-path` (their folder is `AUTH_BROKER_PATH`'s or the platform's); one `conf/` folder
   holds the configs of every binary, so give each binary's config its own name.

2. **Edit it:** remove `# ` before each line you want stated (a nested key needs its parent
   stated too). As written the file states nothing.

3. **Run with it:**
   ```bash
   mcp-abap-adt --conf @dev
   ```
   `--conf @<name>` reads `conf/<name>.yaml` of that folder — the folder `--auth-broker-path`
   or `AUTH_BROKER_PATH` names when the start runs, never the file's own `auth-broker-path` key,
   which is read after the file is found. The file's `Start:` line says how to start with it: with
   `--auth-broker-path <folder>` (stdio) or `AUTH_BROKER_PATH=<folder>` (HTTP) when it was written
   into a folder other than the platform's. A missing config, or a name of other characters, stops
   the start. Any other `--conf` value is a path, as before: a path where no file is gets the same
   file `--init-conf` writes, every setting commented out, its `Start:` line naming that path, and
   the start ends (26.5 and earlier wrote a shorter template there, its values stated).

### What the written config holds

Grouped in sections — `connection`, `server`, `tools`, `restrictions`, `rfc` (stdio only),
`scripts` — each key with the whole of its help (what it does, its default, its range and the keys
it needs or excludes), its values, and its command-line and environment forms. The header says
where the SAP system comes from: on stdio one start serves one destination (`mcp`, or the env file
`env` / `env-path`, never both — several systems take one config and one process each); on HTTP
each request names its system in its `x-sap-*` headers. A last section names the debug and log
switches that are read only from the environment (`DEBUG_HTTP_WIRE`, `DEBUG_HTTP_BODY_CHARS`,
`DEBUG_CONNECTORS`, `DEBUG_CONNECTION_MANAGER`, `HANDLER_LOG_SILENT`; on stdio also
`DEBUG_RFC_WIRE`, `DEBUG_RFC_BODY_CHARS` and `DEBUG_AUTH_LOG`). The values come from the server
itself:

- `restrictions.allow-actions` lists every tool the binary can serve (those of its family over its
  transport), each value and action a tool takes (`HandlerWrite.delete.CLASS`, `HandlerGetData.sql`),
  with its description, `(cloud only)` (or another system) where the tool is served on some
  systems only; `deny-actions` and `script-only-actions` take the same names. `(w)` marks what
  changes the ABAP system: a tool by its own definition, its values and actions by their tool.
  Under `set: ro` (the default) a `(w)` entry matches nothing and the start names it in a notice;
  state `set: rw` to serve them.
- `profiles` holds one own profile, `my-profile`, its one entry a tool of the binary's family that
  changes nothing, so stating it starts every binary.
- `restrictions.allowed-tables` lists, under each shipped script, the tables it reads with the SQL
  read tool (its `@tables` header).
- `rfc.allow` (stdio only) lists, under each shipped script, the function modules it calls over RFC
  (its `@rfc` header); `optional` where the script has another route, `(w)` where its author
  declares the module writing. See [RFC Setup](../installation/RFC_SETUP.md#calling-function-modules-from-a-script).

## Command-Line Override

Command-line arguments and the environment **override** YAML values (CLI, then environment, then
YAML). Keep **configuration** in YAML. **Secrets and the session do not belong there** — see
[Configuration only](#configuration-only-no-secrets).

```bash
mcp-abap-adt-http --conf=http.yaml --port=8080 --system-type=<onprem|cloud>
```

## Keys of every binary

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `system-type` | string | — (required, here, as `--system-type` or `SAP_SYSTEM_TYPE`) | `onprem`, `cloud` or `legacy`; never guessed from the credential or the URL |
| `batch.keepRawParts` | boolean | `false` | Batch mode: each answer of a batch (`HandlerBatch` `answers`, `DebugBatchAnswers`) also carries the raw part it came in — SAP's status, status text, headers and body, as they came. `true` or `false` only; anything else is refused at startup. Also `--batch-keep-raw-parts`, `MCP_BATCH_KEEP_RAW_PARTS` |
| `requests.inFlight` | number | — (one at a time) | The most requests one tool call keeps in flight at once where it reads several objects one request each. A positive whole number; anything else refused at startup; `null` (or an empty value) counts as not given. Not given: one at a time. Over RFC always one. Also `--requests-in-flight`, `MCP_REQUESTS_IN_FLIGHT` |
| `batch.openEnvelopes` | number | — (no bound) | The most read envelopes one long session holds open (26.5.0 and earlier: one server instance) (the core binaries' `CreateReadEnvelope`); a create at the bound is refused and nothing is evicted. A positive whole number; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--batch-open-envelopes`, `MCP_BATCH_OPEN_ENVELOPES` |
| `batch.partsPerEnvelope` | number | — (no bound) | The most parts (requests) one ADT batch envelope carries when one tool call reads several objects at once; the reads go in consecutive envelopes of balanced size; a read's requests always go together in one envelope, and a read that needs more parts than the bound is answered an error naming both numbers, nothing sent. A positive whole number; anything else refused at startup; `null` (or an empty value) counts as not given. Not given: no bound — all independent reads of a step go in one envelope, and SAP's answer to it is the answer. Also `--batch-parts-per-envelope`, `MCP_BATCH_PARTS_PER_ENVELOPE` |
| `read-buffer.enabled` | boolean | `true` | Keeps, per server instance, the sources the partial reads fetched (`GetSourcePart`, `GetObjectOutline`, compact `HandlerRead`'s outline, element and part reads) and a class's outline; a later read of the same object asks SAP with the kept `ETag` and uses a kept text only when SAP answers `304 Not Modified`. Only over the call's own HTTP connection; RFC and batch envelopes read whole. `false`: every partial read reads whole. `true` or `false`; `null` (or an empty value) counts as not given. Also `--read-buffer`, `MCP_READ_BUFFER`; see [CLI options: Read Buffer](../user-guide/CLI_OPTIONS.md#read-buffer) |
| `read-buffer.mb` | number | — (no bound) | Not given, the read buffer is unbounded and drops nothing (26.5.0 and earlier: `64`). The most megabytes one instance's read buffer holds (per instance: N instances hold up to N times it); a new entry that does not fit drops the entries used longest ago first. A whole number from 1; anything else refused at startup; `null` (or an empty value) counts as not given. Refused beside `read-buffer.enabled: false` (or its CLI or environment form). Also `--read-buffer-mb`, `MCP_READ_BUFFER_MB` |
| `resources.dir` | string | — (no global resources) | The directory of the global resources: what `WriteResource` keeps for every session, and the own profiles and prompts kept there. Created at the start when missing (mode 0700); one reached through a link stops the start, naming the form it came from. Also `--resource-dir`, `MCP_RESOURCE_DIR`. New in 26.6.0 (before: `MCP_RESOURCE_DIR` only) |
| `resources.script-dir` | string | — (none) | The directory of the operator's scripts, served read-only as resources beside the script library. Also `--script-dir`, `MCP_SCRIPT_DIR`. New in 26.6.0 (before: `MCP_SCRIPT_DIR` only) |
| `resources.max-mb` | number | `4` | The largest text and description one resource (`WriteResource`) may hold together, in MiB; a larger write is refused `resource_too_large`. A whole number from 4 to 1431655765 (the bound can be raised, not lowered); anything else refused at startup; `null` (or an empty value) counts as not given. Also `--resource-max-mb`, `MCP_RESOURCE_MAX_MB`. New in 26.5.1 |
| `guides.enabled` | boolean | `true` | Whether the guides are served (`mcp-abap://guide/…`, `FindGuide`, `ReadGuide`, `FindTool`). `false` (or `off`) hides them: nothing of them is listed, read or found, their prompt catalog included, and the server's instructions and tool descriptions do not point to them. `true`, `false`, `on` or `off`; anything else refused at startup; `null` (or an empty value) counts as not given. Independent of `script-library.enabled`. Also `--guides`, `MCP_GUIDES`. New in 26.6.0 |
| `tool-prompts.enabled` | boolean | `false` | Whether the operation prompts are listed: `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used` and `transport`, each the start of one tool's work. `false` (the default) lists only the prompts that run a script or state a goal (the guides' prompt catalog) and your own, and `prompts/get` answers an operation prompt as an unknown prompt; with `guides.enabled: false` as well, only your own and, where `UseProfile` is served, `choose-profile` are listed. `true` (or `on`) lists them before the catalog. `true`, `false`, `on` or `off`; anything else refused at startup; `null` (or an empty value) counts as not given. Independent of `guides.enabled`. Also `--tool-prompts`, `MCP_TOOL_PROMPTS`. New in 26.6.0 |
| `set` | string | `ro` | Whether development objects may be changed, by the model, its scripts and its background runs alike: `ro` reads, debugs and runs code (class and program runs, unit tests, profiling, ATC) and changes no development object; `rw` also creates, changes, activates, deletes and transports them. What a program writes when it runs is the program's, under the SAP user's authorizations, under `ro` too. Fixed while the server runs. `ro` or `rw`; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--set`, `MCP_SET`. New in 26.6.0 |
| `profile` | string | `tiny` | What the model sees within the set (`set`) and `restrictions`: `tiny` (script runs, guides, resources and `UseProfile`), `full` (every tool of the set, no switching), a kind of work (`read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development`), a custom entry in `profiles`, or a [profile kept in the server](../user-guide/OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile). Scripts reach the whole set under any profile. An unknown profile, or one none of whose tools this launch serves ([the access lists are not counted](../user-guide/ACCESS_RESTRICTIONS.md#a-profile-with-no-tool-left)), is refused at startup. `null` or an empty value counts as unset. Also `--profile`, `MCP_PROFILE`. New in 26.6.0. See [Tool profiles](../user-guide/ACCESS_RESTRICTIONS.md#tool-profiles) |
| `profiles` | mapping | — (none) | The config file's own tool profiles, by name: each a mapping of `allow-actions`, a sequence of entries (or one string separated by `,`) in the grammar of `restrictions.allow-actions`, and optionally `purpose`, one line on what it is for, shown where a profile is chosen. What is forbidden stands in `restrictions`. Selected with `profile`. A profile serves exactly what it lists, so list the script, guide and resource tools the model should have. Every profile of the file is checked at startup, selected or not: an entry that names nothing among the tools of the binary's family (core or compact, either set, either transport), a missing or empty `allow-actions`, a name a shipped profile has, another key, or a malformed entry is refused, naming the key. A real tool only this launch does not serve (a writing tool under `set: ro`, the long session over stdio) is left out instead. Ready examples: [Tool profiles](../user-guide/ACCESS_RESTRICTIONS.md#tool-profiles). YAML only. New in 26.6.0 |
| `rfc` | mapping | — (none) | stdio only: the HTTP binaries refuse the key, since their connection comes from the `x-sap-*` headers, which build HTTP settings, and reaches no RFC destination. `allow`: the function modules a script may call with `mcp.rfcCall` on an RFC destination: exact names, 1 to 30 characters of `A`–`Z`, `0`–`9`, `_` and `/`; no pattern. Not given (or `null`): no module is called; `[]` the same. Another key under `rfc`, or a malformed entry, stops the start, naming it. YAML only. New in 26.6.0. See [RFC Setup](../installation/RFC_SETUP.md#calling-function-modules-from-a-script) |
| `script-library.enabled` | boolean | `true` | Whether the script library is served (`mcp-abap://library/…`). `false` (or `off`) hides it: nothing of it is listed, read or run. `true`, `false`, `on` or `off`; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--script-library`, `MCP_SCRIPT_LIBRARY`. New in 26.6.0 |
| `script-runs.nesting-depth` | number | `3` | How many levels of scripts a script may start below the run the model started: `1` lets a script run scripts and those run none, `3` three levels, `0` none. A whole number of at least 0; anything else refused at startup; `null` (or an empty value) counts as not given. A call beyond it is refused `script_nesting_depth`. Also `--script-nesting-depth`, `MCP_SCRIPT_NESTING_DEPTH`. New in 26.6.0 |
| `script-runs.answer-max-kb` | number | `32` | The size, in KiB of the result's JSON text, above which a script run's answer is not handed to the model whole. A whole number of at least 1; anything else refused at startup; `null` (or an empty value) counts as not given. The default 64 is provisional until measured. Also `--script-answer-max-kb`, `MCP_SCRIPT_ANSWER_MAX_KB`. |
| `script-runs.allow-workaround` | boolean | `false` | Whether the library's workaround scripts are served (without it none is listed, found, run or offered as a prompt; on top of any `set` and `profile`), and whether a script run may create a temporary class in `$TMP` under the server's prefix `ZCL_TMP_` and change, activate, run and delete only the classes that same run created (under `set: ro` the class tools are added to the scripts' tools alone, bound to that rule); a class a run leaves is deleted by its cleanup. Script runs only; no temporary class on ABAP Cloud. `true` or `false`. Also `--allow-workaround`, `MCP_ALLOW_WORKAROUND`. New in 26.6.0. See [Temporary objects](../user-guide/SCRIPT_RUNS.md#temporary-objects) |
| `script-runs.parallel-calls` | number | `16` | How many SAP sessions one script run (`RunScript`) has: a call names one with `{ session: n }`, n from 0 to the bound minus 1, and the calls of one session run in order; sessions run in parallel. A whole number of at least 1; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--script-parallel-calls`, `MCP_SCRIPT_PARALLEL_CALLS`. |
| `script-runs.parallel` | number | `16` | How many scripts of one `RunScripts` call run at once; the rest wait and start as they end. A whole number of at least 1; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--script-runs-parallel`, `MCP_SCRIPT_RUNS_PARALLEL`. New in 26.6.0 |
| `protocol` | string | `auto` | Which MCP protocol eras the server answers. `auto` serves the 2026-07-28 era to a client that asks for it and every earlier era as before; `legacy` serves only the eras before 2026-07-28 (`server/discover` refused). `auto` or `legacy`; anything else refused at startup; `null` (or an empty value) counts as not given. Also `--protocol`, `MCP_PROTOCOL`. See [CLI options](../user-guide/CLI_OPTIONS.md). New in 26.6.0 |
| `annotations.read-only-hint` | string list | — (the tools that only read) | Tools registered with the `readOnlyHint` annotation (`Tool`, `Prefix*`, `*`; no value patterns). `[]` switches it off. Also `--read-only-hint-actions`, `MCP_READ_ONLY_HINT_ACTIONS` (`none` for an empty list). See [The `readOnlyHint` setting](../user-guide/SCRIPT_RUNS.md#the-readonlyhint-setting). New in 26.6.0 |
| `enable-data-tools` | boolean | `false` | Serves the data tools (`GetSqlQuery`, `GetTableContents`; compact `HandlerGetData`), off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to turn this on is the customer's decision. `true` or `false`; `null` (or an empty value) counts as not given, as for every key, and any other value is refused at startup. Also `--enable-data-tools`, `MCP_ENABLE_DATA_TOOLS` |
| `structured-content` | boolean | `false` | Opt in to structured tool answers over MCP where a tool declares them; `tools/list` carries no `outputSchema`, on or off (26.6.0). Off omits `structuredContent` from MCP answers; direct handler calls and scripts retain structured answers regardless. Also `--structured-content`, `MCP_STRUCTURED_CONTENT`. CLI overrides environment, then YAML, then the default. Explicit false wins; blank and null count as not given; malformed values refuse startup. This is a server-start option for every transport, not a request or session option. |
| `sql-line-break` | string | — (`crlf`, adt-clients' default) | How the data tools send every line break of an SQL statement, the inserted ones (each line within SAP's 255 characters) and the caller's: `crlf` or `lf`. `lf` only for a system that needs it — SAP_BASIS 751 ends a line only at CRLF; newer releases read CR, LF and CRLF alike. Any other value is refused at startup. Also `--sql-line-break`, `SAP_SQL_LINE_BREAK` (stdio: also the destination's `.env`) |
| `session-keep-alive-minutes` | number | `10` | The session keep-alive's interval: one stateful discovery request in the server's own session, on the server's long-lived connection to SAP, which holds its session (HTTP or RFC); fresh connections for background runs and long reads are not pinged, once no request in its stateful session went over it for a whole tick — the first ping 10–20 minutes after the last request in the stateful session by default. `0` turns it off; a whole number from 0 to 35791, anything else refused at startup; `null` (or an empty value) counts as not given. Also `--session-keep-alive-minutes`, `MCP_SESSION_KEEP_ALIVE_MINUTES`; see [CLI options](../user-guide/CLI_OPTIONS.md#options-of-every-binary) |
| `restrictions.allow-actions` | string list | — | Exact `Tool` or `Tool.value` grants with priority over deny. An allowlist defaults the other actions to deny. An entry that names nothing among the core or the compact tools stops the start: [A mistake in an action list](../user-guide/ACCESS_RESTRICTIONS.md#a-mistake-in-an-action-list). Also `--allow-actions`, `MCP_ALLOW_ACTIONS` |
| `restrictions.default-action` | `allow` or `deny` | — | Decision for actions that match neither list. Also `--default-action`, `MCP_DEFAULT_ACTION` |
| `restrictions.deny-actions` | string list | — | Tools and values not registered at start (`*`, `Tool`, `Prefix*`, `Tool.value`, `Tool.CODE`, `Tool.prefix*`); see [Access restrictions](../user-guide/ACCESS_RESTRICTIONS.md). An entry or a pattern that names nothing among the core or the compact tools stops the start: [A mistake in an action list](../user-guide/ACCESS_RESTRICTIONS.md#a-mistake-in-an-action-list). Also `--deny-actions`, `MCP_DENY_ACTIONS` |
| `restrictions.script-only-actions` | string list | — | Tools hidden from the model and callable from a script (`*`, `Tool`, `Prefix*`, `Tool.value`, `Tool.CODE`, `Tool.prefix*`). Wins over deny; an exact allow opens the tool to the model too; the script-run tools are never hidden by it. An entry or a pattern that names nothing among the core or the compact tools stops the start. See [Access restrictions](../user-guide/ACCESS_RESTRICTIONS.md#script-only-actions). Also `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` |
| `restrictions.allowed-packages` | string list | — | A call naming a package runs only when it matches (`ZFOO`, `Z*`, `ZFOO/**`). Also `--allowed-packages`, `MCP_ALLOWED_PACKAGES` |
| `restrictions.allowed-requests` | string list | — | A call naming a transport request runs only when it matches (a number or a prefix). Also `--allowed-requests`, `MCP_ALLOWED_REQUESTS` |
| `restrictions.denied-tables` | string list | — | The data tools refuse these tables (names or prefixes), by name and inside a free SQL query; not with `restrictions.allowed-tables`. Also `--denied-tables`, `MCP_DENIED_TABLES` |
| `restrictions.allowed-tables` | string list | — | The data tools read only these tables, by name and inside a free SQL query; not with `restrictions.denied-tables`. Also `--allowed-tables`, `MCP_ALLOWED_TABLES` |
| `shutdown-timeout` | number | — | Seconds after which a shutdown is forced, 1-86400; no default: a shutdown logs off every ADT session at once and interrupts the running tools — it waits for no tool —, then waits for the logoffs to be written and (stdio) the session writes. Forced, it waits only for the logoffs' writes and exits `1`; a session write may be lost. See [CLI options: Shutdown](../user-guide/CLI_OPTIONS.md#shutdown) |

`transport` is gone: the key, with any value, stops every binary naming the binary to run.

`exposition` is gone (19.0.0): `set` and `profile` choose the tools. The key, with any value, stops every binary with
the sentence of its word — `exposition (config file) is gone (19.0.0): --set and --profile choose the tools, so remove
it; …`: [Handlers Management](../user-guide/HANDLERS_MANAGEMENT.md#--exposition-is-gone).
Each binary's template (`--conf=<new file>`) writes no `exposition`.

## `mcp-abap-adt` (stdio)

```yaml
# The one destination of this start: service-keys/<name>.json + sessions/<name>.env
mcp: TRIAL
# Or one env file instead (never beside mcp): by destination name (sessions/<name>.env) or by path
# env: trial
# env-path: .env
connection-type: http          # http | rfc — required for a destination, no default
# RFC: one address, the client and the language; no URL. With http, beside the URL: where a
# script's mcp.rfcCall goes, ADT staying on HTTP. Below the CLI, the environment and the
# destination's .env:
# ashost: saphost.example      # an application server: its host
# sysnr: "00"                  # and its system number (quoted: unquoted, YAML reads 00 as 0)
# mshost: msghost.example      # or a message server: its host,
# msserv: sapmsABC             # its service and/or
# sysid: ABC                   # its system id,
# group: <logon group>         # and its logon group (required with mshost)
# saprouter: /H/router.example/S/3299/H/
# client: "100"                # required over RFC
# language: EN                 # required over RFC; also the master language of created objects
system-type: cloud             # onprem | cloud | legacy
# profile: read-code
unsafe: false                  # write named destinations' sessions to disk
# auth-broker-path: ~/custom/path
browser: system                # system | auto | chrome | edge | firefox | none | headless
# browser-program: /opt/browsers/my-browser   (excludes browser)
renewal: refresh-then-login    # refresh-then-login | refresh-only
browser-auth-port: 61001
# deferred-logon: true         # start without contacting SAP; the first tool call logs on
# restore-session: true        # with deferred-logon: the first call takes up the leftover session
# login-timeout: 300           # seconds, 1-86400; no default (a login has no bound)
# stdio-message-limit: 10485760  # bytes the client buffers; default the MCP SDK client's 10 MiB
# auth-debug: true             # providers' debug lines on stderr, secrets' first and last four characters; no environment form
# shutdown-timeout: 25         # seconds, 1-86400; no default (a shutdown waits)
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `mcp` | string | - | The destination this start serves, a stored one by name: `service-keys/<name>.json` and `sessions/<name>.env`, field by field. One start serves one destination: `mcp`, or the env file (`env` or `env-path`), never both — the start is refused naming both; for several systems, one config and one process each |
| `env` | string | - | The destination as an env file by name, resolved from the sessions store (`sessions/<name>.env`). Excludes `mcp` and `env-path` |
| `env-path` | string | - | The destination as an env file by explicit path. Nothing is looked up in the working directory: a `.env` there is read only when named (`env-path: ./.env`). Excludes `mcp` and `env` |
| `connection-type` | string | — | SAP connection transport: `http` or `rfc`. Required for a destination unless the CLI, the environment or the destination's `.env` states it; no default |
| `ashost` | string | — | RFC: the application server host; with `sysnr`, the application-server address |
| `sysnr` | string | — | RFC: the application server's two-digit system number; quote it (`"00"`): unquoted, YAML reads digits as a number and drops their leading zeros |
| `mshost` | string | — | RFC: the message server host; with `msserv` or `sysid` and `group`, the message-server address |
| `msserv` | string | — | RFC: the message server service (name or port) |
| `sysid` | string | — | RFC: the system id |
| `group` | string | — | RFC: the logon group, required with `mshost`; no default |
| `saprouter` | string | — | RFC: the SAProuter string, with either address |
| `client` | string | — | The SAP client; required over RFC. Quote it (`"001"`), as `sysnr` |
| `language` | string | — | The logon language (required over RFC) and the master language of created objects |

Each of these ranks below the CLI, the process environment and the destination's own `.env`. An RFC destination states exactly one address, its client and its language, and no URL; nothing is derived from a URL and nothing has a default.
| `unsafe` | boolean | `false` | Write named destinations' sessions to disk instead of keeping them in memory |
| `auth-broker-path` | string | - | Base directory of `service-keys/`, `sessions/` and `conf/`. `--conf @<name>` does not read it: the folder of the configs is the CLI's `--auth-broker-path` or `AUTH_BROKER_PATH` |
| `browser` | string | `system` | Browser for a login: `system`, `auto`, `chrome`, `edge`, `firefox`, `none`, `headless` (mapped by the platform; excludes `browser-program`) |
| `browser-program` | string | — | The program that opens the login URL (excludes `browser`) |
| `renewal` | string | `refresh-then-login` | `refresh-then-login` or `refresh-only` (never a login) |
| `browser-auth-port` | number | `61001` | Login callback port, 1-65535 |
| `deferred-logon` | boolean | `false` | Start without contacting the SAP system; the first tool call logs on. Below `--deferred-logon` and `MCP_DEFERRED_LOGON` |
| `restore-session` | boolean | — | With `deferred-logon`: the first tool call takes up the destination's one leftover session. Stated (any value) without `deferred-logon`, the start is refused; the generated template leaves it unstated |
| `login-timeout` | number | — | Seconds after which a browser login is ended, 1-86400; no default (no bound) |
| `stdio-message-limit` | integer | `10485760` | The server's assumption about the most bytes the MCP client buffers for one stdio message, a YAML integer from 2097152 (a list, a fraction or a string of other characters stops the start); it changes nothing in the client, and a value above the client's real buffer brings the disconnect back. Blank or null counts as not given: the MCP SDK client's default read buffer (10 MiB). The server writes no message longer than this less 1048576 bytes (1 MiB, room for one read of the client: verified for Node, at most 65,536 bytes a chunk through libuv; Python MCP over AnyIO, `StreamReader.read(65536)`; the TS SDK on Bun, as Claude Code runs it, 262,144 bytes a chunk, measured on Bun 1.3.13). A client that reads larger chunks needs a correspondingly lower value. Below `--stdio-message-limit` and `MCP_STDIO_MESSAGE_LIMIT` |
| `auth-debug` | boolean | `false` | The token providers' debug lines on stderr; a refused token request's line names the first and last four characters of each secret it sent. YAML and `--auth-debug` only: no environment variable |

stdio has no idle bound: held state ends by its stop tool, the client closing stdin, the backend's
answer or the shutdown — never on the server's clock (see [Held State](#held-state)).

Refused in `mcp-abap-adt`'s file: `http` (Streamable HTTP is `mcp-abap-adt-http`'s), `sse`
(SSE was removed in 26.6.0), `allow-destination-header` (gone: there is no destination header),
`transport`, `exposition`, 16.0.0's `auth-broker`, and `state-idle-minutes` (removed from stdio in
20.1.1).

## `mcp-abap-adt-http` (Streamable HTTP)

```yaml
http:
  host: 127.0.0.1            # 0.0.0.0 for every interface
  port: 3000
  path: /mcp/stream/http     # the endpoint: http(s)://<host>:<port><path>
  json-response: true        # false: SSE streams
  allowed-hosts: []          # DNS-rebinding protection: exact Host values incl. port, e.g. ["localhost:3000"]
  allowed-origins: []        # DNS-rebinding protection: exact Origin values incl. scheme
  enable-dns-protection: false
  tls:
    cert: /path/to/server.crt   # cert and key together start HTTPS
    key: /path/to/server.key
    # ca: /path/to/ca.crt
state-idle-minutes: 30
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `http.host` | string | `127.0.0.1` | Host to listen on |
| `http.port` | number | `3000` | Port to listen on; `0` for a free one the system chooses, named on the listening line |
| `http.path` | string | `/mcp/stream/http` | The MCP endpoint path: a client's URL is `http(s)://<host>:<port><path>`. Also `--path`, `--http-path`, `MCP_HTTP_PATH`. New in 26.6.0 (before: the CLI only) |
| `http.json-response` | boolean | `true` | Each request answered with one JSON response; `false` answers with an SSE stream. Also `--http-json-response`, `MCP_HTTP_ENABLE_JSON_RESPONSE` |
| `http.allowed-hosts` | string[] | - | DNS-rebinding protection: exact Host header values to allow, including port. NOT browser CORS — no Access-Control-Allow-Origin headers are emitted |
| `http.allowed-origins` | string[] | - | DNS-rebinding protection: exact Origin header values to allow, including scheme |
| `http.enable-dns-protection` | boolean | `false` | Enable Host/Origin allowlist validation (needs at least one list set); a non-allowlisted Host/Origin gets HTTP 403 |
| `http.tls.cert`, `http.tls.key`, `http.tls.ca` | string | - | TLS files (PEM); cert and key together. `ca`, optional beside them: intermediate CA certificate(s) the server sends with its own certificate, completing the chain clients verify — not a trust store for clients (no client certificate is requested); a root CA given there is not sent |
| `state-idle-minutes` | number | `30` | The idle bound on held state; see [Held State](#held-state) |

`state-idle-minutes` here bounds each pooled instance's held state — its long session
(`SessionOpen`) and everything in it — reached again by its `state_handle`.

Refused in `mcp-abap-adt-http`'s file: the destination and login keys (`mcp`, `env`, `env-path`,
`auth-broker-path`, `allow-destination-header`, `unsafe`, `connection-type`, `ashost`, `sysnr`,
`mshost`, `msserv`, `sysid`, `group`, `saprouter`, `client`, `language`, `browser`, `browser-program`, `browser-auth-port`, `login-timeout`, `renewal`, `auth-debug`:
``<key> (config file): destinations and logins are served only by `mcp-abap-adt` (stdio); send `x-sap-*` headers``),
`rfc` (``rfc (config file): function modules are called over RFC only by the stdio binaries (`mcp-abap-adt`, `mcp-abap-adt-compact`) …``:
the headers build HTTP settings, so no script there reaches an RFC destination), `sse` (SSE was
removed in 26.6.0), `exposition` and `transport`.

The system comes with each request, in its `x-sap-*` headers (`x-sap-url`, and `x-sap-jwt-token`
or `x-sap-login` and `x-sap-password`; `x-sap-client` and the system context beside them): one
server serves any system a request names, and nothing in the file names or stores one.

## Held State

`state-idle-minutes` (also `--state-idle-minutes`, `MCP_STATE_IDLE_MINUTES`), in the HTTP
binaries' files: held state (a debug session) ends after this many minutes without a tool call; a
whole number, at least 30 and at most 35791 (the longest a timer can hold); default 30. A call in
flight pauses it; a listener's own background re-poll does not count. On `mcp-abap-adt-http` it
bounds each pooled instance's state.

stdio (`mcp-abap-adt` and `mcp-abap-adt-compact`) has no idle bound: the stdio server's
life and its state are governed only by the client that started it. In its file or on its command
line, `state-idle-minutes` stops the start (removed in 20.1.1). `MCP_STATE_IDLE_MINUTES` is the HTTP binaries' variable and is not read by stdio: an inherited one changes nothing, and stdio starts with no bound.

## Validation

A value that is not valid (a port outside 1-65535, an unknown `connection-type`, `system-type` or
flag value, a `state-idle-minutes` under 30, over 35791 or not a whole number) is **refused at
startup**, naming the key, instead of being ignored — and so is a key of another binary, or
`transport`. A file that is not YAML is refused naming its line and column, never quoting it.

**A key no parameter of the binary reads is refused** (24.0.0), at any depth, by its dotted path,
with the known key it may mean: `system_type` → `Config file key "system_type" is not a parameter
of this binary; did you mean "system-type"?`; `http.json_response` the same. Before 24.0.0 such a
key was read by nothing, and the value it meant to set stayed at its default.

**A section or a value of the wrong shape is refused** (24.0.0), naming its key: a section
(`http`, `http.tls`, `restrictions`, …) must be a mapping of its keys — a list or a value
there is refused (`Config file key "http" is a list: it must be a mapping of its keys (…)`), and
nothing under it is read; a key that takes one value (a port, a host, a path, an enum) refuses a
list or a mapping, and a list key (`allowed-hosts`) refuses a mapping or an item that is itself a
list or a mapping. Before, a section given as a list was skipped: `http: [{enable-dns-protection:
true, …}]` started with the protection off. YAML `null` and an empty value are not given, for a
section as for a key.

### Configuration only (no secrets)

`.env` files and environment variables hold secrets and the session; YAML holds configuration
only. The server **refuses a YAML key whose name looks like a secret or a session value** — a name
containing `password`, `passphrase`, `secret`, `token`, `cookie`, `refresh` or `credential`, at any
depth — and exits with an error that names the key (never a value). Put such values in the
destination's `.env` (see [Authentication & Destinations](../user-guide/AUTHENTICATION.md)).

## File Path Resolution

- **Relative paths**: Resolved relative to current working directory
- **Absolute paths**: Used as-is

## Error Handling

If the YAML file has syntax errors, invalid values, a key of another binary or a secret-looking
key, the error is written to stderr and the server exits with code 1.

## See Also

- [CLI Options](../user-guide/CLI_OPTIONS.md) - The options of each binary
- [Client Configuration](../user-guide/CLIENT_CONFIGURATION.md) - How to configure MCP clients
- [Installation Guide](../installation/INSTALLATION.md) - Server installation instructions

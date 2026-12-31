# User Guide Documentation

This directory contains documentation for end users of the MCP ABAP ADT Server.

## Features

- **Read and analyse**: where-used, object and source search, every object's source and metadata (type groups new in 25.0.0), outlines, versions and diffs, the ABAP keyword documentation (new in 25.0.0) — [Read-only tools](AVAILABLE_TOOLS_READONLY.md)
- **Develop and change**: create, update, delete, check and activate the ABAP, DDIC, CDS and RAP objects — [High-level tools](AVAILABLE_TOOLS_HIGH.md)
- **Test and quality**: ATC runs and results, the ATC setup and check variants of your own ([ATC](ATC.md)), ABAP Unit per class, program, function group, CDS view or package — [ATC tools](AVAILABLE_TOOLS.md#high-level-atc), [Unit tests](AVAILABLE_TOOLS.md#high-level-unit-test)
- **Transports**: requests and tasks, their objects and logs, moving objects — [Transport tools](AVAILABLE_TOOLS.md#high-level-transport)
- **Debugger**: ABAP and AMDP debug sessions, in both sets — [Debugger](DEBUGGER.md)
- **abapGit**: link, pull, stage and push a package with a git host, full and compact — [abapGit](../../README.md#abapgit-the-git-loop-on-a-package), git credentials in [Authentication](AUTHENTICATION.md#abapgit-remotes-approved-endpoints)
- **Access restrictions**: deny tools, allow only listed packages, requests or tables; draft detection — [Access restrictions](ACCESS_RESTRICTIONS.md)
- **Set and profile** (new in 26.6.0): `--set ro|rw` says whether development objects may be changed, `--profile` what the model sees — [Three layers](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions)
- **Core and compact binaries**: the four binaries and the tools each serves — [Handler sets](HANDLERS_MANAGEMENT.md), [Compact tools](../../compact/docs/AVAILABLE_TOOLS.md)
- **MCP prompts**: the prompt catalog with the guides, your own prompts, and nine operation prompts only with `--tool-prompts=on` — [Prompts](PROMPTS.md)
- **Batch mode**: independent calls sent to SAP together (compact binaries: `HandlerBatch`; core binaries, new in 25.0.0: read envelopes by `envelope_handle`) — [Batch Mode](BATCH_MODE.md)
- **Source code in parts** (new in 25.0.0): an object's size, its outline with each piece's interface, one element at a time (`GetSourcePart`, or Compact `HandlerRead` parts `outline` and `elements`), and a part changed by a unified diff (`UpdateSourcePart`, Compact `HandlerWrite` `update` with `part: "edits"`, new in 26.1.0) — [Source Parts](SOURCE_PARTS.md)
- **Background long reads**: with `background: true`, a handle at once, the result read or cancelled later (by default the result in the call) — [Background runs](README.md#background-runs-of-the-long-reads)
- **Script runs** (new in 26.2.0): a model's JavaScript program calling the session's tools, started, read and stopped by its handle; not in a portable build — [Script runs](SCRIPT_RUNS.md)
- **Terse answers**: TSV for a list, every row answered; `detail` (`terse`, `medium`, `full`, `raw`) chooses the reading — [Answers](../../README.md#answers)
- **Tool search**: keywords and semantic texts per tool — [Tool Search](TOOL_SEARCH.md)
- **Guides and the script library** (new in 26.6.0): server instructions at initialize, `ListResources` with a `query`, and the protocol's own `resources/list` and `resources/read` — [Guides and the script library](GUIDES_AND_LIBRARY.md)
- **The long session**: on stdio the process, over Streamable HTTP the session `SessionOpen` opens (one SAP session across calls by `state_handle`); the state a call creates is that session's — [`@mcp-abap-adt/http`](../../http/README.md#held-state-and-the-long-session)
- **Data tools, off by default**: freestyle SQL and table preview only with `--enable-data-tools` — [The data tools](../../README.md#the-data-tools-off-unless-enabled)
- **Authentication**: basic, SNC, JWT with browser login; destinations — [Authentication](AUTHENTICATION.md)

## Quick Start

### Installation

Install from the npm registry (Node.js 22 or 24):

```bash
npm install -g @mcp-abap-adt/core        # full server: mcp-abap-adt
npm install -g @mcp-abap-adt/compact     # compact server: mcp-abap-adt-compact (same options)

# or without installing
npx -y @mcp-abap-adt/core --help
```

Which server and which connection (HTTP, RFC, SNC) to choose, and what RFC needs on the machine:
[Installation variants](../installation/INSTALLATION.md#installation-variants). Building from a checkout:
[From source](../installation/INSTALLATION.md#from-source-development).

**Configuration:** the server reads a `.env` only when you name it (`--env-path=<file>`, `--env=<name>` for
the sessions store, or `--mcp=<destination>` for a service key):

```bash
cat > /path/to/<destination>.env << 'EOF'
SAP_URL=https://your-sap-system.example
SAP_CONNECTION_TYPE=http
SAP_CLIENT=100
SAP_AUTH_TYPE=basic
SAP_USERNAME=<your ABAP user>
SAP_PASSWORD=<your password>
EOF

# A token you hold is not served over stdio: send it in the x-sap-jwt-token header to mcp-abap-adt-http, or create the session with mcp-auth.

# stdio (for MCP clients)
mcp-abap-adt --env-path=/path/to/<destination>.env --system-type=<onprem|cloud>

# Streamable HTTP server (@mcp-abap-adt/http): no destination, each request sends x-sap-* headers
mcp-abap-adt-http --port=3000 --system-type=<onprem|cloud>
```

---

## Documentation Files

- **[CLIENT_CONFIGURATION.md](CLIENT_CONFIGURATION.md)** - Guide for configuring MCP clients to connect to the server, including HTTP header configuration for dynamic SAP connection setup
- **[AVAILABLE_TOOLS_READONLY.md](AVAILABLE_TOOLS_READONLY.md)** - Read-only tools (auto-generated)
- **[AVAILABLE_TOOLS_HIGH.md](AVAILABLE_TOOLS_HIGH.md)** - High-level tools (auto-generated)
- **[Compact tools](../../compact/docs/AVAILABLE_TOOLS.md)** - the compact set, which does what the low set did (auto-generated)
- **Compact facade tools** — moved to `@mcp-abap-adt/compact` and documented there (`compact/docs/AVAILABLE_TOOLS.md`) (auto-generated)
- **[AVAILABLE_TOOLS.md](AVAILABLE_TOOLS.md)** - Full combined tools reference (auto-generated)
- **[AUTHENTICATION.md](AUTHENTICATION.md)** - The supported authentications, destinations, service key locations, header-based auth, and the abapGit remotes' approved endpoints
- **[CLI_OPTIONS.md](CLI_OPTIONS.md)** - Each binary's command-line options with their environment and YAML forms
- **[TERMINOLOGY.md](TERMINOLOGY.md)** - Project-specific terminology
- **[HANDLERS_MANAGEMENT.md](HANDLERS_MANAGEMENT.md)** - The four binaries and the tools each serves in either set
- **[ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md)** - Access restrictions: denied actions, allowed packages, requests and tables, the refusals, and `GetObjectDraft`
- **[PROMPTS.md](PROMPTS.md)** - The MCP prompts per binary and kind: the prompts, their `object_type` values, how a client shows them, the refusal (auto-generated)
- **[OWN_PROFILES_PROMPTS_GUIDES.md](OWN_PROFILES_PROMPTS_GUIDES.md)** - Your own tool profiles, prompts and guides kept in the server: the formats with ready examples, scopes, what is checked and when
- **[ATC.md](ATC.md)** - ATC: the setup, checks, check variants of your own and runs, one example from choosing the checks to deleting the variant, and what is not offered
- **[SCRIPT_RUNS.md](SCRIPT_RUNS.md)** - Run inline or saved scripts, pass data by resource URI, and check or stop a run.
- **[BATCH_MODE.md](BATCH_MODE.md)** - Batch mode (the compact binaries, `HandlerBatch`) and the read envelopes (the core binaries, `CreateReadEnvelope` / `ExecuteReadEnvelope`): independent calls recorded, sent together, answered by number; which calls are recorded
- **[SOURCE_PARTS.md](SOURCE_PARTS.md)** - Source code in parts: `part: "size"`, `GetObjectOutline`'s views, `GetSourcePart`, `HandlerRead` `outline` / `elements`, the partial update (`UpdateSourcePart`, `HandlerWrite` `update` with `part: "edits"`), and their refusals
- **[TOOL_SEARCH.md](TOOL_SEARCH.md)** - Tool search: the three texts per tool (`description`, `keywords` for BM25, `semantic` for vectors), where a client reads them
- **[DEBUGGER.md](DEBUGGER.md)** - The debugger: debug sessions, the SAP ids, transports, what ends a session
- **abapGit** - The git loop on a package, full and compact, on premise and on ABAP Cloud: the tools per system, long runs, what an import writes ([README](../../README.md#abapgit-the-git-loop-on-a-package)); git credentials bound to approved endpoints — stdio's `<name>.abapgit.yaml`, the `x-abapgit-*` headers over HTTP — for any git host over HTTPS ([AUTHENTICATION.md](AUTHENTICATION.md#abapgit-remotes-approved-endpoints)); link and pull refused under access restrictions ([ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md#abapgit))
- **[ACCESS_RESTRICTIONS.md](ACCESS_RESTRICTIONS.md)** - Denied actions, allowed packages and requests, denied and allowed tables, the abapGit checks

## Getting Started

1. **Install the server**: see Installation above
2. **Configure your client**:
   - **Auto (recommended)**: Use the configurator (`@mcp-abap-adt/configurator`, repo: `mcp-abap-adt-conf`)
   - **Manual**: See [CLIENT_CONFIGURATION.md](CLIENT_CONFIGURATION.md) for JSON/TOML examples
3. **Explore available tools** — a default start lists the model the script, resource and guide tools, and `--profile full`
   or a kind of work the tools below ([Three layers](ACCESS_RESTRICTIONS.md#three-layers-set-profile-restrictions)):
   - [Read-only tools](AVAILABLE_TOOLS_READONLY.md)
   - [High-level tools](AVAILABLE_TOOLS_HIGH.md)
   - [Compact tools](../../compact/docs/AVAILABLE_TOOLS.md) (the low set's analogue since 19.0.0)
   - Compact tools — in the `@mcp-abap-adt/compact` package
4. **Long reads answer in the call** — the approved list (`tools/long-handlers.json`), each on
   an ABAP session of its own: a call without `background` answers the result in the call, however
   long the read takes (since 26.5.15); `background: true` answers a `run_handle` at once, and a
   running read is cancelled with `DiscardBackgroundRun`. No tool takes a `timeout` — see below.
5. **A class or program run may go on in the background** (`background: true`): it cannot be
   cut, so instead of waiting the call answers at once with a `run_handle` — see below.

## Background runs of the long reads

A long read (where-used and search, `SearchSource`, package walks, data preview, the dump feed,
profiler traces, ATC results, …) only reads, on an ABAP session of its own. Called **without**
`background` (or with `background: false`), it answers the result in the call, however long the
read takes (since 26.5.15; from 24.0.0 to 26.5.14 the default was a `run_handle`). With
`background: true` it answers at once with a `run_handle`. A run is state of the long session, so
over Streamable HTTP `background: true` without a long session's `state_handle` is refused
`long_session_required`, nothing sent (since 26.5.1).

- `GetBackgroundRun { run_handle }` (compact `HandlerScript` `run_get`) — `running`; `finished`
  followed by what the tool would have answered in the call; or `cancelled`. A read's finished or
  cancelled answer is answered once and then removed. Once Get answers a finished or cancelled read, that read is gone: a Get response lost on the way cannot be recovered, `ListBackgroundRuns` no longer shows it, and the read must be started again.
- `ListBackgroundRuns` (compact `HandlerScript` `run_list`) — your runs with their state:
  `running`, `finished` or `cancelled`.
- `DiscardBackgroundRun { run_handle }` (compact `HandlerScript` `run_discard`) — on a running
  read, cancels it: its session is logged off, SAP ends the read, and the run reads `cancelled`
  until Get answers it; on a finished run, removes its answer.

Every binary serves these tools, in both sets. A server without background
runs (an embedder without a store) lists a long tool without `background` and answers its read in
the call. The compact run reads (`HandlerTest`'s unit test results, `HandlerWrite`'s
`activation_status` and `activation_results`) are read in the call on the instance's connection and
take no `background`. In batch mode a long read is recorded; `background: true` there is refused
`batch_no_background`. Details: [MIGRATION-24.0](../MIGRATION-24.0.md#callers-of-the-long-tools-background-by-default-no-timeout).

The searches, the object list, the description and the structure walks
in `HandlerSearch` can run in the background. See
[Compact repository reads](COMPACT_REPOSITORY_READS.md).

## Background runs of a class or a program

A run of ABAP code (`RuntimeRunClass`, `RuntimeRunProgram`; compact `HandlerRun` `run`, plain or
under a scheduled profiler trace) may write and may run long, and it cannot be cut: a running request dies with
its connection, and its write is lost. With **`background: true`** the call answers at once with
a `run_handle`; the run goes on in an ABAP session of its own until SAP answers, then that session
is logged off and the answer is kept for you. No default: without it the call waits, as before.

- `GetBackgroundRun { run_handle }` (compact `HandlerScript` `run_get`) — `running`, or `finished`
  followed by what the run tool would have answered, SAP's error included. Reading keeps a code
  run's answer, until `DiscardBackgroundRun`.
- `ListBackgroundRuns` (compact `HandlerScript` `run_list`) — your runs: handle, tool, object,
  start, running or finished; no output.
- `DiscardBackgroundRun { run_handle }` (compact `HandlerScript` `run_discard`) — removes a
  finished run's answer. A running code run cannot be discarded: it cannot be stopped.

A run belongs to the long session that started it (since 26.5.1; before, to the destination and
SAP user): on stdio the process, over Streamable HTTP the session
`SessionOpen` opened — there `background: true` without its `state_handle` is refused
`long_session_required`. Another session's handle reads as an unknown one, whatever its SAP user.
16 runs may be **executing** at once per long session; an ended run whose answer is kept counts
nothing. Kept answers live in the server's memory (`@mcp-abap-adt/background-runs-memory`) and end
with their long session. An application embedding `@mcp-abap-adt/lib` keeps runs in a store of
its own (`IBackgroundRuns`), or takes that package. The end of a long session — stdio's client closing stdin, a Streamable HTTP `SessionClose` or its idle bound —
cuts the runs it started: their sessions are logged off at once, and their records dropped. The
process's end (a signal) logs every run's session off at once, which cuts it. Details:
[MIGRATION-19.0](../MIGRATION-19.0.md#every-transport-background-runs-of-the-class-and-program-runs).

## Leftover SAP sessions of a killed process

A server process killed from outside (`SIGKILL`, out of memory, a client that kills its child)
cannot log off, so its SAP sessions — and the locks a lock tool took in them — stay open until
SAP's idle timeout. A stdio server keeps a record of the HTTP sessions it holds in
`<config dir>/runtime/` (`~/.config/mcp-abap-adt/runtime`, `Documents\mcp-abap-adt\runtime` on
Windows; `--auth-broker-path` moves it) and deletes each record once that session's logoff is
written, so only a killed process leaves records behind. A later stdio server process of the same
destination **starts on the one it finds**: at its start, before your MCP client sees its tools, it
connects on that session instead of logging on, so a `lock_handle` taken there works again —
finish the write, or unlock. If SAP says the old session has ended (much time passed), it logs on
normally and starts a new session instead; its locks are gone. The record stays the server's
either way. With several records, none is picked: the server logs on normally and leaves them for
the tools below. A debugger's session is never taken up. After a start on a leftover session the
server checks and repairs nothing: if the session ended or its locks are gone, SAP's answers say
so, and you redo your requests. With `--deferred-logon` (the start contacts no system) the record
is not taken up on its own: the first tool call logs on and the record stays for the tools below;
with `--restore-session` as well, the first tool call takes it up as a start does (see
[CLI options](CLI_OPTIONS.md#--deferred-logon)). Two tools act on the leftover sessions of the destination the
server serves:

- `ListLeftoverSessions` (compact `HandlerSession` `leftover_list`) — the handle, role, destination,
  user and time of each session a dead process left, and its `logoff`: `written-unanswered` when
  that process wrote the session's logoff and ended before SAP's answer (the forced close; SAP has
  very probably ended the session — measured 2026-12-16), `unwritten` when the record is not
  marked: its process wrote no logoff (the session may still hold its locks), or the record was
  written before 2026-12-16, when no record carried the mark; never a cookie, and nothing is sent
  to SAP.
- `LogoffLeftoverSession { handle }` (compact `HandlerSession` `leftover_logoff`) — logs the session off
  (every lock in it is released) — one request, the logoff, with no credential and nothing sent
  before it — and deletes the record. It changes no development object, so both sets serve it.

A record is the server's when it names the destination the server serves (`--mcp=<name>`, or
`default` for an `--env` file) and points where that destination points (URL, client, system
kind): on stdio the user and the credential are fixed for the process. A session of a server still running is never shown; off Linux a
server's liveness is read by its process id alone, so a reused id hides a record until that other
process ends. Two servers never act on one record at once: the first to claim it acts, the other
answers that it is not available. The records hold
the session's cookies, which act as you while the session lives: on Linux and macOS the directory
is owner-only (`0700`, files `0600`); on Windows the directory's inherited ACL applies, so keep it
in your own profile — and everywhere keep it out of backups and shared folders.

The http binaries keep no record and serve none of these tools: one such server holds
the sessions of many users. There, resuming a SAP session is yours to do if you hold what it
takes; otherwise SAP ends it on its own timeout, which releases its locks. Details:
[MIGRATION-19.0](../MIGRATION-19.0.md#stdio-leftover-sap-sessions-of-a-killed-process).

## Activation and check messages

An activation (`ActivateObjects`, `ActivateObjectLow`, each `Activate…Low`, compact
`HandlerWrite` `activate`) and a check (`Check…`, compact `HandlerTest` `action: syntax`) answer SAP's messages, in a
success and in a refusal alike. Each message carries what SAP states of it:

| Field | What it is |
|---|---|
| `type` | the severity: `E`, `W`, `I`, … |
| `text` | SAP's words |
| `object` | the object and its part, as SAP describes them (`Class ZCL_X, Method GET_VALUE`) |
| `uri` | the source the message points into (`/sap/bc/adt/oo/classes/zcl_x/source/main`) |
| `position` | where in that source: `{ line, column }`, with `end: { line, column }` where SAP gives a range; lines count from 1, columns from 0 |
| `code` | SAP's message code (`MESSAGE(GTU)`, `D0(408)`) |
| `line` | deprecated, in a refusal only: the source line of `position` as text (`String(position.line)`); read `position.line` |

A field is present where SAP states it: a DDIC object's message names its uri alone, and a
message about no object (`Activation was cancelled.`) carries its type and text. A message of an
activation run (more than one object, or a type activated as a group) names the run's object it
is about as `objectName` and `uri`, and its source as `source_uri` beside `position`.

A check that ran answers its findings as its result, `isError: false`, with `ran: true` and
`messages` — messages of type `E` included: they are what the check found. A check SAP did not
run (its report `notProcessed`: the object does not exist, or the version asked for is not
there) is a failure, `isError: true`, with SAP's status text as the message. Before 26.1.1 such
an answer was `isError: false` with `ran: false`; read `isError` instead.

### What an activation leaves inactive

Every call that activates reads SAP's list of inactive objects once after its last activation. What of the call's
objects is still inactive comes in `still_inactive`, each by `type`, `name` and `parent`; a list that could not be read
is `worklist_unread`. Nothing more is activated by itself. A row of a class, a group or a program stays in SAP's list
while any part of it is inactive, so alone it does not say the object's own source is (`note`).

After an activation of parts of a class, `still_inactive` names everything SAP still lists for that class: its other
methods, includes, sections and text elements, and its own entry, named in the call or not. A part you did not name is
no failure of the activation (`note` says so); a named part SAP could not activate makes the answer an error with SAP's
message.

Send the rows back as `objects` of `ActivateObjects` (`parent` as `parentName`; compact `HandlerWrite` `activate`:
`object_adt_type`, `object_name`, `parent_name`). A class's include, section or method is activated this way, by the
type SAP lists (`CLAS/OCN/testclasses`, `CLAS/OSU`, `CLAS/OM/public`, …) with the class as parent; one that is not in
the list is refused with `not_in_worklist`, naming in `listed` what SAP lists for the class.

Parts of one class alone, its text elements among them, are activated in one synchronous request: the answer is the
verdict with SAP's messages, in compact too. Several objects, parts of several classes, or a part beside another object
are an activation run where the system serves one; compact then answers its `run_id`.

SAP activates what is named. Exception, for a class: when nothing but methods of the class would stay inactive, SAP
activates the whole class, so all its inactive methods with it. While an unnamed include or section is inactive, only
the named parts are activated (measured on premise).

### Text elements

Read program text symbols, selection texts and headings on premise and in ABAP Cloud with
`GetTextElements` (`object_kind: program`) or Compact `HandlerRead` (`object_type: PROGRAM_TEXT_ELEMENTS`).
Program text writes are available on premise. Function group and class text writes are available on both system types.

A write of text elements (`UpdateTextElements` with `activate: false`) lands inactive beside its
object, and an activation naming the object alone does not activate them: its answer lists the text
elements in `still_inactive` (measured on premise). Name both: `PROG/PX` is a program's text
elements, or with `parentName` a function group's; `CLAS/OCX` is a class's. Compact
`HandlerWrite` `activate` names them `PROGRAM_TEXT_ELEMENTS` (on premise only), `FUNCTION_GROUP_TEXT_ELEMENTS` and
`CLASS_TEXT_ELEMENTS`; in compact the sequence is `HandlerWrite` `lock`, `HandlerWrite` `update` (under the
handle), `HandlerWrite` `action: unlock`, `HandlerWrite` `activate`, the same for `TABLE_SETTINGS` with the table
activated as `TABLE`. `UpdateTextElements` with `activate: true` names both itself. Where-used of
text elements is `GetWhereUsed` with `object_type: PROG/PX` and `container` (`program` or
`function_group`).

## Package Tree Output

`GetPackageTree` returns a package root with nested subpackages and a flat list of
objects for each package. Each object includes:

- `adtType` (ADT type string, e.g. `CLAS/OC`)
- `type` (normalized object type)
- `codeFormat` (`source` or `xml`)
- `restoreStatus` (`ok` or `not-implemented`)

## Command Reference

A binary is its transport; there is no `--transport` option. Each binary reads only its own options
(`<binary> --help`); an option of another binary, on the command line or in the config file, stops the
start, naming the binary that serves it. Another binary's environment variables are not read.

### `mcp-abap-adt` - stdio (`@mcp-abap-adt/core`)
```bash
mcp-abap-adt [--mcp <destination>] [--env <destination>] [--env-path /path/to/.env] --system-type=<onprem|cloud>
```
Use with MCP clients like Claude Desktop, VSCode extensions. `mcp-abap-adt-compact` takes the same
options with the compact tool set.

### `mcp-abap-adt-http` - Streamable HTTP (`@mcp-abap-adt/http`)
```bash
mcp-abap-adt-http [--port 3000] [--host 127.0.0.1] --system-type=<onprem|cloud>
```
Credentials come only from each request's `x-sap-*` headers.

## Examples

### Example 1: Streamable HTTP Server on Port 8080
```bash
mcp-abap-adt-http --port=8080 --system-type=<onprem|cloud>
```

### Example 2: Streamable HTTP Server Accessible from Network
```bash
mcp-abap-adt-http --host=0.0.0.0 --port=3000 --system-type=<onprem|cloud>
```

### Example 3: Custom Environment File (stdio)
```bash
mcp-abap-adt --env-path /opt/config/.env.production --system-type=<onprem|cloud>
```

# Script runs

New in 26.2.0. A model writes a short JavaScript program and hands it to one tool; the server runs
it, and the program calls the tools of the same session by name. Loops, conditions and the
processing of answers move out of the conversation into the program: an analysis that would take
the model dozens of calls — walk a transport, ask where each object is used, collect the edges —
is one script, and the model reads only what the script returns.

New in 26.3.0: an application embedding the library serves script runs on every channel it
exposes — a server instance, `registerOnServer()` on its own `McpServer`, or the exporter's
`getHandlerEntries()` — and its own tools can be called from a script
([Channels](#channels-an-embedder-serves)).

## The tools

| Full set | Compact set | Arguments | What it does |
|---|---|---|---|
| `RunScript` | `HandlerScript` `run` (one item) | exactly one of `script` or `script_uri`; `args` (optional); `wait` (optional) | runs a script and answers once it ended, with its result; with `wait: false`, answers its handle at once |
| `RunScripts` | `HandlerScript` `run` | `runs` (required): a list of items, each `script` or `script_uri` and optional `args`; compact also `wait` (optional) | runs several scripts in parallel inside one call and answers once every one has ended ([below](#runscripts)); compact's `run` always answers the list `{ runs: [ … ] }`, one script a list of one, and with `wait: false` each item's handle |
| `GetScriptRun` | `HandlerScript` `get` (`handle`), `list` (none) | `handle` (optional) | reads one run by its handle; without a handle, lists your runs |
| `StopScript` | `HandlerScript` `stop` | `handle` (required) | stops a run, or discards one that has ended |

Every binary serves them, in both sets, on stdio and Streamable HTTP ([under the profile `tiny`](#scripts-under-the-profile-tiny) the model is listed little else),
on premise and in the cloud — when the server runs on **Node 22.13 or later** (see
[Requirements and limits](#requirements-and-limits)). `GetScriptRun` and `StopScript` are `[read-only]` in every set:
stopping a run ends a process and logs its sessions off, it writes no object. `RunScript` and `RunScripts`
are not: their programs reach every tool of the set, the run tools included.

Each answer is one JSON document in a text content entry.

### Resources for scripts

The full set serves five resource tools; the compact set serves them as the actions of one tool,
`HandlerResource` (since 26.6.0): `read`, `write` (`WriteScript` is `write` with `kind: "script"`), `list`
and `discard`, with the same fields and answers, and `kind` `transfer` where a write names none. Call them
from an MCP client or through `mcp.call` in a script (compact: `mcp.call('HandlerResource', { action:
'read', uri })`). On compact a guide page of the server (`mcp-abap://guide/…`) is read with `HandlerHelp`
`read_guide` alone: `HandlerResource` neither lists nor reads one. The table names the full set's tools.

| Tool | Arguments | Answer |
|---|---|---|
| `WriteResource` | `text`, optional `kind`, `mime_type`, `scope` and `description` | `uri`, `kind`, `scope` and `bytes` |
| `WriteScript` (new in 26.5.8) | `script`, optional `description` and, where the store takes a script in more than one, `scope` | The same fields as `WriteResource`, `kind` `script`: a QuickJS script saved for `RunScript` (`HandlerScript` `run`) to run by its `uri` as `script_uri` |
| `ReadResource` | `uri`; optional `outline`, or `path`, `where`, `from` and `to` (since 26.6.0, [a part of a resource](#a-part-of-a-resource)) | `uri`, `description` (when the resource has one), `kind`, `scope`, `mime_type`, `bytes` and the original `text`; with `outline`, `outline` instead of `text`; with a part, `selected` and the part instead of `text` |
| `ListResources` (new in 26.5.1) | optional `query` (since 26.6.0) | `{ resources: [...] }`: `uri`, `description`, `kind`, `scope` and `bytes` of every resource you can reach (`description` when it has one), those matching `query` when given |
| `DiscardResource` (new in 26.5.1) | `uri` | `{ discarded: uri }` |

`kind` defaults to `transfer`. Set it to `script` for JavaScript source or `checkpoint` for
intermediate results you want to retain. Since 26.6.0 there are three more, `guide`, `profile` and `prompt`:
[Your own profiles, prompts and guides](OWN_PROFILES_PROMPTS_GUIDES.md). The default MIME type is `text/javascript`
for a script, `text/markdown` for a guide and a prompt, `application/yaml` for a profile and `text/plain` for the other two. The URI is `mcp-abap://resource/<id>`, its id opaque.

**Descriptions** (since 26.6.0). `description` says what a resource holds, beside its URI, in one
line — which object or part, at which level, for example `<TYPE> <OBJECT> / <PART KIND> <PART>:
full source`. It is optional and must be printable text on one line: at least one visible character
(not only spaces, other white space, zero-width, variation-selector or other default-ignorable
characters), and no control character, line or paragraph separator, bidi mark or bidi control. The
server keeps it as given, never parses it, and does not require it to be unique: two writes of one
description are two resources with two URIs. It counts inside the bound of one resource, with the
text (below). `ListResources` answers every resource with its description; to read one, find its
entry in the listing and pass its `uri` to `ReadResource` — there is no read by description. Since
26.6.0, `mime_type` is not in the listing, and a write's answer carries neither `mime_type` nor the
description; `ReadResource` answers both, and the listing the description.

### A part of a resource

`ReadResource` with `uri` alone answers the whole text, as before. A resource a script stored is often
larger than what a question needs (a facts table of every message when a few units matter, an excerpt
text of every object), so the read also takes:

- `outline: true` (alone): `outline` instead of `text`. Of a JSON resource (`mime_type`
  `application/json` or `…+json`, its text JSON): its `type` and `bytes`, and for an object each
  member's `key`, `type`, `bytes`, a list's `items` and the `fields` its items carry, an object's
  `keys`. Of a text: `type` `text`, `bytes`, `lines`, and `headings` — each line that starts with
  `# `: its `line`, the section's last line `to` (the line before the next heading, the last at the
  text's end) and its `lines`, so a section is read by `from`/`to` and chosen by its size — when there
  are any. The outline is one level deep and is read alone (not with `path`): the fields of a list
  nested deeper are seen by reading one of its items, `path` to the list with `from: 1, to: 1`.
- `path` (JSON): the member to answer, keys and a list item's place from 0 in order (`["rows"]`,
  `["rows", "3"]`).
- `where` (JSON, a list at `path` or the root): `{ "field", "equals": [values] }` keeps the items
  whose field equals one of the values; `{ "field", "contains": "text" }` those whose field is text
  holding it, case ignored (`contains` only). Exactly one of `equals` and `contains`. `equals`
  compares values as they are: a number field never equals the same digits given as text, nor `true`
  the text `"true"`. A field no item carries is an error naming the fields the items do carry (a
  misspelt field never reads as no matching items), and so is a list holding an item that is not an
  object; an empty list answers no items.
- `from`, `to`: the first and last item (of the list, after `where`) or line (of a text) to answer,
  from 1, both included.

The answer says first what it holds: `selected` — the `path`, the list's `items`, the `where` and how
many items `matched`, the `from`, `to` and number `answered`, the `bytes` of the part; of a text its
`lines` — then `json` (the part as a JSON value, not text to parse again) or, of a text, `text` (the
lines asked for). A selection the resource cannot answer — a path not in it, `where` on what is not
a list, `path` on a text, `outline` beside a part, `to` before `from` — is an error that says why;
nothing is guessed. In a script, `mcp.call('ReadResource', …)` answers the same document as the JSON
text of `content[0].text`.

A description has no bound of its own beyond the bound of one resource. The practical ceiling is
one transport frame — about 9 MiB on stdio by default (`--stdio-message-limit`): `ListResources`
answers every resource in one message, so very large descriptions can make the listing exceed one
frame; it is then answered with an error naming both sizes instead. `ReadResource` is bound by the
frame too: JSON encodes its answer twice (the answer, then the message carrying it), so a resource
whose text or description escapes heavily (quotation marks, backslashes, control characters) can
make the read answer exceed the frame, as large texts could before 26.6.0. Keep descriptions short:
one line saying what the resource holds, and keep resources well below the frame. An HTTP transport
or a client that allows larger messages carries more. A write's answer stays small whatever the description, so a
stored resource always returns its URI; read the description back from the listing or with
`ReadResource`.

**Scopes.** `scope` says what a resource is:

- **`session`** — every `transfer`, and a resource of any other kind when no `MCP_RESOURCE_DIR` is
  set. Kept in memory and belongs to the long session that wrote it (on stdio the process, over
  Streamable HTTP the session `SessionOpen` opened). Another
  session's URI reads exactly as an unknown one, whatever its SAP user. It ends when you discard
  it or when its long session ends.
- **`global`** — a `script`, `checkpoint`, `guide`, `profile` or `prompt` when the operator set `MCP_RESOURCE_DIR`. Kept on disk
  and global to the server instance: **every caller who can reach the server** reads, lists and
  discards it, from any long session. Who can reach the server is its configuration, not the
  server's decision: on stdio one user; a local HTTP server, the machine's users; a
  published one, whoever it admits. It ends when a caller discards it or the operator removes
  its file.
- **`operator`** — a file of `MCP_SCRIPT_DIR` (below): read by `ReadResource`, found by
  `FindScript` ([Finding a script](#finding-a-script)), never listed by `ListResources` and never discarded.
- **`provider`** (since 26.6.0) — a resource a resource provider serves (below): listed, read and
  run, never written or discarded.

**Provider resources** (since 26.6.0). A server can serve read-only resources beside its store,
each from a *resource provider* under a URI prefix of its own (`mcp-abap://guide/…`, say). They are
not stored anywhere you can change: `ListResources` lists them after the store's resources, with
`scope` `provider`; `ReadResource` reads them; `WriteResource` and `WriteScript` cannot make one
(`catalog`, below, is no kind of theirs), and `DiscardResource` of one answers
`resource_not_available`, from the model as from a script. Besides the six kinds above, a provider
resource may be of kind `catalog`: a read-only description of a group of resources, read like any
other. A provider resource of kind `script` runs by its `uri` as `script_uri`, as a saved script
does, under the same conditions (below). A provider shows each caller only what this server lets
it call; what it does not show, it does not serve: a URI it hides answers `resource_not_available`.
A server whose store is off but which has resource providers serves `ListResources` and
`ReadResource` for them alone, and no tool that writes or discards.

**Finding a resource** (since 26.6.0). `ListResources` takes an optional `query`: words separated
by white space, every one of which must occur — case does not matter — in a resource's URI or its
description. `{ query: "clas zcl_a" }` lists the resources described `CLAS ZCL_A / …`;
`{ query: "guide/debugger" }` matches a URI. An empty or blank `query`, or none, lists everything.
The words are matched as plain text, never as a pattern.

**Choosing the scope.** `WriteResource` takes an optional `scope`: `session`, and `global` where
the operator set `MCP_RESOURCE_DIR` (the tool's schema lists the ones this server offers), and `WriteScript` takes it too. Without
it a resource goes where its kind goes, as above. With it the resource goes there — a `script` can
be kept in the session even where a directory is set —, and a write the scope does not take (a
`transfer` into `global`) is refused `resource_scope_refused`, nothing stored. A server built from
the library with a store of its own lists that store's scopes instead, or none.

**Nothing expires** and the server keeps no count or total of resources: a resource ends only as
above, or with the process (memory). **One resource** holds at most 4 MiB by default: the UTF-8
bytes of its text and description together (since 26.6.0; the text alone before); the operator raises the bound with `--resource-max-mb=<n>` (`MCP_RESOURCE_MAX_MB`, YAML
`resources.max-mb`), a whole number of MiB of at least 4. A larger write is refused
`resource_too_large`, naming the bound and the setting.

**`MCP_RESOURCE_DIR`** (also `--resource-dir`, YAML `resources.dir`) is recommended for stdio or a single-user container only, and advised
against for an HTTP server reachable by several users: naming it shares the resources in
it, and the authority to discard them, with every caller who can reach the server. The server
accepts it on every transport. Point it at a private directory. At start the server creates the
directory when missing, and each subdirectory at its first write (mode `0700`), so an empty
read-only directory starts too; each
must be a directory reached without a link, or the server does not start. A record is written under
a temporary name (`<id>.tmp`) and renamed; one left behind by a crash is no record and may be deleted. Script source is saved
as `scripts/<id>.json`, a checkpoint as `checkpoints/<id>.json` (mode `0600`), the 26.5.0 layout:
26.5.0's records stay readable, and are global now. Guides, profiles and prompts are in `guides/`, `profiles/` and
`prompts/`. A record is read only as a regular file of
those subdirectories, not through a link, no larger than the largest record the store writes, and
of the store's shape; anything else is not available, and `ListResources` skips it. Under `profiles/` and `prompts/` a
record that cannot be read or is faulty
[stops the start](OWN_PROFILES_PROMPTS_GUIDES.md#what-is-checked-and-when). The
directory is fixed at start; files of a former directory are neither moved, deleted nor read.
One residual is accepted: a subdirectory swapped for a link and back between two path lookups
inside one operation is not seen. It needs write permission in the configured directory, as its
owner and mode allow — the operator sets them —, and the files reached are that user's own.

**What else a write or a discard is refused for** (since 26.6.0). A guide, a profile or a prompt with a fault is
refused `resource_content_invalid`, naming every fault and the format. A kind the server's store does not take is refused
`resource_kind_not_kept`. `DiscardResource` of a guide or a profile that a stored prompt you can see needs is refused
`resource_in_use`, naming the prompt ([the order of a change](OWN_PROFILES_PROMPTS_GUIDES.md#change-or-remove-one)). In each case nothing was stored or discarded.

**Without a long session** (Streamable HTTP without a `state_handle`): `ReadResource` reaches
global resources and operator scripts, `ListResources` and `DiscardResource` global resources
only, and `WriteResource` and `WriteScript` are refused `long_session_required` — open a long session first
(`SessionOpen`). On stdio every call is inside its long session.

Set `MCP_SCRIPT_DIR` (also `--script-dir`, YAML `resources.script-dir`) to a directory managed by the server operator and place a UTF-8
`.js` file such as `analyze.js` directly in it. Read or run it using
`mcp-abap://scripts/analyze.js`. Encode spaces as `%20` in the URI.
The server reads the file on each access. These files are shared with authenticated
callers allowed to use `ReadResource`; `FindScript` answers their names and headers.
Give each file a name of its own, one no shipped script has either: scripts that share a name are
[not run](#scripts-of-one-name).

When the user chooses to keep a working script, save it with `WriteScript({ script })` or
`WriteResource` with `kind: script`. Use its URI and new `args` for later runs. Build on that code
when the user asks for related work. If the user chooses to keep an improved copy of a script with a typed
header (`@script`), save it under another name, or discard the old one and then save: a script is not
saved under [a name another one has](#scripts-of-one-name). Every save gets a new URI.
To run saved source, pass either URI to `RunScript({ script_uri: uri })` or
`HandlerScript({ action: 'run', runs: [{ script_uri: uri }] })`. Use `{ script: "..." }` for inline source.
Both forms use the same runner and tool policy, and both take `args`
([The script](#the-script)). A saved run requires access to `ReadResource` on its channel.
The resource tools are read-only with respect to SAP and open no SAP connection. Resource
writes store content on the MCP host.

Tool calls return their regular answers. The value the script returns is the run's `result`: by
default the run call itself answers it once the run ended; the run store keeps it, and
`GetScriptRun` or `HandlerScript` `get` reads it again by the run's handle.
To retain a tool result separately, write it as a checkpoint and return its reference:

```javascript
const program = args.program; // the program to read, passed in `args`
const answer = await mcp.call('GetProgram', { program_name: program, start_line: 1, end_line: 50 });
if (answer.isError) throw new Error(answer.content[0].text);
const { source } = JSON.parse(answer.content[0].text);
const saved = await mcp.call('WriteResource', {
  kind: 'checkpoint',
  text: source,
  description: `PROG ${program} / lines 1 to 50: source`,
});
if (saved.isError) throw new Error(saved.content[0].text);
return JSON.parse(saved.content[0].text);
```

Pass the returned URI to the next script and read it there with `mcp.call('ReadResource', { uri })`.
The public store interface is available from `@mcp-abap-adt/lib/resources`.

### `RunScript`

Runs JavaScript in QuickJS (the quickjs-ng engine, as `quickjs-wasi` compiles it to WebAssembly).
The script calls the session's MCP tools, including available resource tools, through `mcp.call`.
By default the call answers the run as it ended (below); with `wait: false` it answers at once:

```json
{ "handle": "…", "state": "running", "system": "SID", "started_at": "2026-12-04T09:15:02.118Z" }
```

With `wait: false`, the call answers as soon as the run has its own SAP connection and its process
is ready; the session that started it is not blocked and goes on serving other calls. `state` is:

- `running` — the script was handed to its process;
- `stopped` — a stop came while the run was still starting; no script code ran;
- `failed` — the start failed after the run was reserved; `error.message` names the step:
  `fresh_connection_unavailable` (the run could not open a connection of its own),
  `script_runner_unavailable` (the script process did not start, or ended before it was ready),
  `script_owner_mismatch` (the run's own connection does not authenticate as the user who
  started it), `script_context_unavailable` (the run's context could not be built),
  or, on an exporter's own paths, `fresh_connection_unavailable` with its factory's connection not
  a new one. No script code ran. Such a run is kept and counted like any ended run; discard it
  with `StopScript`.

**By default** (`wait` absent or `true`; since 26.5.15 — before, a start always answered at once)
the call answers once the run ended, with the document
`GetScriptRun` answers for it then ([below](#getscriptrun)): `state` `finished`, `failed` or
`stopped`, the `result` or the `error`, `calls`, `log`. The run is the same as with `wait: false`: it
is kept, and `GetScriptRun` reads it again by its handle until it is discarded or its long session
ends; the answer of the waiting call does not depend on either. The wait ends only by the run's own
end — its script's, a `StopScript` from another call, its long session's end, the server's
shutdown — never by a timer of the server's. A client that stops waiting for its call first stops nothing
by that alone: the run goes on, and `GetScriptRun` reads it by the handle `GetScriptRun` without a
handle lists. What matters is whether the client sends a **cancellation** of the waiting call
(`notifications/cancelled`): then, on stdio, the run and its sub-runs stop; the protocol
sends no answer to a cancelled request. Some clients send it when their own request timeout
expires (the MCP SDK's does), others do not. On Streamable HTTP, inside the long session, the
close of the call's own request stops the run, and so does a cancellation that carries the session's
`x-mcp-state-handle`, as [for `RunScripts`](#cancelling). A start that fails or is stopped while starting
answers its ended document at once.

Refused, with nothing kept:

| Code | When |
|---|---|
| `script_owner_unknown` | SAP names no user for your connection (an HTTP `systeminformation` without one, an RFC logon without a password), so the run's own connection cannot be checked against it; a read that fails — the credential refusing — fails the start with that error instead, and the next start asks again |
| `script_runs_unavailable` | the server cannot name the system (an embedding application's connection with no URL and no stated system; on an exporter's own paths, no stated system is read at all), or it has no script runs at all |
| `fresh_connection_unavailable` | on an exporter's own paths: `the run cannot open a connection of its own: the connection is not one the library built and no freshConnection was given; nothing was started` |
| `script_tool_name_conflict` | an embedding application's own tools name a tool this channel serves: `the embedder's tools name a tool this channel serves; the run did not start` |
| `script_tools_unavailable` | an embedding application's own tools could not be listed, or a name is empty or repeated: `the embedder's tools could not be listed, or a name is empty or repeated; the run did not start` |
| `script_run_limit` | 16 runs of this long session are executing — from the start until the run ends; kept answers count nothing: `16 runs are executing in this session; wait for one to end or stop one` |
| `long_session_required` | over Streamable HTTP without a long session's `state_handle`: `open a long session first (SessionOpen, or HandlerSession with action open) and pass its state_handle` |
| `state_unavailable` | the long session ended while the run was starting |
| `script_name_conflict` | `script_uri` names a script whose name another script you reach has too ([scripts of one name](#scripts-of-one-name)); the words name every one of them |
| the shutdown refusal | the server's shutdown has begun |

### `RunScripts`

New in 26.6.0. One synchronous call that runs several scripts in parallel and answers once every one has
ended. It is for a model whose client does not run several `RunScript` calls at once
([by client](#parallel-calls-by-client)).

```json
{ "runs": [ { "script_uri": "…", "args": { } }, { "script": "…" } ] }
```

Each item takes the fields of `RunScript` (exactly one of `script` or `script_uri`; `args`), without `wait`.
`runs` has at least one item and no cap on how many; the transport's frame bounds the request.

The answer is `{ "runs": [ … ] }`: in input order, each the document `RunScript` answers with `wait`
(`state`, `result` or `error`, `calls`, `log`), without a handle. One script failing does not stop the
others. An item that fails before its script starts (its connection source refused) answers `failed` with
that refusal; the call still waits for every script that started.

**Two levels of parallel scripts**

| | Who runs the scripts in parallel | Its bound |
|---|---|---|
| Several `RunScript` calls | the client, call by call | the session's run limit (`script_run_limit`) |
| The scripts of one `RunScripts` call | the server, inside the call | the call's own bound ([below](#the-calls-bound)) |

The scripts of a `RunScripts` call are not part of the session's runs: they take no place of the session's
limit, are not recorded in the host's store, have no handle, and `GetScriptRun` / `StopScript` do not see
them. Each bound is also apart from `parallelCalls`, the tool calls in flight inside one script.

**What happens**

1. Every script is resolved first (`script_uri` read). If one cannot be read, or shares its name with another
   script (`script_name_conflict`), the call is refused whole and
   nothing starts: the refusal names the item's index, counted from 0 (`runs[0]` is the first item), and keeps `RunScript`'s reason for that URI.
2. The call runs up to its bound at once; the rest wait in the call's own queue and start, in input order, as
   the call's scripts end. The call waits only for its own scripts and has no time limit: a script that never
   ends holds its place until the call is cancelled, the session ends or the host shuts down.
3. Each script is a full run as `RunScript` runs one: its own pool of keyed connections
   (`mcp.call(…, { session: n })`), its own `parallelCalls` bound, its own cleanup and logoff.
4. The call answers once every script has ended.

#### The call's bound

How many scripts of one call run at once: a whole number of at least 1, default **16**. Set it with
`--script-runs-parallel`, `MCP_SCRIPT_RUNS_PARALLEL`, YAML `script-runs.parallel` (beside
`script-runs.parallel-calls`), or, for an embedder, `scriptRunsParallel` on the owner of script runs. The
description of `RunScripts` states the bound in effect.

```yaml
script-runs:
  parallel: 8          # scripts of one RunScripts call at once
  parallel-calls: 16   # SAP sessions of one script run
```

```bash
mcp-abap-adt --script-runs-parallel=8
MCP_SCRIPT_RUNS_PARALLEL=8 mcp-abap-adt
```

#### Cancelling

A client's cancellation of the request (`notifications/cancelled`) stops every script of the call, running
and queued, on stdio. The protocol sends no answer to a cancelled request, so nothing of the call is
readable afterwards. The session's end and the host's shutdown stop its scripts the same way.

- A cancellation prevents any program from being sent after the stop, but the call settles only once a
  pending startup step returns: a connection source that stalls keeps it waiting (the server sets no timer
  of its own).
- **On Streamable HTTP**, where a script runs only inside a long session, two events reach a waiting call
  (`RunScript` without `wait: false`, `RunScripts` and their compact forms), each that call alone: the close
  of the response of the POST that carries the call, while the call runs; and a `notifications/cancelled`
  POST carrying the session's `x-mcp-state-handle` header, which is handed to the session's instance at
  once — not queued behind the call — and stops the call of its `requestId`. Unlike stdio, where the protocol sends no answer to a cancelled
  request, the call then answers with its stopped runs on its own POST, where that is still open. A
  cancellation that comes while the call's POST still queues behind another call of the session is kept by
  the session until the call starts: the call then answers at once, as an error that it was cancelled before
  it started, and no script runs and nothing is sent to SAP. A kept cancellation is dropped when that POST
  ends, served or not, and when the session ends; there is no timer, and the session keeps at most one per
  call it has admitted. The `requestId` alone names the call: where several MCP connections reach one long
  session and number their requests alike, a cancellation of one may stop or pre-empt another's call with
  the same id — the server cannot tell them apart. A `requestId` no admitted call of the session carries,
  or another session's handle, stops nothing, with the same `202`; once the host's shutdown has begun the
  cancellation is answered `503`, as every POST then is. The long session goes on either way;
  every other request of it, `SessionClose` included, still queues behind the call, and the session's idle
  bound pauses during it.
- **On the exporter's path** (`registerOnServer`, an embedder's own transport) the SDK's signal of the
  request is joined, on any transport, for the tools that registration adds with `scriptRuns`: the four
  script-run tools (`RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`) and, with a resource store, the
  resource tools. A client's cancellation stops a `RunScripts` call and, over HTTP, so does a disconnect. The
  library tools it registers (`GetClass` and the rest) do not take the SDK's signal.
  `transportCloseEndsSession` belongs to the server classes, not to the exporter.
- SDK 1.32.1 does not abort a cancelled request with id `0`; a client's first request is `initialize`, so
  this rarely is a tool call.

**A long session is required** on Streamable HTTP (`SessionOpen`), as for `RunScript`: the resources its
scripts write live in the session.

**When to prefer it.** Use `RunScripts` when a client runs tool calls one by one and the work is several
independent scripts: one call replaces several `RunScript` calls and the model reads one answer. Prefer
`RunScript` for a single script, for `wait: false`, or when the model must read or stop a run by its handle
while it goes on; those runs count against the session's limit and live in the host's store. A script cannot
call `RunScripts`; it runs scripts side by side itself, with `RunScript` on several session keys
([A script runs scripts](#a-script-runs-scripts)). Who may use it: [Access restrictions](ACCESS_RESTRICTIONS.md#the-script-run-tools).

**Which scripts go together** (owner, 2026-12-21: scripts that can run in parallel run in parallel,
within the call's bound). The server's instructions say so in one line, for tool calls, scripts and
the reads inside a script ([Guides and the script library](GUIDES_AND_LIBRARY.md#how-the-model-finds-things)).
A script needs data of a kind, wherever it comes from: a run of this session, a resource of an
earlier run, a URI the user gives. The library declares the kind an arg takes (`"dataKind"` in
`@input`) and the kinds a script stores (`@stores <kind>`, shown in its catalog block as
`- Stores: <kind>`) ([the tags](../../script-library/README.md#the-header)). Scripts whose input data is
at hand — several library scripts, or one on several inputs — go in one `RunScripts` call; data of a
kind not yet at hand comes from a script that stores it, in an earlier call. No run checks a kind.

Data is the only dependency declared. Shared SAP resources were measured on premise (2026-12-21,
the installed packages, stdio) and called for no declaration: the workarounds that create a temporary class
(`--allow-workaround`) and those that read over RFC ran side by side in one call with the
same results, unit for unit, as each alone, every class created and deleted by its own run (each
name carries a random suffix), no lock or activation error, `$TMP` as before:

| One call, side by side | Over | The call | The scripts alone, one after another |
|---|---|---|---|
| `read-version-history` and `read-transport-keys`, each through its temporary class | HTTP, core | 9.2 s | 5.2 s + 5.8 s |
| the same | HTTP, compact | 8.4 s | 6.1 s + 5.7 s |
| two `read-transport-keys` and a `read-version-history`, three temporary classes | HTTP, core | 10.8 s | 5.8 s + 6.0 s + 5.2 s |
| `read-version-history` (an include's version, `SVRS_GET_VERSION_REPS_40`) and two `read-class-enhancement` (`RPY_PROGRAM_READ`) | RFC, core | 4.7 s | 3.4 s + 3.8 s + 4.0 s |
| `read-version-history` and `read-transport-keys`, each through its temporary class | RFC, core | 12.9 s | 7.9 s + 7.7 s |

#### Parallel calls by client

Whether several tool calls run at once is each client's choice:

| Client | Runs tool calls in parallel when | Notes on `readOnlyHint` |
|---|---|---|
| Codex | the tool has `readOnlyHint`, or `supports_parallel_tool_calls` is set in `config.toml` (for the write sets) | skips the approval prompt for a hinted tool |
| Claude Code | the tool has `readOnlyHint` (only) | retries a hinted call after a disconnect |
| Cline | `maxParallelToolCalls` allows it | |
| Gemini CLI | always | |

`readOnlyHint` is set by the server. By default it is on the tools that only read: those whose description
is tagged `[read-only]`. Without it stay the tagged tools whose calls stand in an order or that change what the
server keeps: the stored texts (`WriteResource`, `WriteScript`, `DiscardResource`), the discard of a background
run, the stop of a script, the read envelopes, the batches, the long session's tools and the debugger's wait. The script-run tools have
none either, since a script can run code under `--set ro` too. To mark other tools, name them as follows.

#### The `readOnlyHint` setting

A list of tool-name patterns (`Tool`, `Prefix*`, `*`; the deny-style syntax). A matched tool is registered
with `annotations: { readOnlyHint: true }`; nothing else in the annotations changes, and the `[read-only]`
tag in descriptions stays as the set decides it.

| Form | Setting |
|---|---|
| CLI | `--read-only-hint-actions=GetClass,GetProgram,Run*` |
| Environment | `MCP_READ_ONLY_HINT_ACTIONS=GetClass,GetProgram,Run*` |
| YAML | `annotations.read-only-hint: [GetClass, GetProgram, "Run*"]` |
| Embedder | `toolAnnotations: { readOnlyHint: ['GetClass', 'Run*'] }` on `HandlerExporter` |

- Not given: the default above. A given list replaces it.
- An empty list switches off every hint the server's configuration supplies: YAML `[]`, and `none` on the
  CLI and in the environment (a blank value counts as not given). A hint a registry of your own gives its
  tools itself stays (below).
- Patterns name tools only. A value pattern (`HandlerRead.CLASS`) is refused at startup.
- A server given a registry that registers its own tools (`handlersRegistry`, through the SDK's
  `registerTool` or `tool`) applies the list at that registration too: a tool the list names gets
  `readOnlyHint: true` beside the annotations its registry gave it. There the list only adds: a hint
  the registry gave a tool the list does not name stays, and with no list nothing is added.
- "Read-only" means the ABAP system only: a script under `--set ro` may still write and discard resources
  (`WriteResource`, `DiscardResource`), the model's working space.
- **Warning.** Adding a writing tool to the list drops the approval prompt in some clients and lets some clients
  retry the call after a disconnect ([by client](#parallel-calls-by-client)). Add only tools that really change nothing in SAP.

### `GetScriptRun`

With a handle, the run as it is now:

```json
{
  "handle": "…",
  "state": "finished",
  "system": "SID",
  "started_at": "2026-12-04T09:15:02.118Z",
  "ended_at": "2026-12-04T09:15:41.903Z",
  "result": { "nodes": ["…"], "edges": ["…"] },
  "calls": 37,
  "log": ["36 objects, 112 edges"]
}
```

| Member | Present |
|---|---|
| `state` | always: `starting`, `running`, `finished`, `failed` or `stopped` |
| `stopped_by` | only when `stopped`: `stop` (a `StopScript`, or a client's cancellation of the waiting `RunScript` on stdio), `session_closed`, `host_shutdown` |
| `system` | the id of the SAP system the run's starting call reached, as SAP's `systeminformation` names it (read once per connection for its system parameters, no request of its own); absent where it named none — a script's sub-run, a host's connection without that lookup. The server's instructions say so, so a model learns the system from its first run |
| `started_at`, `ended_at` | `ended_at` once the run ended |
| `result` | what the script returned, when it returned a value — kept also when a stop overtook a script that had already returned |
| `warning` | only when the answer was not placed cleanly ([a large answer](#a-large-answer)): the store refused to keep it (the answer is whole), the summary alone is above the threshold (the answer is the summary and `data_stored`), or the placement itself failed (the answer is whole: "the server could not place the script's answer by its size, so it is given whole"); fixed words with the sizes and the store's refusal |
| `error` | `{ message, stack }` when the script threw, its result could not be converted, its process ended without an answer (a crash, a kill from outside, memory exhausted: fixed words naming the exit code or signal), or a message between the server and the process was malformed |
| `calls` | the number of tool calls the script made |
| `log` | the script's `console.log` lines received so far |
| `cleanup_failures` | only when a step of the run's cleanup failed: fixed words per step (a lock the script left that could not be released — `a lock the script left held could not be released; its session's logoff follows` —; a process not confirmed ended — the server keeps it and kills it at its shutdown —; a connection not logged off completely — a logoff that failed is recorded here; the run's SAP session then ends by SAP's own timeout, and its locks with it; the server does not send it again) |
| `cleanup_notes` | only when the run's cleanup has something to tell that is no failure: what SAP answered to the end of the run's debugger and keeps on the system (a final refusal of the listener's stop, the breakpoints that stay) |
| `store_failure` | only when the store refused the run's final record: the server keeps the run until it is discarded |

When the script runner itself fails outside the script, `error.message` is one of these fixed
words, one per cause. Nothing else of the cause reaches the answer; the server logs the cause
(`warn`, through its logger: the cause, the worker's exit code, the class of what was thrown).
The same causes are logged when the runner fails before it is ready (the start then fails
`script_runner_unavailable`) and when it cannot send a message (`ipc`, the words "the script
runner could not send its message to the server").

| `error.message` | Cause |
|---|---|
| `the script runner failed outside the script` | an exception of the runner's host code around QuickJS |
| `the script runner failed outside the script: QuickJS aborted` | QuickJS aborted (a WebAssembly abort or trap) |
| `the script runner failed outside the script: its worker ran out of memory` | Node ended the runner's worker out of memory |
| `the script runner failed outside the script: its worker failed` | another uncaught error of the runner's worker |
| `the script runner failed outside the script: its worker exited` | the runner's worker exited before the run's end |
| `the script runner failed outside the script: a message between its threads could not be read` | a message between the runner's two threads could not be read |

Without a handle: `{ "runs": [{ "handle", "state", "started_at", "ended_at"? }] }` — this long
session's runs in every state, without their output.

An unknown handle and another session's handle get the same answer: `script_run_not_available`.

### A large answer

A script's answer is not always handed to the model whole. Once per run the model started — `RunScript`
(compact `HandlerScript` `run`), each item of `RunScripts` (compact `HandlerScript` `run` again) — the server measures the JSON text of the `result` against a threshold, `--script-answer-max-kb`
(default 32 KiB; [CLI options](CLI_OPTIONS.md),
[YAML](../configuration/YAML_CONFIG.md): `script-runs.answer-max-kb`). A script that a script runs
answers its caller whole; only the top run's answer is placed. At or below the threshold the answer is
as before. Above it:

- a result of exactly the keys `summary` and `data` (what a script should answer) keeps its `summary`
  and its `data` goes to session resources: `{ "summary": …, "data_stored": { "resources": [{ "uri",
  "holds" }], "bytes", "refused"? } }`;
- any other result is stored whole and the answer is `{ "data_stored": { "resources", "bytes",
  "shape" } }`, `shape` the result's structure with its values left out.

The model reads a resource with `ReadResource`. The store's bound per resource is
`--resource-max-mb`: data it refuses as too large is stored in consecutive groups of its top-level
items (array elements, object members), halved until each fits; an item it refuses alone is listed in
`refused` (its place or key, the store's code and words) and the rest is stored. If nothing can be
stored, the answer is given whole with a `warning` naming the sizes and the store's refusal; when the
store stops partway, the parts already written stay as resources and the `warning` names their URIs.
When the summary alone is above the threshold the answer is still the summary and `data_stored`, with
a `warning` of its own words; when the placement itself fails (a fault of the server's, not the
store's) the answer is whole with a `warning` saying so. The resources are of the session, kind `transfer`, and are discarded with it
(`DiscardResource` sooner). The run's record (`GetScriptRun`) holds the answer as placed. A script
stores a resource itself only for what another script reads next.

### `StopScript`

| The run | Answer |
|---|---|
| starting, running, or its script just returned while a call was still settling | stopped: its process killed at once, its sessions logged off; then `{ handle, state: "stopped" }` |
| already being stopped (a second stop, the session's close, the shutdown) | the call joins the first stop and answers the same |
| ending on its own (its cleanup under way) | waits for that end and answers `{ handle, state: "finished" \| "failed" }`; nothing is discarded |
| ended | its record is discarded and the handle forgotten: `{ handle, state: "discarded" }` |
| unknown, or another session's | `script_run_not_available` |

A discard the store refuses answers `script_run_discard_failed` and changes nothing: the run stays
readable and can be discarded again.

## The script

The `script` argument is the body of an async function. Three names reach outside it (`mcp` with two members):

- **`args`** is the call's `args` argument (since 26.5.4): a JSON object, given with either
  `script` or `script_uri` — `RunScript({ script_uri: uri, args: { object_name: 'ZCL_X' } })` —,
  and read by the program as a plain object; absent, `args` is `{}`. It is checked by the tool's
  schema (a non-object is refused, nothing started) and must be JSON as it is, at any depth (unlike
  a script's own values under the JSON rule below, a member holding `undefined` is refused, not left
  out), and is handed to the run's process with the script; like the script, it is not kept in the
  run's record.

- **`mcp.call(name, args, options?)`** calls a tool of this session and resolves to the tool's MCP
  result as it is: `{ content, structuredContent?, isError? }`, every content entry included. A
  tool's refusal or failure is a result with `isError: true`, so `mcp.call` resolves for it too — it
  never rejects for `isError`; read the result. `args` omitted sends `{}`. `options` is
  `{ session: n }`, `n` a whole number from 0 to the run's bound minus 1 (16 by default, so 0 to
  15; see below); omitted, a call runs on session 0. A malformed `options` (not an object, an
  unknown member, a `session` that is not a whole number of at least 0) rejects the call with a
  `TypeError` and sends nothing. Calls on one session run one at a time, in the order the script
  made them; calls on different sessions run in parallel, and their answers come back in any order,
  so the script orders what it needs with `await` (`Promise.all` for independent reads on
  different sessions, `await` between a call and the one that uses its answer). A run has at most
  the bound of calls in flight, and a call waiting for its session's turn counts among them: a
  burst of un-awaited calls on one session holds back the calls on the others behind it, so
  interleave sessions rather than queue one session's calls first. The `RunScript`
  description states the bound in effect; the static tool pages state none, because a page has no
  server.

  ```js
  const names = ['ZCL_A', 'ZCL_B', 'ZCL_C'];
  const answers = await Promise.all(
    names.map((name, key) =>
      mcp.call('GetClass', { class_name: name }, { session: key })),
  );
  ```

  For tools with structured answers, read `structuredContent.answer` instead of parsing
  the text: `kind: "answer"` carries typed `data`, `kind: "error"` carries `errors`,
  and raw-capable tools can return `kind: "raw"`. Tools without structured answers keep
  their existing content and optional error flag. The MCP switch (`--structured-content`,
  off by default) does not affect scripts or direct handler calls. See the
  [structured answer contracts](AVAILABLE_TOOLS.md#structured-answers).
- **`mcp.parallelCalls`** (since 26.6.0) is the run's bound of calls in flight, a read-only
  number: the setting `--script-parallel-calls` (`MCP_SCRIPT_PARALLEL_CALLS`, YAML
  `script-runs.parallel-calls`, an embedder's `ScriptRunOwner` `parallelCalls`), 16 by default. A
  script that spreads independent calls over session keys uses `0` to `mcp.parallelCalls - 1`,
  instead of guessing the bound or taking it as an argument.
- **`mcp.writes`** (since 26.6.0) tells whether the server's set writes, a read-only boolean:
  `true` on a server started with `--set rw`, `false` on one serving `ro` (and wherever an
  embedder states nothing: its `scriptWrites` option, absent `false`). It tells and bounds nothing
  — the set bounds the tools, the operator's allow list the RFC modules —: a script with writing
  actions reads it and refuses them where it is `false`, before any call, as the library's
  `workaround/background-jobs.js` does.
- **`mcp.capabilities()`** (since 26.6.0) answers what the system the run's calls reach serves, read
  from its discovery at logon (no request): an object with one key per capability — a collection
  under `/sap/bc/adt/`, such as `datapreview/freestyle`, `oo/classrun`, `deletion/delete` — and
  `{ state }`, `served` (with its `accepts` types and the `parameters` its templates declare),
  `not-served` or `unknown`; `docu/abap/langu` (the keyword documentation) among them. A fresh object at each
  call. A script chooses its route by it: a tool whose need is `not-served` is refused anyway
  (`capability_not_served`), nothing sent; `unknown` means the discovery says nothing, and the call's
  own answer decides. A library script names what it cannot do without in its header (`@needs`).
  A run started through `HandlerExporter` reads the map of the exporter's `adtHeaderPairs` (the
  host's owner); without one, every capability is `unknown`.
- **`console.log(...values)`** writes one line to the run's `log`: strings as they are, any other
  value as JSON (one JSON refuses, as `String(value)`), joined by spaces.

**`return`** gives the run's `result`. Returning nothing (`undefined`) finishes the run without
one. A throw ends the run `failed`, with the error's message and the script's stack.

There is nothing else: no `require` or `import`, no timers, no files, no network, no processes, no
environment — only the language, the three names above, and the few globals the engine adds beyond
the language, none of them a way out: `performance` (a millisecond clock, as `Date`),
`queueMicrotask`, `atob` / `btoa` and `DOMException`.

**The result is the value the script returns once all of its work is done. The runner never
interrupts a script; only closing or stopping the run does, and a stopped script has no result.**
The script's work is done when its top-level promise has settled (the body returned or threw, or
the promise it returned settled), no job it queued is pending and no call it made waits for an
answer: a job queued before or after its return runs, and a call it did not await is sent and
answered. The run then ends `done` with the returned value (`failed` with what was thrown). Work
that never completes — a top-level promise that never settles, a loop of jobs — runs until the run
is stopped (`StopScript`, the session's end, the server's shutdown). The returned value is
converted by the JSON rule below, which runs its own `toJSON` methods and getters: a line they log
is part of the run's `log`; a call they make is never sent, and a job they queue is discarded.

Precisely:

- An uncaught exception in a job (one thrown in a `queueMicrotask` callback, say) fails the run at
  once with that error; the jobs and calls still queued are abandoned, and a failed script has no
  result either.
- A rejected promise the script does not await (a detached reaction that rejects) does not fail the
  run; only an uncaught exception in a job does.
- A detached promise that never settles does not hold the run: once the top-level promise has
  settled and nothing is left to run or to answer, the run ends.
- Jobs and calls the value's conversion schedules (its getters, `toJSON`) are discarded.

### Writing your own

Write a script for the work your team repeats: your own scripts come first, and the library's scripts are
ready to run and serve as examples to start from (`ReadResource` with a script's URI answers its code).

- **Give it a typed header** ([below](#a-scripts-typed-header)). The header is what the script is found by and
  described from: its name, what it does, its arguments and what it returns. Without one a model sees only the
  description it was saved with, and has to read the code to learn how to call it.
- **Take the objects as arguments.** A script names no object of one task in its code, and its description says
  what it does in general, not one use of it or a list of cases.
- **Log the progress of a long script** with `console.log`. When you ask about a run started in the background
  (`wait: false`), its `log` holds the lines so far: that is how you learn how far it is.

  ```js
  for (const [index, name] of args.programs.entries()) {
    console.log(`${index + 1} of ${args.programs.length}: ${name}`);
    // … the reads of one program
  }
  ```

- **Name it by what it does and gives.** A script that collects facts answers them as data, and its description
  says which facts and how it gets them. A script that prepares a document writes the document into a session
  resource (`WriteResource`) and answers its URI.
- **Return `{ summary, data }`** when the answer can be large: the server then gives the summary and places the
  data in session resources ([a large answer](#a-large-answer)). Say in the summary first what was not read.

### A script's typed header

A script may declare its interface in a typed header: a `/** … */` block at the very top of the
script whose tags the server reads by plain code. One header is the one source of what the script
takes and returns; the server surfaces it, so a model calling the script never needs its code.

```js
/**
 * @script word-stats
 * @description Counts the words of a text. Returns the count and the most frequent
 * words; stores nothing.
 * @input {
 *   "type": "object",
 *   "properties": {
 *     "text": {"type": "string", "description": "The text whose words are counted."},
 *     "letter_case": {"enum": ["fold", "keep"], "description": "Whether case is folded."}
 *   },
 *   "required": ["text", "letter_case"]
 * }
 * @output {
 *   "type": "object",
 *   "properties": {"words": {"type": "integer"}, "top": {"type": "array"}},
 *   "required": ["words"]
 * }
 */
const words = args.text.split(' ');
return { words: words.length, top: [] };
```

| Tag | |
|---|---|
| `@script <name>` | The script's name: letters, digits, `-` and `_`. It marks the block as a typed header. |
| `@description` | In words: what the script returns and whether it stores resources — or that it returns nothing. Lines that are not a tag continue it; it is read as one line. Required. |
| `@input <JSON Schema>` | What `args` must be, an object schema (`"type": "object"`). Its JSON may run over several lines, up to the next tag, an empty line or the end of the block. Required. |
| `@output <JSON Schema>` | What the script returns. Absent: it returns nothing. |

The schemas take `type` (`string`, `number`, `integer`, `boolean`, `object`, `array`, `null`, or a
list of them), `enum`, `properties`, `required`, `additionalProperties` (`true` or `false`), `items`
and `anyOf`, with the annotations `description`, `title`, `default`, `examples` and `dataKind` (the
kind of data an arg takes, a kebab-case name with a `.part` where it takes a part of that data —
words for the model, which no run checks; see [Which scripts go together](#runscripts)); any other
keyword makes the header unreadable, so no constraint is declared that the server would not check.
`anyOf` of `{"required": [...]}` alternatives says which args must be given instead of one another.
Each line's leading `*` and white space are dropped, and the block ends at the first `*/`, so its
text never holds one. Other tags (`@calls`, …) are kept for whoever reads them, and `@rfc`
is read at the start ([RFC calls from a script](#rfc-calls-from-a-script)).

What the server does with it:

- **`WriteScript`** (and `WriteResource` with `kind: script`) keeps the script with its interface on
  one line as its description, `name(args: types) → { fields } — description` — each arg with its
  type, an enum's values, `?` after an optional one, `give a, or b` for alternatives; a long
  argument list (above 120 characters) is written short: `{…}` for an object's members, a `string`
  argument by its name alone; the answer's top-level fields from `@output`, a scalar one with its
  type, an object or array one by its name (no `{ … } —` without `@output`) —, and nothing else: the header is the one source of the interface, so a
  `description` argument given with a typed script is ignored. A script without a typed header
  keeps the `description` it was given. `ListResources` shows that line. A typed header that cannot be read
  refuses the write, `script_header_invalid`, naming each problem. A name another script has refuses it too,
  `script_name_conflict` ([scripts of one name](#scripts-of-one-name)).
- **`RunScript` and `RunScripts`** (compact `HandlerScript` `run`), a script's own
  `RunScript` included, check the run's `args` against `@input` before anything starts, the
  script given inline or by `script_uri`. Args that break it are refused `script_args_invalid`,
  the words naming each missing or invalid field (`args.text: required`,
  `args.letter_case: must be one of "fold", "keep"`; `runs[1].args…` for an item, which refuses the
  whole call) and quoting the input the script takes. A typed header that cannot be read is
  `script_header_invalid`. `@output` is not checked at run time: it is the script's declaration.
- A script without a typed header — no leading block, or a block without `@script` — runs
  unchecked, as before.

The script library's scripts all carry one
([the library README](../../script-library/README.md#the-header)).

### Finding a script

`FindScript` (compact: `HandlerScript` `find`) looks through three sources, each read at the call: the
shipped script library, the scripts you saved, and the `.js` files of `MCP_SCRIPT_DIR`. Your own are
answered in the group `own`, after the shipped ones where they match equally well.

- **By name.** The name alone answers the script whole: what it does and returns, how it works and each
  arg in words. The name is the header's `@script`, so a saved script needs no URI to be found; for a
  file its file name does too, with or without `.js`. Scripts of one name are all answered, a shipped one
  with yours, each marked with `shared_name`, and `note` says what to do: none of them runs until the
  user decides ([scripts of one name](#scripts-of-one-name)).
- **By words.** The words of a task are looked for in your script's name, its URI and its whole header:
  `@description`, `@purpose` (one sentence on what it does, answered as `does` in a list; optional), the
  names and descriptions in `@input` and `@output`, and every other tag.
- **Without a header** a script is found by its file name, its URI or the description it was saved with.
  One whose typed header cannot be read is found the same way, and its entry says so; a run of it is refused.
- A link, a file larger than `--resource-max-mb` and one that is not UTF-8 are not found, as they are not
  read. Where a folder or a script cannot be read, the others are answered and `note` says so.

So a prompt can name your script and nothing else. With `collect-info.js` in `MCP_SCRIPT_DIR`:

```js
/**
 * @script collect-info
 * @purpose Collects what a review of a package needs.
 * @description Reads the package's objects and stores their sources; returns the count and the URI.
 * @input {
 *   "type": "object",
 *   "properties": {"package": {"type": "string", "description": "The package to review."}},
 *   "required": ["package"]
 * }
 */
```

> The task is a review of this package. First collect the information: for this there is the script collect-info.

The model calls `FindScript({ query: 'collect-info' })`, reads the arg `package` in the answer, and runs
`RunScript({ script_uri: 'mcp-abap://scripts/collect-info.js', args: { package: … } })`.

### Scripts of one name

New in 26.6.0. Two scripts of one name are a mistake that only the user can put right, so the server does
not choose between them. A script's names are its header's `@script` and, for a file of `MCP_SCRIPT_DIR` or a
shipped script, its file name without `.js`; case does not matter. A saved script without a typed header
has no name. What counts is what you reach: the shipped scripts this server serves, your session's scripts,
the global ones and the files of `MCP_SCRIPT_DIR`, never another session's.

- **A save is refused** (`WriteScript`, `WriteResource` with `kind: script`; compact `HandlerResource`
  `write`) when another script has its `@script` name: `script_name_conflict`, nothing stored. Discard the
  old one and save again, or save under another `@script` name.
- **A run by `script_uri` is refused**, `script_name_conflict`, before anything starts and before a SAP
  session is opened, for each script that shares a name: by `RunScript`, `RunScripts` (the whole call, naming
  the item), compact `run`, with `wait: false`, and by a script's own start. This happens with two files of
  `MCP_SCRIPT_DIR`, a file added while the server runs, and copies an earlier version saved under one name.
  Every other script runs, and so does a script given inline.
- **Both refusals say** the name, every script that has it with where it lives, and how each can be deleted
  or renamed; the model asks the user which. A saved script is deleted by `DiscardResource` (`HandlerResource`
  `discard`). A file of `MCP_SCRIPT_DIR` is deleted or renamed on the server's machine: no tool writes
  there. A shipped script cannot be changed, so the other one is.
- The names are read at each save and each run, from every script you reach. A place that cannot be read
  refuses neither: a save's `note` then says that the name was not checked against the scripts there.

An inline script renames a saved one without its text passing through the model
(`RunScript({ script, args: { uri, from: 'collect', to: 'collect-more' } })`):

```js
const data = (answer) => JSON.parse(answer.content[0].text);
const { text } = data(await mcp.call('ReadResource', { uri: args.uri }));
const script = text.replace('@script ' + args.from, '@script ' + args.to);
const { uri } = data(await mcp.call('WriteScript', { script }));
await mcp.call('DiscardResource', { uri: args.uri });
return uri;
```

### Which tools a script may call

Every tool this session offers, by the names and arguments its schema states, **except**:

- the tools bound to a session of their own: the long session (`SessionOpen`, `SessionClose`,
  `HandlerSession`) and the leftover-session tools;
- the debugger batch (`DebugBatchBegin`, `DebugBatchEnd`, `DebugBatchAnswers`, compact
  `HandlerDebug` `batch_begin`, `batch_end`, `batch_answers`): a script calls the steps directly;
- the background-run tools;
- the script tools, but for `RunScript` (compact `HandlerScript` `run`) in wait mode: `RunScripts`, `GetScriptRun` and `StopScript`
  (compact `HandlerScript` `get`, `list`, `stop` and the background-run actions)
  stay the model's ([A script runs scripts](#a-script-runs-scripts)).

The **debugger** is callable: every debugger tool, with every parameter, as the model has it
([Debugging from a script](#debugging-from-a-script)). On `HandlerExporter`'s own paths a script
reaches no debugger, as the exporter serves none to the model.

The **read envelopes** (core `CreateReadEnvelope`, `ExecuteReadEnvelope`, `DiscardReadEnvelope`,
`ListReadEnvelopes`, and `envelope_handle` on the reads that take it) and **batch mode** (compact
`HandlerBatch`) are callable, with the rules and refusals they have for the model
([Batch mode](BATCH_MODE.md#in-a-script)): many reads go to SAP in one request
([an example](#many-reads-in-one-request)).

**The script's view of the tool policy.** A script reaches what the tool policy leaves the
script, which differs from the model's view by the [script-only
actions](ACCESS_RESTRICTIONS.md#script-only-actions): a tool in that list is hidden from the
model and callable by a script, even under a deny. Under the profile `tiny` the model's
list is fixed whatever the lists say, and a script reaches the set's script-eligible tools under them. A script never calls the script tools that stay the model's, whatever the lists say.

Such a call is refused to the script, nothing sent. On a callable tool the argument
**`background`** is refused too, and so is **`state_handle`**, except on a debugger tool, where it
must be the run's own ([Debugging from a script](#debugging-from-a-script)): a script's call runs
in the script's own run, in the call. The long reads (`GetWhereUsed`, `SearchSource`, package walks, …), which answer
a `run_handle` to a model only with `background: true`, always run in the call for a script and
answer their result directly.

**A strategy can refuse more, never less.** An application embedding the library may give a
strategy ([Channels](#channels-an-embedder-serves)) that decides, call by call, whether a script may
call a tool the library lets through. A refused call is a result with `isError: true`, nothing
sent, and the script goes on:

- `<tool> cannot be called from this script: <the embedder's words>; nothing was sent`
- `the admission of <tool> could not decide; nothing was sent` — the strategy threw.
- `<tool> is not a tool of this channel; nothing was sent` — on an exporter's channels, a name the
  channel does not serve. On a server, an unknown name is answered as it is today, except on a strategy-backed server, which answers it in the same words.

A tool must be available under the session's tool policy for a script to call it; a call
is checked by the same admission as a model's call — the schema, the allowed packages, requests
and tables, the abapGit restrictions — and is refused exactly as it would be to the model
([Access restrictions](ACCESS_RESTRICTIONS.md#script-runs)). A write the script makes is the same
write, with the same lock, transport request and refusals; SAP's answer reaches the script as it
is.

### The embedder's own tools

An application embedding the library may also let a script call **its own tools** — ones the
library does not serve — by name, with `mcp.call` like any other. The application decides them for
each run at its start, from the call that started it — so two scripts started by different callers
may reach different tools —, runs them and checks their arguments; the library does not. Its refusal or failure
is a result with `isError: true` in its own words, and reaches the script as it is, the run going on:

```js
const ticket = await mcp.call('MyTicketLookup', { id: 'T-1' });
if (ticket.isError) return { problem: ticket.content[0].text };
```

An application tool that throws instead of answering is answered `the embedder's tool <tool> failed
without an answer`, and one whose answer is not a tool answer `the embedder's tool <tool> answered
something that is not a tool answer`; the run goes on in both. Only text content entries reach a script
from an application's tool; an optional JSON-object `structuredContent` is retained alongside
them. The strategy is not asked about these calls.

### Values that cross: the JSON rule

The arguments of every call and the script's result cross as JSON, by one rule: what
`JSON.stringify` and then `JSON.parse` give (a `toJSON` is honoured, so a `Date` becomes its ISO
string). **An object member holding `undefined` is left out**, as `JSON.stringify` leaves it out
(since 26.5.10): `{ total: answer.totals?.sap }` with no totals gives `{}`, and an argument left out
of a call is simply not passed. **Every other value JSON cannot represent as it is is an error
naming its path** (`$.items[3].size`), never dropped or changed silently: `undefined` as an array
element, a function, a symbol, a `bigint`, `NaN`, `±Infinity`, a cycle.

- In a call's arguments: `mcp.call` rejects with a `TypeError` naming the path; nothing is sent.
- In the result: the run ends `failed`, the error naming the path.
- A value nested deeper than the running Node can carry between processes (on Node 22 and 24,
  about 4,000 levels) ends the run `failed` in fixed words ("the script runner could not send its
  message to the server"); such a value could not reach the model through MCP either.

### The stack

A recursion too deep throws the script's own `RangeError: Maximum call stack size exceeded`, which
the script can catch; uncaught, it ends the run `failed` like any throw. A plain recursive function
reaches about 2,180 calls; `JSON.stringify` and `JSON.parse` reach far deeper (200,000 levels throw
the same `RangeError`). The server sets no stack limit of its own: the two settings behind this are
what the engine requires of its host (see [Requirements and limits](#requirements-and-limits)).

## Scripts under the profile `tiny`

`--profile tiny`, the default, is made for working **through scripts**. The model is listed the script tools, the
resources, the guides and `UseProfile`, and no ADT tool, so it calls those from a script. The list and what allow, deny
and script-only entries do to it: [The profile `tiny`](ACCESS_RESTRICTIONS.md#the-profile-tiny).

- **Scripts reach the set.** A script calls, with `mcp.call`, the script-eligible tools of the set (`--set ro` or `rw`),
  as under every other profile. The exclusions of [Which tools a script may call](#which-tools-a-script-may-call)
  hold, and the data tools stay off unless `--enable-data-tools` is given.
- **Under `--set ro` no script changes a development object.** A script may run and debug code, as the model may; a call
  of a tool only `rw` has is refused to the script, nothing sent.
- **Finding a tool.** `FindTool` answers a tool with its call from a script, and the guides serve its arguments
  ([Tool schema pages](GUIDES_AND_LIBRARY.md#tool-schema-pages)).
- **Over Streamable HTTP**, open a long session first (`SessionOpen`; compact `HandlerSession`), give its `state_handle`
  to every run tool call, and close it at the end; a script's calls then run under that session's credentials.
- **Prompts.** Those that ask the model to call ADT tools directly are not listed. The prompt catalog lists those that
  run a script ([Guides and the script library](GUIDES_AND_LIBRARY.md#the-prompt-catalog)).

## Channels an embedder serves

The tools above are what a model sees on every binary. An application embedding the library
(`@mcp-abap-adt/lib`) gets script runs on every channel it exposes by one option, the exporter's
`scriptRuns` (an owner, a strategy, optionally a connection factory): `getHandlerEntries()` hands
out the three tools, `registerOnServer()` registers them on its own `McpServer`, and a server
instance given the exporter's registry serves them. A script's calls meet what a model's calls meet
on that channel — the same wrapping, access checks and denied actions — behind the library's
exclusions and the application's strategy; an abapGit tool the exporter hands out
(`includeAbapGit`, since 26.5.4) is admitted as the server admits it, with the exporter's
`abapGitEndpoints` and `abapGitRestrictions`. How to configure them, the strategy's contract, the
application's tools, whose run it is on each channel and what the application must provide is in
[the embedder's architecture guide](../../src/embeddable/docs/ARCHITECTURE.md#script-runs-the-exporters-channels-and-the-strategy-2630).
The 26.2.0 server option it replaced is gone.

On an application's exporter channels each `registerOnServer(server)` and each
`getHandlerEntries()` call is one long session: its runs are seen by that server or that entry
list alone, and end when the server closes or the application calls `endSession` (since 26.5.1;
before, any channel of the same owner read them). **A SAP session ending does not end a run**: its
connection is replaced on the next call, locks held in the ended session are gone, and SAP's
answer reaches the script as it reaches a model.

## A script runs scripts

A script may start another script with `mcp.call('RunScript', …)` (compact `HandlerScript` `run`, answering a list), in
wait mode: the call answers the sub-run's ended document, as the model's does. Nothing else of the
script tools is callable from a script.

- **`wait: false` is refused** in a script: a sub-run never outlives its parent
  (`wait: false cannot be given in a script's call: …; nothing was started`).
- **`RunScripts`, `GetScriptRun` and `StopScript` stay out** (compact: every action of `HandlerScript` but `run`). To run several
  sub-scripts at once, call `RunScript` on several session keys and await them together
  (`Promise.all`): one session key runs its calls one at a time, so each sub-run takes a key of its
  own (`{ session: n }`, [Sessions by key](#whose-run-and-how-long-it-lives)). A nested `RunScript`
  holds its session key's turn while it runs.
- **A sub-run is a full run**: its own SAP connections, its own bound of parallel calls, its own
  cleanup and logoff. It sees what its parent sees: the same script view of the tool policy, the
  same long session and resources. It is outside the session's runs: no handle, no place of the
  session's limit of 16, no record in the host's store; the parent's answer carries what it
  returned.
- **The nesting depth** says how many levels of scripts a script may start below the run the model
  started: `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth`
  / an embedder's `ScriptRunOwner` option `scriptNestingDepth` ([CLI options](CLI_OPTIONS.md)). A
  whole number of at least 0, **default 3**: three levels of scripts below the run the model started, so a library script that runs a composing one runs whole; `1`: a script may run scripts, those may not. `0` lets no
  script start one. A call beyond the depth is refused `script_nesting_depth`, naming the depth in
  effect, nothing started.
- **Stopping reaches the whole tree.** A run stopped — `StopScript`, the client's cancel of its
  waiting `RunScript` (stdio), its long session's end, the server's shutdown — stops its
  sub-runs, deepest first, and its cleanup waits for theirs.

## RFC calls from a script

New in 26.6.0. Where the destination states an RFC address — an RFC destination, or an HTTP one that
states it beside its URL, its ADT requests staying on HTTP — a script calls a remote-enabled function module itself:
`await mcp.rfcCall(module, parameters)`, beside `mcp.call`. It is no MCP tool and is in no tool
list; every script has it, the model's own included. The bound is the operator's: a module is
called only when its exact name is on the allow list the server was started with
([RFC Setup](../installation/RFC_SETUP.md#calling-function-modules-from-a-script)). No list, or a
module not on it: nothing is called. The server cannot tell what a module does, so there is one
list, no read and write sets: a module that changes data is simply not put on it.

`mcp.rfc` tells a script beforehand whether a call can work: `{ connected, modules }`, frozen —
whether the run's destination states an RFC address, and the modules the operator allows.

```js
if (!mcp.rfc.connected || !mcp.rfc.modules.includes('RFC_READ_TEXT')) {
  return { skipped: 'RFC_READ_TEXT cannot be called here' };
}
const { TEXT_LINES } = await mcp.rfcCall('RFC_READ_TEXT', {
  TEXT_LINES: [{ TDOBJECT: 'TEXT', TDID: 'ST', TDNAME: args.text, TDSPRAS: args.language }],
});
return TEXT_LINES.map((line) => line.TDLINE);
```

- **The answer** resolves to the module's outputs — its exporting, changing and table parameters
  — as JSON. A binary field (`RAW`, `XSTRING`) is `{ "$base64": "<text>" }` both ways: the
  outputs carry one, and a script sends one as an input value, an object with exactly that member
  holding standard padded base64. Anything else in such an object is refused
  `rfc_parameters_invalid`, nothing sent.
- **A failure rejects** with an `Error` whose `message` names why, starting with its `reason`,
  and whose members carry it: `reason` always; for an ABAP exception or an RFC error also `key`
  (the exception's name, or the RFC library's key), `group`, `code`, `codeString`,
  `messageClass`, `messageType`, `messageNumber` and `messageVariables` (the four variables),
  where SAP sent them. The reasons: `rfc_not_connected` (the run's destination states no RFC address),
  `rfc_allow_list_empty` (no list configured), `rfc_module_not_allowed`, `rfc_parameters_invalid`,
  `rfc_logon_failed`, `rfc_call_failed`, `rfc_reply_unreadable`, `rfc_cancelled` (the run ended
  before the call was sent) and `rfc_conversation_closed`. A failed logon answers its key and
  code alone: nothing of the logon reaches an answer or a log line. A module that reports its
  outcome in a return table (`RETURN`, `MESSAGES`) answers it as outputs: reading it is the
  script's.
- **One conversation per run.** The first call logs on with the destination's credential and opens
  the run's RFC conversation, apart from its ADT sessions and their locks; every later call of the
  run goes on it, one at a time in the order made, so a BAPI and its commit work go into one ABAP
  session. Calls are numbered and bound with the tool calls (`mcp.parallelCalls`) and counted in
  the run's `calls`. The conversation is closed when the run ends — finished, failed or stopped;
  a close that fails is a cleanup failure. A sub-run has a conversation of its own.
- **Cancelling.** A stop ends the run: a call not yet sent is not sent; one running finishes on
  SAP, its answer is dropped, and the conversation is closed after it. No timer, no retry.
- **A script that needs RFC says so.** `@rfc <MODULE>` in its typed header, one per module it
  cannot do without: a run where one cannot be called — no RFC connection, or a module not on the
  list — fails before any script code runs, `rfc_not_connected` or `rfc_module_not_allowed`,
  naming the modules. `@rfc [<MODULE>]` marks a module the script calls only where allowed, with
  another path elsewhere; it refuses nothing. The script library lists a script with `@rfc` only
  where it can run ([the library README](../../script-library/README.md#the-header)). A script
  without `@rfc` simply calls, and gets the error where RFC is absent.
- **Where RFC is there.** One test decides both the run and the listing: the instance's starting
  connection was built by the server for an RFC destination (`--connection-type=rfc`). The run opens
  its conversation on that connection's destination and credential, whatever connection a host's
  fresh-connection factory makes for its ADT calls. An injected connection the server did not build
  is no RFC one, whatever its `getConfig()` says: its runs answer `rfc_not_connected` and its
  instance lists no `@rfc` script. Before any connection exists, an instance lists by what will be
  built: the stdio destination's settings, the request headers on the HTTP servers (always HTTP, so
  hidden there), a `ConnectionSource`'s `connectionType`, else the host's `connectionType` option
  (on its server, on `HandlerExporter`). The list is `rfcModules` on `ScriptRunOwner`
  (`readRfcAllow(yaml)` reads the config file's `rfc.allow`).

## Temporary objects

New in 26.6.0. A script that needs code no tool runs — a function module with no RFC path, a
`READ REPORT`, a `SELECT` the SQL read cannot express — writes it into a temporary class
implementing `if_oo_adt_classrun`, runs it, and deletes it. The server allows that only when it was
started with `--allow-workaround` (`MCP_ALLOW_WORKAROUND`, YAML
`script-runs.allow-workaround`; [CLI options](CLI_OPTIONS.md)); it is off by default, and the
start log names it when it is on. The same parameter serves the library's workaround scripts at all
(without it none is listed, found, run or offered as a prompt), whatever each does. The server enforces the rule, not the script:

- **A create goes only to the local package**, `$TMP`, under a class name with the server's prefix
  `ZCL_TMP_` (at most 30 characters, letters, digits and `_`), and without a transport request.
  Anything else is refused before anything is sent.
- **A change, an activation, a run or a delete** reaches only a class the same run created; any
  other class is refused, nothing sent.
- **Only script runs.** The model's own calls never get the class tools through it.
- **Under `--set ro`** the class tools (core `CreateClass`, `UpdateClass`, `ActivateClass`,
  `DeleteClass`; compact `HandlerWrite` `create`, `HandlerWrite` `lock`, `HandlerWrite` `update`, `HandlerWrite` `activate`,
  `HandlerWrite` `delete`) are added to the scripts' tools alone, bound to that rule; the run tools are
  already there. Under `--set rw` the set decides, as before: nothing is added and nothing refused.
- **Nothing is left behind.** A class the run created under the rule and did not delete — the run
  failed, or was stopped — is deleted by the run's cleanup, after its locks are released; each
  deletion is a `cleanup_notes` entry, and a class that could not be deleted is named in
  `cleanup_failures`, so it can be removed by hand.
- **ABAP Cloud has no `$TMP`**: there no temporary class is created, and the start log says so.

**Temporary links, on ABAP Cloud.** SAP answers a remote abapGit branch's settings for a package
only for a linked repository, so there the same parameter lets a script run make temporary links
instead, under a rule of the same kind:

- **A link goes on; an unlink only for a link the run made**: its repository key read from the run's
  own repository list (`ListAbapGitRepos`, compact `HandlerAbapGit` `repos`) of a package the run
  linked. Any other unlink — and, on a tool added for the rule, a pull, a push or a branch switch —
  is refused, nothing sent.
- **Under `--set ro`** the link tools (core `LinkAbapGitRepo`, `UnlinkAbapGitRepo`; compact
  `HandlerAbapGit` `link`, `unlink`) are added to the scripts' tools alone, bound to that rule.
  Under `--set rw` the set decides.
- **Nothing is left behind.** A link the run made and did not remove is unlinked by the run's
  cleanup, a `cleanup_notes` entry; one that could not be removed, or whose key the run never read,
  is named in `cleanup_failures`.

The library's `abapgit-branch-info` works this way.

`mcp.temporaryObjects` tells a script beforehand: `{ allowed, package, prefix }`, frozen —
`{ allowed: false, package: '', prefix: '', refused }` where none is allowed, `refused` saying why:
`abap-cloud` on ABAP Cloud, which has no local package whatever the permission, and
`no-permission` elsewhere, where the server was started without `--allow-workaround`.

```js
if (!mcp.temporaryObjects.allowed) {
  throw new Error(mcp.temporaryObjects.refused === 'abap-cloud'
    ? 'this read needs a temporary class, which ABAP Cloud has no local package for'
    : 'this read needs a temporary class: start the server with --allow-workaround');
}
const name = `${mcp.temporaryObjects.prefix}MY_${suffix}`;
await mcp.call('CreateClass', { class_name: name, package_name: mcp.temporaryObjects.package, description: 'Temporary' });
```

The library's workaround scripts work this way: the SQL read or an RFC module first, a temporary
class only where neither reaches and the server allows it
([the workaround scripts](GUIDES_AND_LIBRARY.md#workaround)).

## Many reads in one request

A script that reads many objects records the reads and sends them together. What it opens is the
run's own: the model and another run, a sub-run included, do not reach it, and what is open when
the run ends is let go with nothing sent. Where an envelope goes out in several requests
(`--batch-parts-per-envelope`), a stop lets the one under way end and sends no further one.

Core: an envelope belongs to the run. A read recorded into it sends nothing and opens no session,
whatever session key it is made on; only an [access check](ACCESS_RESTRICTIONS.md) that reads a
package opens the key's session. The envelope goes out on the key
of its `ExecuteReadEnvelope`, so several go out side by side on different keys:

```js
const read = async (names, session) => {
  const textOf = (answer) => answer.content[0].text;
  const open = await mcp.call('CreateReadEnvelope', {}, { session });
  const { envelope_handle } = JSON.parse(textOf(open));
  for (const class_name of names) {
    await mcp.call('GetClass', { class_name, envelope_handle }, { session });
  }
  const sent = await mcp.call('ExecuteReadEnvelope', { envelope_handle }, { session });
  // One entry per read, { number, content }, in the order recorded.
  return JSON.parse(textOf(sent));
};
return Promise.all([read(args.first, 0), read(args.second, 1)]);
```

Compact: batch mode is the state of one session key. `HandlerBatch` `begin` on a key records the
calls made on that key — writes too, as for the model —, the calls on other keys go on as they
were; `end` sends them on that key's session, and `answers` on the same key reads them by number.

## Debugging from a script

A script has the powers of the model's debugger: every debugger tool of the set — the core
`Debug*`, `AmdpDebug*` and `MemorySnapshot*` tools, the compact `HandlerDebug` but its
batch actions — with every parameter
(another request user, take-over, terminal mode, AMDP), under the same allow and deny lists; SAP's
answers reach the script as they are. The debugger batch tools are not callable
([above](#which-tools-a-script-may-call)). What the debugger is and does:
[Debugger](DEBUGGER.md); the section on scripts there lists what differs.

- **The run's own debug session.** A start (`DebugStartListener`, `AmdpDebugStart`, the compact
  `setBreakpoints`) answers a `state_handle`; the script passes it to the later calls, and only
  that run's own handle works there: another run's, the model's or an unknown one is refused alike
  (`state is not available: …; nothing was sent`).
- **Several keys at once.** A call that waits (`DebugWait`, a compact `listen`) holds its session
  key's turn, so the program under debug runs on another key, started without awaiting it first.
- **At the run's end** — finished, failed, stopped, cancelled, its long session's end — the run
  cleans up before its connections are logged off: the model's `DebugStop` for the state the run
  holds, plus what a call left unattached: a debuggee a listen caught and no call attached is
  released, and AMDP debuggees left at a break are deleted. A script's compact AMDP `end` also
  deletes the debuggees it knows at a break before logging off (the model's `end` only logs off).
  A run that ends while a debuggee of its `AmdpDebugStart` session stands at a break deletes the
  debuggee, sends the AMDP stop and logs off, in that order, as the compact AMDP tools' cleanup
  does. It does not wait for SAP to report that the debuggee ended: the run's logoff follows at
  once, and the logoff of both AMDP sessions ends the AMDP debug session. Nor does it wait, once
  SAP answered the stop, for an AMDP event read still open (of either kind of AMDP session): the
  events already received are handled, the connections are closed and the run logs off, so a
  break only that open read would have reported is not seen — the logoff ends it with the
  session. (`AmdpDebugStop`, the model's and a script's own call, still waits for the debuggee's
  end before its stop and for the read's last batch after it.)
  What SAP answers that is no failure, and what it keeps (a final refusal of the listener's stop,
  the breakpoints that stay), is in `cleanup_notes` of the run's answer; a failed step is in
  `cleanup_failures`.
- **On the host's shutdown nothing extra is sent**: the process logs everything off at once and
  SAP frees the listener, as for the model's debugger and for locks; the run tree is still stopped
  and joined. A cleanup already under way when the shutdown begins opens no connection and sends
  nothing more.
- **One debugging slot per SAP user.** Breakpoints belong to the SAP user (with the request user,
  in user mode) and a `stopListener` is the user's: a script, the model and an IDE of one SAP user
  share them, so one's stop or take-over can end another's listener and delete its breakpoints, in
  either direction. To keep them apart, run the script's server as another SAP user.
- **Known limits.**
  - In a script's compact AMDP session, a break reported late — after a restart that failed, or
    racing a delete — may stay until SAP ends it.
  - A script's `DebugStop` interrupted (the run stopped or cancelled) while it opens the
    connection to attach a debuggee a listen caught can lose that catch: the debuggee stays
    suspended until SAP releases it, and nothing of it appears in `cleanup_failures`.
  - A break SAP reports for another debuggee of the run's `AmdpDebugStart` session while the
    run's cleanup is already under way is not deleted: the cleanup reports no failure, and the
    run's logoff ends the AMDP session.
  - After a script cleared all its breakpoints and ended a compact session again, a refused
    `stopListener` at the run's end may name in `cleanup_failures` a breakpoint already deleted.
- An embedder states the breakpoint-conflict policy of its runs in `debuggerOptions()`
  ([Embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md#script-runs-nesting-and-the-debugger-2660)).

### Example: a trace of a program under debug

On premise only: `RuntimeRunProgram` is not served for ABAP Cloud (on a system with a console class,
the start's `run` option or another tool starts the program). Key 1 listens with a breakpoint, key 2
runs the program, key 1 waits for the catch, steps, reads the stack and a variable into a trace
resource; the script lets the program go, awaits the run and returns the resource's URI. Whatever it
leaves is removed by the run's cleanup.

```js
const doc = (answer) => {
  if (answer.isError) throw new Error(answer.content.map((c) => c.text).join('\n'));
  return JSON.parse(answer.content[0].text);
};
const on = (session) => ({ session });

// Key 1: listen, with one breakpoint.
const { state_handle } = doc(await mcp.call('DebugStartListener', {
  breakpoints: [{ object_type: 'PROG', object_name: args.program, line: args.line }],
}, on(1)));

// Key 2: the program, started now and awaited at the end.
const run = mcp.call('RuntimeRunProgram', { program_name: args.program }, on(2));

// Key 1: wait for the catch; `listening` means nothing yet, so ask again, a bounded number of times.
let caught;
for (let i = 0; i < (args.waits ?? 2); i += 1) {
  caught = doc(await mcp.call('DebugWait', { state_handle, hold_seconds: 30 }, on(1)));
  if (caught.state !== 'listening') break;
}
const trace = { caught };
if (caught.state === 'stopped') {
  trace.stepped = doc(await mcp.call('DebugStep', { state_handle, action: 'over' }, on(1)));
  // The step may have run the program to its end: then there is no stop to read.
  let listening = false;
  if (trace.stepped.state === 'stopped') {
    trace.stack = doc(await mcp.call('DebugGetStack', { state_handle }, on(1)));
    trace.variables = doc(await mcp.call('DebugGetVariables', { state_handle, names: args.names }, on(1)));
    // Let the program go before awaiting it; a refusal ends the script here and the cleanup takes over.
    // Freeing the debugger restarts the listener, which answers `listening`.
    listening = doc(await mcp.call('DebugStep', { state_handle, action: 'release_debugger' }, on(1))).state === 'listening';
  }
  if (listening) doc(await mcp.call('DebugStop', { state_handle }, on(1)));
} else if (caught.state === 'listening') {
  // Nothing was caught: stop listening so the program is not caught after this point.
  doc(await mcp.call('DebugStop', { state_handle }, on(1)));
}
doc(await run);

const written = doc(await mcp.call('WriteResource', {
  text: JSON.stringify(trace, null, 2),
  description: `Trace of ${args.program} at line ${args.line}`,
}, on(0)));
return written.uri;
```

The run's end stops the listener and deletes the breakpoint with it, even when the script threw
before reaching the end.

## Whose run, and how long it lives

**A run belongs to the long session that started it** (since 26.5.1): on stdio the process, over Streamable HTTP the session `SessionOpen` opened (a `RunScript`
without its `state_handle` is refused `long_session_required`), on an application's exporter
channels the server or entry list. Its own calls act in that session, and once the session has
ended they are refused `state_unavailable` (`the session this run belonged to has ended`).

- **The handle is not authorization.** Every read, stop and discard checks the caller's long
  session first; another session's handle reads exactly as an unknown one — two sessions of one
  technical SAP user see nothing of each other's runs.
- **Connection identity is still checked.** At start the server reads the SAP user your
  connection authenticates as. A header or a stated responsible never counts.
  - **Over HTTP** it is the user SAP reports for that session in `systeminformation` (`userName`);
    the configured `SAP_USERNAME` does not count. A `404`, or an answer that names no user (SAP 7.40
    answers `200` with an empty body), is no user.
  - **Over a destination's RFC connection with a password logon** it is the logon user the
    destination's credential logs on with (`SAP_USERNAME`), which SAP accepted at that logon,
    upper case; nothing is asked of SAP. So SAP 7.40 runs scripts over a destination's RFC
    connection.
  - **Over RFC without a password** (SNC) no user is named: its user is in the RFC connection's
    attributes, which `@mcp-abap-adt/sap-rfc-lite` and `@mcp-abap-adt/connection` do not expose
    yet. An embedding application's own connection (one the server did not build) is asked
    `systeminformation`, whatever its transport, so on SAP 7.40 it names no user either.
  - The user is resolved once per connection object and kept beside it by the server instance
    that holds the connection; later runs, and the check of each run's own connection, read it
    there. It is the connection object's: an application that logs another user on under the same
    object keeps the first user — give a new user a new connection object.

  When SAP names no user, `RunScript` is refused (`script_owner_unknown`); a read that fails
  (the credential refusing) fails the start with that error, and the next start asks again. The run's own
  connection must authenticate as the same user (`script_owner_mismatch`). A run connection the
  server builds for a destination logs on with the same credential, so over RFC it always matches;
  the check matters for a connection an application's `freshConnection` returns, which is read as
  an application's own connection is (above). The user identifies the connection; it no longer
  owns the run.
- **16 runs executing at once per long session**, counted from the start until the run ends. A
  kept answer counts nothing: it stays until you discard it with `StopScript` or its long
  session ends.

**The run's resources.** A run opens its own SAP connection when it starts, from the starting
session's settings, and owns every connection opened on its behalf (a lock session, a package's
own session). Its first connection behaves as a session's main connection: stateless until a
lock needs a stateful session. No credential is written anywhere; the connections live in memory
while the run lives, and are logged off when it ends.

**Sessions by key.** A run's SAP sessions are named by the key of `mcp.call`'s third argument,
`{ session: n }`; a call that names none runs on key 0. A key is a whole number from 0 to the
bound minus 1 (`--script-parallel-calls`, `MCP_SCRIPT_PARALLEL_CALLS`, YAML
`script-runs.parallel-calls`, an embedder's `ScriptRunOwner` `parallelCalls`: a whole number of at
least 1, default 16, anything else refused at startup; [CLI options](CLI_OPTIONS.md)). Each run has
its own keys and its own bound, so a server can carry up to 16 runs per long session, each with up
to N session keys: at most 16 × N session keys, each with a connection of its own, plus a session of
its own for each PACKAGE lock. A key's connection is opened by the first call that
names it and lives until the run ends; key 0 is the run's main connection, opened when the run
starts. The run never uses the long session's connection, and the model's own calls on that
session stay one at a time. A key whose session SAP ended (a timeout, a logoff) gets a new
connection on its next call, and only the locks of that session are gone. Every connection is
logged off exactly once: a key's when the run ends, or earlier when SAP ended its session and the
key's next call replaced it; an RFC PACKAGE lock's own session at its unlock, else when the run
ends. A key outside the range is refused at once as an
`isError` result, nothing opened or sent: `the session a script's call names is not one of the
run's: a session is a whole number from 0 to the run's bound of parallel calls minus 1; nothing was
sent`. A long read (a listed long tool) in a run runs on its key's connection, in that key's turn.

**Locks belong to their session and stay in the run.** Cross-call locks exist only in the compact
tools (`HandlerWrite` `lock`); in the core tools a write locks and unlocks inside one call. A lock needs a
stateful session, so it belongs to one key and never leaves the run: lock, change and unlock in the
same script. From the lock until its unlock, its key takes any call — a read, a create, a check,
an activate, a write under the handle, another lock of a different object; SAP refuses a second
lock of the same object, and that refusal reaches the script as it is. The calls that name no
handle go outside the lock's context (adt-clients sends only the lock and the unlock stateful), so
they neither see nor release it. The compact chain on one key, at any bound, completes:

```js
const lock = await mcp.call('HandlerWrite lock', { /* object, action: 'lock' */ });
const handle = lock.structuredContent.answer.data.lock_handle;
await mcp.call('HandlerRead', { /* the same object */ });
await mcp.call('HandlerWrite create', { /* another object */ }); // no handle: runs on the same key
await mcp.call('HandlerWrite update', { /* the object, source */, lock_handle: handle });
await mcp.call('HandlerWrite lock', { /* the object, action: 'unlock', lock_handle: handle */ });
```

The refusals, each an `isError` result with fixed words ending in "nothing was sent", decided in
the call's turn on its key:

| Call | Words |
|---|---|
| a handle held by another key | `lock_handle is held by another session of this run: send the call on the session whose HandlerWrite lock issued it; nothing was sent` |
| a handle the run does not hold (unknown, or another run's) | refused in its turn, nothing sent |

A failed lock reaches the script as an `isError` answer. A script may leave an object inactive but
never locked: at the run's end each key ends on its own, all at once. A key that holds a lock or
is taking one waits for the call still in flight on it, releases its locks in its own session,
then logs its connection off; every other key is logged off at once, whatever another key waits
for — its connection too while it is still connecting —, which ends a call still in flight there.
A release that fails (the unlock is refused or it throws) is recorded in `cleanup_failures` in
fixed words, and the logoff still runs; a lock whose session SAP reports gone went with that
session and is not recorded. When the host's shutdown ends the run — also when a `StopScript`'s
cleanup is already under way — no unlock is started after it: a release still waiting for its
session sends nothing, an unlock checks the shutdown right before it is sent (after any read it
makes first, such as a function module's group check), and an unlock already sent is not waited
for. The key's logoff follows at once and ends the lock, and the same words are recorded — also
when the server's own logoff of the connection came first.

**No timeouts, no step limit, no memory limit.** A run ends when its script finishes, when it is
stopped, or when its session or the server ends:

- `StopScript` kills its process at once;
- **the long session's end** — a Streamable HTTP `SessionClose` or its idle bound, an embedding application's transport close or `endSession` — stops the runs that
  session started (`session_closed`) and drops their records. `SessionClose` is refused while a lock
  is held in the session — the model's own, or one a run still running took or is taking (a lock
  call in flight counts): the refusal lists each, a run's by its `run` handle (`in_flight` for a
  lock call not answered yet); the run's lock goes when the run finishes, or when it is stopped
  (`StopScript`, compact `HandlerScript` `stop`), whose cleanup unlocks it; then close again;
- **the server's shutdown**, orderly or forced, kills every script process at its start
  (`host_shutdown`) and logs every run's sessions off. On stdio the client closing is the end of
  stdin, which starts the shutdown: the runs end `host_shutdown`, not `session_closed`.

A script that loops forever costs its process's CPU until it is stopped. The host's CPU and
memory are shared and not bounded by the server; each run is one Node process. `log` lines are
not limited either, and lines logged after the script's last call are lost when the run is
stopped (they travel with the next call or the end).

**When the server dies unexpectedly**, a script process ends itself: on Linux and macOS whether it
is waiting or computing. On Windows this is best effort: a waiting process ends, but a computing
one checks whether its parent's process id still exists, and a recycled id can keep it alive
until it is killed from outside. A dead server's SAP sessions end at SAP's own session timeout.

**The authority is fixed at start.** The tool set, tool policy and access lists are fixed
when the server starts and hold for the run's life (changing them takes a restart, which ends the
runs). SAP decides on every call, as for the model: an expired or revoked credential is SAP's
answer, handed to the script as it is.

## Requirements and limits

- **Node 22.13 or later** runs scripts: the process runs under Node's permission model
  (`--permission`, which 22.13 brought). The servers themselves, and the
  `@mcp-abap-adt/script-runs` package they depend on, install and run on Node 22; on Node
  22.0–22.12 they list no script tool and say so once on stderr at start:
  `[MCP] script runs need Node 22.13 or later (--permission) and an installed server, not a single executable: the script-run tools are not served`.
- **An installed server, not a portable build.** A [portable build](../installation/PORTABLE.md) is
  one executable: it carries no runner file and no QuickJS module on disk, so it lists no script tool
  and says the same line at start. Install the server from npm to run scripts.
- **The script's size over HTTP.** The Streamable HTTP server reads a request body with
  Express's JSON parser at its default limit, 100 KB, so a `RunScript` request larger than that is
  refused before it reaches the server — the script with its JSON encoding and the rest of the MCP
  request. This follows from Express's documented default and has not been measured here. stdio
  sets no such limit.
- **What the engine requires of its host** — neither a limit of the server's:
  - QuickJS's own stack guard is set to 512 KiB (524,288 bytes), the most `quickjs-wasi` allows:
    its binary has a 1 MiB stack, half of it kept for native frames and for handling the overflow.
    Without the guard a deep recursion crashes the engine instead of throwing the script's
    `RangeError`.
  - The script runner's worker thread runs on a 64 MB native stack. Node's default (4 MB) is the
    real limit otherwise: on it, a `JSON.stringify` of a value 20,000 levels deep overflows the
    runner's own stack before QuickJS's guard, and the run ends in the runner's fault instead of
    the script's `RangeError`.
- **The trust boundary** is QuickJS (its WebAssembly build) and the runner's two bindings: the
  script has no other way out. Node's permission model around the process (no writes, no child
  processes, reads only of the runner's own packages) is a second line, not the sandbox; before
  Node 25 it does not cover the network, which the script cannot reach anyway.

## Example: a transport's dependency graph

What uses the objects of a transport request? The script reads the request's objects
(`ReadTransportObjects`, a TSV answer), asks `GetWhereUsed` for each one, and returns the edges
from each user to the object it uses.

```js
const transport = args.transport_number;

// The text of a tool's answer.
const text = (answer) =>
  answer.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');

// ReadTransportObjects has no structured answer. Read its TSV by the header;
// GetWhereUsed below needs no text parser.
const rows = (tsv) => {
  const out = [];
  let header;
  for (const line of tsv.split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const cells = line.split('\t');
    if (header === undefined) { header = cells; continue; }
    out.push(Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])));
  }
  return out;
};

const read = await mcp.call('ReadTransportObjects', { transport_number: transport });
if (read.isError) throw new Error(text(read));

// A request lists each task's entries: avoid repeating the same type/name query.
const objects = new Map();
for (const row of rows(text(read))) objects.set(`${row.type} ${row.name}`, row);

const edges = [];
const unresolved = [];
for (const [target, { type, name }] of objects) {
  const used = await mcp.call('GetWhereUsed', { object_type: type, object_name: name });
  const answer = used.structuredContent?.answer;
  if (used.isError || answer?.kind !== 'answer') {
    unresolved.push({ object: target, error: answer?.errors ?? text(used) });
    continue;
  }
  for (const query of answer.data.queries) {
    for (const item of query.items) {
      if (item.role !== 'result') continue;
      // Keep the using object's identity, not just its name or an element heading.
      const { object_type, object_name, package: owner, parent, uri, tech_name } = item;
      edges.push({
        from: { object_type, object_name, package: owner, parent, uri: uri ?? null, tech_name: tech_name ?? null },
        to: query.target,
        element: item.element ?? null,
      });
    }
    unresolved.push(...query.errors);
  }
}

console.log(`${objects.size} request entries, ${edges.length} usage edges, ${unresolved.length} unresolved`);
return { transport, request_objects: [...objects.values()], edges, unresolved };
```

The model calls `RunScript` with that text and `args: { transport_number: "<transport_request>" }`;
the call answers once the run ended, with its `result`. The run stays readable by its handle until
the model discards it with `StopScript`.

- An entry `GetWhereUsed` cannot take as it is (a sub-object such as a `LIMU` method, a function
  module, which it names `GROUP|FM_NAME`, or a type code with several sub-types) comes back as an
  `isError` result and lands in `unresolved`; extend the script to map it if you need it.
- **Counts come from the answer, not from the script.** `query.totals.objects` is the number of
  distinct using objects (told apart by `uri`, never by name), `query.totals.by_type` the same per
  type with its usage rows; a script that needs "how many objects use it" reads these instead of
  counting `items` by name and package.
- **Where-used sees static references only.** A call made over RFC by a name computed at run time,
  a class or a program created or called dynamically (`CREATE OBJECT … TYPE (name)`,
  `CALL FUNCTION name`, `SUBMIT (name)`) is not in its answer. Use the source lists and outline to identify candidate units and read them
  by name. If you do not know where the name appears, use `SearchSource` from the same script to
  search for it as text.

## Example: from outline to source part

Pass `args.object` with `object_type` (for example `CLAS/OC`) and `object_name`
(the name supplied by the caller). The outline's parts view provides the exact ref or
address for a readable member. Keep the ref intact, including its scope and occurrence;
do not reconstruct a member target from a display name.

```js
const outline = await mcp.call('GetObjectOutline', { ...args.object, view: 'parts' });
const answer = outline.structuredContent?.answer;
if (outline.isError || answer?.kind !== 'answer') {
  return { errors: answer?.errors ?? outline.content };
}
const element = answer.data.elements.find((e) => e.readable && e.ref);
if (!element) return { errors: answer.data.errors, message: 'No readable member with a ref' };

const source = await mcp.call('GetSourcePart', {
  ...args.object,
  version: answer.data.version,
  targets: [{ ref: element.ref }],
  // The typed record: the default (terse) answers the source under a head line.
  detail: 'full',
});
const part = source.structuredContent?.answer;
if (source.isError || part?.kind !== 'answer') {
  return { errors: part?.errors ?? source.content };
}
return {
  address: element.address ?? null,
  parts: part.data.parts,
  errors: part.data.errors,
};
```

Each part includes its requested `target_index`, inclusive absolute source bounds,
text and the SHA-256 hash of the entire include. The relative range inputs are
separate. The script can return just the fields it needs.

Structured results travel through JSON IPC alongside legacy content, without an
application-level answer-size limit. Both channels consume process memory and IPC
bytes; this does not change the script's existing stack or process-failure behavior.
The resource text-size limit and HTTP request-body limit are separate boundaries,
not caps on tool answers. Only what the script explicitly returns becomes its
result; a tool's structured value is not automatically added to the model's context.

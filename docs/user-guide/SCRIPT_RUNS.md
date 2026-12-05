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
| `RunScript` | `HandlerScriptRun` | exactly one of `script` or `script_uri` | starts a run and answers its handle |
| `GetScriptRun` | `HandlerScriptGet` | `handle` (optional) | reads one run by its handle; without a handle, lists your runs |
| `StopScript` | `HandlerScriptStop` | `handle` (required) | stops a run, or discards one that has ended |

Every binary serves them — full, compact and their `-ro` sets, on stdio, Streamable HTTP and SSE,
on premise and in the cloud — when the server runs on **Node 22.13 or later** (see
[Requirements and limits](#requirements-and-limits)). `GetScriptRun` and `StopScript` are `[read-only]` in every set:
stopping a run ends a process and logs its sessions off, it writes no object. `RunScript` is
`[read-only]` in the `-ro` sets. Its program can read SAP and use the host's resource store.

Each answer is one JSON document in a text content entry.

### Resources for scripts

The standalone binaries serve `WriteResource` and `ReadResource` under the same names in
the full and compact sets. Call them from an MCP client or through `mcp.call` in a script.
They share the caller's resource store across requests and script runs in the server process.

| Tool | Arguments | Answer |
|---|---|---|
| `WriteResource` | `text`, optional `kind` and `mime_type` | `uri`, `kind`, `mime_type` and `bytes` |
| `ReadResource` | `uri` | The same fields and the original `text` |

`kind` defaults to `transfer`. Set it to `script` for JavaScript source or `checkpoint` for
intermediate results you want to retain. The default MIME type is `text/javascript` for scripts
and `text/plain` for other resources. One resource can hold up to 4 MiB of UTF-8 text.
Each ID returned by `WriteResource` is opaque, and reading it requires the same owner as writing it.

`transfer` resources live in memory for up to one hour or until the MCP process exits.
Set the process variable `MCP_RESOURCE_DIR` to a private directory to keep `script` and
`checkpoint` resources on disk across restarts. Without this setting, they use memory too.
In-memory storage accepts up to 1,024 resources and 64 MiB of text per server process.
The store assigns a URI of the form `mcp-abap://resource/<id>`. It saves registered script
source under `scripts/<id>.json` and checkpoints under `checkpoints/<id>.json` in that
directory. Existing URIs for records saved directly in the directory still work.

Set `MCP_SCRIPT_DIR` to a directory managed by the server operator and place a UTF-8
`.js` file such as `analyze.js` directly in it. Read or run it using
`mcp-abap://scripts/analyze.js`. Encode spaces as `%20` in the URI.
The server reads the file on each access. These files are shared with authenticated
callers allowed to use `ReadResource`.

To run saved source, pass either URI to `RunScript({ script_uri: uri })` or
`HandlerScriptRun({ script_uri: uri })`. Use `{ script: "..." }` for inline source.
Both forms use the same runner and tool policy. A saved run requires access to
`ReadResource` on its channel.
Both resource tools are read-only with respect to SAP. Resource writes store content on the MCP host.

Tool calls return their regular answers. The run store keeps the value returned by the
script, which the caller receives through `GetScriptRun` or `HandlerScriptGet`.
To retain a tool result separately, write it as a checkpoint and return its reference:

```javascript
const answer = await mcp.call('GetProgram', { program_name: 'ZREPORT', start_line: 1, end_line: 50 });
if (answer.isError) throw new Error(answer.content[0].text);
const { source } = JSON.parse(answer.content[0].text);
const saved = await mcp.call('WriteResource', { kind: 'checkpoint', text: source });
if (saved.isError) throw new Error(saved.content[0].text);
return JSON.parse(saved.content[0].text);
```

Pass the returned URI to the next script and read it there with `mcp.call('ReadResource', { uri })`.
The public store interface is available from `@mcp-abap-adt/lib/resources`.

### `RunScript`

Runs JavaScript in QuickJS. The script calls the session's MCP tools, including available
resource tools, through `mcp.call`.

```json
{ "handle": "…", "state": "running", "started_at": "2026-12-04T09:15:02.118Z" }
```

The call answers as soon as the run has its own SAP connection and its process is ready; the
session that started it is not blocked and goes on serving other calls. `state` is:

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

Refused, with nothing kept:

| Code | When |
|---|---|
| `script_owner_unknown` | the SAP user your connection authenticates as cannot be read (or, in an embedding application's server, no principal was stated) |
| `script_runs_unavailable` | the server cannot name the system (an embedding application's connection with no URL and no stated system; on an exporter's own paths, no stated system is read at all), or it has no script runs at all |
| `fresh_connection_unavailable` | on an exporter's own paths: `the run cannot open a connection of its own: the connection is not one the library built and no freshConnection was given; nothing was started` |
| `script_tool_name_conflict` | an embedding application's own tools name a tool this channel serves: `the embedder's tools name a tool this channel serves; the run did not start` |
| `script_tools_unavailable` | an embedding application's own tools could not be listed, or a name is empty or repeated: `the embedder's tools could not be listed, or a name is empty or repeated; the run did not start` |
| `script_run_limit` | you already hold 16 runs — starting, running and kept together; discard an ended one with `StopScript` |
| the shutdown refusal | the server's shutdown has begun |

### `GetScriptRun`

With a handle, the run as it is now:

```json
{
  "handle": "…",
  "state": "finished",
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
| `stopped_by` | only when `stopped`: `stop` (a `StopScript`), `session_closed`, `host_shutdown` |
| `started_at`, `ended_at` | `ended_at` once the run ended |
| `result` | what the script returned, when it returned a value — kept also when a stop overtook a script that had already returned |
| `error` | `{ message, stack }` when the script threw, its result could not be converted, its process ended without an answer (a crash, a kill from outside, memory exhausted: fixed words naming the exit code or signal), or a message between the server and the process was malformed |
| `calls` | the number of tool calls the script made |
| `log` | the script's `console.log` lines received so far |
| `cleanup_failures` | only when a step of the run's cleanup failed: fixed words per step (a process not confirmed ended — the server keeps it and kills it at its shutdown —; a connection not logged off completely — a logoff that failed is recorded here; the run's SAP session then ends by SAP's own timeout, and its locks with it; the server does not send it again) |
| `store_failure` | only when the store refused the run's final record: the server keeps the run until it is discarded |

Without a handle: `{ "runs": [{ "handle", "state", "started_at", "ended_at"? }] }` — your runs in
every state, without their output.

An unknown handle and another user's handle get the same answer: `script_run_not_available`.

### `StopScript`

| The run | Answer |
|---|---|
| starting, running, or its script just returned while a call was still settling | stopped: its process killed at once, its sessions logged off; then `{ handle, state: "stopped" }` |
| already being stopped (a second stop, the session's close, the shutdown) | the call joins the first stop and answers the same |
| ending on its own (its cleanup under way) | waits for that end and answers `{ handle, state: "finished" \| "failed" }`; nothing is discarded |
| ended | its record is discarded and the handle forgotten: `{ handle, state: "discarded" }` |
| unknown, or another user's | `script_run_not_available` |

A discard the store refuses answers `script_run_discard_failed` and changes nothing: the run stays
readable and can be discarded again.

## The script

The `script` argument is the body of an async function. Two names reach outside it:

- **`mcp.call(name, args)`** calls a tool of this session and resolves to the tool's MCP result
  as it is: `{ content, isError?, structuredContent? }`, every content entry included. A tool's
  refusal or failure is a result with `isError: true`, so `mcp.call` resolves for it too — it never
  rejects for `isError`; read the result. `args` omitted sends `{}`. Calls run one at a time, in
  the order the script makes them; a call not awaited is queued and still runs in order.
- **`console.log(...values)`** writes one line to the run's `log`: strings as they are, any other
  value as JSON (one JSON refuses, as `String(value)`), joined by spaces.

**`return`** gives the run's `result`. Returning nothing (`undefined`) finishes the run without
one. A throw ends the run `failed`, with the error's message and the script's stack.

There is nothing else: no `require` or `import`, no timers, no files, no network, no processes,
no environment, no host globals — only the language and the two names above.

The run ends when its top-level promise settles. A call the script made but did not await, still
queued at that moment, is not started; a call already sent completes in SAP and is counted.

### Which tools a script may call

Every tool this session offers, by the names and arguments its schema states, **except**:

- the tools bound to a session of their own: the long session (`SessionOpen`, `SessionClose`,
  `HandlerSession`) and the leftover-session tools;
- batch mode (`HandlerBatch`) and the read envelopes;
- the debugger and the debugger batch;
- the background-run tools;
- the script tools themselves — a script does not start another script.

Such a call is refused to the script, nothing sent. On a callable tool the arguments
**`state_handle`** and **`background`** are refused too: a script's call runs in the script's own
run, in the call. The long reads (`GetWhereUsed`, `SearchSource`, package walks, …), which answer
a `run_handle` to a model by default, run in the call for a script and answer their result
directly.

**A strategy can refuse more, never less.** An application embedding the library may give a
strategy ([Channels](#channels-an-embedder-serves)) that decides, call by call, whether a script may
call a tool the library lets through. A refused call is a result with `isError: true`, nothing
sent, and the script goes on:

- `<tool> cannot be called from this script: <the embedder's words>; nothing was sent`
- `the admission of <tool> could not decide; nothing was sent` — the strategy threw.
- `<tool> is not a tool of this channel; nothing was sent` — on an exporter's channels, a name the
  channel does not serve. On a server, an unknown name is answered as it is today.

A tool must be available under the session's tool policy for a script to call it; a call
is checked by the same admission as a model's call — the schema, the allowed packages, requests
and tables, the abapGit restrictions — and is refused exactly as it would be to the model
([Access restrictions](ACCESS_RESTRICTIONS.md#script-runs)). A write the script makes is the same
write, with the same lock, transport request and refusals; SAP's answer reaches the script as it
is.

### The embedder's own tools

An application embedding the library may also let a script call **its own tools** — ones the
library does not serve — by name, with `mcp.call` like any other. The application lists them at
the run's start, runs them and checks their arguments; the library does not. Its refusal or failure
is a result with `isError: true` in its own words, and reaches the script as it is, the run going on:

```js
const ticket = await mcp.call('MyTicketLookup', { id: 'T-1' });
if (ticket.isError) return { problem: ticket.content[0].text };
```

An application tool that throws instead of answering is answered `the embedder's tool <tool> failed
without an answer`, and one whose answer is not a tool answer `the embedder's tool <tool> answered
something that is not a tool answer`; the run goes on in both. Only text content reaches a script
from an application's tool. The strategy is not asked about these calls.

### Values that cross: the JSON rule

The arguments of every call and the script's result cross as JSON, by one rule: what
`JSON.stringify` and then `JSON.parse` give (a `toJSON` is honoured, so a `Date` becomes its ISO
string) — and **every value JSON cannot represent as it is is an error naming its path**
(`$.items[3].size`), never dropped or changed silently: `undefined` inside an object or array, a
function, a symbol, a `bigint`, `NaN`, `±Infinity`, a cycle.

- In a call's arguments: `mcp.call` rejects with a `TypeError` naming the path; nothing is sent.
- In the result: the run ends `failed`, the error naming the path.
- A value nested deeper than the running Node can carry between processes (on Node 22 and 24,
  about 4,000 levels) ends the run `failed` in fixed words ("the script runner could not send its
  message to the server"); such a value could not reach the model through MCP either.

### The stack

The script's call stack is about 1 MB, as Node's own. A recursion too deep throws the script's own
`InternalError: stack overflow`, which the script can catch; uncaught, it ends the run `failed`
like any throw.

## Channels an embedder serves

The tools above are what a model sees on every binary. An application embedding the library
(`@mcp-abap-adt/lib`) gets script runs on every channel it exposes by one option, the exporter's
`scriptRuns` (an owner, a strategy, optionally a connection factory): `getHandlerEntries()` hands
out the three tools, `registerOnServer()` registers them on its own `McpServer`, and a server
instance given the exporter's registry serves them. A script's calls meet what a model's calls meet
on that channel — the same wrapping, access checks and denied actions — behind the library's
exclusions and the application's strategy. How to configure them, the strategy's contract, the
application's tools, whose run it is on each channel and what the application must provide is in
[the embedder's architecture guide](../../src/embeddable/docs/ARCHITECTURE.md#script-runs-the-exporters-channels-and-the-strategy-2630).
The 26.2.0 option of `EmbeddableMcpServer` is deprecated in favour of it.

On an application's exporter channels no session is the run's: **a run is not ended by a
session's close**; it ends by its result, `StopScript` or the host's shutdown, and any channel of
the same owner reads or stops it. **A SAP session ending does not end a run**: its connection is
replaced on the next call, locks held in the ended session are gone, and SAP's answer reaches the
script as it reaches a model.

## Whose run, and how long it lives

**The owner** of a run is the system, the client and **the SAP user your connection authenticates
as** — the user SAP reports for that session (`systeminformation`), whatever the credential: a
basic logon's user, a token's or a certificate's principal. A responsible stated in a header or
the configuration does not count. When that user cannot be read, `RunScript` is refused
(`script_owner_unknown`). In an application embedding the server, the owner's user is the
principal the application states for the session.

- **The handle is not authorization.** Every read, stop and discard checks that you are the
  run's owner first; another user's handle reads exactly as an unknown one.
- **Sessions that share one technical SAP user share its runs**: they are one owner — on an
  application's exporter channels, one owner per system and client. Give users who
  must not see each other's runs SAP users of their own.
- **16 runs per owner**, starting, running and kept together. A kept run stays until you discard
  it with `StopScript` or the process ends.

**The run's resources.** A run opens its own SAP connection when it starts, from the starting
session's settings, and owns every connection opened on its behalf (a lock session, a package's
own session). Its first connection behaves as a session's main connection: stateless until a
lock needs a stateful session. No credential is written anywhere; the connections live in memory
while the run lives, and are logged off when it ends.

**No timeouts, no step limit, no memory limit.** A run ends when its script finishes, when it is
stopped, or when its session or the server ends:

- `StopScript` kills its process at once;
- **the session's end** — an SSE stream closing, an embedding application's transport close —
  stops the runs that session started (`session_closed`). A Streamable HTTP instance's eviction
  does not: the run goes on;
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
- **The script's size over HTTP.** The Streamable HTTP and SSE servers read a request body with
  Express's JSON parser at its default limit, 100 KB, so a `RunScript` request larger than that is
  refused before it reaches the server — the script with its JSON encoding and the rest of the MCP
  request. This follows from Express's documented default and has not been measured here. stdio
  sets no such limit.
- **The trust boundary** is QuickJS (its WebAssembly build) and the runner's two bindings: the
  script has no other way out. Node's permission model around the process (no writes, no child
  processes, reads only of the runner's own packages) is a second line, not the sandbox; before
  Node 25 it does not cover the network, which the script cannot reach anyway.

## Example: a transport's dependency graph

What uses the objects of a transport request? The script reads the request's objects
(`ReadTransportObjects`, a TSV answer), asks `GetWhereUsed` for each one, and returns the edges
from each user to the object it uses.

```js
const transport = 'A4HK900123';

// The text of a tool's answer.
const text = (answer) =>
  answer.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');

// TSV rows as objects, by the header line; '#' lines are heads. A where-used
// row under '# in TYPE NAME' is a usage inside that object (a class's method).
const rows = (tsv) => {
  const out = [];
  let header;
  let inObject;
  for (const line of tsv.split('\n')) {
    if (line === '') continue;
    if (line.startsWith('# in ')) { inObject = line.slice(5); continue; }
    if (line.startsWith('# package ')) { inObject = undefined; continue; }
    if (line.startsWith('#')) continue;
    const cells = line.split('\t');
    if (header === undefined) { header = cells; continue; }
    out.push({ row: Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])), inObject });
  }
  return out;
};

const read = await mcp.call('ReadTransportObjects', { transport_number: transport });
if (read.isError) throw new Error(text(read));

// A request lists each task's entries: one node per object.
const objects = new Map();
for (const { row } of rows(text(read))) objects.set(`${row.type} ${row.name}`, row);

const nodes = new Set(objects.keys());
const edges = [];
const unresolved = [];
for (const [target, { type, name }] of objects) {
  const used = await mcp.call('GetWhereUsed', { object_type: type, object_name: name });
  if (used.isError) { unresolved.push({ object: target, error: text(used) }); continue; }
  for (const { row, inObject } of rows(text(used))) {
    const user = inObject ?? `${row.type} ${row.name}`;
    nodes.add(user);
    edges.push(row.element ? { from: user, to: target, element: row.element } : { from: user, to: target });
  }
}

console.log(`${objects.size} objects, ${edges.length} edges, ${unresolved.length} unresolved`);
return { transport, nodes: [...nodes], edges, unresolved };
```

The model calls `RunScript` with that text, then `GetScriptRun` with the handle until `state` is
no longer `running`, reads `result`, and discards the run with `StopScript`.

- An entry `GetWhereUsed` cannot take as it is (a sub-object such as a `LIMU` method, a function
  module, which it names `GROUP|FM_NAME`, or a type code with several sub-types) comes back as an
  `isError` result and lands in `unresolved`; extend the script to map it if you need it.
- **Where-used sees static references only.** A call made over RFC by a name computed at run time,
  a class or a program created or called dynamically (`CREATE OBJECT … TYPE (name)`,
  `CALL FUNCTION name`, `SUBMIT (name)`) is not in its answer. To find those, search the code for
  the name as a string — `SearchSource` from the same script.

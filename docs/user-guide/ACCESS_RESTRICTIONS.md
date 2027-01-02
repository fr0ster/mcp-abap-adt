# Access restrictions

An administrator narrows what the model can do through a server with start-time settings. The
set (`--set`) stays the ceiling: a setting only takes away; it never adds a tool. A setting that is not
given restricts nothing — with none of them, every tool, answer and listed schema is as without
this feature, and SAP's authorization decides what is allowed.

The checks are **formal**: they read the call's own arguments (the tool, its dispatching value,
the package, request and table it names). They do not analyse code or document text; a class
written to read what is denied, or to create objects elsewhere, is a matter for SAP's
authorization, which remains the boundary (see [SECURITY.md](../../SECURITY.md)).

## Three layers: set, profile, restrictions

Three independent layers decide which tools a server serves and to whom. Each is chosen at the start.

| Layer | Parameter | Question it answers | Holds for |
|---|---|---|---|
| **Set** | `--set ro` (default) or `rw` | May the server change development objects? | the model, its scripts and its background runs |
| **Profile** | `--profile tiny` (default), `full`, `read-code`, `model`, `changes`, `quality`, `support`, `debug`, `development` or your own | Which tools does the model see? | the model alone |
| **Restrictions** | `--allow-actions`, `--deny-actions`, `--default-action`, `--script-only-actions`, and the lists of packages, requests and tables | What does the administrator take away? | the model and its scripts, with one exception under `tiny` |

**The set.** `rw` serves every tool. `ro` serves every tool but those that create, change, activate, delete or
transport development objects. It reads, and it also runs code: class and program runs, unit tests, profiling, the
debugger, ATC, and the logoff of the sessions an ended server left. SAP divides the two the same way: a system closed
for development still runs its programs. `ro` is no promise that data stays unchanged. What a program writes is decided
by the authorizations of the SAP user and by the program's own checks. Nothing changes the set while the server runs.

**The profile.** It chooses what the model sees within the set:

- `tiny` — the script tools, the resources, the guides and `UseProfile`. The model works through scripts. Where none are served (Node
  22.0 to 22.12, a portable build), it reaches SAP only after `UseProfile`: start there with a kind of work or `full`.
- `full` — every tool of the set, and no `UseProfile`. A long list makes it harder for a model to choose, so prefer
  `tiny` or a kind of work.
- a kind of work, `read-code`, `model`, `changes`, `quality`, `support`, `debug` or `development` — the tools that work needs ([Tool profiles](#tool-profiles)).
- your own, in the config file or kept in the server ([Tool profiles](#tool-profiles)).

`UseProfile` switches the profile at run time, never the set. A script is never limited by the profile: it reaches the
tools of the set that a script may call, under every profile.

**The restrictions.** They take tools, values, packages, requests and tables away. What a list leaves holds for scripts
under every profile. For the model it depends on the profile:

| | What the model sees | What its scripts may call |
|---|---|---|
| `--profile tiny` | its fixed list, whatever the lists say | the set, narrowed by the lists |
| `--profile full` | the set, narrowed by the lists | the set, narrowed by the lists |
| a kind of work or your own | the profile's tools, narrowed by the lists | the set, narrowed by the lists |

Script-only actions are the one way to open to scripts what the model does not get
([below](#script-only-actions)).

Examples:

```bash
# The model works through scripts; nothing changes development objects
mcp-abap-adt --mcp=<destination> --system-type=<onprem|cloud>

# The same, and its scripts may also change them, but not delete
mcp-abap-adt --set rw --deny-actions='Delete*' --mcp=<destination> --system-type=<onprem|cloud>

# The model sees two tools and nothing else; no scripts
mcp-abap-adt --profile full --allow-actions=GetClass,GetProgram --mcp=<destination> --system-type=<onprem|cloud>

# Following a running program, with the debugger in the model's list
mcp-abap-adt --profile debug --mcp=<destination> --system-type=<onprem|cloud>
```

SAP's authorization of the connected user stays the boundary under all three.

## The settings

| Setting | CLI | Environment | YAML (`--conf`) |
|---|---|---|---|
| Allowed actions | `--allow-actions` | `MCP_ALLOW_ACTIONS` | `restrictions.allow-actions` |
| Default action | `--default-action` | `MCP_DEFAULT_ACTION` | `restrictions.default-action` |
| Denied actions | `--deny-actions` | `MCP_DENY_ACTIONS` | `restrictions.deny-actions` |
| Script-only actions | `--script-only-actions` | `MCP_SCRIPT_ONLY_ACTIONS` | `restrictions.script-only-actions` |
| Allowed packages | `--allowed-packages` | `MCP_ALLOWED_PACKAGES` | `restrictions.allowed-packages` |
| Allowed requests | `--allowed-requests` | `MCP_ALLOWED_REQUESTS` | `restrictions.allowed-requests` |
| Denied tables | `--denied-tables` | `MCP_DENIED_TABLES` | `restrictions.denied-tables` |
| Allowed tables | `--allowed-tables` | `MCP_ALLOWED_TABLES` | `restrictions.allowed-tables` |

- CLI and environment: entries separated by `,`, each trimmed. YAML: a sequence of strings, or
  one string. CLI beats environment beats YAML.
- `--init-conf <name>` writes a config whose `restrictions.allow-actions` lists, commented out,
  every tool, value and action of the binary's family, `(w)` on what changes the system, and whose
  `allowed-tables` lists the tables each shipped script reads; `deny-actions` and
  `script-only-actions` take the same names. See
  [YAML Configuration](../configuration/YAML_CONFIG.md#what-the-written-config-holds).
- A blank string is absent. An empty YAML sequence is absent except for `allow-actions: []`,
  which gives an empty allowlist.
- **A malformed entry stops the start** (`[MCP] <words>`, exit `1`), as do denied tables and
  allowed tables configured together. An empty entry or a stray separator is malformed.
- **So does an entry of the three action lists that names nothing**, neither a core tool nor a compact one: a mistyped
  tool, a value its tool does not have, a pattern that matches nothing. See
  [A mistake in an action list](#a-mistake-in-an-action-list).
- Every binary accepts every setting, under every set and profile: an entry that touches nothing there changes
  nothing, so one configuration fits all four. The http servers take them as start parameters of the
  process; every instance of a pooled server gets the same ones.

```yaml
# core and compact: one file for all four binaries
restrictions:
  deny-actions:
    - Delete*
    - HandlerWrite.delete
    - HandlerWrite.activate.CLAS/OC
    - HandlerGetData.sql
  allowed-packages:
    - ZTEAM/**
    - $TMP
  allowed-requests:
    - A4HK9*
```

### A mistake in an action list

`allow-actions`, `deny-actions` and `script-only-actions` are checked at start, as a flag, an environment variable and a
YAML key alike. One message names every fault of all three lists and of the config file's own
[profiles](#tool-profiles), each with the place it stands in:

```
[MCP] --deny-actions names nothing among the core or compact tools: "DeleteClas", "Foo*"; MCP_ALLOW_ACTIONS names nothing among the core or compact tools: "HandlerRead.CLAS"; the server did not start
```

- An entry is judged against everything the four binaries serve: core and compact, either set, either transport, every
  system type, the data tools on or off. A real tool that only this launch does not serve is no mistake: `HandlerWrite` `delete`
  on a core binary, `UpdateClass` under `--set ro`, `SessionOpen` over stdio, `RuntimeRunProgram` on
  ABAP Cloud. The entry changes nothing here, and [the start line](#the-start-line) names it. Read that line where a list
  seems to have no effect: a name of the other family shows there.
- One exception: on a compact start, the core tools compact serves as actions of its groups — `FindScript`,
  `ReadResource`, `ListResources`, `WriteResource`, `DiscardResource`, `WriteScript`, `FindTool`, `FindGuide`,
  `ReadGuide`, `UseProfile` — name nothing, and a pattern that names only them neither: the start stops. Name compact's
  action instead (`HandlerResource.read`, `HandlerHelp.find_tool`, …); a core start takes the core names.
- The config file's own profiles are judged by the binary's own family ([Tool profiles](#tool-profiles)).
- A list without a value (`--deny-actions` alone) and an unknown key of the config file outside its profiles
  stop the start first, each in words of its own, before the entries are read.
- The config file is checked whole: a list in it is checked also where a flag or a variable overrides it.
- The 23.x name `HandlerUnlock` still works in `deny-actions` and `script-only-actions` of the compact binaries
  ([below](#denied-actions)); a core binary names it in the start line. In `allow-actions` it opened nothing and stops the start: write `HandlerWrite.unlock`.
- `GetIncludesList` and `HandlerRepository.include_tree` were removed in 26.6.0. An entry naming either stops the start in any of
  the three lists, as an entry that names nothing among the core or the compact tools. A program's includes are the elements of type `PROG/I` in its outline
  (`GetObjectOutline`, or `HandlerRead` part `outline` on compact), each then read on its own.

## Select tools and actions

An exact `allow-actions` entry wins over a matching `deny-actions` entry. A matching denial
otherwise closes the tool or action. The default governs every remaining action. With no
allowlist the default is `allow`. An allowlist changes it to `deny`, unless an explicit
`default-action` says otherwise.

```yaml
# core: one read and the script runs
restrictions:
  allow-actions: [GetProgram, RunScript, GetScriptRun, StopScript]
```

Under `--profile full` this exposes the four named tools to the model. `--set ro` stays the bound: an entry that
names a tool only `rw` has adds nothing. SAP authorization and the package, request and table checks still apply.
Use `allow-actions: [HandlerRead.PROGRAM]` on a compact binary to expose only program reads
through `HandlerRead`. To read a function group's enhancements, use `object_type: "FUNCTION_GROUP"`
and grant `HandlerRead.FUNCTION_GROUP`. Compact refuses `SAPL<group>` as a `PROGRAM` enhancement
host in both single and list reads. A whole-tool grant includes all of the actions the binary serves for it.
The allowlist takes exact `Tool` or `Tool.value` entries, including exact supported ADT codes.

**An allowlist narrows a compact tool to the values it grants.** Under `--deny-actions=*
--allow-actions=HandlerRead.PROGRAM`, `HandlerRead` is listed with `object_type` `PROGRAM` alone; a
call naming another value is refused, nothing sent. `HandlerGetData.sql` alone leaves the SQL
mode, with `sql_query` required. A tool with two dispatching arguments needs a value of each:
`HandlerWrite.lock` alone lists no `HandlerWrite` `lock`; `HandlerWrite.lock.CLASS,HandlerWrite.lock` lists it for
`CLASS` with both actions; `HandlerWrite.lock.CLASS,HandlerWrite.unlock` lets an unlock of another type
through and refuses a new lock on it. A tool the allowlist leaves out does not come back through
another form: with the background-run tools not granted, a long read lists no `background`.

To keep the base catalog and exempt a tool from a prefix denial, set the default explicitly:

```yaml
# core: every tool but the Get* ones, and GetProgram
restrictions:
  default-action: allow
  deny-actions: [Get*]
  allow-actions: [GetProgram]
```

`default-action: deny` or a YAML `deny-actions: ['*']` closes the catalog until actions are
explicitly allowed. A present empty allowlist also closes the catalog under its implicit deny default.

## Script-only actions

A script-only tool is hidden from the model and stays callable from a script with `mcp.call`
([Script runs](SCRIPT_RUNS.md)). The model's `tools/list` does not carry it, and a direct call of
it is refused as a tool the server does not serve. A pipeline the model starts can still reach
it, so the tool's description never enters the model's context.

`script-only-actions` takes the grammar of `deny-actions` (`*`, `Tool`, `Prefix*`, `Tool.value`,
`Tool.CODE`, `Tool.prefix*`). Set nothing, and nothing is hidden: every tool is open to both.

The rules:

- **Script-only beats deny for scripts.** A tool in both lists is hidden from the model and
  callable by scripts, including under a deny pattern or `deny-actions: ['*']`.
- **An exact allow opens the tool for the model too.** An exact `allow-actions` entry beats
  script-only, as it beats deny.
- **An allowlist brings an implicit default of `deny`**, as before. A tool in neither the
  allowlist nor the script-only list is then closed for the model and for scripts. Script-only
  opens a tool for scripts.
- **A script-only `Tool.value` entry narrows the model's tool and leaves the script's whole.**
  With `script-only-actions: [HandlerRead.CLASS]`, the model's `HandlerRead` lists no `CLASS`, and a
  script's `HandlerRead` takes it.
- Script-only opens only what it names. It does not re-open a route a deny closed.
- A tool no script may call (the session, debugger batch and background-run
  tools) is closed for everyone by a script-only entry: the model does not see it, and a script's
  call is refused as before. An exact allow of it opens it to the model alone. The start line
  counts these tools. The same holds for an action no script may call in a tool scripts may call
  (compact `HandlerDebug`'s `batch_begin`, `batch_end` and `batch_answers`): under
  `script-only-actions: [HandlerDebug]` or `[HandlerDebug.batch_end]` the model does not see it and
  a script's call of it is refused, and the start line names each such action
  (`closed for everyone: HandlerDebug.batch_end`). An exact entry for such a tool does not stop the
  start, so one configuration fits every binary. The script-run tools are the exception: a script-only entry never hides them,
  and one that names one exactly stops the start ([below](#the-script-run-tools)).

| X in allow | X in script-only | X in deny | Model | Script |
|---|---|---|---|---|
| no allowlist given | no | no | yes | yes |
| no allowlist given | yes | no | no | yes |
| no allowlist given | no | yes | no | no |
| no allowlist given | yes | yes | no | yes |
| yes | any | any | yes | yes |
| allowlist given, X not in it | no | no | no | no |
| allowlist given, X not in it | yes | any | no | yes |
| allowlist given, X not in it | no | yes | no | no |
| `default-action: allow` with an allowlist | no | no | yes | yes |
| `default-action: deny`, no allowlist | no | no | no | no |
| `default-action: deny`, no allowlist | yes | no | no | yes |

"In allow" means an exact entry names X. "In script-only" and "in deny" mean an entry of that list
names X, exactly or by a pattern. A script never calls the script tools that stay the model's
(`RunScripts`, `StopScript`, `GetScriptRun` and their compact forms), whatever the lists say;
`RunScript` / compact `HandlerScript` `run` follows the script view like any other tool — see
[A script's own calls](#the-script-run-tools) below.

### The script-run tools

`RunScript`, `RunScripts`, `StopScript`, `GetScriptRun` and, in the compact binaries, `HandlerScript`
(`run`, `stop`, `get`, `list`) are the model's way to start, read and stop scripts.
Script-only never hides them: a script-only pattern skips them, so `script-only-actions: ['*']`
leaves the model these tools.

- **A script-only entry that names one exactly stops the start** (`RunScript`, `RunScript.x`):
  `[MCP] Invalid <form> entry "RunScript": the script-run tools start scripts; hide them with
  <deny form>`, where `<deny form>` is the deny list in the same form: `--deny-actions`,
  `MCP_DENY_ACTIONS` or `restrictions.deny-actions`. A name of an embedder's own gets "a deny
  entry".
- **Beside a script-only list, what closes them is narrower than for other tools:**
  - a deny pattern (`*`, `Prefix*`) and the implicit default an allowlist brings leave them open;
  - an exact deny entry (`deny-actions: [RunScript]`) closes them; one that names an action of the compact
    tool (`deny-actions: [HandlerScript.run]`) closes that action;
  - a stated `default-action: deny` closes them;
  - once closed, only an exact allow entry opens them again.
- With no script-only list, deny and the default reach them as for any tool.

**`RunScripts` takes `RunScript`'s verdict**, whatever produced it
(deny, allow, script-only, a pattern), unless an entry names the plural and not its base. Under the profile
`tiny` no list reaches the model's tools, so there the plural is never closed for it:

- an exact `deny: RunScripts`, or a deny pattern that matches only the plural (`RunScripts*`), closes it alone;
- an exact `allow: RunScripts` opens it while `RunScript` is closed (allow entries are exact names);
- patterns matching both (`Run*`, `*`) reach both alike.

So a configuration that closes `RunScript` closes `RunScripts` with no new entry. To keep single runs out and
allow the parallel call: `deny: RunScript` and `allow: RunScripts`. See [`RunScripts`](SCRIPT_RUNS.md#runscripts).

**A script's own calls.** From a script only `RunScript` / compact `HandlerScript` `run` in wait mode is callable
among these tools ([A script runs scripts](SCRIPT_RUNS.md#a-script-runs-scripts)); `RunScripts`,
`StopScript`, `GetScriptRun` and compact `HandlerScript`'s other actions are refused to it. For the script
the tool follows the script view like any other (deny, allow, script-only patterns). Under the profile `tiny`
`deny: RunScript` closes the script's nested start and leaves the model's run. The nesting depth
(`--script-nesting-depth`, default 3) bounds how deep scripts start scripts and is not an access list.

### Examples

In every example the server serves `GetClass`, `UpdateClass`, `GetProgram`, `GetTable` and the
script-run tools `RunScript`, `RunScripts`, `StopScript` and `GetScriptRun`. Each example lists the tools the
model sees and the tools a script reaches.

YAML:

```yaml
# core: two tools for scripts alone
restrictions:
  script-only-actions: [GetClass, UpdateClass]
```

- Model sees: `GetProgram`, `GetTable`, `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`, `GetProgram`, `GetTable`, `RunScript`

The same list on the command line, and in the environment:

```bash
--script-only-actions=GetClass,UpdateClass
MCP_SCRIPT_ONLY_ACTIONS=GetClass,UpdateClass
```

`script-only-actions: ['*']` with exact allows. The model keeps the script-run tools without
naming them in the allowlist, and scripts reach every tool:

```yaml
# core: every tool for scripts, one for the model too
restrictions:
  script-only-actions: ['*']
  allow-actions: [GetProgram]
```

- Model sees: `GetProgram`, `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`, `GetProgram`, `GetTable`, `RunScript`

Script-only with deny. Script-only wins, so the model keeps the script-run tools and scripts get
the two tools (the deny pattern closes `RunScript` for scripts too):

```yaml
# core: two tools for scripts, nothing else
restrictions:
  deny-actions: ['*']
  script-only-actions: [GetClass, UpdateClass]
```

- Model sees: `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`

An exact deny of a script-run tool still closes it; `RunScripts` follows `RunScript`, so `deny-actions: [RunScript]` hides both:

```yaml
# core: no script runs for the model
restrictions:
  deny-actions: [RunScript]
  script-only-actions: [GetClass]
```

- Model sees: `UpdateClass`, `GetProgram`, `GetTable`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`, `GetProgram`, `GetTable`

A stated `default-action: deny` closes everything not allowed, the script-run tools too, so they
are allowed by name:

```yaml
# core: the script runs, and one tool for scripts
restrictions:
  default-action: deny
  allow-actions: [RunScript, StopScript, GetScriptRun]
  script-only-actions: [GetClass]
```

- Model sees: `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `RunScript`

Without the three allow entries the model would see nothing.

### In code: an embedder, or a hub

An embedder passes the list through lib, as it passes deny and allow: `scriptOnlyActions` on
`ToolActionPolicy`, parsed with `parseScriptOnlyEntry`.

```ts
const exporter = new HandlerExporter({
  deniedActions,
  scriptOnlyActions: entries.map((e) => parseScriptOnlyEntry(e, 'scriptOnlyActions')),
  scriptRuns,
});

const start = restrictedStart(set, transport, served, restrictions, true, {
  modelCeiling: SCRIPT_MODEL_CEILING,
});
```

`toolAccess(denied, policy, options)` (lib, `@mcp-abap-adt/lib`) is the one decision behind
both views: `forModel(groups)` and `forScripts(groups)` return the groups each caller sees, and
`may('model' | 'script', tool, value?)` answers for one tool. `withoutDenied` equals
`toolAccess(…).forModel`. A registry built with the decision (`registryOf`,
`HandlerExporter.createRegistry()`) keeps it: a group added later with `addHandlerGroup` goes
through both views, ceiling included, as the groups it was built with did, and
`registerTool(server, entry)` registers the entry given, its call included, but refuses a tool
the decision narrowed (`registerTool cannot register "<tool>": … a restricted tool cannot be
re-registered from its original entry`) unless the entry is the registry's own.

**The policy reaches the `BaseHandlerGroup` tools.** The lists, the ceiling and `may` apply to
the tools of groups that extend `BaseHandlerGroup` (every group lib ships). An embedder's own
`IHandlerGroup` that is not one passes through both views untouched, whatever the lists name,
while `may` answers for its tools as the lists say: restricting such a group is the embedder's.

**The model ceiling.** `modelCeiling` (a `ReadonlySet<string>` of tool names, passed in
`ToolAccessOptions` or to `HandlerExporter`, or carried by a `ToolSet`) fixes the model's tools; it is
what the profile `tiny` is. The model sees the ceiling's tools that the server serves, whatever allow, deny and
script-only say: **no list reaches a ceiling tool**, by name or by pattern, and no setting widens the list. A ceiling that names `RunScript` still keeps `RunScripts` as its base tool's companion. A tool the server does not serve is not added.
Allow, deny and script-only then decide what scripts may call. `SCRIPT_MODEL_CEILING`
is the five script-run tools (`RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`,
`HandlerScript`) plus
`ListResources`, `ReadResource`, `WriteResource`, `WriteScript` and `DiscardResource` (compact: `HandlerResource`);
`SCRIPT_MODEL_CEILING_HTTP` adds `SessionOpen` and `SessionClose` (compact `HandlerSession`). The profile `tiny`,
the default of `--profile`, is served under them: `tinyProfileOptions(transport)` of `@mcp-abap-adt/lib/tool-set`
answers the options that carry the ceiling.
With the ceiling and the first example's list, the model sees `RunScript`, `RunScripts`,
`StopScript` and `GetScriptRun`, and scripts reach what the lists leave them.

## Denied actions

Applied once, when the server registers its tools. A denied tool is not registered: the model
does not see it and cannot call it. No call checks a deny list.

| Entry | Denies |
|---|---|
| `*` | every tool and action in the binary |
| `Tool` | the tool (`DeleteClass`) |
| `Prefix*` | every tool whose name starts with `Prefix` (`Delete*`) |
| `Tool.value` | one value of a compact tool's dispatching argument: `object_type` (HandlerRead; HandlerWrite, as the pair of an action and a type: `HandlerWrite.lock.CLASS`), `object_type` on HandlerRun (its `run`'s target: `HandlerRun.CLASS`, or the pair `HandlerRun.run.CLASS`), `action` (HandlerAbapGit, HandlerBatch, HandlerDebug, HandlerRun, HandlerSearch, HandlerSession, HandlerTest, HandlerWrite), and on HandlerTest `object_type` too (`HandlerTest.syntax.CLASS` names the pair); a part of a type on HandlerRead (`HandlerRead.CLASS.source`); and `HandlerGetData.sql`, the `sql_query` mode |
| `Tool.CODE` | on HandlerWrite activate and HandlerRead, an ADT type code as the ADT tables write it (`HandlerWrite.activate.CLAS/OC`, `HandlerRead.DDLS/DF`) |
| `Tool.prefix*` | every value (and, on HandlerWrite activate and HandlerRead, every code) starting with `prefix` (`HandlerDebug.get_*`; `HandlerWrite.activate.CLAS*` names `CLASS` and `CLAS/OC`) |

- Names match exactly, case included. Malformed: `*` other than at the end, `*.value`,
  more than one `.`, an empty part, a tool part with anything but ASCII letters and digits, a
  value with anything but ASCII letters, digits, `_` and `/`.
- **Each entry denies exactly what it names.** A denied value is removed from the tool's
  schema and its description; every other value stays, even one that reaches the same ADT
  endpoint (`HandlerWrite.activate.CLASS` leaves `BEHAVIOR_IMPLEMENTATION` and the code `CLAS/OC`).
  An administrator who wants a whole object kind out denies every value that names it.
- **A hidden value leaves the tool's search text too**
  ([TOOL_SEARCH.md](TOOL_SEARCH.md#texts-per-system-type)): on every compact tool narrowed by
  value, the keywords the search table groups under that value and its part of the semantic
  sentence leave the `_meta` the tool is listed with. `HandlerGetData.sql` takes the SQL words
  (`SQL`, `SELECT`, `query`) and "run an ABAP SQL SELECT" out of `HandlerGetData`'s;
  `HandlerAbapGit.push` takes `push`, `commit`, `export` and "push to the remote"; the same
  holds for the object types, `HandlerSearch`'s actions, and the batch, session, lock and
  debugger actions. A keyword several values share (`start debugging`, `breakpoint`) leaves
  only when all of them are hidden. A script-only value is left out of the model's texts the
  same way; a script's view is not listed and keeps it. Most values of a narrowed tool have
  words: a keyword, a part of the semantic sentence, or both (`HandlerAbapGit.modified_objects`
  has the keyword `modified objects` and "the modified objects"; `HandlerDebug`'s memory
  and data preview actions have their own phrases). `HandlerRead`'s `outline` and `elements` have no search text per
  object type, so narrowing their types changes none. A keyword that names no single value stays
  while any value of the tool is offered; a tool narrowed to one value keeps the words the values
  share, and its sentence keeps only that value's items beside the wording all values share
  (`HandlerDebug.set_stack_position` alone: "select a stack frame", no stepping;
  `HandlerDebug.delete_debuggee` alone: "cancel an AMDP debuggee", no ending the session).
  Shared wording stays as written: `HandlerWrite` `update` with `part: "edits"` narrowed to `INTERFACE` still opens
  with "Change one method, form, module or a few lines of".
- **An ADT code is a value of its own.** Denying a name leaves its code; `HandlerWrite.activate.CLAS/OC`
  closes the code. While any code of the tool is denied, its code arguments (`objects[].type`
  and `object_adt_type` on HandlerWrite activate, `object_adt_type` on HandlerRead) take codes as
  written in upper case only; without a denied code they take every spelling as before.
- A compact tool stays while any value of any form is left: HandlerWrite activate is removed only
  when every name and every code is denied; HandlerRead and HandlerGetData only by their tool
  entry. A tool with every name denied but codes left (HandlerWrite activate, HandlerRead's
  `object_structure`) loses `object_type`; a variant with nothing left drops out of the tool's
  `available_in`.
- **HandlerRead is narrowed by object type and part.** `HandlerRead.CLASS` removes every class
  read; `HandlerRead.CLASS.outline` or `HandlerRead.CLASS.elements` one part of it. A denied ADT
  code of a type with source parts (`HandlerRead.CLAS/OC`) removes that type's `outline` and
  `elements` and its `object_structure` by that code; its whole source stays.
- **A partial update is HandlerWrite's `update`, narrowed by object type.**
  `HandlerWrite.update.CLASS` closes the update of classes, whole or by `part: "edits"`;
  `HandlerWrite.update` closes every update. Each object is written there under its own type
  (a program include as `INCLUDE`, a function module as `FUNCTION_MODULE`, a function group's
  includes as `FUNCTION_GROUP`); a class's local includes are the class's `update` with its
  `include`, so `HandlerWrite.update.CLASS` closes them too.
- **`UpdateSourcePart` inherits the full sets' `Update<Type>` denials, include by include.** An
  entry naming `UpdateSourcePart` (or a prefix such as `Update*`) removes it. An entry naming
  another `Update<Type>` closes exactly the includes that tool writes:

  | Denied | Closed in `UpdateSourcePart` |
  |---|---|
  | `UpdateClass` | a class's main source (`CLAS/OC`, `…/source/main`) |
  | `UpdateLocalTypes`, `UpdateBehaviorImplementation` | a class's `…/includes/implementations` (any class) |
  | `UpdateLocalDefinitions` | a class's `…/includes/definitions` |
  | `UpdateLocalMacros` | a class's `…/includes/macros` |
  | `UpdateLocalTestClass`, `UpdateUnitTest`, `UpdateCdsUnitTest` | a class's `…/includes/testclasses` (any class) |
  | `UpdateInterface` | an interface (`INTF/OI`) |
  | `UpdateProgram` | a program's main source (`PROG/P`) |
  | `UpdateInclude`, `UpdateProgramUnitTest` | a program include, under `PROG/P` or `PROG/I` (any include) |
  | `UpdateFunctionInclude`, `UpdateFunctionGroupUnitTest` | a function group's include (`FUGR/F`, any include) |
  | `UpdateFunctionModule` | a function module, under `FUGR/F` or `FUGR/FF` |

  A tool whose object the link cannot tell (a behaviour pool, a class's or a CDS view's tests, a
  report's or a function group's test include) closes its row for every object, coarsely. A
  prefix closes every row it names (`UpdateLocal*` the four local includes). The include is
  named by its link, which the schema cannot express, so a closed include is refused per call
  before any request: `include_denied`, with `include` and the denied `tool`. A variant with
  every row closed drops out of the tool's `available_in`; with every row closed on both, the
  tool is left out.
- **`HandlerWrite.lock.FUNCTION_INCLUDE` is new in 26.1.0.** No `HandlerWrite.lock.<TYPE>` denial written
  before it closes it: a list that denies lock types one by one adds `HandlerWrite.lock.FUNCTION_INCLUDE`.
- **Acquiring a lock requires permission to release it on the same type.** Denying
  `HandlerWrite.unlock` also removes `lock` wherever no exact grant restores the unlock.
  A policy that allows only `HandlerWrite.lock` exposes no lock actions. Denying `HandlerWrite.lock`
  alone leaves `action: unlock` available to release a held lock. `HandlerWrite.lock.<TYPE>`
  applies to both actions on that type.
- **The 23.x `HandlerUnlock` entries never fail open.** `HandlerUnlock` and a prefix naming it
  (`HandlerUn*`) deny HandlerWrite lock's action unlock and therefore remove unpaired locks.
  A value entry such as `HandlerUnlock.CLASS` stops the start and points to `HandlerWrite.unlock`
  and `HandlerWrite.lock.<TYPE>`.
- **A name that moved stops the start.** An entry that names a compact tool now an action of
  another tool (`HandlerTransportCreate`) names no tool and is refused in every list, as any entry that names
  nothing; write the new entry ([the names that moved](../MIGRATION-26.6.md#compact-transport-writes-under-one-name)).
- **Denying `Activate*` closes only the activation tools**, not the `activate` argument of a
  write (`UpdateClass` with `activate: true`).
- An entry that names nothing among the core or the compact tools stops the start ([A mistake in an action list](#a-mistake-in-an-action-list)).
  One that only this launch does not serve is named in the start line.
- **Repository and version reads.** Use `HandlerSearch.structures` to select a repository action. Use `HandlerRead.CLASS.versions` to select the version list of one type, or `HandlerRead.CLASS` for every part of it. The listed arguments follow the parts and types left. `version_source` and `version_diff` take the object's name and version numbers from its version list.
- **HandlerSearch is narrowed by `action`** (`HandlerSearch.where_used`, `HandlerSearch.transports`):
  a denied action leaves the `action` enum, the description, and every argument only denied
  actions take; an argument another action left takes too stays, in that action's words.
  `where_used` takes no deniable object type: the 23.x entries `HandlerWhereUsed.<TYPE>` name
  nothing and stop the start, and nothing replaces them.
- A batch can record only registered tools and values: a denied one cannot be recorded.
- A script can call only registered tools and values: a denied one is refused to it as to the
  model ([Script runs](#script-runs)).
- **The prompts follow the tool policy.** Compact prompts that acquire a lock require both
  `lock` and `unlock` for that target. A prompt lists the `object_type` values whose tools are
  registered: `CreateClass` or `HandlerWrite.create.CLASS` removes `class` from `create`;
  `HandlerWrite.lock.CLASS` removes `class` (and every class include) from compact `update`;
  `HandlerSearch.where_used` removes compact `where_used`; `HandlerSearch.transports` removes
  `list` from compact `transport`. A prompt with no value left is not listed, and `Create*` or
  `HandlerWrite` `create` removes the `create` prompt. No prompt reads a deny entry itself; a value
  outside the served set is refused by `prompts/get`
  ([PROMPTS.md](PROMPTS.md)).

## Allowed packages, allowed requests

Checked once per call, at the handler's start, before the call's own requests are sent (a subtree
entry first reads the package tree, below). Every tool that is not a read is checked, in both sets: the writes, the runs, the debugger.
No read is, `CheckPackage` and `ValidateServiceBinding` among them, whatever package they name. A
checked call that names a package (`package_name`; with
`object_type` `PACKAGE`, the `object_name` of a lock or an unlock; on a package create, the parent
`super_package`; the `target.name` of a unit run whose `target.kind` is `package`: `RunAbapUnit`,
compact `HandlerRun` `action: unit_run`; the `name` of each `objects[]` entry an activation reads as a package,
and compact `HandlerWrite` `activate`'s `object_name` with `object_type` `PACKAGE` or an `object_adt_type`
read so; the `object_name` of each transport entry whose type starts with `DEVC`) or a request (`transport_request`,
`transport_number`, `target_number`) in its arguments runs only when each name matches its own
list. A call that names several is refused whole when one is outside.

- A package is checked by its own name on its lock, unlock, update and delete. A
  `super_package` is checked only on a package create, where it is sent; a lock or a check
  accepts it and sends nothing of it.
- **A package create's `super_package` must be readable.** SAP creates the package with no super
  package when the named one cannot be loaded, so while an allowed-packages list is configured
  the server reads the given parent before the create, and a parent that cannot be read refuses
  the call `package_tree_unreadable`. Without a list nothing is read.

- **Reads are not checked** (`GetPackage`, `GetTransport`, `HandlerRead`).
- An argument not given, or blank, is not checked: the call runs, and SAP may refuse it. The
  server makes no call to SAP to find an object's package or request — but for the package-tree
  read below, and the abapGit repository list, which an abapGit call addressed by
  `repository_key` reads first ([abapGit](#abapgit)).
- Packages: an exact name (`ZFOO`, `$TMP`), a prefix (`Z*`), or a subtree (`ZFOO/**`: `ZFOO` and
  every package below it; `/ABC/ZFOO/**` in a namespace). Requests: an exact number or a prefix.
  Entries are upper-cased.
- **A task is matched as given**: an entry for a request does not cover its tasks.
- **A unit run's package target is checked by the package it names**: the subpackages a run with
  `include_subpackages` covers are not checked one by one. An object target (a class, a program)
  is not checked.
- **An activation's package entries** (`ActivateObjects`, `ActivateObjectLow`, compact
  `HandlerWrite` `activate`): an entry is a package when the activation reads its type as `DEVC/K` — the
  code in either case, the main type `DEVC`, or the name `package`; any other entry is not checked.
- **A transport entry whose type starts with `DEVC`**, `DEVC/K` included (`MoveTransportObjects` for each `objects[]` entry,
  `AddTransportObject` and `RemoveTransportObject` for the one object, and compact
  `HandlerTransport` for both): the type in any case, whatever the program id
  (`pgmid`). Any other entry is not checked. A remove and a move are checked by the name they give; the
  entry their `position` points at is not read. Measured on premise (2026-12-19), SAP acts on no
  other entry either: a removal whose `position` is another entry's removes neither, though SAP
  accepts the call, and a move with such a `position` moves the entry it names.
- A subtree entry makes the server read the package tree: a package below an allowed subtree is
  found by reading each super package up to the subtree's root. For a package create the new
  package's parent is the call's `super_package`; a top-level package has none, so its create
  runs when an exact or prefix entry names it. A tree that cannot be read (SAP does not
  answer a package, or a package is met twice) refuses the call.

## Denied tables, allowed tables

Apply to the data tools (`GetTableContents`, `GetSqlQuery`, compact `HandlerGetData`'s table
read and `sql_query`), served only with `--enable-data-tools`, and to the SAPscript text reads
(`GetLongText`, compact `HandlerRead` with `object_type` `FORM`, `STYLE`, `STANDARD_TEXT` or
`LONG_TEXT`), served without the flag: they read `STXH` and `STXL`, and a list that refuses
either refuses the read before anything is sent; and to the application-log read (`GetApplicationLog`,
compact `HandlerRead` with `object_type` `APPLICATION_LOG`), served without the flag: it reads
`BALHDR`, `BALDAT` unless its messages are declined (`messages` / `log_messages` false), and `T100`
only with a language (`language` / `log_language`); and to the program-variant read
(`GetProgramVariant`, compact `HandlerRead` with `object_type` `PROGRAM_VARIANT`), served without
the flag: it reads `VARID`, `VARI` unless its values are declined (`values` / `variant_values`
false), and `VARIT` only with a language (`language` / `variant_language`). A list that refuses a table the call reads
refuses the read before anything is sent; a table the call does not read is not checked. Either a list of tables whose data
cannot be read, or a list of the only tables whose data can be: never both. Entries are exact
names or prefixes, matched in any case. While either list is configured, a table argument must be
one table name (ASCII letters, digits, `_`, `/` and `$`): an alias, a join or a list of tables is
refused `table_not_allowed`.

A free SQL query (`GetSqlQuery`'s and `HandlerGetData`'s `sql_query`) is checked against the
same list while either list is configured. The query is parsed as the data preview takes it — one
`SELECT` or `WITH`, with no `INTO` and no closing period — and every table it reads is checked as a
named table: the `FROM` source, each join, subquery, `UNION` branch and `WITH` (CTE) body; a CTE's
own name (`+x`) is not a table. A CDS view named in `FROM` counts as a table name, checked by its
name. If any one table is denied or outside the allowed list, the whole query is refused
`table_not_allowed`, naming that table, and nothing is sent. A query the server cannot read is
refused `table_not_allowed`, naming the query: one that does not parse as exactly one `SELECT` /
`WITH` (a syntax error, a second statement, its own `INTO` or a closing period, SQL newer than the
parser knows), one that reads no table, one with a dynamic source, one with a path expression
(`\_assoc`), whose association target no table name in the query states, and one with a `USING`
client addition (`USING CLIENTS IN T000` reads `T000`). A comment (`"` to the end of a line) is
allowed; a lone carriage return counts as a line break, as the ADT client sends it. With no table list
configured, a query is not parsed and nothing changes. `HandlerGetData` given both `sql_query` and
`object_name` runs the query, so the query's tables are checked and `object_name` is not. To refuse free SQL whole, deny it as an
action (`GetSqlQuery`, `HandlerGetData.sql`).

## abapGit

The abapGit tools (full and compact) are checked by the same settings, with one rule of their own
for the two writes whose reach no package or request entry can bound.

### Link and pull are refused under restrictions

While **any** `allowed-packages` or `allowed-requests` entry is configured, `LinkAbapGitRepo`,
`PullAbapGitRepo` and compact `HandlerAbapGit` `link` and `pull` are refused
`abapgit_import_not_allowed`, on premise and on ABAP Cloud, before anything is sent and before any
credential is looked up. With no restriction configured they are served, and SAP's authorization
decides. The grounds, read in SAP's code:

- **On premise, link and pull import with every decision set to yes.** The link imports the whole
  remote right after creating the repository (`ZCL_ABAPGIT_RES_REPOS`, local types,
  `perform_import` L41–75), and the pull does the same on the linked branch
  (`ZCL_ABAPGIT_RES_REPO_PULL->post` L60–171): every overwrite and every package-warning decision
  is `'Y'`, so they write subpackages, overwrite objects changed in the system, and write objects
  held by other packages.
- **On ABAP Cloud, a pull's job decides at run time.** The job recomputes its decisions when it
  runs and matches a selection by object name alone (`CL_ABAPGIT_BG_ACTION_PULL`,
  `deserialize_checks` L113, decisions L123–154), and deletes the objects whose deletion it
  confirmed (`delete_unnecessary_objects` L39–72): a selection checked before the submit does not
  bound what the job writes. Of the unselected entries only a remote-only add or update is
  imported: a deletion runs only for a selected entry (`delete_unnecessary_objects` L39–72), an
  unselected package warning is left out whatever its state (`CL_ABAPGIT_OBJECTS->
  warning_package_adjust` L1858–1897), and an unselected entry changed in the system is left out
  (`warning_overwrite_adjust` L1791). A selective pull (`overwrite`) is a pull, refused the same way.
- **On ABAP Cloud, a pull given a request may create a task in it.** When the user has no task in
  the request, SAP creates one (`CL_ABAPGIT_RES_REPO_PULL->check_and_create_task`,
  `TR_INSERT_NEW_COMM` L76) — and an entry for a request does not cover its tasks.

### What each tool is checked by

| Tool (compact action) | Checked | From |
|---|---|---|
| `LinkAbapGitRepo` (`link`), `PullAbapGitRepo` (`pull`) | refused while any entry is configured | — |
| `PushAbapGitRepo` (`push`), `UnlinkAbapGitRepo` (`unlink`), `SwitchAbapGitBranch` (`switch_branch`, on premise) | the repository's package against the allowed packages | the repository list's entry for `repository_key` |
| the reads (`ListAbapGitRepos`, `CheckAbapGitExternalRepo`, `GetAbapGitModifiedObjects`, `GetAbapGitStaging`, `CheckAbapGitRepo`, `GetAbapGitFile`, `GetAbapGitErrorLog`; the reads of `HandlerAbapGit`) | not checked, as every read | — |

No abapGit tool takes a git credential as an argument; a repository is addressed by
`repository_key`.

### The repository-list read first

A call addressed by `repository_key` that writes, binds a git credential or reads the run log
sends one request before anything else: `GET /sap/bc/adt/abapgit/repos`, stateless, with no git
credential and no wire log. Its entry for the key gives the package checked above, the remote URL
the credential is bound to, the branch a pull is sent, and the run log's key. This is the one
exception, beside the package-tree read, to "the server makes no call to SAP to find an object's
package": for these calls, "before anything is sent" reads "before anything but this list is
sent". The list is read once per call; a background run gets the call's entry and reads none.

### Fail closed

Each of these refuses the call in fixed words; nothing is sent but the reads its row names — the repository list where it was read, and for the last two `overwrite` rows the modified-objects list as well:

| Case | Code |
|---|---|
| link or pull while any `allowed-packages` or `allowed-requests` entry is configured | `abapgit_import_not_allowed` |
| a blank `package_name` on link or branch info | `abapgit_package_required` |
| a key the list does not show with a package and a URL, or a list answered in a form that cannot be read | `abapgit_repository_unknown` |
| an `app_log_key` that is not the run log the list shows for that repository | `abapgit_run_log_not_paired` |
| an entry showing more than one run log | `abapgit_run_log_ambiguous` |
| the run log asked of an on-premise system (its list carries no run log) | `abapgit_run_log_not_served` |
| a pull's `overwrite` naming one object twice | `abapgit_overwrite_duplicate` |
| a pull's `overwrite` on premise, whose pull takes no selection | `abapgit_overwrite_not_declared` |
| a pull's `overwrite` naming an object the modified-objects list does not hold (the repository list and the modified-objects list read, no pull) | `abapgit_overwrite_not_listed` |
| a pull's `overwrite` naming a name the modified-objects list holds under two types, in one of its two lists or across both: SAP selects by name within each list (the repository list and the modified-objects list read, no pull) | `abapgit_overwrite_ambiguous` |
| a `url` that is no URL written as the URL parser writes it, or carries a user, a password, a query, a fragment or a dot segment | `abapgit_url_refused` |
| `x-abapgit-*` headers that state no approved endpoint | `abapgit_endpoint_refused` |
| a system whose discovery (read at logon) lists the `abapGit Repositories` workspace without `/sap/bc/adt/abapgit/repos`; where the discovery was not read or lists no such workspace, the call goes on and SAP answers | `abapgit_not_served` |
| `background` on a call that does not take it (cloud, or another action) | `abapgit_background_not_declared` |

A list read SAP refuses (a system without abapGit's ADT backend answers it `404`) is not an unknown
key: the call answers SAP's refusal — `message`, `facts` (SAP's `status`, its T100 key when it gave
one), SAP's body as `sap_text` when SAP serves it as `text/plain` (an exception document, HTML or
JSON gives the status alone), and the `step` that read the list. Nothing else is sent.

The other abapGit refusals carry `sap_text` the same way, only for a request that sent no git
credential. `UnlinkAbapGitRepo` keeps the ordinary ADT error instead: it sends no git credential, and
SAP's refusal already reaches its answer, an exception document read in `messages`, any other text
in `raw_body`, as any ADT refusal does.

### Denied actions

Each full tool is denied by its name (`PushAbapGitRepo`). The compact tool is narrowed by `action`: `HandlerAbapGit.repos`,
`.external_repo`, `.modified_objects`, `.staging`, `.checks`, `.file`, `.error_log`,
`.link`, `.unlink`, `.pull`, `.push`, `.switch_branch`. A denied
action leaves the tool's `action` enum and its description; a denied action given with
`background` is refused before anything, as any denied action.

## Refusals

A refused call runs no handler, sends nothing of its own and takes no batch number — nor a
number of a read envelope: a read given an `envelope_handle` is checked when it is recorded. The model
gets an error answer with a code:

| Code | Words |
|---|---|
| `package_not_allowed` | `<argument> names a package outside the allowed packages: <value>` |
| `package_tree_unreadable` | `the package tree above <value> could not be read, so <argument> is not checked against the allowed packages` |
| `request_not_allowed` | `<argument> names a request outside the allowed requests: <value>` |
| `table_not_allowed` | `the data of <value> is not readable through this server` |

## The start line

Each server writes one line on stderr at start (a pooled http server once):

```
[MCP] Access restrictions: none
[MCP] Access restrictions: deny-actions 4 (matching nothing here: HandlerWrite.delete), allowed-packages 3 (package tree read), allowed-requests 2
[MCP] Access restrictions: script-only-actions 3 (matching nothing here: GetSqlQuery; closed for everyone: 2)
```

It names list counts, any explicit default action, the package-tree read when a subtree entry
is configured, and the allow and deny entries that name a tool or value this launch does not serve (one of the other
family, a writing tool under `--set ro`, a data tool without `--enable-data-tools`, one the stated system type does not
have, `UseProfile` under `--profile full`). The script-only clause
counts its entries, names the same kind of entries, counts the tools it closed for everyone
(the tools no script may call) and names, after the count, the actions it closed for everyone
(an action no script may call, as `HandlerDebug.batch_end`; several of one tool as
`HandlerDebug.{batch_begin, batch_end, batch_answers}`); each part appears only when there is something to say. A model
ceiling (the profile `tiny`, or an embedder's) adds `model ceiling <n>`: how many of the
ceiling's tools the model is served, counted before the guide tools and `UseProfile` are added. It depends on the launch:
under `tiny` 9 on stdio and 11 on Streamable HTTP where script runs are served, fewer where they are not.

## Script runs

A script ([Script runs](SCRIPT_RUNS.md), new in 26.2.0) reaches nothing the model could not,
except what [script-only actions](#script-only-actions) open to it, and what a profile hides from
the model: a script reaches the set's script-eligible tools under every profile
([`tiny`](#the-profile-tiny)). Its
calls go through **the same admission** as a model's call — one function on both paths: the
session's effective tool set (with the tool policy already applied), the
raw abapGit refusals, the schema, the allowed packages, requests and tables, the abapGit
admission — and a refusal reaches the script as the same answer the model would get. The script
side only adds refusals: the session-bound, debugger batch, background-run and
script tools (but for `RunScript` / compact `HandlerScript` `run` in wait mode,
[below](#the-script-run-tools)) are not callable from a script, and `background` is refused on
every call, as is `state_handle` on every tool but a debugger tool, where it must be the run's own
([Script runs](SCRIPT_RUNS.md#debugging-from-a-script)). The debugger's tools are callable from a
script under the usual allow and deny lists, with the powers the model has; `HandlerExporter`'s
scripts reach none.

**A strategy only narrows** (26.3.0). An application embedding the library may give the exporter a
strategy that decides which library tools a script may call. It is asked only for a tool the
library's own rules let through — never for a tool a script may not call at all — and an `allowed`
verdict leaves the checks above in place: the schema, the tool policy, the allowed packages,
requests and tables, and the abapGit restrictions run at execution whatever the strategy says. It
can only refuse more
([Script runs](SCRIPT_RUNS.md#which-tools-a-script-may-call),
[the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md#script-runs-the-exporters-channels-and-the-strategy-2630)). The application's own tools, if any, are its to check.

The restrictions a run checks are the ones the server started with. They are fixed for the
process, so a run keeps them for its life; changing them takes a restart, which ends every run.

**Both action lists accept the script tool names**: `RunScript`, `GetScriptRun`,
`StopScript`, and in the compact binaries `HandlerScript` and its actions (`HandlerScript.run`,
`HandlerScript.get`, …). Denying `RunScript` (`HandlerScript.run`) keeps scripts out of the server under every
profile but `tiny`, whose own tools no list removes; the other two then have nothing to read or stop. The guides, the
finders and the server's instructions then name no script, and the script library is not listed. To run without
scripts, start with `--profile full` or a kind of work. The names are new in 26.2.0, so no deny list
written before names them, except through a prefix (`Run*` denies `RunScript`, `Get*`
`GetScriptRun`). Beside a script-only list a deny pattern (`Run*`, `Get*`, `*`) leaves the
script-run tools open: only an exact deny entry or a stated `default-action: deny` closes them
([The script-run tools](#the-script-run-tools)). A list that denies the write tools one by one does not deny a script calling the
ones it leaves; it needs no new entry for that, since a script reaches only what the list left.
A list meant to keep programs the model writes off the server adds `RunScript`
(`HandlerScript.run`).

The same action lists apply to `WriteResource`, `WriteScript` (26.5.8), `ReadResource`, `ListResources` and
`DiscardResource` on servers with a [script resource store](SCRIPT_RUNS.md#resources-for-scripts)
(the last two new in 26.5.1, so a list written before names them only through a prefix:
`List*`, `Discard*`; a deny list reaches `WriteScript` by its name or a prefix such as `Write*`,
an allow list — exact names only — by its name; compact serves the five as `HandlerResource`, its entries
`HandlerResource.read`, `.write`, `.list` and `.discard`). All five are `read-only` in the policy: they change no SAP object and open
no SAP connection. The lists apply alike to an MCP call, to `mcp.call` inside a script and to a
call stating `background: true`: the three reach the same verdict, except for script-only
actions, which a script reaches and the model does not. A `RunScript` **the model calls** takes
`script_uri` while either view keeps `ReadResource`, the model's or a script's: a deny of
`ReadResource` prevents the model from starting a script by `script_uri` only when no script-only
entry and no `tiny` profile keeps `ReadResource` in one of them. A `RunScript` **a script calls**
(a nested start) takes `script_uri` only while the script view keeps `ReadResource`: under
`tiny` with `ReadResource` denied the model still starts a saved script, and that script's own `RunScript` with
`script_uri` answers `resource_not_available`. Writing or discarding a resource
affects the MCP host's store only.

## The profile `tiny`

`--profile tiny` is the default. The model's list is fixed: the script tools (`RunScript`, `RunScripts`, `GetScriptRun`,
`StopScript`; compact `HandlerScript`), the resources
(`ListResources`, `ReadResource`, `WriteResource`, `WriteScript`, `DiscardResource`), the guide tools (`FindGuide`,
`ReadGuide`, `FindTool`) and `UseProfile` — on compact `HandlerHelp`, which serves all four as its actions —, and
`FindScript` (compact: `HandlerScript` `find`). Over Streamable HTTP it also has the long session (`SessionOpen`, `SessionClose`; compact
`HandlerSession`).

On Node 22.0 to 22.12 and in a portable build no script runs are served ([Script runs](SCRIPT_RUNS.md)), and the tools that write
or discard a resource are missing too. With the guides on and the switch served the model then has `FindGuide`, `FindTool`,
`ReadGuide`, `ListResources`, `ReadResource` and `UseProfile`, and reaches SAP only after it switched to a kind of work: start there with one or with
`--profile full`.

Allow, deny and script-only entries mean something else here:

- **They decide what scripts may call**, with the usual syntax and precedence. With nothing set, every script-eligible
  tool of the set is open to scripts. A deny entry closes a tool for scripts. An exact allow opens one even under a deny
  pattern: with `deny-actions: ['*']` and `allow-actions: [GetClass]`, scripts reach `GetClass` and nothing else.
- **They never add a tool to the model's list or take one from it**, with one exception: a deny or script-only entry that
  names `UseProfile` takes the switch away ([below](#switching-the-profile-at-run-time-useprofile)). A tool outside the list (`GetClass`) is not
  callable by the model whatever the lists say. When a deny or script-only entry names one of the fixed tools, the start
  log says once which tools stay and that `--profile full` lets the lists decide them too.
- **A switch follows the lists again.** After `UseProfile` to another profile the lists narrow that profile's tools; back in `tiny`
  the fixed list is served.

```yaml
# core: scripts delete classes and nothing else
set: rw
restrictions:
  deny-actions:
    - Delete*
  allow-actions:
    - DeleteClass
```

The model sees its fixed list. Scripts reach every script-eligible tool except the `Delete*` tools other than
`DeleteClass`. How scripts work there: [Script runs](SCRIPT_RUNS.md#scripts-under-the-profile-tiny).

## Tool profiles

A tool profile selects the tools the model sees for a kind of work. Choose one at the start, or ask the model to
switch within what the launch allows. The start takes it from the CLI, then the environment, then YAML.
See [Switching the profile at run time](#switching-the-profile-at-run-time-useprofile).

Nine are shipped:

| Profile | For | Tools, core | Tools, compact |
|---|---|---|---|
| `tiny` (default) | any work, done by scripts | 14, 20 KB (`rw`: 14, 20 KB) | 3, 13 KB (`rw`: 3, 13 KB) |
| `read-code` | reading code | 52, 89 KB (`rw`: 52, 89 KB) | 6, 38 KB (`rw`: 6, 38 KB) |
| `model` | tables, CDS views, services, forms, packages | 49, 85 KB (`rw`: 49, 85 KB) | 6, 36 KB (`rw`: 6, 36 KB) |
| `changes` | versions, saved changes, transports | 55, 84 KB (`rw`: 55, 84 KB) | 7, 38 KB (`rw`: 7, 38 KB) |
| `quality` | what the checks say | 53, 80 KB (`rw`: 53, 80 KB) | 7, 39 KB (`rw`: 7, 39 KB) |
| `support` | finding a fault without the debugger | 47, 85 KB (`rw`: 47, 85 KB) | 8, 45 KB (`rw`: 8, 45 KB) |
| `debug` | following a running program | 44, 67 KB (`rw`: 44, 67 KB) | 7, 40 KB (`rw`: 7, 40 KB) |
| `development` | writing, testing and correcting code | 126, 200 KB (`rw`: 211, 332 KB) | 11, 72 KB (`rw`: 12, 92 KB) |
| `full` | a client that chooses among all tools itself | 214, 307 KB (`rw`: 338, 482 KB) | 13, 88 KB (`rw`: 14, 110 KB) |

Each cell is the number of tools and the size of the list the client reads at the start, for `--set ro` and then for
`--set rw`. Measured on 2026-12-31 on the built 26.6.0 servers: the UTF-8 bytes of the `tools` array of the `tools/list` answer alone,
written as JSON without white space (`Buffer.byteLength(JSON.stringify(result.tools))`), divided by 1000. Over stdio,
with `--system-type=onprem`, script runs, the guides and the script library served, the data tools off and no access
list. `cloud` lists up to 24 tools fewer. The part that is the same in every row is mostly the description of the run tools, which
names each library script; under `rw` on an on-premise system it names more of them.

| Setting | CLI | Environment | YAML (`--conf`) |
|---|---|---|---|
| The profile served | `--profile` | `MCP_PROFILE` | `profile` |
| The config file's own profiles | — | — | `profiles` |

Your own profile stands in the config file, as below, or is kept in the server as a document the model can write:
[Your own profiles, prompts and guides](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile). `--profile` looks for a name
among the shipped ones, then in the config file, then among the kept ones of scope `global`.

**A profile applies to the model's list**, at a start with `--profile` and after `UseProfile` alike.
A script's view follows the set and the launch's `restrictions`, never the profile.

**It only narrows.** The model's list is (set ∩ profile) under the ordinary restrictions: a tool, a value or a row is
the model's where the set, the profile and `restrictions` all serve it. A tool `deny-actions` names stays denied, an
`allow-actions` list beside a profile serves what both allow (never the union), and the package, request and table
lists still apply. **Under `tiny` the model's list is fixed**: no list adds a tool to it or
takes one from it; see [The profile `tiny`](#the-profile-tiny). `UseProfile` is served beside every
profile but `full`, whatever an allow list names; only a deny or script-only entry takes it away, by its name or a prefix (`Use*`),
and `*` alone does not.

A profile is a name and the list of what it shows: `allow-actions`, exact tools and `Tool.value` actions, in the
grammar of `restrictions.allow-actions`. `purpose` may say in one line what it is for: it is shown where a profile is
chosen. What is forbidden stands in `restrictions`, for every profile and for scripts;
so does what scripts alone reach (`restrictions.script-only-actions`).

```yaml
# core: two reads and the resources
profiles:
  my-reads:
    purpose: Read a program and its includes.
    allow-actions: [GetProgram, GetInclude, ReadResource]
profile: my-reads
```

**On compact a value brings its codes.** In `objects` and `object_adt_type`
`HandlerWrite` `activate` takes the ADT codes of the values the profile holds (`HandlerWrite.activate.CLASS` opens `CLAS/OC`) and the
codes the profile names itself, no others. `restrictions` still decide: an `allow-actions` list there opens only what it names.

**Your own profile serves exactly what it lists** beside that, and `UseProfile` beside it. The server adds no script, guide or
resource tool: list the ones the model should have. Without the script tools the model runs no scripts. Two profiles
to start from, each for the config file of its own binary:

```yaml
# core: the task's tools, then scripts, guides and resources
profile: my-task
profiles:
  my-task:
    allow-actions:
      - SearchObject
      - GetClass
      - GetProgram
      - RunScript # with it RunScripts
      - GetScriptRun
      - StopScript
      - FindGuide
      - ReadGuide
      - FindTool
      - ListResources
      - ReadResource
      - WriteResource
      - WriteScript
      - DiscardResource
```

```yaml
# compact: the task's tools, then scripts, guides and resources
profile: my-task
profiles:
  my-task:
    allow-actions:
      - HandlerRead.CLASS
      - HandlerRead.PROGRAM
      - HandlerScript.run
      - HandlerScript.get
      - HandlerScript.list
      - HandlerScript.stop
      - HandlerHelp.find_guide
      - HandlerHelp.read_guide
      - HandlerHelp.find_tool
      - HandlerResource
```

For Streamable HTTP add the long session too: `SessionOpen` and `SessionClose`, on compact `HandlerSession`. The stdio
binaries do not serve these tools and leave the entries out, so one file serves both.

**A mistake in any profile of the file stops the start**, whether that profile is selected or not. One message names
every faulty profile, its key and its entries, with the faults of the `restrictions` lists and of the
[profiles and prompts kept in the server](OWN_PROFILES_PROMPTS_GUIDES.md#what-is-checked-and-when) beside them:

```
[MCP] Tool profile "my-reads": profiles.my-reads.allow-actions (config file) names nothing among the core tools: "GetClas"; the server did not start
```

- An entry that names no tool, or no value of its tool. `GetClass` in a compact binary's file is one, and so is
  `HandlerRead` in a core one's. The 23.x name `HandlerUnlock` is one too: write `HandlerWrite.unlock`.
- A malformed entry (`Get*`), a list that is not one, any key but `allow-actions` and `purpose`, a `purpose` that is not one
  line of text.
- No `allow-actions`, or an empty list: a profile lists what it serves.
- The name of a shipped profile.

An entry is judged against everything the family (core or compact) serves: either set, either transport, every system
type, the data tools on or off. A real tool that only this launch does not serve, such as `UpdateClass` under `--set ro`,
is no mistake: it is left out, so one file serves several launches. `HandlerWrite.lock` is served only together with `HandlerWrite.unlock` for the same type: list both.

#### A profile with no tool left

Two rules, for a profile of the config file and a stored one alike:

- **At the start** only what this launch serves is counted: its set, transport, system type and data tools. Where that leaves
  the profile named by `--profile` no tool, the start stops and names the entries not served. The access lists stop no
  start: a profile of `GetClass` alone starts with `GetClass` denied, and the model then has none of its tools.
- **For a switch** the access lists count too: `UseProfile` offers a profile only where they leave it a tool. The profile
  the server started with stays offered, so the model can come back to it.

#### The kinds of work

Each profile holds the tools its work calls, and beside them
the available guide, resource, session and script-run tools. The [prompts](PROMPTS.md#the-prompt-catalog) that begin
with its name state the goals it is made for. A script can call
what the launch's restrictions allow, whatever the profile.

`read-code` is for reading code: explain a development, write a specification, find a business rule, find the
enhancements and BAdIs of a process, and find the authorizations the code checks. It reads the source with its
includes, types, texts, messages and local test classes, and who uses it; of the data model it reads a table and the fields a source names.

`model` is for the data model: trace a field, find a reusable API, describe a package, and check data against an
assumption. It reads tables, structures and what they embed, table types, data elements and domains, CDS views with their metadata extensions, behavior and
service definitions and bindings, Adobe forms and packages.

`changes` is for what changed: examine a change of an object or a whole transport. It reads versions and their
differences, the saved changes nobody has activated, and transports, and checks the syntax of an object of any kind
that has a check.

`quality` is for what the checks say: the syntax check of an object of any kind that has one, the stored ATC results of an object, a package or a
transport, and what a check variant looks at. Starting an ATC run is `development`'s.

These four grant only `[read-only]` SAP tools, under `--set rw` too.

`development` is for changing them: write or change code, build a data model, build a RAP
application or an OData service, write and run tests, correct the findings of ATC and activation errors,
prepare a transport, restore an earlier version, delete objects, and work with abapGit. An object is read,
checked and activated with the tools that come with its change, on compact under its lock too, and what
was written is run, tested and debugged. It changes no variable of a debugged program and ends none:
`debug` does. Every type of object it creates it also deletes, on compact with the deletion check beside it;
under `--set ro` nothing is deleted. abapGit goes by a script, so the profile shows no tool that calls it; a script
reaches it under `--set rw`, as far as the restrictions allow.

`support` is for finding a fault without the debugger: analyze a short dump, analyze how a program runs (a wrong
result, time, memory), analyze a failing OData or RAP request, find where an error
message comes from, and find the authorization a user is missing. It runs and traces code, reads dumps, application
logs and the Gateway error log, and changes no development object. Around a fault it reads the source and its versions
(was the code changed since?) and the way of a request: the service binding with its URL, the service definition, the
CDS views and the behavior definition. No tool reads a recorded failed authorization check. On compact no tool reads the
content of a memory snapshot.

`debug` is for following a running program: the debugger's breakpoints, watchpoints, steps, stack, variables and
batch, as `development` has them (the rest of the debugger is under `full`), the start of a program or class, and the outline
of a source to find the line. It alone changes a variable of a stopped program or ends that program, and it changes no
development object. Memory snapshots and the AMDP debugger go by a script. It lists no read envelope: its reads are
followed one by one.

**A task that crosses the line.** Some tasks need a step of another profile: a dump is read under `support`, and what it
does not show the debugger does. The task's prompt keeps the step, names the profile that has its tools under
`<other_profiles>`, and asks the model to switch there and back with `UseProfile`. Where the switch is not served, it
names none.

A background run keeps the result tools where served. On compact a profile
grants an action or object type by its value, such as `HandlerRead.PROGRAM`.

| Profile | Scope | core | compact | with `--set ro` |
|---|---|---|---|---|
| `read-code` | Analysis, changes no object: explain a program, a class or a function group, find a business rule, enhancements and authorization checks, write a specification. | yes | yes | yes |
| `model` | Analysis, changes no object: read tables, CDS views, RAP, services, forms and packages, trace a field, find a reusable API, check data. | yes | yes | yes |
| `changes` | Analysis, changes no object: read the versions of an object, saved changes nobody has activated, and transports, and check the syntax. | yes | yes | yes |
| `quality` | Analysis, changes no object: read what the checks say — syntax checks, stored ATC results, check variants. | yes | yes | yes |
| `support` | Analysis, changes no object: find a fault without the debugger by a dump, a log, a failing request, a trace of a run, an error message or a missing authorization. | yes | yes | yes |
| `debug` | Analysis, changes no object: run a program and control it with the debugger — breakpoints, watchpoints, the stack, steps, its variables read and changed, its end. | yes | yes | yes |
| `development` | The one that writes: create, change, test, correct and delete code, data models and services, and prepare transports; where the server’s tool set is ro, read, run, test and debug only. | yes | yes | yes |

The table covers stdio and Streamable HTTP. The steps available on a launch depend on the SAP
system type, tool set and access restrictions. Under `--set ro`, `development` starts and is offered
without its writing tools: it still reads, runs code and unit tests, runs ATC and debugs.

**Under a profile** the guides' prompt catalog lists the prompts of every kind of work, each where a tool it needs
is served on this launch, the four that have a document of your own written (`tiny-write-script`,
`tiny-write-prompt`, `tiny-write-guide`, `tiny-write-profile`), and the prompts that run a library script of the profile's own work
(`read-code`: `analysis-explain-development-script`, `analysis-examine-change-script`). A prompt of another profile
asks the model to switch to it with `UseProfile` first; getting a prompt changes nothing. The operation prompts still
follow `--tool-prompts`. The server's instructions name the profile it starts with and what that is for; after a
switch `UseProfile`'s answer names the one in use.

**Refused at start** (`[MCP] Tool profile "<name>": <reason>; the server did not start`, exit `1`), with no fallback:
an unknown name, answered with the names there are; [a profile none of whose tools this launch serves](#a-profile-with-no-tool-left); any of the mistakes in a
config-file profile listed above.

**Embedders**: `HandlerExporter`'s `profile` option (`ToolProfile`, built with `toolProfileOf(name, { allow }, form)` from `@mcp-abap-adt/lib/handlers`) applies one the same way; the guides export
`shippedProfiles(view)`, `profilePurpose(name)` and `profilePromptNames(name, switches)`, whose `switches` says that
the model has `UseProfile`: the prompts of every kind of work, else the profile's own, and the four that have a document
written.

### Switching the profile at run time (`UseProfile`)

New in 26.6.0. Under every profile but `full`, every binary serves the tool `UseProfile { name }` beside the session
and store tools, and the prompt [`choose-profile`](PROMPTS.md#choose-profile) beside it, unless a list
[takes it away](#tool-profiles). It takes `tiny`, the kinds of work, the config file's profiles and
[those kept in the server](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile), never `full`. Its
description tells the model to switch to the profile the user named and, when the user has yet to name one, to agree
one with the user first (the `choose-profile` prompt, where served).

**On compact** the switch is `HandlerHelp` with `action: use_profile` and `name` (since 2026-12-25), beside its guide
actions `find_tool`, `find_guide` and `read_guide` — compact's `FindTool`, `FindGuide` and `ReadGuide`; `find_tool`
takes `task` where `FindTool` takes `action`. Everything below holds for it as for `UseProfile`: no allow list takes
it, `--deny-actions=HandlerHelp.use_profile` (or `HandlerHelp` whole, its guide actions too) or the same entry in the
script-only list takes it away, and a compact config naming `UseProfile`, `FindTool`, `FindGuide` or `ReadGuide`
in any list or profile stops the start (`UseProfile` is not read as `HandlerHelp.use_profile`). `HandlerHelp` is tagged `[read-only]` only where `use_profile` is not served.

- **`--profile` is only the start; the set and the restrictions are the bound.** A switch never changes the set. A
  profile is offered (in the description of `UseProfile`'s `name` and in `choose-profile`) where the
  restrictions leave it a tool ([the profile of the start always](#a-profile-with-no-tool-left)). `name` is a string and not a closed list, because a profile can be stored at any time; an
  unknown one is answered with the names there are. Started with `--profile read-code`, the model switches to
  `development`. A denied tool stays closed whatever the profile, and each profile's tools carry the
  narrowing a start with it gives them.
- **What a switch serves** is what a start with `--profile <name>` serves the model: the profile's tools with their
  narrowed schemas, the tools the server adds beside them, the guide tools (`FindTool`, `FindGuide`, `ReadGuide`) built
  from the view now, and the prompts listed under it (`choose-profile` stays). The `instructions` are sent once, at
  `initialize`, and stay as they were.
- **Scripts keep the launch's view.** A script reaches every tool the set and the `restrictions` give it — never
  limited by a profile, the start's `--profile` included — and never `UseProfile`: a tool a profile hides
  from the model is still called from a script (`FindTool` shows its call).
- **One switch at a time.** A second `UseProfile` called while the first still runs is refused and changes nothing: call
  it again after the first has answered. Over Streamable HTTP the requests of one long session are served in turn, so
  there the second follows the first.
- **It can be taken away.** `--deny-actions=UseProfile` or `Use*`, or the same entry in the script-only list, serves neither
  `UseProfile` nor `choose-profile`: the start's profile then stays.
- **One notification per switch:** `notifications/tools/list_changed` once where the tool list changed, and
  `notifications/prompts/list_changed` once where the prompts did, your own included, and at every switch away from a
  profile kept as a resource, since your own prompts of that profile may leave the list with it (the store is not asked,
  so the list may turn out the same); nothing for a switch to the profile served now.
- **The answer** — `{ profile, purpose, tools, if_not_offered }` — names the profile and what it is for (`purpose`,
  where it states one), lists the tools served now and says what to do where the
  client did not reload its tool list: call them inside a script with `mcp.call` (named only where the model is served
  the run tool, `RunScript` / compact `HandlerScript` `run`), or start the server with `--profile <name>`; and that
  `FindTool` follows the switch. On the 2026-07-28 era a client with a `subscriptions/listen` stream open gets the
  change on it, and the answer waits — no timer — until the client re-reads `tools/list` or sends any other request,
  whichever comes first, so its next model request carries the new tools; without a listen it answers at once.
- **Where the switch lives.** stdio: the server instance (one instance, one MCP session). Streamable HTTP: the long
  session, by its `state_handle` — `UseProfile` declares the argument; outside a long session it answers that a switch
  needs one, and a handle that names no open long session of the instance it reached (unknown, ended, another
  session's) is answered `state is not available`, alike. Another long session, and a request without a handle, keep
  the start's tools. On HTTP a client sees the switched list only on requests that carry the long session's handle
  (`x-mcp-state-handle` on `tools/list` and on its `subscriptions/listen`); one that sends no header keeps listing the
  start's tools ([Which clients follow a switch](CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch)). So on HTTP
  the tool's description says that the client's own list stays as it was, and its answer and `choose-profile`
  (computed at the switch) say that the switched tools are reached by calls carrying the long session's `state_handle` (a script's `mcp.call` where the
  model has the run tool, or a client that calls tools by name), and otherwise `--profile <name>` at the start.

Which clients reload their tools after a switch: [Client configuration](CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).

**Embedders**: `BaseMcpServer`'s `profileSwitch` option (`ToolProfileSwitch`, built with `profileSwitchOf` from
`@mcp-abap-adt/lib/tool-set`, whose last argument reads the profiles kept as resources) serves it; `useProfile(name)` switches
programmatically, and `onListChanged(listener)` tells a host of each list a switch changed. A host that serves
one profile and no switch states it in `instructionScope.profile`: the prompts of that profile alone are listed,
and nothing names `UseProfile`.

## Guides

The guides (`mcp-abap://guide/…`, [Guides and the script library](GUIDES_AND_LIBRARY.md#the-guides))
follow the same access decision the dispatcher enforces. They read it from the tools the server
registered for the model and for scripts, after allow, deny, script-only and the model ceiling:

- a denied tool is neither listed nor described in any guide, nor in the tool-search guide; a
  guide's fixed words (the index, the `scripts` guide) name a tool, a debugger operation or a run
  by URI only where the caller's tools offer it;
- on the compact binaries a tool hint shows only the `object_type`, `action`, `operation` and
  `target_type` values the tool's registered schema still offers, the model's from the model's
  tools and a script's from the script's (a value only a script may use is listed as such);
- a workaround leaves out a step whose tool, tool hint or workaround is not served, and
  links only to what is; one whose requirements are not served is neither listed nor read;
- a guide with nothing left — every tool of its group denied, or every value an entry is restricted
  to — is neither listed by `ListResources` nor read by `ReadResource`.

The guides add no check of their own. A pair the schema still offers but the lists deny (a value
the schema cannot drop) is refused at the call, as for any caller.

## Script library

The script library (`mcp-abap://library/…`, [its README](../../script-library/README.md)) follows the
same decision, by tool and by the values a script names. A library script declares in its header
(`@calls`) the tools it calls and, for a compact tool it calls with one dispatch value, that value
(`@calls HandlerWrite create CLASS`):

- it is shown in its group's catalog only where every one of those tools is among the tools scripts
  may call on this server, every value it names is offered by the tool's schema (a denied value is
  cut from it, so `HandlerWrite.create.CLASS` denied hides the compact workaround scripts), and where it
  can be run by its URI — by the model, or by a script;
- a hidden script is named nowhere in its catalog, and `ReadResource` or a run of its URI answers
  `resource_not_available`, from the model and from a script; a catalog with no script left is
  neither listed nor read;
- a script's run of a URI beyond the server's nesting depth is refused `script_nesting_depth`
  before the URI is read, so that answer says nothing about the URI either.

A value a script sends but does not name in `@calls`, denied, is refused at the call, and the script
ends with that error. The system kind and the scripts a script runs hide a script too
([the library's README](../../script-library/README.md)).

## Embedding

`BaseMcpServer` and `HandlerExporter` take an optional `accessChecks`
(`IAccessChecks`): `listedAccessChecks(lists)` matches names and prefixes and makes one read, a
package create's given `super_package`; `packageTreeAccessChecks(lists)` also matches subtree
entries. Both read through the `IPackageReader` they are handed; a reader that throws refuses the
call `package_tree_unreadable`. The server's own reader throws unless SAP's document names the
package read. A reader an embedder gives must throw for a missing, empty or mismatched
document: a resolved `undefined` reads as a top-level package — a create's parent counts as
read, and a subtree walk ends there, refused `package_not_allowed` when no allowed root was
reached. An embedder may
give its own strategy. `HandlerExporter` takes `deniedActions`, `allowedActions`, `defaultAction`, `scriptOnlyActions`
and `modelCeiling`.
Parse list entries with `parseDeniedEntry`, `parseAllowedEntry` and `parseScriptOnlyEntry`.
`toolAccess(denied, policy, options)` answers what the model sees and what a script may call;
`withoutDenied(groups, denied, policy)` is its model view, and `registryOf(…, denied, policy,
options)` narrows groups for both
([Script-only actions](#in-code-an-embedder-or-a-hub)).
Handlers an embedder takes into its own hands (a registry of its own, its own parsing of the
exported entries' arguments) are its own. See
[HANDLERS_MANAGEMENT.md](HANDLERS_MANAGEMENT.md).

## GetObjectDraft and HandlerRead `part: 'draft'`

Not a restriction: a read in every binary that tells whether an object holds an unactivated
change and whose. The model calls it when it wants to know and decides what to do; SAP lets the
first writer win, and a released lock does not protect a draft.

It reads the active, inactive and working versions of each part of the object and compares
their ETags. It answers `{ object_type, object_name, has_draft, parts }`; each part carries
`draft` — `none`, `own` (the caller's), `other` (another user's) or `undetermined` — with
`changed_at` (the change's last write, UTC) and `age_seconds` (by the server's clock: a skewed
server clock skews the age), and the three ETags. `has_draft` is true when any part holds a
draft. Another user's lock is not visible to it.

| Type | Parts read |
|---|---|
| PROGRAM, INCLUDE (on premise) | the source |
| INTERFACE, FUNCTION_MODULE, BEHAVIOR_DEFINITION, TABLE, STRUCTURE, DDL | the source |
| CLASS, BEHAVIOR_IMPLEMENTATION | on premise the includes implementations, definitions, testclasses, macros (the main source's ETag there is the same for every version); on ABAP cloud the main source and the includes implementations, definitions, testclasses |
| FUNCTION_GROUP, DOMAIN, DATA_ELEMENT, TABLE_TYPE | the metadata |
| METADATA_EXTENSION, SERVICE_DEFINITION | the source; `changed_at` and `age_seconds` are `null`: their ETag carries no time |

An include that does not exist has no entry. Every type the draft tool reads is also in
`HandlerRead`'s `object_type`, so `part: 'draft'` serves the same types.

**Not offered:** a package and a message class (their ETags do not follow the version), and a
service binding (its change is a publication, not an unactivated write).

In batch mode both are recorded: their reads go into the batch envelope.
